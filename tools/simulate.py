"""Start a loopback-only mock station with its own database."""

import os
import sys
from pathlib import Path

import uvicorn
import yaml

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
data = root / "data" / "simulation"
data.mkdir(parents=True, exist_ok=True)
cfg = yaml.safe_load((root / "config.yaml").read_text(encoding="utf8"))
cfg["camera"] = dict(driver="mock", width=640, height=480)
cfg["weight"]["port"] = "MOCK"
path = data / "config.yaml"
path.write_text(yaml.safe_dump(cfg), encoding="utf8")
os.environ.update(FOOD_CONFIG=str(path), FOOD_DATA=str(data))

if __name__ == "__main__":
    from canteen_access import activate

    activate(data / "foodwaste.db")
    uvicorn.run("app:app", host="127.0.0.1", port=8010)
