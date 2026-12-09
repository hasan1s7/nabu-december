"""Run two real, isolated WebKitGTK browsers against a temporary SQLite journal.

On a graphical display: python3 tests/journal_browser.py --browser /path/to/MiniBrowser
On a headless machine: xvfb-run -a python3 tests/journal_browser.py --browser /path/to/MiniBrowser
Requires Python 3, WebKitGTK MiniBrowser, and Node with node:sqlite on PATH.
"""
import argparse
import http.client
import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from queue import Empty, Queue
from threading import Thread

TESTS = Path(__file__).resolve().parent
JOURNAL = TESTS.parent / 'labs/decision-desk/word-card/journal-server.mjs'


def fixture(remote):
    prefix = '/' + secrets.token_urlsafe(24) + '/'
    state = {'mode': 'online'}
    results = Queue()

    class Proxy(BaseHTTPRequestHandler):
        def handle(self):
            try:
                super().handle()
            except (BrokenPipeError, ConnectionResetError):
                pass  # Browser navigation can cancel a pending asset request.

        def log_message(self, *_):
            pass  # The pairing key and ephemeral fixture path belong to this run.

        def reply(self, code, body=b'{}', content_type='application/json', headers=()):
            self.send_response(code)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(body)))
            for name, value in headers:
                self.send_header(name, value)
            self.end_headers()
            self.wfile.write(body)

        def handle_fixture(self, path, body):
            if path.startswith('run?'):
                self.reply(200, b'<meta charset=utf-8><iframe width="320" height="750"></iframe>'
                           b'<script type="module" src="scenario.mjs"></script>', 'text/html')
            elif path == 'scenario.mjs':
                self.reply(200, (TESTS / 'aligned-journal-browser.mjs').read_bytes(), 'application/javascript')
            elif path == 'fault':
                state.update(json.loads(body))
                self.reply(200)
            elif path == 'calendar':
                state['calendar'] = json.loads(body)['text']
                self.reply(200)
            elif path == 'profile':
                self.reply(200, json.dumps({k: state[k] for k in ('key', 'calendar')}).encode())
            elif path == 'done':
                results.put(json.loads(body))
                self.reply(200)
            else:
                self.reply(404)

        def proxy(self):
            body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
            if self.path.startswith(prefix):
                return self.handle_fixture(self.path[len(prefix):], body)
            writing = self.command == 'POST' and self.path == '/api/aligned/events'
            if writing and state['mode'] == 'offline':
                return self.reply(503, b'{"error":"Simulated offline writes"}')
            headers = dict(self.headers)
            headers['Host'] = f'127.0.0.1:{remote}'
            if headers.get('Origin') == f'http://127.0.0.1:{self.server.server_port}':
                headers['Origin'] = 'http://' + headers['Host']
            conn = http.client.HTTPConnection('127.0.0.1', remote, timeout=10)
            try:
                conn.request(self.command, self.path, body=body, headers=headers)
                upstream = conn.getresponse()
                data = upstream.read()
                if writing and state['mode'] == 'lose-ack' and upstream.status == 200:
                    state['mode'] = 'retried'
                    return self.reply(503, b'{"error":"Simulated lost acknowledgement"}')
                ignored = {'connection', 'content-length', 'content-type', 'date', 'server', 'transfer-encoding'}
                forwarded = [(k, v) for k, v in upstream.getheaders() if k.lower() not in ignored]
                self.reply(upstream.status, data, upstream.getheader('Content-Type', 'application/octet-stream'), forwarded)
            finally:
                conn.close()

        do_GET = do_POST = do_DELETE = proxy

    server = ThreadingHTTPServer(('127.0.0.1', 0), Proxy)
    return server, f'http://127.0.0.1:{server.server_port}{prefix}run', results, state


def stop(process):
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


def run(browser):
    with tempfile.TemporaryDirectory(prefix='nabu-journal-browser-') as temp:
        journal = subprocess.Popen(['node', JOURNAL, '--port', '0', '--db', Path(temp) / 'journal.sqlite'],
                                   stdout=subprocess.PIPE, text=True)
        try:
            banner = journal.stdout.readline()
            match = re.search(r'127\.0\.0\.1:(\d+)/word-card/', banner)
            if not match:
                raise RuntimeError('Journal server failed to start. Check the Node version.')
            proxy, url, results, state = fixture(int(match[1]))
            with proxy:
                Thread(target=proxy.serve_forever, daemon=True).start()
                try:
                    for device in (1, 2):
                        root = Path(temp) / str(device)
                        root.mkdir()
                        env = {**os.environ, 'XDG_CONFIG_HOME': str(root / 'config'),
                               'XDG_DATA_HOME': str(root / 'data'), 'XDG_CACHE_HOME': str(root / 'cache')}
                        proc = subprocess.Popen([browser, f'{url}?device={device}'], env=env, stderr=subprocess.DEVNULL)
                        try:
                            result = results.get(timeout=90)
                            for step in result['report']:
                                print(f'Browser {device}: {step}', flush=True)
                            if result.get('error'):
                                raise RuntimeError(f"Browser {device}: {result['error']}")
                        except Empty as error:
                            raise RuntimeError(f'Browser {device} timed out. Check the display and MiniBrowser path.') from error
                        finally:
                            stop(proc)
                    if state['mode'] != 'retried':
                        raise RuntimeError('No acknowledgement was dropped during the simulation.')
                finally:
                    proxy.shutdown()
        finally:
            stop(journal)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--browser', default=shutil.which('MiniBrowser'), help='WebKitGTK MiniBrowser executable')
    args = parser.parse_args()
    if not args.browser:
        parser.error('Pass --browser /path/to/MiniBrowser or put MiniBrowser on PATH.')
    run(args.browser)
