"""Run the local sentence bridge with a temporary SQLite database."""

import argparse
import hashlib
import json
import re
import secrets
import tempfile
import webbrowser
from contextlib import closing
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import decision as d
from packs import examples, select_pack

PILOT = d.ROOT / "pilot"
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; "
    "form-action 'none'; base-uri 'none'; object-src 'none'"
)


def assets(pack):
    files = {
        ("/" + name): ((PILOT / name).read_bytes(), mime)
        for name, mime in [("bridge.css", "text/css"), ("bridge.js", "text/javascript")]
    }
    if pack["pilot"]:
        page = (PILOT / "chinese-pilot.html").read_bytes()
        if hashlib.sha256(page).hexdigest() != pack["pack"]:
            raise ValueError("Pilot revision differs from the indexed source.")
        (script,) = re.findall(rb"<script>(.*?)</script>", page, re.DOTALL)
        files["/pilot.js"] = script, "text/javascript"
        page = page.replace(b"<script>" + script + b"</script>", b'<script src="/pilot.js"></script>')
        page = re.sub(rb'<link[^>]+href="https://fonts\.[^>]+>', b"", page)
        page = page.replace(b"<body>", b'<body class="bridge-loading">')
        page = page.replace(b"</head>", b'<link rel="stylesheet" href="/bridge.css"></head>')
        page = page.replace(b"</body>", b'<script src="/bridge.js"></script></body>')
    else:
        page = (PILOT / "reader.html").read_bytes()
    files["/"] = page, "text/html; charset=utf-8"
    return files


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, mime="application/json; charset=utf-8", token=None):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        for key, value in [
            ("Content-Type", mime),
            ("Content-Length", str(len(data))),
            ("Cache-Control", "no-store"),
            ("X-Content-Type-Options", "nosniff"),
            ("Referrer-Policy", "no-referrer"),
            ("Content-Security-Policy", CSP),
        ]:
            self.send_header(key, value)
        if token:
            self.send_header(
                "Set-Cookie", f"{self.server.cookie_name}={token}; HttpOnly; SameSite=Strict; Path=/"
            )
        self.end_headers()
        self.wfile.write(data)

    def owner(self, db):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", "")).get(self.server.cookie_name)
        except CookieError:
            return None
        if not cookie or not re.fullmatch(r"[0-9a-f]{64}", cookie.value):
            return None
        row = db.execute(
            "SELECT owner FROM pilot_sessions WHERE digest=?", (hashlib.sha256(cookie.value.encode()).digest(),)
        ).fetchone()
        return row[0] if row else None

    def do_GET(self):
        if self.headers.get_all("Host") != [self.server.authority]:
            return self.reply(403, {"error": "Use the printed local address."})
        if self.path in self.server.assets:
            return self.reply(200, *self.server.assets[self.path])
        if self.path != "/api/state":
            return self.reply(404, {})
        with closing(d.connect(self.server.database)) as db, db:
            db.execute("BEGIN")
            owner = self.owner(db)
            self.reply(200, self.server.bridge.state(db, owner) if owner else {"phase": "unstarted"})

    def do_POST(self):
        if self.headers.get_all("Host") != [self.server.authority] or self.headers.get_all("Origin") != [
            "http://" + self.server.authority
        ]:
            return self.reply(403, {"error": "Use the local pilot window."})
        if self.path not in ("/api/replay", "/api/help", "/api/return", "/api/check", "/api/answer"):
            return self.reply(404, {})
        lengths = self.headers.get_all("Content-Length", [])
        if (
            self.headers.get("Transfer-Encoding")
            or len(lengths) != 1
            or not re.fullmatch(r"[0-9]{1,4}", lengths[0])
            or not 0 < int(lengths[0]) <= 4000
            or self.headers.get_content_type() != "application/json"
        ):
            return self.reply(400, {"error": "Expected a small JSON command."})
        try:
            body = json.loads(self.rfile.read(int(lengths[0])))
        except (ValueError, RecursionError):
            return self.reply(400, {"error": "Expected a JSON object."})
        if not isinstance(body, dict):
            return self.reply(400, {"error": "Expected a JSON object."})
        token = None
        bridge = self.server.bridge
        try:
            with closing(d.connect(self.server.database)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                owner = self.owner(db)
                if self.path == "/api/replay":
                    if body.get("runId") != owner:
                        raise d.Conflict("The run has changed. Reload the current step.")
                    if owner:
                        db.execute("DELETE FROM pilot_sessions WHERE owner=?", (owner,))
                    owner = bridge.start(db, body.get("scenario"))
                    token = secrets.token_hex(32)
                    db.execute(
                        "INSERT INTO pilot_sessions VALUES(?, ?)",
                        (hashlib.sha256(token.encode()).digest(), owner),
                    )
                    result = bridge.state(db, owner)
                elif owner:
                    result = bridge.advance(db, owner, self.path[5:], body)
                else:
                    return self.reply(403, {"error": "Start a local replay first."})
            self.reply(200, result, token=token)
        except (d.Conflict, d.ev.EvaluationError) as error:
            self.reply(409, {"error": str(error)})


def serve(path, port, pack=None):
    bridge = d.Bridge(pack if pack is not None else select_pack())
    files = assets(bridge.pack)
    with closing(d.connect(path)) as db, db:
        d.initialize(db)
        db.execute(
            "CREATE TABLE IF NOT EXISTS pilot_pack (slot INTEGER PRIMARY KEY CHECK(slot=1), id TEXT NOT NULL)"
        )
        db.execute("INSERT OR IGNORE INTO pilot_pack VALUES(1,?)", (bridge.pack["pack"],))
        if db.execute("SELECT id FROM pilot_pack").fetchone()[0] != bridge.pack["pack"]:
            raise ValueError("This database belongs to a different pack revision.")
        db.execute(
            "CREATE TABLE IF NOT EXISTS pilot_sessions (digest BLOB PRIMARY KEY, owner TEXT UNIQUE NOT NULL REFERENCES users(id))"
        )
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.authority = f"127.0.0.1:{server.server_port}"
    server.cookie_name = f"pilot_replay_{server.server_port}"
    server.database, server.bridge, server.assets = path, bridge, files
    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--language", default="zh-CN", help="Source language of a bundled authored pack")
    source.add_argument("--pack", type=Path, help="Path to an authored JSON pack")
    parser.add_argument("--list-languages", action="store_true")
    parser.add_argument("--port", type=int, default=8474)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    if args.list_languages:
        print("zh-CN → en")
        for item in examples():
            print(item["sourceLanguage"] + " → " + item["helpLanguage"])
        raise SystemExit()
    try:
        pack = select_pack(args.language, args.pack)
    except (ValueError, TypeError, KeyError, OSError, RecursionError) as error:
        parser.error("Cannot read authored pack: " + str(error))
    with tempfile.TemporaryDirectory() as temp, serve(Path(temp) / "susan.sqlite", args.port, pack) as server:
        url = "http://" + server.authority + "/"
        print("Open " + url + " · fictional Susan · Ctrl+C to stop.", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
