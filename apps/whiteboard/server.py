"""Private, single-designer whiteboard. Local drafts survive failed GitHub delivery."""
import base64
import hashlib
import html
import json
import os
import sqlite3
import subprocess
import threading
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
HERE = Path(__file__).resolve().parent
REPO = 'hasan1s7/nabu-december'
BASE = 'sandbox/patrick-whiteboard'
COLORS = ['#163e34', '#d35832', '#416cb5', '#977239']
LOCK = threading.Lock()
EMPTY = {'title': '', 'note': '', 'strokes': []}
MAX = 900000

def encoded(x):
    return json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()

def validate(d):
    if not isinstance(d, dict) or set(d) != set(EMPTY):
        raise ValueError('Invalid sketch.')
    for key, limit in [('title', 100), ('note', 4000)]:
        if not isinstance(d[key], str) or len(d[key]) > limit or any((ord(c) < 32 and c not in '\n\t' for c in d[key])):
            raise ValueError('Invalid text.')
    strokes = d['strokes']
    if not isinstance(strokes, list) or len(strokes) > 2000:
        raise ValueError('The board is full.')
    total = 0
    for s in strokes:
        if not isinstance(s, dict) or set(s) != {'color', 'width', 'points'} or s['color'] not in COLORS or (type(s['width']) is not int) or (s['width'] not in (3, 7, 14)):
            raise ValueError('Invalid pen.')
        pts = s['points']
        if not isinstance(pts, list) or not pts:
            raise ValueError('Empty stroke.')
        total += len(pts)
        if total > 45000:
            raise ValueError('The board is full.')
        for p in pts:
            if not isinstance(p, list) or len(p) != 2 or any((type(v) is not int or not 0 <= v <= hi for v, hi in zip(p, (1200, 720)))):
                raise ValueError('Invalid point.')
    return d

def svg(d):
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720">', '<title>' + html.escape(d['title'] or 'Sketch') + '</title><desc>' + html.escape(d['note']) + '</desc><rect width="1200" height="720" fill="#fffefa"/>']
    for s in d['strokes']:
        pts = s['points']
        if len(pts) == 1:
            x, y = pts[0]
            parts.append(f'''<circle cx="{x}" cy="{y}" r="{s['width'] / 2}" fill="{s['color']}"/>''')
        else:
            coords = ' '.join((f'{x},{y}' for x, y in pts))
            parts.append(f'''<polyline fill="none" stroke="{s['color']}" stroke-width="{s['width']}" stroke-linecap="round" stroke-linejoin="round" points="{coords}"/>''')
    return ''.join(parts) + '</svg>'

class RemoteError(Exception):
    pass

class Missing(Exception):
    pass

