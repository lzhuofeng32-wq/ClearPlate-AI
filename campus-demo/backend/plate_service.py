"""Same-origin local tray ledger. Stores only checked meal data; images stay in the browser."""
import json
import os
import re
import sqlite3
import unicodedata
from contextlib import closing
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

DEFAULT_DB = Path(__file__).resolve().parent / "管理数据" / "餐盘.sqlite3"
ROUTES = ("/plates/snapshot", "/plates/put", "/plates/clear-samples")
MEALS = ("早餐", "午餐", "晚餐")
CATEGORIES = ("主食", "蔬菜", "猪肉", "牛肉", "禽肉", "蛋类", "水产", "豆制品")
UNSAFE = re.compile(r"""[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff<>"'&\x60]""")
MAX_BODY = 128 * 1024


def _json(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def _require(cond, message):
    if not cond:
        raise ValueError(message)


def _number(value, label, maximum):
    _require(type(value) in (int, float) and 0 <= value <= maximum,
             f"{label}应在 0 至 {maximum} 之间。")
    return value


def _text(value, name, limit):
    _require(isinstance(value, str) and value.strip() and not UNSAFE.search(value)
             and len(value.encode("utf-16-le")) <= limit * 2,
             f"{name}应为 1 至 {limit} 字的纯文本，不含标签、引号或控制符。")
    return unicodedata.normalize("NFC", value.strip())


def _batch(value):
    _require(isinstance(value, dict), "请提供餐次与窗口信息。")
    day = value.get("date")
    _require(isinstance(day, str) and re.fullmatch("[0-9]{4}-[0-9]{2}-[0-9]{2}", day),
             "营业日期格式应为 YYYY-MM-DD。")
    try:
        date.fromisoformat(day)
    except ValueError:
        raise ValueError("营业日期无效。") from None
    meal = value.get("meal")
    _require(meal in MEALS, "餐次应为早餐、午餐或晚餐。")
    return {"date": day, "meal": meal, "window": _text(value.get("window"), "窗口", 48)}


def _food(row):
    _require(isinstance(row, dict), "菜品记录格式错误。")
    dish = _text(row.get("dish"), "菜名", 64)
    category = row.get("category")
    _require(category in CATEGORIES, f"请确认「{dish}」的食物主类。")
    return {"dish": dish, "category": category}


def _put_input(data):
    sample = data.get("sample")
    _require(type(sample) is bool, "请标明是否为示例盘。")
    raw = data.get("plate")
    batch = _batch(raw)
    uid = raw.get("id")
    _require(isinstance(uid, str) and re.fullmatch(r"tray-[a-zA-Z0-9-]{8,80}", uid),
             "餐盘编号无效，请重新识别。")
    _require(raw.get("status") == "valid", "请先确认本盘分称记录。")
    raw_waste = raw.get("waste")
    _require(isinstance(raw_waste, list) and len(raw_waste) <= 32, "每盘最多录入 32 道菜。")
    waste = [{**_food(item), "grams": _number(item.get("grams"), "剩余克数", 10000)}
             for item in raw_waste]
    _require(sum(item["grams"] for item in waste) <= 10000 + 1e-6, "单盘剩余总重不能超过 10 千克。")
    plate = {"id": uid, **batch, "status": "valid", "waste": waste}

    rows = data.get("sales")
    _require(isinstance(rows, list) and len(rows) <= 32, "请提供供餐列表，最多 32 行。")
    sales = {}
    for entry in rows:
        _require(_batch(entry) == batch, "请核对供餐记录的日期、餐次和窗口，须与本盘一致。")
        food = _food(entry)
        name = food["dish"]
        _require(name not in sales, f"「{name}」同一批次只能有一条供餐记录。")
        prepared = _number(entry.get("preparedKg"), "备餐量", 10**9)
        sold = _number(entry.get("soldKg"), "售出量", 10**9)
        matched = entry.get("matchedKg")
        if matched is None or matched == "":
            matched = None
        else:
            matched = _number(matched, "样本取餐量", 10**9)
        _require(prepared >= sold and (matched is None or sold >= matched),
                 f"「{name}」须满足备餐量 ≥ 售出量 ≥ 样本取餐量。")
        _require(type(entry.get("soldOut")) is bool, f"请确认「{name}」是否售罄。")
        sales[name] = {**batch, **food, "preparedKg": prepared, "soldKg": sold,
                       "matchedKg": matched, "soldOut": entry["soldOut"]}
    return sample, plate, sales


def _validate_totals(records, sales):
    """A corrected tray contributes once. Sale rows cover their entire matched cohort."""
    types, totals = {}, {}

    def key(sample, batch, item):
        dish = item["dish"]
        category = types.setdefault((sample, dish), item["category"])
        _require(category == item["category"], f"同名菜品分类冲突，请统一「{dish}」的分类。")
        return sample, batch["date"], batch["meal"], batch["window"], dish

    for record in records:
        plate = record["plate"]
        for item in plate["waste"]:
            k = key(record["sample"], plate, item)
            totals[k] = totals.get(k, 0) + item["grams"]
    for row in sales:
        k = key(row["sample"], row, row)
        matched = row["matchedKg"]
        capacity = row["soldKg"] if matched is None else matched
        left = totals.get(k, 0)
        measure = "售出量" if matched is None else "累计样本取餐量"
        _require(left <= capacity * 1000 + 1e-6,
                 f"「{row['dish']}」同批分称剩余合计 {left:g} 克，超过{measure}。请核对供餐数据。")


def _stamp():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def _init(db):
    db.execute("CREATE TABLE IF NOT EXISTS tray (uid TEXT PRIMARY KEY, sample INTEGER NOT NULL, body TEXT NOT NULL)")
    db.execute("""CREATE TABLE IF NOT EXISTS sale (
        sample INTEGER NOT NULL, day TEXT NOT NULL, meal TEXT NOT NULL, win TEXT NOT NULL,
        dish TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(sample, day, meal, win, dish))""")
    db.execute("CREATE TABLE IF NOT EXISTS stamp (id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, updated TEXT NOT NULL)")
    db.execute("INSERT OR IGNORE INTO stamp VALUES (1, 0, ?)", (_stamp(),))


def apply_request(route, data):
    _require(route in ROUTES and isinstance(data, dict), "无效的餐盘请求。")
    if route == "/plates/put":
        sample, plate, entries = _put_input(data)
    elif route == "/plates/clear-samples":
        _require(data.get("confirm") is True, "请先确认清空示例盘。")

    path = Path(os.getenv("HL_PLATES_DB") or DEFAULT_DB)
    path.parent.mkdir(exist_ok=True, parents=True, mode=0o700)
    with closing(sqlite3.connect(path, timeout=5)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        _init(db)
        if route == "/plates/put":
            uid = plate["id"]
            prev = db.execute("SELECT sample FROM tray WHERE uid=?", (uid,)).fetchone()
            _require(prev is None or prev[0] == sample, "同一餐盘不能在示例和现场之间更换来源。")
            db.execute("""INSERT INTO tray VALUES (?, ?, ?)
                          ON CONFLICT(uid) DO UPDATE SET body=excluded.body""",
                       (uid, sample, _json(plate)))
            for dish, sale in entries.items():
                db.execute("""INSERT INTO sale VALUES (?, ?, ?, ?, ?, ?)
                              ON CONFLICT(sample, day, meal, win, dish) DO UPDATE SET body=excluded.body""",
                           (sample, plate["date"], plate["meal"], plate["window"], dish, _json(sale)))
        elif route == "/plates/clear-samples":
            db.execute("DELETE FROM tray WHERE sample=1")
            db.execute("DELETE FROM sale WHERE sample=1")
        records = [{"sample": bool(flag), "plate": json.loads(body)}
                   for flag, body in db.execute("SELECT sample, body FROM tray ORDER BY rowid")]
        sales = [{**json.loads(body), "sample": bool(flag)}
                 for flag, body in db.execute("SELECT sample, body FROM sale ORDER BY rowid")]
        if route != "/plates/snapshot":
            _validate_totals(records, sales)
            db.execute("UPDATE stamp SET rev=rev+1, updated=? WHERE id=1", (_stamp(),))
        revision, updated = db.execute("SELECT rev, updated FROM stamp WHERE id=1").fetchone()
    return {"ok": True, "updatedAt": updated, "revision": revision, "records": records, "sales": sales}


def _reject_number(_):
    raise ValueError("重量必须为有限数值。")


def handle(handler, origin):
    """Dispatch from the loopback-only HTML server."""
    handler.close_connection = True

    def respond(status, data):
        raw = _json(data if status == 200 else {"ok": False, "error": data}).encode("utf-8")
        handler.send_response(status)
        handler.send_header("Content-Type", "application/json; charset=utf-8")
        handler.send_header("Content-Length", str(len(raw)))
        handler.end_headers()
        handler.wfile.write(raw)

    h = handler.headers
    if handler.command != "POST":
        return respond(405, "请使用 POST 同步餐盘。")
    if (h.get_all("Host") != [urlsplit(origin).netloc] or h.get_all("Origin") != [origin]
            or h.get_all("X-HL") != ["1"]):
        return respond(403, "请从本机食堂网页提交餐盘。")
    if handler.path not in ROUTES:
        return respond(404, "未知的餐盘接口。")
    if len(h.get_all("Content-Type", [])) != 1 or h.get_content_type() != "application/json":
        return respond(415, "请提交 JSON 数据。")
    size = h.get("Content-Length", "")
    if (h.get("Transfer-Encoding") or len(h.get_all("Content-Length", [])) != 1
            or not re.fullmatch(r"[0-9]{1,9}", size) or not 0 < int(size) <= MAX_BODY):
        return respond(413, "请提交有效的单盘数据，最大 128 KiB。")
    try:
        data = json.loads(handler.rfile.read(int(size)).decode("utf-8"), parse_constant=_reject_number)
    except (ValueError, RecursionError, UnicodeError):
        return respond(400, "请检查 JSON 格式和字符编码。")
    try:
        result = apply_request(handler.path, data)
    except ValueError as exc:
        return respond(400, str(exc))
    except (sqlite3.Error, OSError):
        return respond(503, "本机餐盘记录暂时不可用，请稍后再试。")
    return respond(200, result)
