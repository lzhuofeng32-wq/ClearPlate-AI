"""Tenant-scoped polygon drafts and reviewed dataset export."""
import io,hashlib,json,math,re,tempfile,zipfile
from pathlib import Path
from PIL import Image,ImageOps
from fastapi import UploadFile,File,HTTPException
from fastapi.responses import FileResponse,Response
from starlette.background import BackgroundTask
from canteen_access import connect,site,principal,check,log
NAMES=['rice','noodles','meat','vegetable','mixed']
DEFAULT={'food':['米饭','面食','肉类','蔬菜','混合剩余'],'status':['光盘','微量剩余','明显剩余','无法判断']}
def catalog(c):
    groups={k:list(v) for k,v in DEFAULT.items()}
    for kind,name in c.execute("SELECT kind,name FROM label_names WHERE site=? ORDER BY id",(site(),)):
        groups[kind].append(name)
    return groups
def init_labels(db):
    with connect(db) as c:
        c.execute("CREATE TABLE IF NOT EXISTS label_names(id INTEGER PRIMARY KEY,site INTEGER,kind TEXT,name TEXT,UNIQUE(site,kind,name))")
        c.execute("""CREATE TABLE IF NOT EXISTS labels(id INTEGER PRIMARY KEY,site INTEGER,digest TEXT,name TEXT,mime TEXT,photo BLOB,
                     draft TEXT,done INTEGER DEFAULT 0,rev INTEGER DEFAULT 0,UNIQUE(site,digest))""")
def validate(d,names):
    check(type(d.get('done'))==bool and d.get('split') in ('train','val','test'),'请选择数据划分',400)
    check(isinstance(d.get('group'),str) and re.fullmatch(r'[\w.-]{1,64}',d['group']),'请填写餐盘组号，限文字、数字、连字符',400)
    regs=d.get('regions')
    check(isinstance(regs,list) and len(regs)<=64,'选区数量需在 64 个以内',400)
    for r in regs:
        check(isinstance(r,dict) and type(r.get('cls'))==int and r['cls'] in range(0 if d['done'] else -1,len(names['food'])),'请为每个选区选择分类',400)
        pts=r.get('points')
        check(isinstance(pts,list) and 3<=len(pts)<=200,'每个选区需要 3 至 200 个点',400)
        check(all(isinstance(p,list) and len(p)==2 and all(type(x) in (float,int) and 0<=x<=1 for x in p) for p in pts),'坐标超出图片范围',400)
        area=sum(x*b-y*a for (x,y),(a,b) in zip(pts,pts[1:]+pts[:1]))
        check(abs(area)>1e-6,'选区面积过小，请调整顶点',400)
    state=d.get('status',2 if regs else -1)
    check(type(state)==int and state in range(0 if d['done'] else -1,len(names['status'])),'请选择整盘状态',400)
    check(state!=0 or not regs,'光盘不能包含食物选区',400)
    check(state!=0 or not d['done'] or d.get('empty') is True,'请确认光盘',400)
    return dict({k:d[k] for k in ('group','split','regions','done')},status=state)
