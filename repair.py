"""Project editor served on a private Unix socket, forwarded over SSH."""
import ast
import difflib
import hashlib
import json
import os
import socketserver
import subprocess
import sys
import tempfile
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).resolve().parent
FILES = ("app.py", "devices.py", "onnx_detector.py", "static/index.html")
HOST = "127.0.0.1:8765"
SOCKET = Path.home()/".local/state/foodwaste-repair/editor.sock"


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def write(path, text):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(text.encode())
        temp = Path(f.name)
    try:
        temp.chmod(path.stat().st_mode & 0o777)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def restart():
    subprocess.run(["systemctl","--user","restart","foodwaste.service"],check=True,timeout=25)
    for _ in range(24):
        try:
            with urlopen("http://127.0.0.1:8000/api/health", timeout=1) as response:
                if isinstance(json.load(response),dict):
                    return
        except (OSError,ValueError):
            pass
        time.sleep(.25)
    raise ValueError("服务健康检查失败")


class Editor(BaseHTTPRequestHandler):
    def address_string(self):
        return "SSH"

    def respond(self,status,body,mime="application/json"):
        payload = body if isinstance(body,bytes) else json.dumps(body,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type",mime+"; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Frame-Options","DENY")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Length",str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.headers.get("Host") != HOST:
            return self.respond(403,{"error":"地址无效"})
        route=urlsplit(self.path)
        if route.path=="/":
            return self.respond(200,(ROOT/"repair.html").read_bytes(),"text/html")
        if route.path=="/file":
            name=parse_qs(route.query).get("name",[""])[0]
            if name in FILES:
                text=(ROOT/name).read_text()
                return self.respond(200,dict(text=text,version=digest(text)))
        return self.respond(404,{"error":"文件不存在"})

    def do_POST(self):
        if (self.headers.get("Host") != HOST or self.headers.get("Origin") != "http://"+HOST
                or self.headers.get_content_type()!="application/json"):
            return self.respond(403,{"error":"来源无效"})
        try:
            length=int(self.headers.get("Content-Length",0))
            if not 0<length<=1024*1024:
                return self.respond(413,{"error":"修改内容过大"})
            data=json.loads(self.rfile.read(length))
            name=data["name"]
            if name not in FILES or self.path not in ("/check","/apply","/undo"):
                return self.respond(404,{"error":"操作无效"})
            path=ROOT/name
            before=path.read_text()
            if digest(before)!=data["version"]:
                return self.respond(409,{"error":"其他修改已生效，请复制草稿后重新打开文件"})
            backup=SOCKET.parent/(name.replace("/","_")+".previous")
            after=backup.read_text() if self.path=="/undo" else data["text"]
            if not isinstance(after,str) or not after.strip():
                raise ValueError("文件内容为空")
            if name.endswith(".py"):
                compile(after,name,"exec")
            diff="".join(difflib.unified_diff(before.splitlines(True),after.splitlines(True),name,name))
            if self.path!="/check" and before!=after:
                backup.write_text(before)
                write(path,after)
                if name.endswith(".py"):
                    try:
                        restart()
                    except Exception:
                        write(path,before)
                        restart()
                        raise ValueError("修改未通过启动检查，已恢复旧版本")
            self.respond(200,dict(diff=diff,version=digest(path.read_text()),text=path.read_text()))
        except (OSError,ValueError,SyntaxError,TypeError,KeyError,subprocess.SubprocessError) as e:
            self.respond(400,{"error":str(e)})


if __name__=="__main__":
    os.umask(0o077)
    SOCKET.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    SOCKET.unlink(missing_ok=True)
    with socketserver.UnixStreamServer(str(SOCKET),Editor) as server:
        server.serve_forever()
