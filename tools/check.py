"""Check tracked sources only, including embedded JavaScript."""

import re
import subprocess
import sys
from pathlib import Path

import yaml

files = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")
for name in filter(None, files):
    path = Path(name)
    if path.suffix == ".py":
        compile(path.read_bytes(), name, "exec")
    if path.suffix in {".yaml", ".yml"}:
        list(yaml.safe_load_all(path.read_text(encoding="utf8")))
    if path.suffix in {".js", ".html"}:
        source = path.read_text(encoding="utf8")
        scripts = (
            [source]
            if path.suffix == ".js"
            else re.findall(r"<script\b[^>]*>(.*?)</script\s*>", source, re.I | re.S)
        )
        for i, script in enumerate(scripts):
            print(name, i, flush=True)
            subprocess.run(["node", "--check"], input=script.encode(), check=True)
print("Python, YAML and JS passed", sys.version.split()[0])
