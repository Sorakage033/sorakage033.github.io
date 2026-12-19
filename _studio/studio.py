"""Loopback-only, no CORS. Serve an explicit allowlist, never the checkout."""
import argparse
import json
import os
import re
import secrets
import threading
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from catalog import Catalog, PRIVATE
from publish import publish
from watermark import MAX_UPLOAD

STUDIO = Path(__file__).resolve().parent
PUBLIC = re.compile(
    r"/(?:index\.html|favicon\.ico|favicon\.png|apple-touch-icon\.png|assets/[\w-]+\.(?:webp|css|js)"
    r"|gallery/(?:index\.html|gallery\.(?:json|css|js)"
    r"|(?:images|thumbs)/[a-f0-9]{16}\.webp))"
)
LOCK = threading.Lock()
IMAGE_ROUTES = ("/api/import", "/api/reexport", "/api/inspect")


class Handler(BaseHTTPRequestHandler):
    def respond(self, data, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        if self.path.startswith("/studio"):
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; img-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, payload, status=200):
        self.respond(json.dumps(payload, ensure_ascii=False).encode(), "application/json; charset=utf-8", status)

    def valid_host(self):
        return self.headers.get("Host") == self.server.host

    def do_GET(self):
        if not self.valid_host():
            return self.send_error(403)
        route = urlsplit(self.path).path
        if route == "/studio/":
            page = (STUDIO / "index.html").read_text("utf-8")
            page = page.replace("{{TOKEN}}", self.server.token).replace("{{API}}", "3")
            return self.respond(page.encode(), "text/html; charset=utf-8")
        if route in ("/studio/studio.js", "/studio/studio.css"):
            base = STUDIO
            path = STUDIO / Path(route).name
        else:
            if route in ("/", "/gallery/"):
                route += "index.html"
            if not PUBLIC.fullmatch(route):
                return self.send_error(404)
            base = self.server.catalog.root
            path = base / route[1:]
        if not path.is_file() or not path.resolve().is_relative_to(base.resolve()):
            return self.send_error(404)
        mime = {".ico": "image/x-icon", ".png": "image/png", ".webp": "image/webp",
                ".js": "text/javascript", ".json": "application/json",
                ".css": "text/css", ".html": "text/html; charset=utf-8"}[path.suffix]
        self.respond(path.read_bytes(), mime)

    def do_POST(self):
        if (not self.valid_host() or self.headers.get("Origin") != "http://" + self.server.host
                or self.headers.get("X-Studio") != self.server.token):
            return self.send_error(403)
        if self.path not in (*IMAGE_ROUTES, "/api/edit", "/api/publish"):
            return self.send_error(404)
        if not LOCK.acquire(blocking=False):
            return self.send_json({"error": "工具正在处理其他任务，请稍后重试。"}, 409)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            # Allow all three descriptions and the existing fields in UTF-8.
            bound = MAX_UPLOAD if self.path in IMAGE_ROUTES else 32 * 1024
            if size < 0 or size > bound:
                raise ValueError("每张图最多 128 MB。" if bound == MAX_UPLOAD else "展示信息过长。")
            self.connection.settimeout(60)
            data = self.rfile.read(size)
            if len(data) != size or (not data and self.path != "/api/publish"):
                raise ValueError("没有收到完整数据，请重试。")
            catalog = self.server.catalog
            if self.path == "/api/import":
                result = catalog.save(json.loads(unquote(self.headers["X-Fields"])), data)
            elif self.path == "/api/reexport":
                result = catalog.reexport(json.loads(unquote(self.headers["X-Fields"]))["id"], data)
            elif self.path == "/api/edit":
                result = catalog.save(json.loads(data), None)
            elif self.path == "/api/inspect":
                result = catalog.inspect(data)
            else:
                result = publish(catalog)
            self.send_json(result)
        except ValueError as error:
            self.send_json({"error": str(error)}, 400)
        except Exception:
            traceback.print_exc()
            self.send_json({"error": "处理未完成，请查看本机启动窗口的详细信息。"}, 500)
        finally:
            LOCK.release()


def make_server(catalog, port=0):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.host = f"127.0.0.1:{server.server_port}"
    server.catalog = catalog
    server.token = secrets.token_urlsafe(32)
    return server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    PRIVATE.mkdir(parents=True, exist_ok=True)
    with (PRIVATE / "studio.lock").open("a+b") as lock:
        if os.name == "nt":
            import msvcrt
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError:
                raise SystemExit("已有画廊工具在运行，请使用原来的启动窗口。")
        with make_server(Catalog()) as server:
            url = f"http://{server.host}/studio/"
            print(f"空影 · 本地画廊工具  {url}\n请保留此窗口，按 Ctrl+C 退出。", flush=True)
            if not args.no_browser:
                webbrowser.open(url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