def attach_labels(app,db,root,gate,slot):
    def allowed():check(principal.get()['role']!='viewer')
    def get(uid,photo=False):
        allowed()
        with connect(db) as c:
            q='SELECT id,name,mime,draft,rev'+(',photo' if photo else '')+' FROM labels WHERE site=? AND id=?'
            r=c.execute(q,(site(),uid)).fetchone()
            check(r,'样本不存在',404);return r
    @app.get('/annotate')
    def editor():
        allowed();return FileResponse(root()/'static/annotate.html')
    @app.get('/api/labels/tags')
    def tags():
        allowed()
        with connect(db) as c:return catalog(c)
    @app.post('/api/labels/tags')
    def set_tag(payload:dict):
        allowed();kind=payload.get('kind');name=str(payload.get('name','')).strip()
        check(kind in ('food','status') and re.fullmatch(r'[\w .·-]{1,22}',name),'标签需为 1 至 22 个字，不能包含特殊符号',400)
        with connect(db) as c:
            c.execute('BEGIN IMMEDIATE')
            names=catalog(c)[kind];idx=payload.get('index')
            check(name not in names,'该标签已存在',409)
            if idx is None:
                check(len(names)<60,'每类最多 60 个标签',400)
                c.execute("INSERT INTO label_names(site,kind,name) VALUES(?,?,?)",(site(),kind,name))
            else:
                check(type(idx)==int and len(DEFAULT[kind])<=idx<len(names),'仅可改名自定义标签',400)
                check(payload.get('previous')==names[idx],'标签已变化，请刷新',409)
                c.execute("UPDATE label_names SET name=? WHERE site=? AND kind=? AND name=?",(name,site(),kind,names[idx]))
            log(c,'更新标注标签 '+name)
            return catalog(c)
    @app.get('/api/labels')
    def listing():
        allowed()
        with connect(db) as c:
            return [dict(r) for r in c.execute("SELECT id,name,done,rev,json_extract(draft,'$.status') as status FROM labels WHERE site=? ORDER BY id DESC",(site(),))]
    @app.post('/api/labels')
    def add(image:UploadFile=File(...)):
        allowed();raw=image.file.read(8*1024*1024+1)
        check(len(raw)<=8*1024*1024,'图片超过 8 MB',413)
        try:
            with Image.open(io.BytesIO(raw)) as im:
                check(im.format in ['JPEG','PNG','WEBP'] and im.width*im.height<=16000000,'请上传 1600 万像素以内的 JPG、PNG 或 WebP',400)
                mime=Image.MIME[im.format];im.verify()
        except (OSError,ValueError,Image.DecompressionBombError):raise HTTPException(400,'无法读取图片')
        sha=hashlib.sha256(raw).hexdigest()
        with connect(db) as c:
            draft=dict(group='tray-'+sha[:10],split='train',regions=[],done=False)
            c.execute("INSERT OR IGNORE INTO labels(site,digest,name,mime,photo,draft) VALUES(?,?,?,?,?,?)",(site(),sha,(image.filename or 'photo')[:120],mime,raw,json.dumps(draft)))
            return dict(id=c.execute("SELECT id FROM labels WHERE site=? AND digest=?",(site(),sha)).fetchone()[0])
    @app.get('/api/labels/export')
    def export():
        allowed()
        with connect(db) as c:
            rows=c.execute('SELECT id,mime,draft FROM labels WHERE site=? AND done=1',(site(),)).fetchall()
            check(rows,'尚无已复核样本',400)
            result={};groups={};names=catalog(c);classes=NAMES+names['food'][len(NAMES):]
            with tempfile.NamedTemporaryFile(delete=False,suffix='.zip') as out:
                path=Path(out.name)
            try:
                with zipfile.ZipFile(path,'w') as z:
                    for r in rows:
                        d=json.loads(r['draft'])
                        check(groups.setdefault(d['group'],d['split'])==d['split'],'同组餐盘不能跨集合',409)
                        key='tray-'+str(r['id']);name=key+'.'+r['mime'].split('/')[1]
                        d['trainable']=d.get('status')!=3 and bool(d['regions'] or d.get('status')==0)
                        result[name]=d
                        raw=c.execute('SELECT photo FROM labels WHERE site=? AND id=?',(site(),r['id'])).fetchone()[0]
                        z.writestr('images/'+name,raw)
                        lines=[str(reg['cls'])+' '+' '.join('%.7f'%v for p in reg['points'] for v in p) for reg in d['regions']]
                        if d['trainable']:z.writestr('labels/'+key+'.txt','\n'.join(lines))
                    z.writestr('annotations.json',json.dumps(dict(labels=classes,tags=names,data=result),ensure_ascii=False))
                    z.writestr('classes.txt','\n'.join(classes))
                log(c,'导出已复核样本 '+str(len(rows)))
            except Exception:
                path.unlink(missing_ok=True);raise
        return FileResponse(path,filename='reviewed.zip',background=BackgroundTask(path.unlink,missing_ok=True))
    @app.get('/api/labels/{uid}')
    def read(uid:int):
        r=get(uid);return dict(name=r['name'],rev=r['rev'],**json.loads(r['draft']))
    @app.get('/api/labels/{uid}/image')
    def photo(uid:int):
        r=get(uid,True);return Response(r['photo'],media_type=r['mime'])
    @app.post('/api/labels/{uid}/suggest')
    def predict(uid:int):
        from outline import render
        r=get(uid,True)
        with gate,slot(),Image.open(io.BytesIO(r['photo'])) as im:
            return render(ImageOps.exif_transpose(im),polygons=True)
    @app.post('/api/labels/{uid}')
    def save(uid:int,payload:dict):
        allowed()
        with connect(db) as c:
            c.execute('BEGIN IMMEDIATE')
            d=validate(payload,catalog(c))
            if d['done']:
                for row in c.execute('SELECT draft FROM labels WHERE site=? AND done=1 AND id!=?',(site(),uid)):
                    other=json.loads(row[0]);check(other['group']!=d['group'] or other['split']==d['split'],'同餐盘组的数据划分不一致',409)
            n=c.execute('UPDATE labels SET draft=?,done=?,rev=rev+1 WHERE site=? AND id=? AND rev=?',(json.dumps(d),d['done'],site(),uid,payload.get('rev'))).rowcount
            check(n,'版本已变化，请重新打开样本',409)
            if d['done']:log(c,'复核样本 '+str(uid))
            return dict(rev=payload['rev']+1)
