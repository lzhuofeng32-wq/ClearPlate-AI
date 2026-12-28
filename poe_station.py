"""CoreS3 sends plate events via USB. Camera returns JPEG over direct Ethernet."""
import http.client
import os
from pathlib import Path
import io
import threading
import time
from urllib.parse import urlsplit
from PIL import Image
import serial
from devices import Scale


class PoeStation(Scale):
    def __init__(self, config, camera):
        super().__init__(config)
        self.url = urlsplit(camera['url'])
        self.source = camera.get('source','192.168.77.1')
        self.capture_lock = threading.Lock()
        self.frames = threading.Condition()
        self.latest = None
        self.stream = None
        self.wanted_until = 0
        self.sequence = 0
        self.stream_error = ""
        self.trigger = threading.Event()
        self.worker = threading.Thread(target=self.capture_events, daemon=True)
        self.generation = self.triggers = self.success = 0
        self.locked = False
        self.photo = None
        self.error = ''
        self.locked_g = None
        self.weight_seq = self.plate_seq = None
        self.last_frame = 0.
        self.on_twin = None
        self.changed = False

    def notify(self, event):
        if self.on_twin is not None:
            self.on_twin(event)

    def link_error(self):
        if self.source != '192.168.77.1' and self.config['port'] != 'camera_uart':
            return ''
        try:
            if Path('/sys/class/net/eth0/carrier').read_text().strip() != '1':
                return '摄像头网口未连接，请检查网线和摄像头供电'
        except OSError:
            return '无法读取摄像头网口状态'
        import socket
        with socket.socket() as check:
            try:
                check.bind((self.source,0))
            except OSError:
                return '摄像头网口正在等待分配地址'
        return ''

    def read_camera_weight(self, header):
        # Optional per-frame metadata from camera firmware. Never substitute zero.
        if self.config['port'] != 'camera_uart':
            return
        fields = {}
        for line in header[-1024:].splitlines():
            k,_,v=line.partition(b':')
            fields[k.strip().lower()]=v.strip()
        if b'x-weight-g' not in fields:return
        try:
            seq=fields.get(b'x-weight-seq')
            with self.lock:
                if seq and seq==self.weight_seq and time.monotonic()-self.last<2:return
                self.weight_seq=seq
                self.sample(float(fields[b'x-weight-g']))
                if b'x-plate' in fields:
                    key,flag,g=fields[b'x-plate'].split(b',')
                    if flag==b'1' and key!=self.plate_seq:
                        self.plate_seq=key
                        self.parse('LOCK_WEIGHT='+g.decode('ascii'))
                        self.parse('TRIGGER_CAMERA')
                    elif flag==b'0' and self.locked:
                        self.reset_plate('餐盘已移除','removed')
                        self.plate_seq=None
        except (ValueError,OverflowError):
            self.reset_plate('称重帧无效')

    def read_stream(self):
        while not self.stop.is_set():
            with self.frames:
                if time.monotonic() >= self.wanted_until:
                    self.stream = None
                    self.latest = None
                    return
            conn = http.client.HTTPConnection(self.url.hostname, self.url.port, timeout=1.5,
                                              source_address=(self.source, 0))
            try:
                conn.request("GET", self.url.path or "/")
                with conn.getresponse() as res:
                    if res.status != 200:
                        raise RuntimeError(f"摄像头 HTTP {res.status}")
                    buf = bytearray()
                    while not self.stop.is_set() and time.monotonic() < self.wanted_until:
                        chunk = res.read1(32768)
                        if not chunk:
                            break
                        buf.extend(chunk)
                        if len(buf)>4*1024*1024:
                            raise ValueError("视频帧过大")
                        while True:
                            start = buf.find(b"\xff\xd8")
                            if start<0:
                                break
                            end = buf.find(b"\xff\xd9",start+2)
                            if end<0:
                                break
                            self.read_camera_weight(buf[max(0,start-1024):start])
                            data = bytes(buf[start:end+2])
                            del buf[:end+2]
                            with self.frames:
                                self.last_frame = time.monotonic()
                                self.latest = data
                                self.sequence += 1
                                self.stream_error = ""
                                self.frames.notify_all()
            except Exception as exc:
                with self.frames:
                    self.stream_error = str(exc)[:100]
            finally:
                conn.close()
            self.stop.wait(.2)

    def fetch(self):
        problem = self.link_error()
        if problem:
            raise RuntimeError(problem)
        with self.capture_lock:
            with self.frames:
                self.wanted_until = time.monotonic()+5
                before = self.sequence
                if self.stream is None:
                    self.stream = threading.Thread(target=self.read_stream, daemon=True)
                    self.stream.start()
                if not self.frames.wait_for(lambda: self.sequence>before,timeout=2.6):
                    raise RuntimeError(self.stream_error or "未收到新视频帧")
                data = self.latest
            with Image.open(io.BytesIO(data),formats=["JPEG"]) as im:
                if im.width*im.height>8000000:
                    raise ValueError("图片过大")
                self.error = ''
                return im.convert("RGB")

    def frame(self):
        with self.lock:
            if self.photo is not None and self.locked and time.monotonic()-self.last < 2:
                return self.photo.copy()
        return self.fetch()

    def report(self, event):
        try:
            path = Path('/run/user')/str(os.getuid())/'foodwaste-camera.status'
            with path.open('a' if not path.exists() or path.stat().st_size<8192 else 'w') as file:
                print(time.strftime('%F %T'),event,self.triggers,self.success,file=file)
        except OSError:
            pass

    def capture_events(self):
        while not self.stop.is_set():
            if not self.trigger.wait(.3):
                continue
            with self.lock:
                self.trigger.clear()
                if not self.locked:
                    continue
                token = self.generation
            try:
                im = self.fetch()
                with self.lock:
                    if token == self.generation and self.locked:
                        self.photo = im
                        self.success += 1
                        self.notify('photo')
                        self.error = ''
                        self.report(f'capture {im.width}x{im.height}')
                        print('PoE trigger OK',self.triggers,im.size,flush=True)
            except Exception as exc:
                with self.lock:
                    if token == self.generation:
                        self.error = str(exc)[:100]
                        self.notify('camera_error')
                        self.report('failed '+self.error)
                        print('PoE trigger failed',self.error,flush=True)

    def tare(self):
        with self.lock:
            result = super().tare()
            self.reset_plate('已去皮，移走空盘后放入新盘', 'tare')
            return result

    def reset_plate(self, reason, event='offline'):
        with self.lock:
            self.generation += 1
            self.photo = None
            self.trigger.clear()
            self.locked = False
            self.locked_g=None
            self.invalidate(reason)
            if event:
                self.notify(event)

    def parse(self, line):
        with self.lock:
            if line.startswith(('EVENT:', 'LOCK_WEIGHT=', 'TRIGGER_CAMERA')):
                self.report(line[:90])
            if line.startswith('LOCK_WEIGHT='):
                if self.locked:
                    self.notify('removed')
                self.reset_plate('等待锁定',None)
                self.changed = False
                self.sample(float(line.split('=',1)[1]))
                self.locked = True
                self.locked_g=self.values[-1]
                self.notify('locked')
            elif line == 'TRIGGER_CAMERA':
                self.triggers += 1
                self.trigger.set()
            elif line.startswith('Weight:'):
                g = float(line.partition(':')[2])
                if self.values and time.monotonic()-self.last>2:
                    self.reset_plate('称重串口超时')
                self.sample(g)
                if self.locked and abs(g-self.locked_g)>self.config['stability_threshold_g']:
                    self.changed=True
                    self.reset_plate('重量已改变，请移走后重新放盘','changed')
                elif not self.locked:
                    self.notify('online')
            elif line.startswith('EVENT: PLATE DETECTED'):
                self.changed=False
                self.reset_plate('检测到餐盘，等待锁重','detected')
            elif line.startswith('EVENT: RETURN IDLE'):
                self.changed=False
                self.reset_plate('餐盘已移除','removed')
            elif line.startswith(('EVENT:', 'ERROR', 'READ ERROR', 'Scale init', 'Unit Mini Scales connect error', 'No saved calibration', 'Calib flag')):
                self.reset_plate(line[:90])

    def state(self):
        with self.lock:
            s = super().state()
            live=s['weight_g'] is not None
            if live:
                s['weight_g']=round(self.values[-1]-self.zero,2)
            s['locked_g']=round(self.locked_g-self.zero,2) if live and self.locked else None
            if self.locked and live and len(self.values)==1:
                s['stable']=True
            if self.changed:
                s['message']='重量已改变，请移走后重新放盘'
            return dict(s, camera_triggers=self.triggers, camera_captures=self.success, camera_error=self.error)

    def run(self):
        self.worker.start()
        if self.config['port']=='camera_uart':
            # Keep reading weight metadata when no browser is showing video.
            while not self.stop.is_set():
                msg=self.link_error()
                if not msg:
                    with self.frames:
                        self.wanted_until=time.monotonic()+5
                        if self.stream is None:
                            self.stream=threading.Thread(target=self.read_stream,daemon=True)
                            self.stream.start()
                with self.lock:
                    if msg:
                        self.invalidate(msg)
                    elif not self.values or time.monotonic()-self.last>2:
                        self.plate_seq=None
                        self.reset_plate('等待摄像头转发称重数据')
                self.stop.wait(.5)
            return
        while not self.stop.is_set():
            try:
                with serial.Serial(self.config['port'], self.config['baud_rate'],timeout=.4,exclusive=True) as port:
                    while not self.stop.is_set():
                        line=port.readline(256).decode('ascii','replace').strip()
                        if line:
                            self.parse(line)
                        elif time.monotonic()-self.last>2 and self.values:
                            self.reset_plate('称重串口超时')
            except (OSError,ValueError,serial.SerialException) as exc:
                self.reset_plate(str(exc))
                self.stop.wait(1)

    def close(self):
        self.stop.set()
        stream=self.stream
        if stream is not None:
            stream.join(2)
        if self.worker.is_alive():
            self.worker.join(3)
