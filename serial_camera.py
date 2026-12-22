"""CoreS3 USB CDC: SNAP <id> -> JPEG <id> <length> <crc32hex> LF + bytes."""
import io
import secrets
import threading
import time
import zlib
from queue import Queue, Empty
import serial
from PIL import Image
from devices import Scale


class SerialCamera(Scale):
    def __init__(self, config):
        self.shots = Queue(1)
        self.camera_lock = threading.Lock()
        self.triggers = 0
        self.locked = False
        super().__init__(config)

    def close(self):
        self.stop.set()

    def frame(self):
        with self.camera_lock:
            reply = Queue(1)
            self.shots.put_nowait((time.monotonic()+2.6, reply))
            try:
                value = reply.get(timeout=2.9)
            except Empty:
                raise RuntimeError("ESP32 串口未就绪")
            if isinstance(value, Exception):
                raise value
            return value

    def parse(self, line):
        if line.startswith("Weight:"):
            self.locked = False
            self.sample(float(line.split(":", 1)[1]))
        elif line.startswith("LOCK_WEIGHT="):
            self.invalidate("等待拍照触发")
            self.sample(float(line.split("=", 1)[1]))
            self.locked = True
        elif line == "TRIGGER_CAMERA":
            self.triggers += 1
        elif line.startswith(("EVENT:", "ERROR", "READ ERROR", "Scale init", "Unit Mini Scales connect error")):
            self.locked = False
            self.invalidate(line[:90])

    def state(self):
        with self.lock:
            s = super().state()
            if self.locked and s['weight_g'] is not None:
                s['stable'] = True
            return dict(s, camera_triggers=self.triggers)

    def receive(self, port, parts, deadline):
        _, key, length, checksum = parts
        size = int(length)
        if not 4 <= size <= 1024*1024:
            raise ValueError("图片长度异常")
        data = bytearray()
        while len(data) < size and time.monotonic() < deadline and not self.stop.is_set():
            data.extend(port.read(min(size-len(data), 16384)))
        if len(data) != size or zlib.crc32(data) != int(checksum, 16):
            raise ValueError("图片不完整或 CRC 错误")
        with Image.open(io.BytesIO(data), formats=['JPEG']) as image:
            if image.width * image.height > 8000000:
                raise ValueError("分辨率过高")
            return image.convert("RGB")

    def run(self):
        while not self.stop.is_set():
            reply = None
            try:
                with serial.Serial(self.config['port'], self.config['baud_rate'],
                                   timeout=.08, write_timeout=.4, exclusive=True) as port:
                    buf = b''
                    while not self.stop.is_set():
                        if reply is None and not self.shots.empty():
                            deadline, reply = self.shots.get_nowait()
                            key = f"{secrets.randbelow(100000000):08d}"
                            if time.monotonic() < deadline:
                                port.write(f"SNAP {key}\n".encode())
                        if reply is not None and time.monotonic() >= deadline:
                            reply.put(RuntimeError("ESP32 未返回 JPEG，请检查摄像头固件"))
                            reply = None
                        buf += port.read_until(b'\n', 256)
                        if len(buf) > 256:
                            raise ValueError("串口行过长")
                        if not buf.endswith(b'\n'):
                            continue
                        line, buf = buf.decode('ascii', 'replace').strip(), b''
                        if reply is not None and line == f"CAM_ERROR {key}":
                            reply.put(RuntimeError("CoreS3 未取得摄像头图片"))
                            reply = None
                        elif line.startswith("JPEG "):
                            parts = line.split()
                            image = self.receive(port, parts, time.monotonic()+2.5 if reply is None else deadline)
                            if reply is not None and parts[1] == key:
                                reply.put(image)
                                reply = None
                        else:
                            with self.lock:
                                self.parse(line)
            except (OSError, ValueError, serial.SerialException, Image.DecompressionBombError) as exc:
                self.invalidate(str(exc))
                if reply is not None:
                    reply.put(exc)
                self.stop.wait(.3)
