"""Run the local sentence bridge with a temporary SQLite database."""

import argparse
import hashlib
import json
import re
import secrets
import tempfile
import webbrowser
from contextlib import closing
from html import escape
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qs, urlencode, urlsplit

import decision as d
from packs import compile_pack, examples, language_tag, select_pack

PILOT = d.ROOT / "pilot"
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; "
    "form-action 'self'; base-uri 'none'; object-src 'none'"
)


def pilot_assets(pack):
    files = {
        ("/" + name): ((PILOT / name).read_bytes(), mime)
        for name, mime in [("bridge.css", "text/css"), ("bridge.js", "text/javascript")]
    }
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
    files["/"] = page, "text/html; charset=utf-8"
    return files


def pack_key(pack):
    term = pack["targets"][pack["target"]]
    return term["language"].lower(), term["outputLanguage"].lower()


def query_key(query, default):
    if not query:
        return default
    fields = parse_qs(query, keep_blank_values=True, strict_parsing=True, max_num_fields=2)
    if set(fields) != {"source", "output"} or any(len(v) != 1 or not language_tag(v[0]) for v in fields.values()):
        raise ValueError("Choose one source and one answer language tag.")
    return fields["source"][0].lower(), fields["output"][0].lower()


def local_page(title, body):
    return (f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" '
            f'content="width=device-width,initial-scale=1"><title>{title}</title>'
            f'<link rel="stylesheet" href="/bridge.css"><body class="pack-reader"><main>'
            f'<h1>{title}</h1>{body}</main></body></html>').encode()


def pack_directory(packs):
    links = []
    for source, output in sorted(packs):
        url = escape(urlencode({"source": source, "output": output}))
        links.append(f'<li><a href="/?{url}">{escape(source)} → {escape(output)}</a></li>')
    return local_page("Sentence packs",
        '<form action="/"><label>Source language tag <input name="source" required></label> '
        '<label>Answer language tag <input name="output" required></label> <button>Open sentence</button></form>'
        '<ul>' + "".join(links) + '</ul>')


def unique_fields(pairs):
    obj = dict(pairs)
    if len(pairs) != len(obj):
        raise ValueError("Duplicate command field.")
    return obj


COMMAND_FIELDS = {
    "/api/replay": {"scenario"}, "/api/help": {"runId", "anchorId"}, "/api/return": {"runId", "anchorId"},
    "/api/check": {"runId", "anchorId"}, "/api/answer": {"runId", "anchorId", "attemptId", "optionId"},
}
MISSING = {"phase": "unavailable", "decision": {"suggested": None, "reasonCode": "content-unavailable",
           "why": "There is no authored sentence and fresh check for this language direction."}}


