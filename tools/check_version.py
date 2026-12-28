"""Offline release checks. Run in a checkout with Python 3.11+ and Node."""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def require(condition, message):
    if not condition:
        raise SystemExit(message)


version = read("VERSION").strip()
require(re.fullmatch(r"\d+\.\d+\.\d+(?:-rc\.\d+)?", version), "Invalid VERSION")
latest = next(line for line in read("CHANGELOG.md").splitlines() if line.startswith("## "))
require(latest.split()[1] == version, "First CHANGELOG entry must match VERSION")
paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
scripts = 0
for name in filter(None, paths):
    path = ROOT / name
    if path.suffix == ".py":
        compile(path.read_bytes(), name, "exec")
    if path.suffix not in {".html", ".js"}:
        continue
    source = read(name)
    if name in {"static/index.html", "static/public.html"}:
        require("const campusFiles=/*CAMPUS_FILES*/[]" in source,
                f"{name}: remove campus photos before publishing")
        require("/twin.js" in source and "/twin.css" in source, f"{name}: missing twin")
    blocks = [source] if name.endswith(".js") else re.findall(
        r"<script\b[^>]*>(.*?)</script\s*>", source, re.I | re.S
    )
    for block in blocks:
        if block.strip():
            subprocess.run(["node", "--check"], input=block.encode(), check=True)
            scripts += 1

groups, signs, _, _ = json.loads(read("design/canteen/geom.json"))
require(sum(map(len, groups.values())) == 7172 and len(signs) == 81,
        "Review the new layout and update the expected counts")
for style in "ABC":
    for view in ("hall", "map"):
        path = ROOT / "design/canteen/previews" / f"{style}-{view}.jpg"
        require(path.read_bytes().startswith(b"\xff\xd8"), f"Missing preview {path}")
print(f"v{version}: Python, {scripts} JS blocks, two pages and six previews checked")