def api(path, method='GET', body=None):
    token = os.environ.get('GH_TOKEN') or os.environ.get('GITHUB_TOKEN')
    if not token:
        try:
            token = subprocess.check_output(['gh', 'auth', 'token'], stderr=subprocess.DEVNULL, text=True, timeout=5).strip()
        except (OSError, subprocess.SubprocessError):
            raise RemoteError('Draft saved. Sign in with gh auth login, then retry.')
    req = Request('https://api.github.com/repos/' + REPO + '/' + path, method=method, headers={'Authorization': 'Bearer ' + token, 'User-Agent': 'Nabu-Whiteboard', 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json'}, data=None if body is None else encoded(body))
    try:
        with urlopen(req, timeout=15) as res:
            return json.load(res)
    except HTTPError as e:
        if e.code == 404:
            raise Missing()
        raise RemoteError(f'GitHub returned {e.code}. Check repository write access and retry.')
    except (TimeoutError, URLError):
        raise RemoteError('GitHub did not confirm delivery. Retry this sketch.')

def publish(d, call=api):
    ident = hashlib.sha256(encoded(d)).hexdigest()[:27]
    branch = 'whiteboards/' + ident
    path = f'reports/{ident}/sketch.svg'
    query = f'pulls?state=all&head=hasan1s7:{branch}&base={BASE}'

    def receipt(pr):
        number = int(pr['number'])
        return {'id': ident, 'number': number, 'url': f'https://github.com/{REPO}/pull/{number}'}
    existing = call(query)
    if existing:
        return receipt(existing[0])
    try:
        call('git/ref/heads/' + branch)
    except Missing:
        base = call('git/ref/heads/' + BASE)['object']['sha']
        call('git/refs', 'POST', {'ref': 'refs/heads/' + branch, 'sha': base})
    raw = svg(d).encode()
    try:
        commit_sha = call('git/ref/heads/' + branch)['object']['sha']
        existing_file = call('contents/' + path + '?ref=' + commit_sha)
        expected = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\x00' + raw).hexdigest()
        if existing_file['sha'] != expected:
            raise RemoteError('A different drawing occupies this report path.')
    except Missing:
        result = call('contents/' + path, 'PUT', {'message': 'Save whiteboard sketch ' + ident, 'branch': branch, 'content': base64.b64encode(raw).decode()})
        commit_sha = result['commit']['sha']
    url = f'https://github.com/{REPO}/blob/{commit_sha}/{path}'
    note = '\n'.join(('    ' + line for line in (d['note'].strip() or 'Sketch only.').splitlines()))
    title = ' '.join(d['title'].split()) or 'Untitled sketch'
    pr = call('pulls', 'POST', {'title': 'Whiteboard handoff · ' + title, 'body': f'@hasan1s7 — a whiteboard request is ready.\n\n[Open the full drawing]({url})\n\n{note}\n\nSketch ID: `{ident}`', 'head': branch, 'base': BASE, 'draft': True})
    return receipt(pr)

class Stale(Exception):
    pass

class Board:

    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(path)) as c, c:
            c.execute('CREATE TABLE IF NOT EXISTS board(id INTEGER PRIMARY KEY, rev INTEGER, doc BLOB)')
            c.execute('INSERT OR IGNORE INTO board VALUES(1,0,?)', (encoded(EMPTY),))
            c.execute('CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY, result BLOB)')

    def load(self):
        with closing(sqlite3.connect(self.path)) as c:
            rev, doc = c.execute('SELECT rev,doc FROM board WHERE id=1').fetchone()
            ident = hashlib.sha256(doc).hexdigest()[:27]
            row = c.execute('SELECT result FROM receipts WHERE id=?', (ident,)).fetchone()
            return {'rev': rev, 'doc': json.loads(doc), 'receipt': json.loads(row[0]) if row else None}

    def save(self, rev, d):
        raw = encoded(validate(d))
        with closing(sqlite3.connect(self.path)) as c, c:
            c.execute('BEGIN IMMEDIATE')
            current, old = c.execute('SELECT rev,doc FROM board WHERE id=1').fetchone()
            if raw == old:
                return current
            if rev != current:
                raise Stale()
            c.execute('UPDATE board SET rev=rev+1,doc=? WHERE id=1', (raw,))
            return current + 1

    def submit(self, rev):
        with LOCK:
            snap = self.load()
            if snap['rev'] != rev:
                raise Stale()
            d = snap['doc']
            if not d['strokes'] and (not d['note'].strip()):
                raise ValueError('Draw or add a note first.')
            ident = hashlib.sha256(encoded(d)).hexdigest()[:27]
            with closing(sqlite3.connect(self.path)) as c, c:
                row = c.execute('SELECT result FROM receipts WHERE id=?', (ident,)).fetchone()
                if row:
                    return json.loads(row[0])
                receipt = publish(d)
                c.execute('INSERT INTO receipts VALUES(?,?)', (ident, encoded(receipt)))
                return receipt

class Handler(BaseHTTPRequestHandler):

    def log_message(self, *args):
        pass

    def reply(self, status, data, mime='application/json'):
        raw = data if isinstance(data, bytes) else encoded(data)
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(raw)

    def allowed(self, write=False):
        port = self.server.server_port
        local = {f'http://127.0.0.1:{port}', f'http://localhost:{port}'}
        origins = set(local)
        cloud = os.environ.get('CODESPACE_NAME')
        if cloud:
            origins.add(f"https://{cloud}-{port}.{os.environ.get('GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN', 'app.github.dev')}")
        host = self.headers.get('Host', '')
        return any((o.split('://')[1] == host for o in origins)) and (not write or self.headers.get('Origin') in origins)

    def do_GET(self):
        if not self.allowed():
            return self.reply(403, {})
        if self.path == '/health':
            return self.reply(200, {'ok': True})
        if self.path == '/api/draft':
            return self.reply(200, self.server.board.load())
        assets = {'/': ('index.html', 'text/html; charset=utf-8'), '/app.js': ('app.js', 'text/javascript'), '/style.css': ('style.css', 'text/css')}
        if self.path not in assets:
            return self.reply(404, {})
        name, mime = assets[self.path]
        self.reply(200, (HERE / name).read_bytes(), mime)

    def do_POST(self):
        if not self.allowed(True):
            return self.reply(403, {'error': 'Open the private board in its own tab.'})
        if self.path not in ('/api/draft', '/api/report'):
            return self.reply(404, {})
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= MAX or self.headers.get_content_type() != 'application/json':
                raise ValueError('Invalid request.')
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict) or type(body.get('rev')) is not int:
                raise ValueError('Invalid revision.')
            if self.path == '/api/draft':
                return self.reply(200, {'rev': self.server.board.save(body['rev'], body.get('doc'))})
            self.reply(200, self.server.board.submit(body['rev']))
        except Stale:
            self.reply(409, {'error': 'Another tab saved a newer draft. Download your sketch before reloading.'})
        except (ValueError, RecursionError):
            self.reply(400, {'error': 'Check the drawing size, title and note.'})
        except Missing:
            self.reply(502, {'error': 'Check access to the private sandbox branch. Your draft is saved.'})
        except RemoteError as e:
            self.reply(502, {'error': str(e)})
if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 8787), Handler)
    server.board = Board(HERE / 'draft.sqlite3')
    print('Whiteboard: http://127.0.0.1:8787', flush=True)
    server.serve_forever()
