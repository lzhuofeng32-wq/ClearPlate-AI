"""Local-only account and purchasing-draft API for the loopback web server."""
from collections import deque
from contextlib import closing
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from http.cookies import SimpleCookie, CookieError
from pathlib import Path
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import unicodedata

SESSION_SECONDS = 7200
ROUNDS = 600_000
DEFAULT_DB = Path(__file__).resolve().parent / "管理数据" / "采购记录.sqlite3"
ROLES = ("admin", "buyer", "viewer")
ROUTES = {"session", "setup", "login", "logout", "users", "create", "update", "password", "state", "save"}
BAD_LABEL = re.compile(r"""[<>"'&`\x00-\x1f\x7f-\x9f\ud800-\udfff\u202a-\u202e\u2066-\u2069]""")
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin','buyer','viewer')),
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
    salt BLOB NOT NULL, rounds INTEGER NOT NULL, digest BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token BLOB PRIMARY KEY NOT NULL, uid INTEGER NOT NULL REFERENCES users(id),
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY, author TEXT NOT NULL, created TEXT NOT NULL, body TEXT NOT NULL
);
"""
# A single-machine service. Serialize sign-in checks, setup and permission-changing writes.
_lock = threading.Lock()
_failures = deque()


class Refused(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def db_path():
    return Path(os.environ["HL_DB"]) if os.environ.get("HL_DB") else DEFAULT_DB


def database():
    target = db_path()
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if target.is_symlink():
        raise Refused("请检查管理数据文件的位置。", 503)
    if not target.exists():
        try:
            os.close(os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
        except FileExistsError:
            pass
    db = sqlite3.connect(target, timeout=4)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript(SCHEMA)
        db.execute("BEGIN IMMEDIATE")
        return db
    except Exception:
        db.close()
        raise


def exact(obj, names, optional=()):
    if type(obj) is not dict or set(obj) - set(optional) != set(names):
        raise Refused("字段缺失或包含多余字段，请检查提交内容。")


def username(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_.\u3400-\u4dbf\u4e00-\u9fff-]{2,32}", value.strip()):
        raise Refused("账号须为 2–32 个汉字、字母、数字、点、下划线或短横线。")
    return value.strip()


def role(value):
    if value not in ROLES:
        raise Refused("请选择管理员、采购员或只读角色。")
    return value


def password(value):
    if not isinstance(value, str) or not 8 <= len(value) <= 128 or not value.strip():
        raise Refused("密码须为 8–128 个字符，不能全部为空格。")
    try:
        return value.encode("utf-8")
    except UnicodeEncodeError:
        raise Refused("请检查密码中无法读取的字符。")


def derive(secret, salt, rounds):
    return hashlib.pbkdf2_hmac("sha256", password(secret), salt, rounds, dklen=32)


def hash_new(secret):
    salt = secrets.token_bytes(16)
    return salt, ROUNDS, derive(secret, salt, ROUNDS)


def verify(row, secret, name):
    now = time.monotonic()
    key = name.lower()
    while _failures and now - _failures[0][0] >= 60:
        _failures.popleft()
    if len(_failures) >= 30 or sum(k == key for _, k in _failures) >= 6:
        raise Refused("尝试次数过多，请在一分钟后重试。", 429)
    # Do the same work for an unknown, disabled or active account.
    digest = derive(secret, row["salt"] if row else bytes(16), row["rounds"] if row else ROUNDS)
    matches = hmac.compare_digest(digest, row["digest"] if row else bytes(32))
    if not (row and row["enabled"] and matches):
        _failures.append((now, key))
        raise Refused("账号或密码有误，或账号已停用。", 401)
    still_failing = [item for item in _failures if item[1] != key]
    _failures.clear()
    _failures.extend(still_failing)


def user_info(row):
    return {"username": row["username"], "role": row["role"]} if row else None


def issue(db, row, previous):
    token = secrets.token_urlsafe(32)
    digest = hashlib.sha256(token.encode("ascii")).digest()
    db.execute("DELETE FROM sessions WHERE token=? OR expires<=?", (previous, int(time.time())))
    db.execute("INSERT INTO sessions VALUES(?,?,?)", (digest, row["id"], int(time.time()) + SESSION_SECONDS))
    return {"configured": True, "user": user_info(row)}, token


def label(value, limit=64):
    if (not isinstance(value, str) or not value.strip() or len(value) > limit or BAD_LABEL.search(value)):
        raise Refused("请检查名称或统计范围，不能含特殊标记或控制字符。")
    return unicodedata.normalize("NFC", value.strip())


def number(value, upper=10_000_000):
    if type(value) not in (int, float) or not 0 <= value <= upper:
        raise Refused("请检查重量和预留比例，所有数值须在允许范围内。")
    return value


def validate_plan(p):
    exact(p, ["date", "source", "scope", "count", "reserve", "items", "dishes"])
    if type(p["date"]) is not str or not re.fullmatch(r"\d{4}-\d\d-\d\d", p["date"]):
        raise Refused("采购日期格式有误。")
    try:
        date.fromisoformat(p["date"])
    except ValueError:
        raise Refused("采购日期无效。")
    if p["source"] not in ("demo", "live", "mixed", "sample"):
        raise Refused("采购清单的数据来源无效。")
    if type(p["count"]) is not int or not 0 <= p["count"] <= 2**53 - 1:
        raise Refused("有效样本数须为非负整数。")
    p["scope"] = label(p["scope"], 200)
    factor = 1 + Decimal(str(number(p["reserve"], 50))) / 100
    unit = Decimal("0.001")
    for key, limit, fields in [("items", 500, ["name", "need", "stock", "buy"]), ("dishes", 200, ["name", "kg"])]:
        rows = p[key]
        if type(rows) is not list or not 1 <= len(rows) <= limit:
            raise Refused(f"清单中须有 1–{limit} 条" + ("食材记录。" if key == "items" else "菜品记录。"))
        positive = False
        seen = set()
        for row in rows:
            exact(row, fields)
            row["name"] = label(row["name"])
            if row["name"] in seen:
                raise Refused("请合并同名食材或菜品后再保存。")
            seen.add(row["name"])
            for field in fields[1:]:
                number(row[field])
            positive |= row[fields[1]] > 0
            if key == "items":
                qty = max(Decimal(0), Decimal(str(row["need"])) * factor - Decimal(str(row["stock"])))
                qty = qty.quantize(unit, rounding=ROUND_HALF_UP)
                if qty > 10_000_000 or abs(qty - Decimal(str(row["buy"]))) > unit:
                    raise Refused("采购量与原料需求、预留比例和库存不一致，请重新计算。")
                row["buy"] = float(qty)
        if not positive:
            raise Refused("请至少填写一项大于零的菜品及原料需求。")
    return p


def dispatch(db, action, data, token):
    configured = db.execute("SELECT 1 FROM users LIMIT 1").fetchone() is not None
    uid = db.execute(
        "SELECT u.* FROM users u JOIN sessions s ON s.uid=u.id "
        "WHERE s.token=? AND s.expires>? AND u.enabled=1", (token, int(time.time()))
    ).fetchone()
    if action == "session":
        exact(data, [])
        return {"configured": configured, "user": user_info(uid)}, None
    if action == "logout":
        exact(data, [])
        db.execute("DELETE FROM sessions WHERE token=?", (token,))
        return {"configured": configured, "user": None}, ""
    if action in ("setup", "login"):
        exact(data, ["username", "password"])
        name = username(data["username"])
        if action == "setup":
            if configured:
                raise Refused("管理员已设置，请直接登录。", 409)
            db.execute("INSERT INTO users(username,role,salt,rounds,digest) VALUES(?,?,?,?,?)",
                       (name, "admin", *hash_new(data["password"])))
        row = db.execute("SELECT * FROM users WHERE username=?", (name,)).fetchone()
        if action == "login":
            verify(row, data["password"], name)
        return issue(db, row, token)
    if not uid:
        raise Refused("请先登录管理后台，或重新登录已过期的账号。", 401)
    if action == "password":
        exact(data, ["current", "password"])
        verify(uid, data["current"], uid["username"])
        db.execute("UPDATE users SET salt=?,rounds=?,digest=? WHERE id=?", (*hash_new(data["password"]), uid["id"]))
        db.execute("DELETE FROM sessions WHERE uid=?", (uid["id"],))
        return issue(db, uid, token)
    if action == "state":
        exact(data, [])
        rows = db.execute("SELECT * FROM plans ORDER BY id DESC LIMIT 20")
        return {"plans": [{**json.loads(r["body"]), "id": r["id"], "createdAt": r["created"], "author": r["author"]} for r in rows]}, None
    if action == "save":
        if uid["role"] not in ("admin", "buyer"):
            raise Refused("只读账号不能保存采购草稿。", 403)
        exact(data, ["plan"])
        plan = validate_plan(data["plan"])
        stamp = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        written = db.execute("INSERT INTO plans(author,created,body) VALUES(?,?,?)",
                             (uid["username"], stamp, json.dumps(plan, ensure_ascii=False, allow_nan=False)))
        return {"plan": {**plan, "id": written.lastrowid, "createdAt": stamp, "author": uid["username"]}}, None
    if uid["role"] != "admin":
        raise Refused("只有管理员可以管理账号。", 403)
    if action == "users":
        exact(data, [])
        rows = db.execute("SELECT username,role,enabled FROM users ORDER BY id")
        return {"users": [{**user_info(r), "enabled": bool(r["enabled"])} for r in rows]}, None
    if action == "create":
        exact(data, ["username", "password", "role"])
        name, access = username(data["username"]), role(data["role"])
        if db.execute("SELECT 1 FROM users WHERE username=?", (name,)).fetchone():
            raise Refused("此账号已经存在。", 409)
        db.execute("INSERT INTO users(username,role,salt,rounds,digest) VALUES(?,?,?,?,?)",
                   (name, access, *hash_new(data["password"])))
        return {}, None
    if action == "update":
        exact(data, ["username", "enabled", "role"], ["password"])
        name, access = username(data["username"]), role(data["role"])
        if type(data["enabled"]) is not bool:
            raise Refused("账号状态无效。")
        target = db.execute("SELECT id FROM users WHERE username=?", (name,)).fetchone()
        if not target:
            raise Refused("找不到该账号。", 404)
        if target["id"] == uid["id"]:
            raise Refused("不能更改本人权限和状态。请通过修改密码更新本人的密码。", 403)
        db.execute("UPDATE users SET enabled=?,role=? WHERE id=?", (data["enabled"], access, target["id"]))
        if "password" in data:
            db.execute("UPDATE users SET salt=?,rounds=?,digest=? WHERE id=?", (*hash_new(data["password"]), target["id"]))
        db.execute("DELETE FROM sessions WHERE uid=?", (target["id"],))
        return {}, None
    raise Refused("没有该操作。", 404)


def unique_fields(pairs):
    data = dict(pairs)
    if len(data) != len(pairs):
        raise Refused("请勿重复提交同一字段。")
    return data


def reject_constant(_):
    raise Refused("请提供有效数字。")


def request(handler, origin):
    if handler.command != "POST":
        raise Refused("请使用 POST 提交。", 405)
    headers = handler.headers
    if (handler.client_address[0] != "127.0.0.1"
            or headers.get_all("Host") != [origin.removeprefix("http://")]
            or headers.get_all("Origin") != [origin]
            or headers.get_all("X-HL") != ["1"]
            or headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"):
        raise Refused("请从本机网页打开管理后台。", 403)
    action = handler.path.removeprefix("/ops/")
    if action not in ROUTES:
        raise Refused("没有该操作。", 404)
    if (len(headers.get_all("Content-Type", [])) != 1 or headers.get_content_type() != "application/json"
            or headers.get_content_charset("utf-8") not in ("utf-8", "utf8")):
        raise Refused("请使用 UTF-8 JSON。", 415)
    lengths = headers.get_all("Content-Length", [])
    if len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,9}", lengths[0]) or "Transfer-Encoding" in headers:
        raise Refused("请求长度无效。")
    size = int(lengths[0])
    if not 1 <= size <= (524288 if action == "save" else 4096):
        raise Refused("提交内容过长或为空。", 413)
    raw = handler.rfile.read(size)
    if len(raw) != size:
        raise Refused("未完整接收请求。")
    try:
        data = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_fields, parse_constant=reject_constant)
    except (ValueError, RecursionError):
        raise Refused("无法解析 JSON，请检查格式。")
    cookie_id = "hl_ops_" + str(handler.server.server_port)
    cookie = SimpleCookie()
    try:
        cookie.load(headers.get("Cookie", ""))
    except CookieError:
        cookie.clear()
    sid = cookie[cookie_id].value if cookie_id in cookie else ""
    token = hashlib.sha256(sid.encode("utf-8")).digest()
    with _lock, closing(database()) as db, db:
        payload, new_sid = dispatch(db, action, data, token)
    header = None
    if new_sid is not None:
        age = SESSION_SECONDS if new_sid else 0
        header = f"{cookie_id}={new_sid}; Path=/ops/; Max-Age={age}; HttpOnly; SameSite=Strict"
    return payload, header


def handle(handler, origin):
    handler.close_connection = True
    cookie = None
    try:
        result, cookie = request(handler, origin)
        status, body = 200, {"ok": True, **result}
    except Refused as exc:
        status, body = exc.status, {"ok": False, "error": str(exc)}
    except (OSError, sqlite3.Error):
        status, body = 503, {"ok": False, "error": "管理数据暂时不可用，请检查目录写入权限和磁盘空间。"}
    except Exception as exc:
        print("管理接口异常", type(exc).__name__, flush=True)
        status, body = 500, {"ok": False, "error": "后台处理失败，请检查输入后重试。"}
    raw = json.dumps(body, ensure_ascii=False, allow_nan=False).encode("utf-8")
    try:
        handler.send_response(status)
        handler.send_header("Content-Type", "application/json; charset=utf-8")
        handler.send_header("Content-Length", str(len(raw)))
        handler.send_header("Connection", "close")
        if cookie is not None:
            handler.send_header("Set-Cookie", cookie)
        handler.end_headers()
        handler.wfile.write(raw)
    except (ConnectionError, TimeoutError):
        pass
