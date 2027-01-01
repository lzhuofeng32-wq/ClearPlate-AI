"""Assemble an offline HTML page from the tracked assets. Python 3.10+."""
from base64 import b64encode
from pathlib import Path
import argparse
import gzip
import json
import re

from app.icons import icon, sprite
from vendor.onnx.runtime import runtime_html

ROOT = Path(__file__).resolve().parent
PAGE = ROOT / "dist" / "index.html"


def text(name):
    return (ROOT / name).read_text(encoding="utf-8")


def encode(name):
    return b64encode((ROOT / name).read_bytes()).decode("ascii")


def compressed(data, level=2):
    return b64encode(gzip.compress(data, compresslevel=level, mtime=0)).decode("ascii")


def jpg(name):
    return "data:image/jpeg;base64," + encode(name)


def tour():
    """Package the independent indoor viewer as a lazily opened HTML document."""
    scene = json.loads(text("tour/scene.json"))
    for group in ("pano", "extra", "thumbs"):
        scene[group] = {k: jpg("tour/" + v) for k, v in scene[group].items()}
    scene["photos"] = [jpg("tour/" + v) for v in scene["photos"]]
    libraries = {
        k: "data:text/javascript;base64," + encode(f"vendor/three/{k}.js")
        for k in ("three", "orbit", "room")
    }
    slots = {
        "COVER": encode("tour/cover.jpg"),
        "filmSrc": encode("tour/intro.mp4"),
        "mesh64": encode("tour/hall.gz"),
        "cast64": encode("tour/people.gz"),
        "SCENE": json.dumps(scene, ensure_ascii=False).replace("<", r"\u003c"),
        "IMPORTS": json.dumps({"imports": libraries}),
        "intro": text("tour/intro.js"),
        "viewer": text("tour/recovery.js") + "\n" + text("tour/viewer.js"),
    }
    html = re.sub(r"@@(\w+)@@", lambda m: slots[m[1]], text("tour/index.html"))
    return compressed(html.encode("utf-8"))


def scripts():
    # The page uses a shared scope. Two modules need the dashboard's lexical state.
    names = text("app/modules.txt").splitlines()
    source = "\n;\n".join(text("app/" + part) for part in names)
    for marker, part in (("ASSISTANT", "assistant"), ("SYNC", "sync")):
        tag = f"/* @{marker} */"
        if source.count(tag) != 1:
            raise ValueError(f"Missing or duplicate include {tag}")
        source = source.replace(tag, text(f"app/insights/{part}.js"))
    poses = {
        f.stem: "data:image/webp;base64," + encode(f)
        for f in sorted((ROOT / "assets/guide").glob("*.webp"))
    }
    source = source.replace("__POSES__", json.dumps(poses))
    for phase in ("served", "cleared"):
        name = f"assets/trays/{phase}.jpg"
        source = source.replace(f"'{name}'", "'" + jpg(name) + "'")
    if "</script" in source.lower():
        raise ValueError("Unescaped script terminator")
    return source


def build(models=""):
    shell = re.sub("@([a-z]+)", icon, text("app/shell.html"))
    notice = "<!--\n" + text("vendor/three/LICENSE") + "-->"
    if models:
        notice += f'<meta name="sui-models" content="{models}">'
    shell = shell.replace("</head>", notice + "\n</head>")
    hero, thumbs = [], []
    for i, (name, label) in enumerate(zip("kif", ["食堂鸟瞰", "校园全景", "教学楼视角"])):
        portrait = jpg(f"assets/campus/{'pqr'[i]}-1900.jpg")
        full = jpg(f"assets/campus/{name}-2880.jpg")
        preview = jpg(f"assets/campus/{name}-224.jpg")
        active = ' class="active"' if i == 0 else ""
        hero.append(f'<picture><source media="(max-aspect-ratio:11/10)" srcset="{portrait}">'
                    f'<img{active} src="{full}" alt="{label}"></picture>')
        thumbs.append(f'<button class="shot" aria-pressed="{str(i == 0).lower()}" '
                      f'aria-label="{label}" title="{label}"><img src="{preview}" alt=""></button>')
    slots = {
        "STYLE": text("app/styles.css") + "\n" + text("app/small.css"),
        "HERO": "".join(hero),
        "THUMBS": "".join(thumbs),
        "NET1": encode("assets/models/unet.onnx"),
        "NET2": encode("assets/models/yolo.onnx"),
        "FACE": encode("assets/guide/face.png"),
        "ICONS": sprite,
        "APP": scripts(),
        "RUNTIME": runtime_html(),
        "ROAM": tour(),
        "SKY": encode("assets/campus/sky.jpg"),
        "ENGINE": compressed((ROOT / "vendor/three/three.js").read_bytes(), 6),
        "EXTERIOR": encode("assets/campus/exterior.gz"),
    }
    for i in (1, 2, 3):
        slots[f"SAMPLE{i}"] = jpg(f"assets/trays/sample{i}.jpg")
    html = re.sub(r"__([A-Z0-9]+)__", lambda m: slots[m[1]], shell)
    PAGE.parent.mkdir(exist_ok=True)
    tmp = PAGE.with_suffix(".tmp")
    tmp.write_text(html, encoding="utf-8")
    tmp.replace(PAGE)
    print(f"已构建 {PAGE.name} · {PAGE.stat().st_size / 1e6:.1f} MB", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", nargs="*", choices=("asr", "chat"), default=[])
    build(" ".join(parser.parse_args().models))
