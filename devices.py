import io
import math
import threading
import time
from collections import deque

import serial
from PIL import Image, ImageDraw


class Camera:
    def __init__(self, config):
        self.config = config
        self.device = None
        self.lock = threading.Lock()

    def frame(self):
        with self.lock:
            driver = self.config["driver"]
            size = (self.config.get("width", 640), self.config.get("height", 480))
            if driver == "mock":
                image = Image.new("RGB", size, "#334947")
                ImageDraw.Draw(image).text((24, 24), "MOCK CAMERA", fill="white")
                return image
            try:
                if driver == "picamera2":
                    if self.device is None:
                        from picamera2 import Picamera2
                        self.device = Picamera2(self.config["index"])
                        self.device.configure(self.device.create_still_configuration(
                            main={"size": size, "format": "RGB888"}, buffer_count=2))
                        self.device.start()
                        time.sleep(1)
                    return self.device.capture_image().convert("RGB")
                if driver == "uvc":
                    import cv2
                    if self.device is None:
                        self.device = cv2.VideoCapture(self.config["index"])
                        self.device.set(cv2.CAP_PROP_FRAME_WIDTH, size[0])
                        self.device.set(cv2.CAP_PROP_FRAME_HEIGHT, size[1])
                    ok, frame = self.device.read()
                    if ok:
                        return Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                raise RuntimeError("摄像头未能取帧")
            except Exception:
                self.close()
                raise

    def close(self):
        if self.device is not None:
            device, self.device = self.device, None
            if self.config["driver"] == "uvc":
                device.release()
            else:
                device.close()


def jpeg(image):
    output = io.BytesIO()
    image.save(output, format="JPEG", quality=85)
    return output.getvalue()


class Scale:
    def __init__(self, config):
        self.config = config
        self.values = deque(maxlen=config["stability_window"])
        self.zero = 0
        self.last = 0
        self.message = "等待重量数据"
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self.run, daemon=True)
        self.mock = config["port"] == "MOCK"

    def sample(self, value):
        if not math.isfinite(value):
            raise ValueError("非法重量")
        with self.lock:
            if time.monotonic() - self.last > 2:
                self.values.clear()
            self.values.append(value)
            self.last = time.monotonic()
            self.message = ""

    def invalidate(self, message):
        with self.lock:
            self.values.clear()
            self.message = message

    def run(self):
        while not self.stop.is_set():
            if self.mock:
                self.sample(125)
                self.stop.wait(0.5)
                continue
            try:
                with serial.Serial(self.config["port"], self.config["baud_rate"], timeout=1) as port:
                    while not self.stop.is_set():
                        line = port.readline().decode("ascii", errors="replace").strip()
                        if line.startswith("Weight:"):
                            self.sample(float(line.partition(":")[2]))
                        elif line:
                            self.invalidate(line[:90])
            except (OSError, ValueError, serial.SerialException) as exc:
                self.invalidate(str(exc))
                self.stop.wait(1)

    def state(self):
        with self.lock:
            live = bool(self.values) and time.monotonic() - self.last <= 2
            stable = live and len(self.values) == self.values.maxlen and (
                max(self.values) - min(self.values) <= self.config["stability_threshold_g"])
            return dict(weight_g=round(sum(self.values)/len(self.values)-self.zero, 2) if live else None,
                        stable=stable, mock=self.mock, message=self.message if live else self.message or "重量数据超时")

    def tare(self):
        with self.lock:
            if not self.state()["stable"]:
                raise ValueError("请等空盘重量稳定后再去皮")
            self.zero = sum(self.values) / len(self.values)
            self.values.clear()
            self.message = "已去皮，等待稳定"
            return self.state()
