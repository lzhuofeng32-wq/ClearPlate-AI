"""Build a station archive from an explicit allowlist at HEAD."""

import hashlib
import subprocess
import zipfile
from pathlib import Path

import yaml


def read(name):
    return subprocess.check_output(["git", "show", "HEAD:" + name])


version = read("VERSION").decode().strip()
sha = subprocess.check_output(["git", "rev-parse", "HEAD"]).decode().strip()
dest = Path("dist")
dest.mkdir(exist_ok=True)
bundle = dest / f"ClearPlate-AI-{version}-{sha[:8]}.zip"
files = """app.py backup.py devices.py canteen_access.py labels.py outline.py
onnx_detector.py poe_station.py serial_camera.py xiaosui.py leftover.onnx
models/tray-banana.onnx static/annotate.html static/index.html static/public.html
owner-public.pem foodwaste.service requirements.txt VERSION CHANGELOG.md README.md CONTRIBUTING.md""".split()
files += (
    subprocess.check_output(["git", "ls-tree", "-r", "--name-only", "HEAD", "docs"])
    .decode()
    .splitlines()
)
cfg = yaml.safe_load(read("config.yaml"))
cfg["weight"]["port"] = "MOCK"
cfg["camera"] = {"driver": "mock", "width": 640, "height": 480}
cfg["server"]["host"] = "127.0.0.1"
assert cfg["model"]["path"] in files
with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as z:
    for name in files:
        z.writestr(name, read(name))
    z.writestr("config.yaml", yaml.safe_dump(cfg, allow_unicode=True))
    z.writestr("COMMIT", sha + "\n")
with zipfile.ZipFile(bundle) as z:
    assert z.testzip() is None
    assert z.read("COMMIT").decode().strip() == sha
digest = hashlib.sha256(bundle.read_bytes()).hexdigest()
bundle.with_suffix(".sha256").write_text(f"{digest}  {bundle.name}\n", encoding="utf8")
print(bundle, digest)
