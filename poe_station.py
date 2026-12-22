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
                            data = bytes(buf[start:end+2])
                            del buf[:end+2]
                            with self.frames:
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
                return im.convert("RGB")

    def frame(self):
        with self.lock:
            if self.photo is not None and time.monotonic()-self.last < 60:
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
                token = self.generation
            try:
                im = self.fetch()
                with self.lock:
                    if token == self.generation:
                        self.photo = im
                        self.success += 1
                        self.error = ''
                        self.report(f'capture {im.width}x{im.height}')
                        print('PoE trigger OK',self.triggers,im.size,flush=True)
            except Exception as exc:
                with self.lock:
                    if token == self.generation:
                        self.error = str(exc)[:100]
                        self.report('failed '+self.error)
                        print('PoE trigger failed',self.error,flush=True)

    def reset_plate(self, reason):
        with self.lock:
            self.generation += 1
            self.photo = None
            self.trigger.clear()
            self.locked = False
            self.invalidate(reason)

    def parse(self, line):
        with self.lock:
            if line.startswith(('EVENT:', 'LOCK_WEIGHT=', 'TRIGGER_CAMERA')):
                self.report(line[:90])
            if line.startswith('LOCK_WEIGHT='):
                self.reset_plate('等待锁定')
                self.sample(float(line.split('=',1)[1]))
                self.locked = True
            elif line == 'TRIGGER_CAMERA':
                self.triggers += 1
                self.trigger.set()
            elif line.startswith('Weight:'):
                self.locked = False
                self.sample(float(line.partition(':')[2]))
            elif line.startswith(('EVENT:', 'ERROR', 'READ ERROR', 'Scale init', 'Unit Mini Scales connect error', 'No saved calibration', 'Calib flag')):
                self.reset_plate(line[:90])

    def state(self):
        with self.lock:
            s = super().state()
            if self.locked and self.values and time.monotonic()-self.last < 60:
                s.update(stable=True,weight_g=round(self.values[-1]-self.zero,2),message='')
            return dict(s, camera_triggers=self.triggers, camera_captures=self.success, camera_error=self.error)

    def run(self):
        self.worker.start()
        while not self.stop.is_set():
            try:
                with serial.Serial(self.config['port'], self.config['baud_rate'],timeout=.4,exclusive=True) as port:
                    while not self.stop.is_set():
                        line=port.readline(256).decode('ascii','replace').strip()
                        if line:
                            self.parse(line)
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
