import base64
import hashlib
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch
from xml.etree import ElementTree

import server


def sketch(note='Move the recall ring here.'):
    return {'title': 'Water <水>', 'note': note, 'strokes': [
        {'color': server.COLORS[0], 'width': 7, 'points': [[10, 20], [1200, 720]]},
        {'color': server.COLORS[1], 'width': 3, 'points': [[0, 0]]}]}


class RepositoryFixture:
    """Simulates GitHub at the transport boundary, including a lost response."""
    def __init__(self):
        self.branches = {server.BASE: 'a' * 40}
        self.files = {}
        self.pulls = []
        self.lose_reply = False

    def __call__(self, path, method='GET', body=None):
        if path.startswith('pulls?'):
            from urllib.parse import parse_qs, urlparse
            query = parse_qs(urlparse(path).query)
            return [pr for pr in self.pulls if query['head'] == ['hasan1s7:' + pr['head']]
                    and query['base'] == [pr['base']]]
        if path.startswith('git/ref/heads/'):
            name = path.removeprefix('git/ref/heads/')
            if name not in self.branches:
                raise server.Missing()
            return {'object': {'sha': self.branches[name]}}
        if path == 'git/refs' and method == 'POST':
            self.branches[body['ref'].removeprefix('refs/heads/')] = body['sha']
            return {}
        if path.startswith('contents/') and method == 'PUT':
            raw = base64.b64decode(body['content'])
            sha = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
            commit = hashlib.sha1(b'fixture commit ' + raw).hexdigest()
            self.files[path, commit] = raw, sha
            self.branches[body['branch']] = commit
            return {'commit': {'sha': commit}}
        if path.startswith('contents/'):
            key = tuple(path.split('?ref='))
            if key not in self.files:
                raise server.Missing()
            return {'sha': self.files[key][1]}
        if path == 'pulls' and method == 'POST':
            pr = dict(body, number=len(self.pulls) + 1)
            self.pulls.append(pr)
            if self.lose_reply:
                self.lose_reply = False
                raise server.RemoteError('GitHub did not confirm delivery.')
            return pr
        raise AssertionError((method, path))


class BoardTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'board.sqlite3'
        self.board = server.Board(self.path)

    def test_reopen_with_exact_draft(self):
        self.board.save(0, sketch())
        self.assertEqual(server.Board(self.path).load(), {'rev': 1, 'doc': sketch(), 'receipt': None})

    def test_stale_and_idempotent_save(self):
        self.assertEqual(self.board.save(0, sketch()), 1)
        self.assertEqual(self.board.save(0, sketch()), 1)
        with self.assertRaises(server.Stale):
            self.board.save(0, sketch('older tab'))
        with self.assertRaises(server.Stale):
            self.board.submit(0)
        self.assertEqual(self.board.load()['doc'], sketch())

    def test_blank_and_invalid_input(self):
        with self.assertRaises(ValueError):
            self.board.submit(0)
        for value in ([-1, 2], [0, 721], [1.5, 1], [True, 2]):
            doc = sketch()
            doc['strokes'][0]['points'] = [value]
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.board.save(0, doc)
        self.assertEqual(self.board.load()['rev'], 0)

    def test_confirmed_delivery_and_deduplication_after_lost_response(self):
        remote = RepositoryFixture()
        remote.lose_reply = True
        send = server.publish
        self.board.save(0, sketch())
        with patch.object(server, 'publish', side_effect=lambda doc: send(doc, remote)):
            with self.assertRaises(server.RemoteError):
                self.board.submit(1)
            self.assertIsNone(self.board.load()['receipt'])
            report = self.board.submit(1)
            self.assertEqual(server.Board(self.path).submit(1), report)
            self.assertEqual(self.board.load()['receipt'], report)
            self.board.save(1, sketch('A different idea'))
            self.assertIsNone(self.board.load()['receipt'])
            self.assertEqual(self.board.submit(2)['number'], 2)
        pr = remote.pulls[0]
        self.assertEqual(len(remote.pulls), 2)
        self.assertTrue(pr['draft'])
        self.assertEqual(pr['base'], server.BASE)
        self.assertIn('@hasan1s7', pr['body'])
        self.assertIn(sketch()['note'], pr['body'])
        commit = remote.branches[pr['head']]
        self.assertIn('/blob/' + commit + '/', pr['body'])
        raw = remote.files['contents/reports/' + report['id'] + '/sketch.svg', commit][0]
        drawing = ElementTree.fromstring(raw)
        self.assertEqual(drawing.find('{*}title').text, sketch()['title'])
        self.assertEqual(drawing.find('{*}desc').text, sketch()['note'])
        self.assertEqual(len(drawing.findall('{*}polyline')), 1)
        self.assertEqual(len(drawing.findall('{*}circle')), 1)

    def test_failure_retains_draft_without_receipt(self):
        self.board.save(0, sketch())
        with patch.object(server, 'publish', side_effect=server.RemoteError('Denied')):
            with self.assertRaises(server.RemoteError):
                self.board.submit(1)
        self.assertEqual(server.Board(self.path).load(), {'rev': 1, 'doc': sketch(), 'receipt': None})

    def test_note_only_submission(self):
        self.board.save(0, dict(server.EMPTY, note='Adjust the line spacing.'))
        send = server.publish
        with patch.object(server, 'publish', side_effect=lambda doc: send(doc, RepositoryFixture())):
            self.assertEqual(self.board.submit(1)['number'], 1)

    def test_private_http_origins(self):
        http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        http.board = self.board
        threading.Thread(target=http.serve_forever, daemon=True).start()
        self.addCleanup(http.server_close)
        self.addCleanup(http.shutdown)
        port = http.server_port
        url = f'http://127.0.0.1:{port}'
        def save(origin, host):
            req = Request(url + '/api/draft', data=server.encoded({'rev': 0, 'doc': sketch()}),
                          headers={'Host': host, 'Origin': origin, 'Content-Type': 'application/json'})
            with urlopen(req) as response:
                return json.load(response)
        with self.assertRaises(HTTPError) as failure:
            save('https://other.example', f'localhost:{port}')
        self.assertEqual(failure.exception.code, 403)
        with self.assertRaises(HTTPError) as failure:
            save(url, 'other.example')
        self.assertEqual(failure.exception.code, 403)
        with patch.dict(os.environ, {'CODESPACE_NAME': 'quiet-tree', 'GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN': 'app.github.dev'}):
            host = f'quiet-tree-{port}.app.github.dev'
            self.assertEqual(save('https://' + host, host)['rev'], 1)


if __name__ == '__main__':
    unittest.main()
