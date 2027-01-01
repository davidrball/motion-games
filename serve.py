"""Tiny local web server for Motion Games.

Run:  python serve.py        (play.bat does this for you on Windows)
Then open http://localhost:8765 in Chrome or Edge.

The browser only allows webcam access on https:// or localhost pages, and it
won't load JavaScript modules from file://, so the game needs a local server.
We set MIME types ourselves because Windows' registry sometimes maps .js to
text/plain, which makes browsers refuse to run the game.
"""
import http.server
import json
import re
import socketserver
import sys
import webbrowser
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, urlparse

_args = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(_args[0]) if _args else 8765
ROOT = Path(__file__).resolve().parent
PHOTOS = ROOT / "photos"
PUNCH_TESTS = ROOT / "punchtests"
MUSIC = ROOT / "music"
AUDIO_TYPES = {".mp3", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".wav", ".flac", ".webm"}
MAX_PHOTO_BYTES = 10 * 1024 * 1024


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".tflite": "application/octet-stream",
        ".bin": "application/octet-stream",
        ".css": "text/css",
        ".html": "text/html",
        ".json": "application/json",
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".aac": "audio/aac",
        ".ogg": "audio/ogg",
        ".oga": "audio/ogg",
        ".opus": "audio/ogg",
        ".wav": "audio/wav",
        ".flac": "audio/flac",
        ".webm": "audio/webm",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        if urlparse(self.path).path == "/music-list":
            return self.send_music_list()
        return super().do_GET()

    def send_music_list(self):
        """List the song files in music/ (your own songs, never committed): {"folder": ["music/folder/song.mp3"]}.

        Files directly in music/ are listed under "" and play everywhere that has no folder of its own.
        """
        songs = {}
        if MUSIC.is_dir():
            for f in sorted(MUSIC.rglob("*")):
                if f.is_file() and f.suffix.lower() in AUDIO_TYPES:
                    rel = f.relative_to(MUSIC)
                    folder = rel.parts[0] if len(rel.parts) > 1 else ""
                    songs.setdefault(folder, []).append("music/" + rel.as_posix())
        body = json.dumps(songs).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        """Save an end-of-round action photo to photos/, or a Boxing test's numbers to punchtests/."""
        url = urlparse(self.path)
        if url.path not in ("/photos", "/punchtests"):
            return self.send_error(404)
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_PHOTO_BYTES:
            return self.send_error(413)
        data = self.rfile.read(length)
        if url.path == "/punchtests":
            return self.save_punch_test(data)
        if not data.startswith(b"\xff\xd8"):  # JPEG only
            return self.send_error(415)
        game = re.sub(r"[^a-z0-9]", "", parse_qs(url.query).get("game", ["game"])[0].lower())[:20] or "game"
        PHOTOS.mkdir(exist_ok=True)
        name = f"{datetime.now():%Y-%m-%d_%H-%M-%S}_{game}.jpg"
        (PHOTOS / name).write_bytes(data)
        self.send_saved(name)

    def save_punch_test(self, data):
        """Body positions and results only, no pictures. Must be a JSON object."""
        try:
            if not isinstance(json.loads(data), dict):
                raise ValueError
        except ValueError:
            return self.send_error(415)
        PUNCH_TESTS.mkdir(exist_ok=True)
        name = f"{datetime.now():%Y-%m-%d_%H-%M-%S}.json"
        (PUNCH_TESTS / name).write_bytes(data)
        self.send_saved(name)

    def send_saved(self, name):
        body = json.dumps({"file": name}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):  # keep the console quiet
        pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def keep_windows_awake():
    """Ask Windows not to sleep or turn off the screen while the game server runs.

    The game page also asks the browser for a screen wake lock; this is a backup
    for when that isn't available. It ends automatically when this window closes.
    """
    if sys.platform != "win32":
        return
    try:
        import ctypes

        ES_CONTINUOUS, ES_SYSTEM_REQUIRED, ES_DISPLAY_REQUIRED = 0x80000000, 0x00000001, 0x00000002
        ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED)
    except Exception as err:  # never stop the game over this
        print(f"(Couldn't keep the screen awake: {err})")


if __name__ == "__main__":
    keep_windows_awake()
    with Server(("127.0.0.1", PORT), Handler) as httpd:
        url = f"http://localhost:{PORT}/"
        print(f"Motion Games is running at {url}")
        print("Leave this window open while playing. Close it (or press Ctrl+C) to stop.")
        print("The screen won't go to sleep while this window is open.")
        if "--no-browser" not in sys.argv:
            webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
