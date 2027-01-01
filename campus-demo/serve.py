"""Serve the standalone campus demonstration on loopback only."""
import argparse
import os
import shutil
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from backend import ops_service, plate_service
from build import PAGE, ROOT, build

HOST = "127.0.0.1"


class App(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        super().end_headers()

    def do_GET(self):
        if self.headers.get("Host") != self.server.authority:
            return self.send_error(403)
        path = self.server.files.get(unquote(urlsplit(self.path).path))
        if not path or not path.is_file() or path.is_symlink():
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8" if path == PAGE else "text/javascript")
        self.send_header("Content-Length", str(path.stat().st_size))
        self.end_headers()
        try:
            with path.open("rb") as stream:
                shutil.copyfileobj(stream, self.wfile, 512 * 1024)
        except (ConnectionError, TimeoutError):
            pass

    def do_POST(self):
        if self.path.startswith("/ops/"):
            return ops_service.handle(self, self.server.origin)
        if self.path.startswith("/plates/"):
            return plate_service.handle(self, self.server.origin)
        self.send_error(404)


def start(port, models):
    os.environ.setdefault("HL_DB", str(ROOT / "var" / "plans.sqlite3"))
    os.environ.setdefault("HL_PLATES_DB", str(ROOT / "var" / "plates.sqlite3"))
    public = {"/": PAGE}
    if models:
        chunks = ROOT / "小穗资源"
        if not chunks.is_dir() or chunks.is_symlink():
            raise SystemExit("请先提供本机模型分片，或省略 --models 使用内置问答。")
        for file in chunks.glob("*.js"):
            if file.is_file() and not file.is_symlink():
                public["/小穗资源/" + file.name] = file
    with ThreadingHTTPServer((HOST, port), App) as server:
        server.authority = f"{HOST}:{server.server_port}"
        server.origin = "http://" + server.authority
        server.files = public
        build(" ".join(models))
        print(f"智眼识余 · {server.origin}/  （Ctrl+C 退出）", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--port", type=int, default=17663)
    cli.add_argument("--models", nargs="*", choices=("asr", "chat"), default=[])
    args = cli.parse_args()
    start(args.port, args.models)
