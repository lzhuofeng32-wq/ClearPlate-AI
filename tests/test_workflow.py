"""Isolated fixture model and simulated devices. No writes to station records."""

import sys
import secrets
import sqlite3
from contextlib import closing
import time
from pathlib import Path
from unittest.mock import patch
import yaml
from fastapi.testclient import TestClient

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))


def test_station(tmp_path, monkeypatch, capsys):
    tmp = str(tmp_path)
    config = yaml.safe_load((root / "config.yaml").read_text(encoding="utf-8"))
    config["camera"] = dict(driver="mock", width=640, height=480)
    config["weight"]["port"] = "MOCK"
    config["model"]["path"] = str(Path(tmp) / "missing.pt")
    path = Path(tmp) / "config.yaml"
    path.write_text(yaml.safe_dump(config))
    monkeypatch.setenv("FOOD_CONFIG", str(path))
    monkeypatch.setenv("FOOD_DATA", tmp)
    sys.modules.pop("app", None)
    import app
    import canteen_access

    assert app.dbfile.parent == tmp_path
    with TestClient(app.app) as c:
        assert c.get("/").status_code == 200
        assert c.get("/api/health").status_code == 401
        assert c.post("/api/setup", json={}).status_code == 403
        c.headers["x-food-app"] = "1"
        canteen_access.activate(app.dbfile)
        code = capsys.readouterr().out.split()[-1]
        account = dict(name="owner01", password=secrets.token_urlsafe(20))
        assert c.post(
            "/api/setup", json=dict(**account, canteen="test01", code=code)
        ).is_success
        assert c.get("/api/health").json()["mock"]
        assert c.get("/api/camera.jpg").content.startswith(b"\xff\xd8")
        assert c.post("/api/infer").status_code == 503

        def fixture(frame):
            return [dict(category="米饭", confidence=0.99, xyxy=[0, 0, 20, 20])], frame

        with patch.object(app, "predict", fixture):
            result = c.post("/api/infer").json()
        body = dict(inference_id=result["inference_id"], note="=fixture")
        assert c.get(result["image_path"]).status_code == 200
        with patch.object(
            app.scale, "state", return_value=dict(stable=False, weight_g=125)
        ):
            assert c.post("/api/records", json=body).status_code == 409
        for _ in range(20):
            if c.get("/api/weight").json()["stable"]:
                break
            time.sleep(0.2)
        record = c.post("/api/records", json=dict(**body, weight_g=999)).json()
        assert record["weight_g"] == 125 and record["co2e_kg"] == 0.2025
        assert c.post("/api/records", json=body).status_code == 404
        row = c.get("/api/records").json()["items"][0]
        assert row["mock"] and c.get(row["image_path"]).status_code == 200
        assert row["inference_id"] == result["inference_id"]
        assert row["image_path"] == f"/images/{row['inference_id']}.jpg"
        with closing(sqlite3.connect(app.dbfile)) as db:
            assert db.execute(
                "SELECT count(*),sum(weight_g) FROM records"
            ).fetchone() == (1, 125)
        assert c.get("/api/summary/today").json()["count"] == 1
        assert "'=fixture" in c.get("/api/records/export").content.decode("utf-8-sig")
        assert c.post("/api/weight/tare").status_code == 200
        assert not c.get("/api/weight").json()["stable"]
        viewer = dict(name="viewer01", password=secrets.token_urlsafe(20))
        assert c.post("/api/team", json=dict(**viewer, role="viewer")).is_success
        assert c.post("/api/logout").is_success
        assert c.post("/api/login", json=viewer).is_success
        assert c.get("/api/records").json()["total"] == 1
        assert c.get("/api/records/export").status_code == 403
        assert c.post("/api/infer").status_code == 403
        assert c.post("/api/weight/tare").status_code == 403
