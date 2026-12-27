import math
from unittest.mock import patch

import pytest
import yaml
from PIL import Image
from pathlib import Path

from devices import Scale
from poe_station import PoeStation

CONFIG = yaml.safe_load(Path("config.yaml").read_text(encoding="utf8"))


def test_stability_and_tare():
    scale = Scale(CONFIG["weight"])
    with pytest.raises(ValueError):
        scale.tare()
    for value in (90, 100, 100, 100, 100):
        scale.sample(value)
    assert not scale.state()["stable"]
    scale.sample(100)
    assert scale.state()["stable"]
    assert not scale.tare()["stable"]
    for _ in range(5):
        scale.sample(127)
    assert scale.state()["weight_g"] == 27
    scale.last -= 3
    assert scale.state()["weight_g"] is None


@pytest.mark.parametrize("value", [math.inf, -math.inf, math.nan])
def test_invalid_weight(value):
    with pytest.raises(ValueError):
        Scale(CONFIG["weight"]).sample(value)


def test_lock_and_remove():
    station = PoeStation(CONFIG["weight"], CONFIG["camera"])
    with patch.object(station, "report"):
        station.parse("LOCK_WEIGHT=123.45")
        station.parse("TRIGGER_CAMERA")
        assert station.trigger.is_set() and station.state()["stable"]
        assert station.state()["weight_g"] == 123.45
        station.photo = Image.new("RGB", (8, 8))
        station.parse("EVENT: RETURN IDLE (plate removed)")
        assert station.photo is None and station.state()["weight_g"] is None


def test_onnx_cpu():
    from onnx_detector import OnnxDetector

    settings = CONFIG["model"]
    model = OnnxDetector(Path(settings["path"]), settings)
    boxes, marked = model.predict(Image.new("RGB", (416, 416)), None, None)
    assert isinstance(boxes, list) and marked.size == (416, 416)
