"""Tiny local web server for Motion Games.

Run:  python serve.py        (play.bat does this for you on Windows)
Then open http://localhost:8765 in Chrome or Edge.

The browser only allows webcam access on https:// or localhost pages, and it
won't load JavaScript modules from file://, so the game needs a local server.
We set MIME types ourselves because Windows' registry sometimes maps .js to
text/plain, which makes browsers refuse to run the game.
"""
import http.server
import socketserver
import sys
import webbrowser
from pathlib import Path

_args = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(_args[0]) if _args else 8765
ROOT = Path(__file__).resolve().parent


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".css": "text/css",
        ".html": "text/html",
        ".json": "application/json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):  # keep the console quiet
        pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    with Server(("127.0.0.1", PORT), Handler) as httpd:
        url = f"http://localhost:{PORT}/"
        print(f"Motion Games is running at {url}")
        print("Leave this window open while playing. Close it (or press Ctrl+C) to stop.")
        if "--no-browser" not in sys.argv:
            webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
