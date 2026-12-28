"""Integration test against a disposable database and an emulated USB/PoE station."""
import os, time, sys, io, queue, tempfile, threading, secrets
from pathlib import Path
from datetime import date
from PIL import Image
from fastapi.testclient import TestClient
from unittest.mock import patch
from starlette.websockets import WebSocketDisconnect

def prepare(d):
    root = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(root))
    os.environ.update(FOOD_DATA=d, FOOD_CONFIG=str(root/'config.yaml'))
    assert Path(d).resolve()!=Path('data').resolve()
    import app
    from canteen_access import init,connect,digest
    app.priority_path = Path(d)/'unconnected.sock'
    init(app.dbfile)
    tickets={}
    with connect(app.dbfile) as db:
        db.executemany("insert into sites values (?,?)",[(1,'离线测试'),(2,'隔离测试')])
        for i,role in enumerate(('owner','viewer','staff','admin'),1):
            raw=secrets.token_urlsafe(24)
            tickets[role]=raw
            db.execute("insert into members values(?,?,?,?,?,?,1)",(i,role,1 if i<4 else 2,role,'',''))
            db.execute("insert into tickets values(?,?,?)",(digest(raw),i,time.time()+600))
    s=app.scale
    s.report=lambda *a:None
    def refresh():
        while not s.stop.wait(.12):
            with s.lock:
                if s.values: s.sample(s.values[-1])
    def run():
        s.worker.start()
        refresh()
    s.thread=threading.Thread(target=run,daemon=True)
    def camera():
        s.last_frame=time.monotonic()
        return Image.new("RGB",(480,300),"darkgreen")
    s.fetch=camera
    return app,s,tickets

def run_checks():
 with tempfile.TemporaryDirectory(dir='.') as d:
    app,s,tickets=prepare(d)
    with TestClient(app.app,headers={'X-Food-App':'1'}) as c:
        def user(k):
            c.cookies.clear()
            if k: c.cookies.set('fw_station',tickets[k])
        def live():
            return c.get('/api/twin/live').json()
        def wait(phase):
            for i in range(90):
                a=live()
                if a['phase']==phase: return a
                time.sleep(.05)
            raise AssertionError((phase,a))
        def place(g):
            for e in ['EVENT: PLATE DETECTED','LOCK_WEIGHT='+str(g)]+['Weight: '+str(g)]*6+['TRIGGER_CAMERA']:s.parse(e)
        def remove():s.parse('EVENT: RETURN IDLE (plate removed)')
        today=date.today().isoformat()
        timeline='/api/twin/timeline?day='+today
        assert c.get('/api/twin/live').status_code==401
        assert c.get('/api/twin/plans').status_code==401
        user('viewer')
        assert c.get('/api/twin/live').status_code==403
        for role,origin in [('viewer','http://testserver'),('admin','http://testserver'),('staff','http://invalid')]:
            user(role)
            try:
                with c.websocket_connect('/api/twin/stream',headers={'Origin':origin}) as ws:
                    raise AssertionError('invalid stream accepted')
            except WebSocketDisconnect:pass
        with c.websocket_connect('/api/twin/stream',headers={'Origin':'http://testserver'}) as ws:
            assert ws.receive_json()['event_device']
        print('PASS authenticated stream + roles')
        assert '数字孪生' in c.get('/').text
        assert 'createTrayTwin' in c.get('/twin.js').text
        assert c.get('/twin.css').status_code==200
        user(None)
        assert c.get('/twin.js').status_code==200 and c.get('/twin.css').status_code==200
        assert c.get('/api/twin/summary').status_code==401
        assert '数字孪生' in c.get('/').text
        user('staff')
        place(120);a=wait('review')
        assert a['result']['locked_g']==120
        print('PASS real ONNX triggered',a['phase'])
        k=a['result']['inference_id']
        assert c.get(a['result']['image_path']).status_code==200
        user('viewer')
        assert c.get(a['result']['image_path']).status_code in (403,404)
        user('staff')
        remove()
        place(120);b=wait('review')
        assert a['cycle']!=b['cycle']
        def save(k):return c.post('/api/records',json={'inference_id':k,'weight_g':999})
        assert save(k).status_code in (404,409)
        k=b['result']['inference_id']
        m=c.post('/api/infer'); assert m.status_code==200,m.text[:120]
        assert save(k).status_code==409
        k=m.json()['inference_id']
        answer=save(k)
        assert answer.status_code==200,answer.text[:120]
        assert answer.json()['weight_g']==120
        assert save(k).status_code in (404,409)
        assert c.post('/api/infer').status_code==409
        assert live()['phase']=='saved'
        print('PASS equal weight swap, re-infer supersedes prior result, duplicate rejected')
        remove();place(90);r=wait('review')
        s.parse('Weight: 140')
        assert live()['phase']=='changed'
        assert save(r['result']['inference_id']).status_code in (404,409)
        remove()
        with patch.object(s,'fetch',side_effect=RuntimeError('no frame')):
            place(44);wait('camera_error')
            assert c.post('/api/infer').status_code==503
        remove();place(105);wait('review')
        assert c.post('/api/weight/tare').status_code==200
        assert live()['cycle'] is None
        remove();place(175);r=wait('review')
        assert r['result']['locked_g']==70,r
        remove()
        print('PASS changing load, camera unavailable, re-tare')
        place(177);snap=wait('review')
        with patch.object(s,'fetch',side_effect=RuntimeError('offline')):
            assert c.post('/api/infer?retake=true').status_code==503
        assert save(snap['result']['inference_id']).status_code==409
        assert c.post('/api/infer?retake=true').status_code==200
        remove()
        print('PASS failed retake discards stale result')
        time.sleep(.3)
        tl=c.get(timeline).json()['items']
        assert sum(t['phase']=='saved' for t in tl)==1
        assert any(t['phase']=='camera_error' for t in tl)
        assert c.get('/api/twin/summary').json()['n']==1
        assert c.get('/api/summary/today').json()['count']==1
        user('viewer')
        assert len(c.get(timeline).json()['items'])==1
        user('admin')
        assert c.get(timeline).json()['items']==[]
        print('PASS timeline, summaries and canteen isolation')
        p=dict(day=today,meal='午餐',dish='清炒西兰花',people=400,share=50,grams=120,prep=25,batches=3,start='11:00',last='12:15',end='13:00',cost=10,factor=1.62,ratio=1.1)
        url='/api/twin/plans'
        user('staff')
        assert c.post(url,json=p).status_code==403
        user('owner')
        assert c.post(url,json={**p,'last':'15:00'}).status_code==422
        reply=c.post(url,json=p)
        assert reply.status_code==200,reply.text[:200]
        review=f"{url}/{reply.json()['id']}/review"
        r=dict(made=24,sold=23,people=402,sold_out=False)
        assert c.post(review,json={**r,'sold':28}).status_code==422
        assert c.post(review,json=r).status_code==200
        assert c.post(review,json=r).status_code==409
        user('admin')
        assert not c.get(url).json()['items']
        assert c.post(review,json=r).status_code==404
        print('PASS plan, feedback, permissions')
if __name__=='__main__':run_checks()