class Handler(BaseHTTPRequestHandler):
    timeout = 5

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
                "Set-Cookie", f"{self.cookie_name}={token}; HttpOnly; SameSite=Strict; Path=/"
            )
        self.end_headers()
        self.wfile.write(data)

    def owner(self, db):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", "")).get(self.cookie_name)
        except CookieError:
            return None
        if not cookie or not re.fullmatch(r"[0-9a-f]{64}", cookie.value):
            return None
        row = db.execute(
            "SELECT owner FROM pilot_sessions WHERE digest=?", (hashlib.sha256(cookie.value.encode()).digest(),)
        ).fetchone()
        return row[0] if row else None

    def choose_pack(self):
        try:
            query = urlsplit(self.path).query
            key = query_key(query, self.server.default)
        except ValueError:
            self.reply(400, {"error": "Choose one source and one answer language tag."})
            return False
        if key not in self.server.packs:
            if self.command == "GET" and self.path.partition("?")[0] == "/":
                self.reply(200, local_page("No suggestion", "<p>" + MISSING["decision"]["why"] +
                           '</p><a href="/packs">Sentence packs</a>'), "text/html; charset=utf-8")
            else:
                self.reply(200 if self.command == "GET" else 409, MISSING)
            return False
        self.bridge, self.database = self.server.readers.get(key)
        self.cookie_name = f"pilot_replay_{self.server.server_port}"
        if key != self.server.default:
            self.cookie_name += "_" + self.bridge.pack["pack"][:16]
        return True

    def do_GET(self):
        origin = self.headers.get_all("Origin")
        if self.headers.get_all("Host") != [self.server.authority] or (
            origin is not None and origin != ["http://" + self.server.authority]
        ):
            return self.reply(403, {"error": "Use the printed local address."})
        if self.path == "/packs":
            return self.reply(200, self.server.directory, "text/html; charset=utf-8")
        if self.path in self.server.assets:
            return self.reply(200, *self.server.assets[self.path])
        route = self.path.partition("?")[0]
        if route not in ("/", "/api/state"):
            return self.reply(404, {})
        if not self.choose_pack():
            return
        if route == "/":
            return self.reply(200, *self.server.pages[self.bridge.pack["pilot"]])
        with closing(d.connect(self.database)) as db, db:
            db.execute("BEGIN")
            owner = self.owner(db)
            state = self.bridge.state(db, owner) if owner else {"phase": "unstarted"}
        self.reply(200, state)

    def do_POST(self):
        if self.headers.get_all("Host") != [self.server.authority] or self.headers.get_all("Origin") != [
            "http://" + self.server.authority
        ]:
            return self.reply(403, {"error": "Use the local pilot window."})
        route = self.path.partition("?")[0]
        if route not in COMMAND_FIELDS:
            return self.reply(404, {})
        if not self.choose_pack():
            return
        lengths = self.headers.get_all("Content-Length", [])
        if (
            self.headers.get("Transfer-Encoding") is not None
            or len(lengths) != 1
            or not re.fullmatch(r"[0-9]{1,4}", lengths[0])
            or not 0 < int(lengths[0]) <= 4000
            or self.headers.get_content_type() != "application/json"
        ):
            return self.reply(400, {"error": "Expected a small JSON command."})
        try:
            body = json.loads(self.rfile.read(int(lengths[0])).decode("utf-8"), object_pairs_hook=unique_fields)
        except (ValueError, RecursionError):
            return self.reply(400, {"error": "Expected a JSON object."})
        if not isinstance(body, dict):
            return self.reply(400, {"error": "Expected a JSON object."})
        fields = set(body)
        if route == "/api/replay":
            fields.discard("runId")
            if body.get("runId") is None:
                body.pop("runId", None)
        if fields != COMMAND_FIELDS[route] or any(
            not isinstance(v, str) or not re.fullmatch(r"[a-zA-Z0-9-]{1,128}", v) for v in body.values()
        ):
            return self.reply(400, {"error": "Invalid command fields."})
        token = None
        bridge = self.bridge
        try:
            with closing(d.connect(self.database)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                owner = self.owner(db)
                if route == "/api/replay":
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
                    result = bridge.advance(db, owner, route[5:], body)
                else:
                    return self.reply(403, {"error": "Start a local replay first."})
            self.reply(200, result, token=token)
        except (d.Conflict, d.ev.EvaluationError) as error:
            self.reply(409, {"error": str(error)})


def open_reader(path, pack):
    bridge = d.Bridge(pack)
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
    return bridge, path


class Readers:
    def __init__(self, path, packs, default):
        self.path, self.packs = Path(path), packs
        self.opened = {default: open_reader(self.path, packs[default])}
        self.lock = Lock()

    def get(self, key):
        with self.lock:
            if key not in self.opened:
                pack = self.packs[key]
                path = self.path.with_name(self.path.name + "." + pack["pack"] + ".sqlite")
                self.opened[key] = open_reader(path, pack)
            return self.opened[key]


def serve(path, port, pack=None):
    chinese = select_pack()
    selected = pack if pack is not None else chinese
    packs = {pack_key(chinese): chinese}
    for item in examples():
        built = compile_pack(item)
        key = pack_key(built)
        if key in packs:
            raise ValueError("Duplicate authored language direction.")
        packs[key] = built
    default = pack_key(selected)
    packs[default] = selected
    readers = Readers(path, packs, default)
    files = pilot_assets(chinese)
    pages = {True: files.pop("/"), False: ((PILOT / "reader.html").read_bytes(), "text/html; charset=utf-8")}
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.authority = f"127.0.0.1:{server.server_port}"
    server.packs, server.default, server.readers = packs, default, readers
    server.pages, server.assets, server.directory = pages, files, pack_directory(packs)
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
