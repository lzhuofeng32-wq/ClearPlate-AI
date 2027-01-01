"""Exercise only a newly created loopback server and a private temporary SQLite file."""
import concurrent.futures
import copy
import http.client
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import threading
import unittest
from unittest.mock import patch

from backend import ops_service


class TestServer(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def do_POST(self):
        ops_service.handle(self, f"http://127.0.0.1:{self.server.server_port}")

    do_GET = do_POST


example = {
    "date": "2027-01-02", "scope": "近 7 天 · 一号窗口 · 午餐", "source": "demo", "count": 413, "reserve": 5,
    "items": [{"name": "番茄", "need": 12.5, "stock": 2, "buy": 11.125},
              {"name": "鸡蛋", "need": 6.1, "stock": 12, "buy": 0}],
    "dishes": [{"name": "番茄炒蛋", "kg": 13.9}],
}
account = {"username": "示例管理员", "password": "仅临时测试账号-40"}


class LocalAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), TestServer)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "db" / "test.sqlite3"
        temp = patch.dict(os.environ, HL_DB=str(self.db))
        temp.start()
        self.addCleanup(temp.stop)
        self.assertEqual(ops_service.db_path(), self.db)
        ops_service._failures.clear()

    def call(self, action, payload=None, cookie=None, *, expected=200, method="POST", headers=None):
        port = self.server.server_port
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=8)
        hdr = {"X-HL": "1", "Origin": f"http://127.0.0.1:{port}", "Content-Type": "application/json"}
        if cookie:
            hdr["Cookie"] = cookie.split(";")[0]
        if headers:
            hdr.update(headers)
        body = payload if isinstance(payload, bytes) else json.dumps(payload if payload is not None else {}).encode()
        conn.request(method, "/ops/" + action, body=body, headers=hdr)
        response = conn.getresponse()
        data = json.loads(response.read())
        conn.close()
        if expected is not None:
            self.assertEqual(expected, response.status, data)
        self.assertEqual(data["ok"], response.status == 200, data)
        if not data["ok"]:
            self.assertTrue(data["error"])
            self.assertIsNone(response.getheader("Set-Cookie"))
        return data, response.getheader("Set-Cookie")

    def test_auth(self):
        self.assertEqual(self.call("session")[0], {"ok": True, "user": None, "configured": False})
        self.call("state", expected=401)
        self.call("create", expected=401)
        self.call("setup", {**account, "password": "abc"}, expected=400)
        self.call("setup", {**account, "username": "a"}, expected=400)
        data, cookie = self.call("setup", account)
        self.assertEqual(data["user"], {"username": account["username"], "role": "admin"})
        for flag in ("HttpOnly", "SameSite=Strict", "Path=/ops/", "Max-Age=7200"):
            self.assertIn(flag, cookie)
        self.assertEqual(self.call("session", cookie=cookie)[0], data)
        self.call("setup", account, expected=409)
        self.assertNotIn(account["password"].encode(), self.db.read_bytes())
        self.assertNotIn(cookie.split(";")[0].split("=", 1)[1].encode(), self.db.read_bytes())
        self.assertEqual(self.db.stat().st_mode & 0o777, 0o600)
        second = self.call("login", account)[1]
        self.call("password", {"current": "无效的测试密码-123", "password": "a" * 9}, cookie, expected=401)
        newer = self.call("password", {"current": account["password"], "password": "a" * 9}, cookie)[1]
        self.call("state", cookie=cookie, expected=401)
        self.call("users", cookie=second, expected=401)
        self.call("login", account, expected=401)
        self.call("state", cookie=newer)
        self.call("logout", cookie=newer)
        self.call("state", cookie=newer, expected=401)
        latest = self.call("login", {**account, "password": "a" * 9})[1]
        with sqlite3.connect(self.db) as conn:
            conn.execute("UPDATE sessions SET expires=0")
        conn.close()
        self.call("state", cookie=latest, expected=401)

    def test_roles(self):
        admin = self.call("setup", account)[1]
        self.call("update", {"username": account["username"], "role": "viewer", "enabled": False}, admin, expected=403)
        people = {}
        for role in ("buyer", "viewer"):
            info = {"username": role, "password": "just_testing_012"}
            self.call("create", {**info, "role": role}, admin)
            self.call("create", {**info, "username": role.upper(), "role": role}, admin, expected=409)
            cookie = self.call("login", info)[1]
            self.call("users", cookie=cookie, expected=403)
            self.call("create", {**info, "role": "admin"}, cookie, expected=403)
            self.call("update", {"username": role, "role": "admin", "enabled": True}, cookie, expected=403)
            people[role] = cookie
        self.assertEqual(self.call("users", cookie=admin)[0]["users"][1], {"username": "buyer", "role": "buyer", "enabled": True})
        self.call("save", {"plan": example}, people["viewer"], expected=403)
        first = self.call("save", {"plan": example}, people["buyer"])[0]["plan"]
        self.assertEqual(first["author"], "buyer")
        self.assertIn("createdAt", first)
        self.assertEqual(self.call("state", cookie=people["viewer"])[0]["plans"], [first])
        new = {"username": "buyer", "enabled": True, "role": "viewer", "password": "buyer_changed"}
        self.call("update", new, admin)
        self.call("save", {"plan": example}, people["buyer"], expected=401)
        self.call("login", {"username": "buyer", "password": "just_testing_012"}, expected=401)
        user = {"username": "buyer", "password": "buyer_changed"}
        self.call("save", {"plan": example}, self.call("login", user)[1], expected=403)
        self.call("update", {"username": "buyer", "enabled": False, "role": "buyer"}, admin)
        self.call("login", user, expected=401)
        self.call("update", {"username": "buyer", "enabled": True, "role": "buyer"}, admin)
        self.call("login", user)

    def test_plans(self):
        admin = self.call("setup", account)[1]
        for key, value in [
            ("items", []), ("dishes", []), ("scope", "<错误>"), ("scope", "a" * 201),
            ("count", False), ("count", 0.2), ("count", -2), ("source", "bad"), ("reserve", 51),
            ("reserve", -2), ("reserve", float("inf")), ("date", "2027-02-29"),
            ("author", "他人"), ("id", 9), ("items", example["items"] * 2),
            ("dishes", [{"name": "a", "kg": 0}]), ("dishes", [{"name": "a", "kg": -12}])
        ]:
            self.call("save", {"plan": {**example, key: value}}, admin, expected=400)
        for field, val in [("need", -1), ("buy", 3), ("buy", None), ("name", "'"), ("stock", -3),
                           ("name", "\x00"), ("name", "x" * 65), ("buy", "11.125"), ("stock", 1e8)]:
            plan = copy.deepcopy(example)
            plan["items"][0][field] = val
            self.call("save", {"plan": plan}, admin, expected=400)
        self.assertFalse(self.call("state", cookie=admin)[0]["plans"])
        for i in range(23):
            plan = {**example, "source": ("demo", "live", "mixed", "sample")[i % 4]}
            saved = self.call("save", {"plan": plan}, admin)[0]["plan"]
            self.assertEqual(saved["id"], i + 1)
        rows = self.call("state", cookie=admin)[0]["plans"]
        self.assertEqual([r["id"] for r in rows], list(range(23, 3, -1)))
        self.assertEqual(rows[0], saved)

    def test_limiter(self):
        self.call("setup", account)
        for _ in range(6):
            self.call("login", {**account, "password": "incorrect"}, expected=401)
        self.call("login", account, expected=429)
        self.assertEqual(len(ops_service._failures), 6)

    def test_client_contract(self):
        self.call("state", method="GET", expected=405)
        for header, val in [("X-HL", "2"), ("Origin", "null"), ("Host", "localhost"), ("Sec-Fetch-Site", "cross-site")]:
            self.call("setup", account, headers={header: val}, expected=403)
        self.call("session", headers={"Content-Type": "text/plain"}, expected=415)
        self.call("session", b"[]", expected=400)
        self.call("session", b"{}", headers={"Content-Type": "application/json; charset=UTF-8"})
        self.call("session", b'{"test":1,"test":2}', expected=400)
        self.call("session", b"x" * 4097, expected=413)
        self.call("other", expected=404)
        self.assertFalse(self.call("session")[0]["configured"])

    def test_first_setup_is_atomic(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
            jobs = [ex.submit(self.call, "setup", {**account, "username": "管理员" + str(i)}, expected=None) for i in range(4)]
        responses = [j.result() for j in jobs]
        self.assertEqual(sum(data["ok"] for data, _ in responses), 1)
        winner = next(cookie for data, cookie in responses if data["ok"])
        self.assertEqual(len(self.call("users", cookie=winner)[0]["users"]), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
