"""Station events, authenticated state stream and per-canteen supply trials."""
import asyncio
from datetime import date, datetime
import json
import logging
import queue
import threading
import time
import uuid
from typing import Literal
from fastapi import HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from canteen_access import connect, principal, site, log

logger = logging.getLogger("uvicorn.error")


def now():
    return datetime.now().astimezone().isoformat(timespec="milliseconds")


class Plan(BaseModel):
    day: date
    meal: Literal["早餐", "午餐", "晚餐"]
    dish: str = Field(min_length=1, max_length=24)
    people: int = Field(ge=1, le=100000)
    share: float = Field(gt=0, le=100)
    grams: float = Field(gt=0, le=3000)
    prep: float = Field(gt=0, le=100000)
    batches: int = Field(ge=1, le=12)
    start: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    last: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    end: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    cost: float = Field(ge=0, le=10000)
    factor: float = Field(ge=0, le=1000)
    stock: float | None = Field(default=None, ge=0, le=100000)
    ratio: float = Field(gt=0, le=20)


class Actual(BaseModel):
    people: int = Field(ge=1, le=100000)
    made: float = Field(gt=0, le=100000)
    sold: float = Field(ge=0, le=100000)
    sold_out: bool
    note: str = Field(default="", max_length=140)


class StationTwin:
    def __init__(self, dbfile, scale, driver):
        self.db = dbfile
        self.scale = scale
        self.poe = driver == 'poe_eth'
        self.mock = scale.mock or driver == 'mock'
        self.events = queue.Queue()
        self.auto = threading.Event()
        self.stopping = threading.Event()
        self.threads = []
        self.cycle = None
        self.phase = 'idle'
        self.result = None
        self.start_time = None
        self.last_error = ''
        self.revision = 0
        self.saved_id = None
        self.storage_ok = True

    def start(self, infer):
        with connect(self.db) as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS twin_events(
                id INTEGER PRIMARY KEY, site INTEGER NOT NULL, ts TEXT NOT NULL,
                cycle TEXT NOT NULL, phase TEXT NOT NULL, grams REAL, category TEXT,
                record_id INTEGER, mock INTEGER NOT NULL DEFAULT 0);
            CREATE INDEX IF NOT EXISTS twin_day ON twin_events(site,ts);
            CREATE UNIQUE INDEX IF NOT EXISTS twin_saved ON twin_events(site,cycle) WHERE phase='saved';
            CREATE INDEX IF NOT EXISTS twin_record ON twin_events(site,record_id);
            CREATE INDEX IF NOT EXISTS twin_records_day ON records(site,ts);
            CREATE TABLE IF NOT EXISTS twin_plans(
                id INTEGER PRIMARY KEY, site INTEGER NOT NULL, created TEXT NOT NULL,
                author INTEGER NOT NULL, plan TEXT NOT NULL, actual TEXT, reviewed TEXT);
            """)
        if self.poe:
            self.scale.on_twin = self.on_device
            self.threads = [threading.Thread(target=self.write_events, daemon=True),
                            threading.Thread(target=self.recognize, args=(infer,), daemon=True)]
            for worker in self.threads:
                worker.start()

    def stop(self):
        if self.poe:
            self.scale.on_twin = None
            self.stopping.set()
            self.auto.set()
            self.events.put(None)
            for worker in self.threads:
                worker.join(4)

    def write_events(self):
        while True:
            item = self.events.get()
            if item is None:
                return
            try:
                with connect(self.db) as db:
                    db.execute("""INSERT INTO twin_events(site,ts,cycle,phase,grams,category,mock)
                        VALUES(1,?,?,?,?,?,?)""", item)
                self.storage_ok = True
            except Exception:
                self.storage_ok = False
                logger.exception("Station event logging failed")

    def emit(self, phase, grams=None, category=None):
        # Called only under scale.lock. Never block USB reads on SQLite.
        self.phase = phase
        self.revision += 1
        if self.cycle:
            self.events.put((now(), self.cycle, phase, grams, category, int(self.mock)))

    def on_device(self, signal):
        s = self.scale
        if signal in ('removed','changed','offline','tare','detected'):
            if self.cycle:
                self.emit('removed' if signal == 'detected' else signal)
            self.cycle = self.start_time = self.result = self.saved_id = None
            self.last_error = ''
            self.phase = signal if signal in ('offline','changed','tare') else 'idle'
            self.auto.clear()
        if signal == 'detected' or (signal == 'locked' and not self.cycle):
            self.cycle = uuid.uuid4().hex
            self.start_time = now()
            self.emit('detected')
        if signal == 'online' and not self.cycle and self.phase == 'offline':
            self.phase = 'idle'
        if not self.cycle or self.saved_id:
            return
        grams = round(s.locked_g - s.zero, 2) if s.locked_g is not None else None
        if signal == 'locked':
            self.emit('locked', grams)
        elif signal in ('photo','camera_error') and not self.result:
            self.emit(signal, grams)
            if signal == 'photo':
                self.auto.set()

    def recognize(self, infer):
        while not self.stopping.is_set():
            self.auto.wait(0.5)
            if self.stopping.is_set():
                return
            if not self.auto.is_set():
                continue
            self.auto.clear()
            with self.scale.lock:
                token = self.cycle
            # A trigger may arrive before the five-reading stability window fills.
            for _ in range(30):
                if self.stopping.wait(.1):
                    return
                with self.scale.lock:
                    if not token or self.cycle != token or self.result or self.saved_id:
                        break
                    if not self.scale.state()['stable']:
                        continue
                try:
                    infer(token)
                except HTTPException as exc:
                    with self.scale.lock:
                        if self.cycle == token and self.phase == 'photo' and not self.result:
                            self.failed(token, str(exc.detail))
                except Exception:
                    logger.exception('Triggered inference failed')
                break
            else:
                with self.scale.lock:
                    if self.cycle == token and self.phase == 'photo' and not self.result:
                        self.failed(token,'重量未稳定，请核对后重新拍摄')

    def verify(self, token=None):
        """The driver clears the cycle on removal, re-tare, timeout or changed load."""
        s = self.scale
        if not self.cycle or not s.locked or (token and self.cycle != token):
            raise HTTPException(409, '餐盘已移走、已更换或尚未锁重，请放稳后重新识别')
        if self.saved_id:
            raise HTTPException(409, '本盘已入账，请移走后再放下一盘')
        w = s.state()
        if not w['stable'] or w['locked_g'] is None or w['weight_g'] is None:
            raise HTTPException(409, '请等本盘重量稳定后重试')
        tol = float(s.config['stability_threshold_g'])
        if abs(w['locked_g'] - w['weight_g']) > tol:
            raise HTTPException(409, '读数与锁重不符，请移走餐盘后重试')
        if not 0 <= w['locked_g'] <= 100000:
            raise HTTPException(409, '锁定净重超出范围，请检查去皮')
        return self.cycle, w['locked_g']

    def begin(self, token, automatic):
        with self.scale.lock:
            ident, grams = self.verify(token)
            if automatic and self.result:
                raise HTTPException(409, '本盘已有结果')
            self.last_error = ''
            self.result = None
            self.emit('recognizing', grams)
            return ident, grams

    def complete(self, ident, result):
        with self.scale.lock:
            _, grams = self.verify(ident)
            result.update(cycle_id=ident, locked_g=grams)
            self.result = {k:result[k] for k in ('inference_id','category','confidence','image_path','locked_g')}
            self.emit('review', grams, result['category'])

    def failed(self, token, message):
        with self.scale.lock:
            if self.cycle == token and not self.saved_id:
                self.last_error = message
                self.emit('review' if self.result else 'failed')

    def save_link(self, db, result, record_id, grams, stamp):
        if not self.poe:
            return
        token = result.get('cycle_id')
        if not token or not self.result or self.result['inference_id'] != result['inference_id']:
            raise HTTPException(409, '该识别已失效，请核对当前餐盘')
        self.verify(token)
        db.execute("""INSERT INTO twin_events(site,ts,cycle,phase,grams,category,record_id,mock)
            VALUES(?,?,?,'saved',?,?,?,?)""",
            (site(),stamp,token,grams,result['category'],record_id,int(self.mock)))

    def mark_saved(self, token, uid):
        if self.poe and self.cycle == token:
            self.saved_id = uid
            self.phase = 'saved'
            self.revision += 1
            if self.result:
                self.result['image_path'] = '/images/'+self.result['inference_id']+'.jpg'

    def snapshot(self):
        s = self.scale
        with s.lock:
            w = s.state()
            error = s.link_error() if self.poe else ''
            if self.poe and not error and (s.error or s.stream_error):
                error = '相机取帧失败，请检查相机连接并重试'
            if self.poe and not error and s.last_frame and (time.monotonic()-s.last_frame < 6 or (s.photo is not None and self.cycle)):
                camera = '本盘已取帧' if s.photo is not None and self.cycle else '收到画面'
            else:
                camera = '等待取帧'
            phase = self.phase
            if not self.cycle and w['weight_g'] is None and phase not in ('tare','changed'):
                phase = 'offline'
            visible = self.cycle is not None and phase not in ('offline','changed')
            return dict(phase=phase, cycle=self.cycle, since=self.start_time, present=visible,
                        g=w['weight_g'], stable=w['stable'], locked=w.get('locked_g'),
                        cam=error or camera, cam_error=bool(error), message=self.last_error,
                        result=dict(self.result) if self.result else None, saved=self.saved_id,
                        rev=self.revision, mock=self.mock, logging=self.storage_ok,
                        triggered=w.get('camera_triggers',0), captured=w.get('camera_captures',0),
                        event_device=self.poe)

    def attach(self, app, root):
        def device(user):
            return bool(user and user['site']==1 and user['role']!='viewer')

        @app.get('/twin.js')
        def js():
            return FileResponse(root/'static/twin.js', media_type='text/javascript')

        @app.get('/twin.css')
        def css():
            return FileResponse(root/'static/twin.css', media_type='text/css')

        @app.get('/api/twin/live')
        def live():
            if not device(principal.get()):
                raise HTTPException(403,'当前账号无设备权限')
            return self.snapshot()

        @app.websocket('/api/twin/stream')
        async def stream(ws:WebSocket):
            origin = ws.headers.get('origin','')
            host = ws.headers.get('host','')
            if not host or origin not in ('http://'+host,'https://'+host):
                await ws.close(code=1008)
                return
            user = await asyncio.to_thread(app.state.station_member,ws)
            if not device(user):
                await ws.close(code=1008)
                return
            await ws.accept()
            previous = None
            count = 0
            try:
                while True:
                    if count and count % 20 == 0:
                        current = await asyncio.to_thread(app.state.station_member,ws)
                        if not device(current) or current['id']!=user['id']:
                            await ws.close(code=1008)
                            return
                    state = await asyncio.to_thread(self.snapshot)
                    if state!=previous or count%12==0:
                        await ws.send_json(state)
                        previous = state
                    count += 1
                    await asyncio.sleep(.25)
            except (WebSocketDisconnect, OSError, RuntimeError):
                return

        @app.get('/api/twin/summary')
        def summary():
            d = date.today().isoformat()
            with connect(self.db) as db:
                totals = dict(db.execute("""SELECT count(*) n,coalesce(sum(weight_g),0) g,
                  coalesce(sum(co2e_kg),0) co2, max(id) last FROM records
                  WHERE site=? AND ts>=? AND ts<? AND mock=0""",(site(),d,d+'Z')).fetchone())
                recent = [dict(x) for x in db.execute("""SELECT substr(ts,1,10) day,avg(weight_g) mean,count(*) n
                  FROM records WHERE site=? AND mock=0 GROUP BY 1 ORDER BY 1 DESC LIMIT 5""",(site(),))]
                last = db.execute("""SELECT ts,category,weight_g FROM records WHERE site=? AND ts>=?
                   AND ts<? AND mock=0 ORDER BY id DESC LIMIT 1""",(site(),d,d+'Z')).fetchone()
            return dict(day=d, recent=recent, latest=dict(last) if last else None, **totals)

        @app.get('/api/twin/timeline')
        def timeline(day:date, after:int=Query(0,ge=0)):
            d = day.isoformat()
            allowed = device(principal.get())
            with connect(self.db) as db:
                # Older records do not have a matching cycle. Keep these visible once.
                events = db.execute("""
                SELECT e.id,e.ts,e.cycle,e.phase,e.grams,e.category,e.record_id,r.image_path,r.co2e_kg AS co2
                  FROM twin_events e LEFT JOIN records r ON r.id=e.record_id AND r.site=e.site
                  WHERE e.site=? AND e.mock=0 AND e.ts>=? AND e.ts<? AND (? OR e.phase='saved')
                UNION ALL
                SELECT -r.id,r.ts,'record-'||r.id,'saved',r.weight_g,r.category,r.id,r.image_path,r.co2e_kg
                  FROM records r WHERE r.site=? AND r.mock=0 AND r.ts>=? AND r.ts<?
                  AND NOT EXISTS (SELECT 1 FROM twin_events e WHERE e.site=r.site AND e.record_id=r.id)
                ORDER BY 2,1 LIMIT 1001 OFFSET ?
                """,(site(),d,d+'Z',allowed,site(),d,d+'Z',after)).fetchall()
            return dict(items=[dict(row) for row in events[:1000]], more=len(events)>1000)

        def manager():
            if principal.get()['role'] not in ('admin','owner'):
                raise HTTPException(403,'仅管理员可确认或复盘计划')

        @app.get('/api/twin/plans')
        def plans():
            with connect(self.db) as db:
                result = []
                for row in db.execute("""SELECT id,created,plan,actual,reviewed FROM twin_plans
                    WHERE site=? ORDER BY id DESC LIMIT 150""",(site(),)):
                    item = dict(row)
                    item['plan'] = json.loads(item['plan'])
                    if item['actual']:
                        item['actual'] = json.loads(item['actual'])
                    result.append(item)
            return dict(items=result,day=date.today().isoformat())

        @app.post('/api/twin/plans')
        def save_plan(plan:Plan):
            manager()
            plan.dish = plan.dish.strip()
            if not plan.dish or plan.start>=plan.end or (plan.batches>1 and not plan.start<plan.last<plan.end):
                raise HTTPException(422,'请核对菜名和供餐起止、末批时间')
            if plan.batches == 1:
                plan.last = plan.start
            with connect(self.db) as db:
                r = db.execute("INSERT INTO twin_plans(site,created,author,plan) VALUES(?,?,?,?)",
                               (site(),now(),principal.get()['id'],plan.model_dump_json()))
                log(db, '确认供餐计划 #'+str(r.lastrowid))
                return dict(id=r.lastrowid)

        @app.post('/api/twin/plans/{uid}/review')
        def outcome(uid:int, actual:Actual):
            manager()
            if actual.sold>actual.made:
                raise HTTPException(422,'售出量不能超过出品量')
            with connect(self.db) as db:
                row = db.execute("SELECT plan FROM twin_plans WHERE id=? AND site=?",(uid,site())).fetchone()
                if not row:
                    raise HTTPException(404,'未找到本食堂计划')
                if json.loads(row['plan'])['day']>date.today().isoformat():
                    raise HTTPException(409,'计划日期未到，暂不能登记实绩')
                updated = db.execute("""UPDATE twin_plans SET actual=?, reviewed=?
                     WHERE site=? AND id=? AND actual IS NULL""",(actual.model_dump_json(),now(),site(),uid))
                if not updated.rowcount:
                    raise HTTPException(409,'该计划已复盘，请刷新查看')
                log(db,'登记供餐实绩 #'+str(uid))
            return dict(ok=True)
