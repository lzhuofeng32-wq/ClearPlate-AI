"""Isolated fixture model and simulated devices. No writes to station records."""
import os
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch
import yaml
from fastapi.testclient import TestClient

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
with tempfile.TemporaryDirectory() as tmp:
    config = yaml.safe_load((root/"config.yaml").read_text())
    config["camera"]["driver"] = "mock"
    config["weight"]["port"] = "MOCK"
    config["model"]["path"] = str(Path(tmp)/"missing.pt")
    path = Path(tmp)/"config.yaml"
    path.write_text(yaml.safe_dump(config))
    os.environ.update(FOOD_CONFIG=str(path), FOOD_DATA=tmp)
    import app
    with TestClient(app.app) as c:
        assert c.get("/").status_code == 200
        assert c.get("/api/health").json()["mock"]
        assert c.get("/api/camera.jpg").content.startswith(b"\xff\xd8")
        assert c.post("/api/infer").status_code == 503
        def fixture(frame):
            return [dict(category="米饭",confidence=0.99,xyxy=[0,0,20,20])], frame
        with patch.object(app,"predict",fixture):
            result = c.post("/api/infer").json()
        body = dict(inference_id=result["inference_id"],note="=fixture")
        assert c.get(result["image_path"]).status_code == 200
        assert c.post("/api/records",json=body).status_code == 409
        for _ in range(20):
            if c.get("/api/weight").json()["stable"]: break
            time.sleep(.2)
        record = c.post("/api/records",json=body).json()
        assert record["weight_g"] == 125 and record["co2e_kg"] == .2025
        assert c.post("/api/records",json=body).status_code == 404
        row = c.get("/api/records").json()["items"][0]
        assert row["mock"] and c.get(row["image_path"]).status_code == 200
        assert c.get("/api/summary/today").json()["count"] == 1
        assert "'=fixture" in c.get("/api/records/export").content.decode("utf-8-sig")
        assert c.post("/api/weight/tare").status_code == 200
        assert not c.get("/api/weight").json()["stable"]
print("PASS: isolated workflow, device status, stability gate, duplicate handling, image, totals, CSV, tare")
