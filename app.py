import time, socket, math, statistics
from collections import deque
from contextlib import contextmanager
import xiaosui
times = deque(maxlen=50)
state_lock=threading.Lock() if False else None
priority_path = Path('/run/user') if False else None
from fastapi import UploadFile, File
from PIL import ImageOps
import csv
import io
import json
import os
import sqlite3
import threading
import uuid
from collections import OrderedDict
from contextlib import closing, asynccontextmanager
from datetime import datetime
from pathlib import Path

import yaml
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, Response
from canteen_access import attach_auth, init, site, principal
from pydantic import BaseModel, Field
from PIL import Image

from devices import Camera, Scale, jpeg

ROOT = Path(__file__).resolve().parent
cfg = yaml.safe_load(Path(os.getenv("FOOD_CONFIG", ROOT/"config.yaml")).read_text())
data = Path(os.getenv("FOOD_DATA", ROOT/"data"))
images = data/"images"
images.mkdir(parents=True, exist_ok=True)
if cfg["camera"]["driver"] == "poe_eth":
    from poe_station import PoeStation
    camera = scale = PoeStation(cfg["weight"], cfg["camera"])
elif cfg["camera"]["driver"] == "cores3_uart":
    from serial_camera import SerialCamera
    camera = scale = SerialCamera(cfg["weight"])
else:
    camera = Camera(cfg["camera"])
    scale = Scale(cfg["weight"])
pending = OrderedDict()
gate = threading.RLock()
state_lock=threading.Lock()
priority_path=Path('/run/user') / str(os.getuid()) / 'xiaosui-vision.sock'
@contextmanager
def visual_slot():
    with socket.socket(socket.AF_UNIX) as conn:
        conn.settimeout(.03)
        try:
            conn.connect(str(priority_path))
            conn.sendall(b'V')
            active=conn.recv(1)==b'Y'
        except OSError:
            active=False
        yield active

def stats():
    with state_lock:
        events=[{k:v for k,v in e.items() if k!='site'} for e in times if e['site']==site()]
    values=sorted(e['ms'] for e in events)
    try:
        temp=round(float(Path('/sys/class/thermal/thermal_zone0/temp').read_text())/1000,1)
    except (OSError,ValueError):
        temp=None
    return dict(name=weights.name,size=cfg['model']['image_size'],confidence=cfg['model']['confidence'],
                iou=cfg['model'].get('nms_iou',.7),samples=len(values),temperature=temp,
                last=events[-1] if values else None,chat=xiaosui.running.is_set(),priority=priority_path.exists(),
                median=round(statistics.median(values),1) if values else None,
                p95=values[math.ceil(.95*len(values))-1] if values else None)

model = None
weights = ROOT/cfg["model"]["path"]
dbfile = data/"foodwaste.db"
from twin import StationTwin
twin = StationTwin(dbfile, scale, cfg['camera']['driver'])


