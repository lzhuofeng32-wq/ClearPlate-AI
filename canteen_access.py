"""Local canteen accounts. Only the station owner can provision another site."""
from contextlib import contextmanager
from contextvars import ContextVar
from collections import defaultdict
import hashlib, secrets, time, sqlite3, re, threading, json
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

principal=ContextVar("principal",default=None)
def site():
    return principal.get()["site"]
def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()
def derive(password,salt):
    return hashlib.pbkdf2_hmac("sha256",password.encode(),bytes.fromhex(salt),600000).hex()
def check(ok,msg="无权操作",code=403):
    if not ok: raise HTTPException(code,msg)
def password_hash(password):
    check(isinstance(password,str) and 12<=len(password)<=128 and password.strip(),"密码需为 12 至 128 个字符",400)
    salt=secrets.token_hex(16)
    return salt,derive(password,salt)
def clean(v):
    check(isinstance(v,str) and re.fullmatch(r'[\w.@-]{2,40}',v.strip()),"名称需为 2 至 40 个字，可用中文、字母、数字或 . @ - _",400)
    return v.strip()
@contextmanager
def connect(path):
    db=sqlite3.connect(path,timeout=5)
    db.row_factory=sqlite3.Row
    try:
        with db: yield db
    finally: db.close()

def init(path):
    with connect(path) as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS sites(id INTEGER PRIMARY KEY,name TEXT UNIQUE);
        CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,site INTEGER,role TEXT,salt TEXT,hash TEXT,enabled INTEGER DEFAULT 1);
        CREATE TABLE IF NOT EXISTS tickets(token TEXT PRIMARY KEY,member INTEGER,expires REAL);
        CREATE TABLE IF NOT EXISTS activation(hash TEXT,expires REAL);
        CREATE TABLE IF NOT EXISTS open_owner(id INTEGER PRIMARY KEY,enabled INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS visitor_tokens(token TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS prefs(site INTEGER,key TEXT,value TEXT,PRIMARY KEY(site,key));
        CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,site INTEGER,actor TEXT,action TEXT,ts TEXT DEFAULT (datetime('now','localtime')));
        """)
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='records'").fetchone():
            if 'site' not in [r[1] for r in db.execute('PRAGMA table_info(records)')]:
                db.execute('ALTER TABLE records ADD COLUMN site INTEGER NOT NULL DEFAULT 1')
            db.execute("CREATE INDEX IF NOT EXISTS records_site_id ON records(site,id)")

def activate(path):
    init(path)
    with connect(path) as db:
        if db.execute("SELECT 1 FROM members").fetchone(): return
        code=secrets.token_urlsafe(18)
        db.execute("DELETE FROM activation")
        db.execute("INSERT INTO activation VALUES (?,?)",(digest(code),time.time()+1800))
        print("Setup code (valid for 30 minutes, do not share):",code,flush=True)

def log(db,action):
    u=principal.get()
    db.execute("INSERT INTO events(site,actor,action) VALUES (?,?,?)",(u["site"],u["name"],action))
def attach_auth(app,path):
    failures=defaultdict(list)
    lock=threading.Lock()
    slots=threading.BoundedSemaphore(2)
    cookie="fw_station"
    def member(req):
        token=req.cookies.get(cookie)
        if not token:return None
        with connect(path) as db:
            row=db.execute("""SELECT m.id,m.name,m.site,m.role,s.name as canteen FROM members m JOIN tickets t ON m.id=t.member
                JOIN sites s ON s.id=m.site WHERE t.token=? AND t.expires>? AND m.enabled=1""",(digest(token),time.time())).fetchone()
            return dict(row) if row else None
    app.state.station_member = member
    @app.middleware('http')
    async def guard(req,call_next):
        p=req.scope['path']
        user=member(req)
        status=0
        if req.method not in ('HEAD','GET') and (req.headers.get('x-food-app')!='1' or req.headers.get('sec-fetch-site')=='cross-site'):
            status=403
        elif p not in ('/','/twin.css','/twin.js','/api/session','/api/login','/api/setup','/api/logout','/api/demo','/api/owner-challenge','/api/owner-unlock','/api/owner-entry','/api/xiaosui/asr','/api/xiaosui/tts') and not user:
            status=401
        elif user:
            if p in ('/api/camera.jpg','/api/weight','/api/weight/tare','/api/infer') or (p=='/api/records' and req.method=='POST'):
                if user['site']!=1 or user['role']=='viewer':status=403
            if user['role']=='viewer' and p in ('/api/infer/upload','/api/records/export'):status=403
        token=principal.set(user)
        try:
            res=JSONResponse({'detail':'请登录' if status==401 else '无权操作'},status_code=status) if status else await call_next(req)
            res.headers['Cache-Control']='private, no-store'
            res.headers['X-Content-Type-Options']='nosniff'
            res.headers['X-Frame-Options']='DENY'
            res.headers['Referrer-Policy']='no-referrer'
            return res
        finally:principal.reset(token)

    @app.get('/api/session')
    def session(request:Request):
        u=principal.get()
        with connect(path) as db:
            opened=bool(db.execute("SELECT 1 FROM open_owner WHERE id=1 AND enabled=1").fetchone())
            if not u:return dict(user=None,opened=opened,demo=request.cookies.get('public_demo',''),setup=not bool(db.execute('SELECT 1 FROM members').fetchone()))
            prefs={r['key']:r['value'] for r in db.execute('SELECT * FROM prefs WHERE site=?',(site(),))}
            visitor=bool(db.execute("SELECT 1 FROM visitor_tokens WHERE token=?",(digest(request.cookies.get(cookie,'')),)).fetchone())
            return dict(user=u,prefs=prefs,opened=opened,visitor=visitor)
    @app.post('/api/demo')
    def demo(payload:dict):
        check(not principal.get())
        check(payload.get('role') in ('admin','staff','viewer'))
        res=JSONResponse({'ok':True})
        res.set_cookie('public_demo',payload['role'],httponly=True,samesite='strict',max_age=3600)
        return res
    def issue(db,uid,req,visitor=False):
        raw=secrets.token_urlsafe(32)
        db.execute("DELETE FROM tickets WHERE expires<=? OR token=?",(time.time(),digest(req.cookies.get(cookie,''))))
        db.execute("INSERT INTO tickets VALUES(?,?,?)",(digest(raw),uid,time.time()+28800))
        db.execute("DELETE FROM visitor_tokens WHERE token NOT IN (SELECT token FROM tickets)")
        if visitor:db.execute("INSERT INTO visitor_tokens VALUES(?)",(digest(raw),))
        res=JSONResponse({'ok':True})
        res.delete_cookie('public_demo')
        res.set_cookie(cookie,raw,httponly=True,samesite='strict',secure=req.url.scheme=='https',max_age=28800,path='/')
        return res
    @app.post('/api/owner-entry')
    def visitor_entry(request:Request):
        with connect(path) as db:
            db.execute("BEGIN IMMEDIATE")
            check(not principal.get() and db.execute("SELECT 1 FROM open_owner WHERE enabled=1 AND id=1").fetchone(),'访客负责人入口已关闭')
            check(db.execute("SELECT 1 FROM members WHERE id=1 AND role='owner' AND enabled=1").fetchone())
            db.execute("INSERT INTO events(site,actor,action) VALUES(1,'访客负责人','免密登录')")
            return issue(db,1,request,True)
    @app.post('/api/owner-switch')
    def owner_switch(payload:dict,request:Request):
        check(principal.get()['role']=='owner' and type(payload.get('enabled'))==bool)
        with connect(path) as db:
            db.execute('BEGIN IMMEDIATE')
            if payload['enabled']:
                check(not db.execute('SELECT 1 FROM visitor_tokens WHERE token=?',(digest(request.cookies.get(cookie,'')),)).fetchone())
            db.execute("INSERT OR REPLACE INTO open_owner VALUES(1,?)",(payload['enabled'],))
            db.execute("DELETE FROM tickets WHERE token IN (SELECT token FROM visitor_tokens)")
            db.execute("DELETE FROM visitor_tokens")
            log(db,'开启访客负责人入口' if payload['enabled'] else '关闭访客负责人入口')
        return dict(ok=True)
    # Only the paired loopback bridge holds the Ed25519 private key.
    challenges={}
    @app.post('/api/owner-challenge')
    def owner_challenge():
        now=time.monotonic()
        with lock:
            for k in list(challenges):
                if challenges[k]<now:del challenges[k]
            check(len(challenges)<128,'请稍后再试',429)
            token='food-owner-v1-'+secrets.token_hex(32)
            challenges[token]=now+30
        return {'challenge':token}
    @app.post('/api/owner-unlock')
    def unlock(payload:dict,request:Request):
        import subprocess,tempfile
        from pathlib import Path
        nonce=payload.get('challenge')
        check(isinstance(nonce,str) and re.fullmatch('[a-f0-9]{128}',str(payload.get('signature',''))))
        with lock:check(challenges.pop(nonce,0)>time.monotonic())
        pub=Path(__file__).with_name('owner-public.pem')
        check(pub.is_file(),'设备未配对')
        with tempfile.TemporaryDirectory() as d:
            sig=Path(d)/'sig';msg=Path(d)/'msg'
            sig.write_bytes(bytes.fromhex(payload['signature']));msg.write_bytes(nonce.encode())
            result=subprocess.run(['openssl','pkeyutl','-verify','-pubin','-inkey',str(pub),'-rawin','-in',str(msg),'-sigfile',str(sig)],timeout=3,capture_output=True)
            check(result.returncode==0,'设备签名无效')
        with connect(path) as db:
            db.execute('BEGIN IMMEDIATE')
            check(db.execute("SELECT 1 FROM members WHERE id=1 AND role='owner' AND site=1 AND enabled=1").fetchone())
            db.execute("INSERT INTO events(site,actor,action) SELECT site,name,'配对电脑免密登录' FROM members WHERE id=1")
            return issue(db,1,request)
    @app.post('/api/setup')
    def setup(payload:dict,request:Request):
        with connect(path) as db:
            db.execute('BEGIN IMMEDIATE')
            row=db.execute('SELECT * FROM activation WHERE expires>?',(time.time(),)).fetchone()
            check(row and not db.execute('SELECT 1 FROM members').fetchone() and secrets.compare_digest(row['hash'],digest(str(payload.get('code','')).strip())),'初始化码无效或已过期')
            name=clean(payload.get('name'))
            salt,h=password_hash(payload.get('password'))
            db.execute('INSERT INTO sites VALUES(1,?)',(clean(payload.get('canteen')),))
            db.execute("INSERT INTO members(id,name,site,role,salt,hash) VALUES(1,?,1,'owner',?,?)",(name,salt,h))
            db.execute('DELETE FROM activation')
            return issue(db,1,request)
    @app.post('/api/login')
    def login(payload:dict,request:Request):
        name=clean(payload.get('name'))
        pw=payload.get('password')
        check(isinstance(pw,str) and 0<len(pw)<=128,'请填写密码',400)
        key=request.client.host if request.client else 'local'
        with lock:
            failures[key]=[t for t in failures[key] if time.time()-t<120]
            check(len(failures[key])<8 and slots.acquire(False),'尝试过于频繁，请稍后重试',429)
            failures[key].append(time.time())
        try:
            with connect(path) as db:
                row=db.execute('SELECT * FROM members WHERE name=?',(name,)).fetchone()
                h=derive(pw,row['salt'] if row else '00'*16)
                check(row and row['enabled'] and secrets.compare_digest(row['hash'],h),'账号或密码不正确，或账号已停用',400)
                db.execute("BEGIN IMMEDIATE")
                check(db.execute('SELECT 1 FROM members WHERE id=? AND hash=? AND enabled=1',(row['id'],h)).fetchone())
                with lock:failures.pop(key,None)
                db.execute("INSERT INTO events(site,actor,action) VALUES(?,?,'登录')",(row['site'],name))
                return issue(db,row['id'],request)
        finally:slots.release()
    @app.post('/api/logout')
    def logout(request:Request):
        with connect(path) as db:
            db.execute("DELETE FROM tickets WHERE token=?",(digest(request.cookies.get(cookie,'')),))
        res=JSONResponse({'ok':True});res.delete_cookie(cookie,path='/');res.delete_cookie('public_demo');return res
    @app.post('/api/password')
    def password(payload:dict):
        uid=principal.get()['id']
        with connect(path) as db:
            row=db.execute('SELECT * FROM members WHERE id=?',(uid,)).fetchone()
            check(secrets.compare_digest(derive(str(payload.get('old','')),row['salt']),row['hash']),'原密码错误')
            salt,h=password_hash(payload.get('password'))
            db.execute('UPDATE members SET hash=?,salt=? WHERE id=?',(h,salt,uid))
            db.execute('DELETE FROM tickets WHERE member=?',(uid,))
            log(db,'修改密码')
        return {'ok':True}
    def admin():
        check(principal.get()['role'] in ('owner','admin'))
    @app.get('/api/team')
    def team():
        admin()
        with connect(path) as db:
            return dict(members=[dict(x) for x in db.execute("SELECT id,name,role,enabled FROM members WHERE site=?",(site(),))],
                        events=[dict(x) for x in db.execute("SELECT ts,actor,action FROM events WHERE site=? ORDER BY id DESC LIMIT 20",(site(),))])
    @app.post('/api/team')
    def create(payload:dict):
        admin()
        name=clean(payload.get('name'));role=payload.get('role')
        check(role in ('admin','staff','viewer'))
        salt,h=password_hash(payload.get('password'))
        sid=site()
        try:
            with connect(path) as db:
                if payload.get('canteen'):
                    check(principal.get()['role']=='owner' and role=='admin')
                    sid=db.execute('INSERT INTO sites(name) VALUES(?)',(clean(payload['canteen']),)).lastrowid
                db.execute('INSERT INTO members(name,site,role,salt,hash) VALUES(?,?,?,?,?)',(name,sid,role,salt,h))
                log(db,'开通食堂管理员' if sid!=site() else '新增账号 '+name)
        except sqlite3.IntegrityError: raise HTTPException(409,'食堂名或登录名已使用')
        return dict(ok=True)
    @app.post('/api/team/status')
    def status(payload:dict):
        admin()
        with connect(path) as db:
            uid=payload.get('id')
            check(type(uid)==int and uid!=principal.get()['id'] and type(payload.get('enabled'))==bool)
            row=db.execute("SELECT name FROM members WHERE id=? AND site=? AND role!='owner'",(uid,site())).fetchone()
            check(row)
            db.execute('UPDATE members SET enabled=? WHERE id=?',(payload['enabled'],uid))
            db.execute('DELETE FROM tickets WHERE member=?',(uid,))
            log(db,('启用 ' if payload['enabled'] else '停用 ')+row['name'])
        return dict(ok=True)
    @app.post('/api/prefs')
    def prefs(payload:dict):
        admin()
        with connect(path) as db:
            for k,v in payload.items():
                check(k in ('food.layout','food.kitchen.v1','canteen.show.v1') and isinstance(v,str) and len(v)<32768,'配置格式错误',400)
                try:check(isinstance(json.loads(v),dict))
                except ValueError:raise HTTPException(400,'配置格式错误')
                db.execute('INSERT OR REPLACE INTO prefs VALUES(?,?,?)',(site(),k,v))
            log(db,'更新食堂配置')
        return dict(ok=True)