@asynccontextmanager
async def lifespan(app):
    with closing(sqlite3.connect(dbfile)) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS records (
            id INTEGER PRIMARY KEY, inference_id TEXT UNIQUE, ts TEXT, category TEXT,
            confidence REAL, weight_g REAL, carbon_factor REAL, co2e_kg REAL,
            image_path TEXT, detections_json TEXT, note TEXT, mock INTEGER)""")
        db.commit()
    init(dbfile)
    init_labels(dbfile)
    twin.start(triggered_infer)
    scale.thread.start()
    if weights.suffix=='.onnx' and weights.is_file() and not scale.mock:
        try:
            predict(Image.new('RGB',(416,416)))
        except HTTPException:
            pass
    try:
        yield
    finally:
        scale.stop.set()
        scale.thread.join(3)
        twin.stop()
        camera.close()


app = FastAPI(title="食尽其用", lifespan=lifespan)
from xiaosui import attach
attach(app)
from local_asr import attach_asr
attach_asr(app)
attach_auth(app,dbfile)
twin.attach(app,ROOT)
from labels import attach_labels,init_labels
attach_labels(app,dbfile,lambda:ROOT,gate,lambda:visual_slot())

@app.get('/images/{key}.jpg')
def record_image(key:str):
    if not rows("SELECT 1 FROM records WHERE site=? AND image_path=?", (site(),f'/images/{key}.jpg')):
        raise HTTPException(404,'图片不存在')
    return FileResponse(images/f'{key}.jpg',media_type='image/jpeg')


@app.get("/")
def home():
    u=principal.get()
    private=u and u['site']==1 and u['role']!='viewer'
    return FileResponse(ROOT/('static/index.html' if private else 'static/public.html'))


@app.get("/api/health")
def health():
    u=principal.get()
    if site()!=1 or u['role']=='viewer':
        return dict(vision=stats(),camera="unassigned",weight=dict(stable=False,weight_g=None,message="本站未绑定采集设备"),model_note=cfg["model"].get("note",""),model_present=weights.is_file(),model_loaded=model is not None,mock=False,carbon=cfg["carbon"])
    return dict(vision=stats(), twin=twin.snapshot(), camera=cfg["camera"]["driver"], weight=scale.state(),
                model_note=cfg["model"].get("note",""), model_present=weights.is_file(), model_loaded=model is not None,
                mock=scale.mock or cfg["camera"]["driver"] == "mock", carbon=cfg["carbon"])


def capture():
    try:
        return camera.frame()
    except Exception as exc:
        raise HTTPException(503, f"摄像头读取失败：{exc}") from exc


@app.get("/api/camera.jpg")
def preview():
    return Response(jpeg(capture()), media_type="image/jpeg", headers={"Cache-Control":"no-store"})


@app.get("/api/weight")
def weight():
    return scale.state()


@app.post("/api/weight/tare")
def tare():
    try:
        with gate:
            return scale.tare()
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc


def predict(frame,conf=None,iou=None):
    global model
    if not weights.is_file():
        raise HTTPException(503, "缺少餐盘检测模型，请检查 config.yaml 中的权重路径")
    try:
        if weights.suffix == ".onnx":
            from onnx_detector import OnnxDetector
            if model is None:
                model = OnnxDetector(weights, cfg["model"])
            return model.predict(frame,conf,iou)
        if model is None:
            from ultralytics import YOLO
            candidate = YOLO(str(weights), task="detect")
            if set(candidate.names.values()) != set(cfg["model"]["class_names"]):
                raise ValueError("模型类别与 config.yaml 不一致")
            model = candidate
        result = model.predict(frame, imgsz=cfg["model"]["image_size"], device="cpu",
                               conf=cfg["model"]["confidence"], verbose=False)[0]
        boxes = [dict(category=cfg["model"]["class_names"][result.names[int(b.cls.item())]],
                      confidence=float(b.conf.item()), xyxy=b.xyxy[0].tolist()) for b in result.boxes]
        return boxes, Image.fromarray(result.plot()[:, :, ::-1])
    except Exception as exc:
        raise HTTPException(503, f"模型推理失败：{exc}") from exc


outline_cache=OrderedDict()
def identify(frame, source, conf=None, iou=None, contour=False):
    with gate:
        start = time.monotonic()
        with visual_slot() as guarded:
            detections, marked = predict(frame) if conf is None and iou is None else predict(frame,conf,iou)
        elapsed = round((time.monotonic() - start) * 1000, 1)
        conf=cfg['model']['confidence'] if conf is None else conf
        iou=cfg['model'].get('nms_iou',.7) if iou is None else iou
        with state_lock:
            times.append(dict(site=site(),ms=elapsed,source=source,targets=len(detections),priority=guarded,confidence=conf,iou=iou))
        main = max(detections, key=lambda d: d["confidence"], default={"category":"未检出","confidence":0})
        key = uuid.uuid4().hex
        result = dict(inference_id=key, category=main["category"], confidence=main["confidence"],
                      detections=detections, image_path=f"/api/pending/{key}.jpg", source=source,
                      inference_ms=elapsed,params=dict(confidence=conf,iou=iou), width=frame.width, height=frame.height)
        if contour:
            try:
                from outline import render
                with visual_slot():
                    rendered,metrics=render(frame)
                outline_cache[key]=jpeg(rendered)
                if len(outline_cache)>8: outline_cache.popitem(last=False)
                result['outline']=dict(**metrics,url=result["image_path"]+"?outline=1")
            except Exception as exc:
                print('Segmentation unavailable:',type(exc).__name__,flush=True)
        pending[key] = (result, jpeg(marked), None if source=="camera" and twin.poe else principal.get()["id"])
        if len(pending) > 100:
            pending.popitem(last=False)
        return result


def may_read(key):
    if key not in pending:
        return False
    result, _, owner = pending[key]
    user = principal.get()
    if owner is not None:
        return owner == user["id"]
    return bool(site()==1 and user["role"]!="viewer" and twin.cycle
                and result.get("cycle_id")==twin.cycle and not twin.saved_id)


def capture_plate(token=None, contour=False, retake=False):
    with gate:
        ident, _ = twin.begin(token, bool(token))
        try:
            if retake:
                try:
                    frame = scale.fetch()
                except Exception as exc:
                    raise HTTPException(503,'拍照失败，请检查相机网线和供电') from exc
                with scale.lock:
                    twin.verify(ident)
                    scale.photo=frame.copy()
            else:
                frame = capture()
            with scale.lock:
                twin.verify(ident)
            result = identify(frame, "camera",contour=contour)
            try:
                twin.complete(ident, result)
            except Exception:
                pending.pop(result['inference_id'],None)
                raise
            return result
        except Exception as exc:
            twin.failed(ident, exc.detail if isinstance(exc,HTTPException) and exc.status_code==409 else '采集失败，请检查相机和模型后重试')
            raise


def triggered_infer(token):
    # Hardware is assigned to the first canteen. No synthetic user or database write.
    ctx = principal.set({"site":1})
    try:
        capture_plate(token)
    finally:
        principal.reset(ctx)


@app.post("/api/infer")
def infer(contour:bool=False, retake:bool=False):
    if twin.poe:
        return capture_plate(contour=contour, retake=retake)
    return identify(capture(), "camera",contour=contour)


@app.post("/api/infer/upload")
def infer_upload(image: UploadFile = File(...),conf: float|None=Query(None,ge=.1,le=.95),iou: float|None=Query(None,ge=.2,le=.9),contour:bool=False):
    raw = image.file.read(8 * 1024 * 1024 + 1)
    if len(raw) > 8 * 1024 * 1024:
        raise HTTPException(413, "图片超过 8 MB")
    try:
        with Image.open(io.BytesIO(raw)) as original:
            if original.format not in ("JPEG", "PNG", "WEBP"):
                raise HTTPException(415, "请选择 JPEG、PNG 或 WebP 图片")
            if original.width * original.height > 16000000:
                raise HTTPException(413, "图片超过 1600 万像素")
            original.thumbnail((2048, 2048))
            frame = ImageOps.exif_transpose(original).convert("RGB")
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(415, "图片无法解码") from exc
    return identify(frame, "upload",conf,iou,contour)


@app.get("/api/pending/{key}.jpg")
def annotation(key: str,outline:bool=False):
    with gate:
        if not may_read(key):
            raise HTTPException(404, "识别结果已失效")
        if outline and key not in outline_cache:
            raise HTTPException(404,"轮廓已过期，请重新识别")
        return Response(outline_cache[key] if outline else pending[key][1], media_type="image/jpeg")


class RecordInput(BaseModel):
    inference_id: str = Field(min_length=8, max_length=64)
    note: str = Field(default="", max_length=200)
    weight_g: float | None = Field(default=None, ge=0, le=100000)


@app.post("/api/records")
def save(item: RecordInput):
    with gate:
        key = item.inference_id
        if not may_read(key):
            raise HTTPException(404, "识别结果已保存或失效")
        if pending[key][0].get("source") == "upload":
            raise HTTPException(409, "上传图片仅用于识别，现场称重记录请使用摄像头")
        result, encoded, _ = pending[key]
        state = scale.state()
        grams = result.get('locked_g') if twin.poe else state["weight_g"]
        if not state["stable"] or grams is None or not 0 <= grams <= 100000:
            raise HTTPException(409, "请等有效重量稳定后再保存")
        factor = cfg["carbon"]["factor_kg_co2e_per_kg"]
        carbon = round(grams/1000*factor, 6)
        stamp = datetime.now().astimezone().isoformat(timespec="milliseconds")
        path = images/f"{key}.jpg"
        with closing(sqlite3.connect(dbfile)) as db:
            try:
                path.write_bytes(encoded)
                cursor = db.execute("""INSERT INTO records(inference_id,ts,category,confidence,
                    weight_g,carbon_factor,co2e_kg,image_path,detections_json,note,mock,site)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""", (key,stamp,
                    result["category"],result["confidence"],grams,factor,carbon,f"/images/{path.name}",
                    json.dumps(result["detections"],ensure_ascii=False),item.note,twin.mock,site()))
                with scale.lock:
                    twin.save_link(db, result, cursor.lastrowid, grams, stamp)
                    db.commit()
                    twin.mark_saved(result.get('cycle_id'), cursor.lastrowid)
            except Exception:
                path.unlink(missing_ok=True)
                raise
        del pending[key]
        return dict(id=cursor.lastrowid, weight_g=grams, co2e_kg=carbon)


def rows(sql, args=()):
    with closing(sqlite3.connect(dbfile)) as db:
        db.row_factory = sqlite3.Row
        return [dict(record) for record in db.execute(sql,args)]


@app.get("/api/records")
def records(limit:int=Query(20,ge=1,le=200), offset:int=Query(0,ge=0)):
    return dict(items=rows("SELECT * FROM records WHERE site=? ORDER BY id DESC LIMIT ? OFFSET ?",(site(),limit,offset)),
                total=rows("SELECT count(*) AS n FROM records WHERE site=?",(site(),))[0]["n"])


@app.get("/api/summary/today")
def summary():
    day = datetime.now().date().isoformat()
    by = rows("""SELECT category, count(*) AS count,sum(weight_g) AS weight_g,
            sum(co2e_kg) AS co2e_kg FROM records WHERE site=? AND substr(ts,1,10)=? GROUP BY category""",(site(),day))
    return dict(count=sum(r["count"] for r in by), weight_g=sum(r["weight_g"] for r in by),
                co2e_kg=sum(r["co2e_kg"] for r in by), categories=by)


@app.get("/api/records/export")
def export():
    cols = "id ts category confidence weight_g carbon_factor co2e_kg image_path detections_json note mock".split()
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(cols)
    for r in rows("SELECT * FROM records WHERE site=? ORDER BY id",(site(),)):
        fields = [r[c] for c in cols]
        writer.writerow(["'"+v if isinstance(v,str) and v.lstrip().startswith(("=","+","-","@")) else v for v in fields])
    return Response(out.getvalue().encode("utf-8-sig"), media_type="text/csv",
                    headers={"Content-Disposition":"attachment; filename=records.csv"})


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, **cfg["server"])
