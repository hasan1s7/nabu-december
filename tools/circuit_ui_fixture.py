#!/usr/bin/env python3
"""Test-only JSON-lines bridge to the actual ASGI app and disposable SQLite.

No socket is opened. Cookies stay in TestClient. All accounts/data are synthetic
and the temporary database is removed when stdin closes or `close` is received.
Use only from integration tests, never as an application server.
"""
from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import uuid

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient
from server import create_app


def emit(value):
    sys.stdout.write(json.dumps(value, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def main():
    with tempfile.TemporaryDirectory(prefix='nabu-ui-synthetic-') as directory:
        app = create_app(Path(directory) / 'synthetic.sqlite3', 'http://testserver',
                         invite='', translation_key='')
        with TestClient(app, headers={'Origin': 'http://testserver'}) as client:
            number = 0

            def account():
                nonlocal number
                number += 1
                response = client.post('/api/register', json={
                    'handle': 'synthetic_ui_' + str(number), 'password': str(uuid.uuid4()) + '-test',
                })
                response.raise_for_status()
                result = response.json()
                return {'user': result['user'], 'csrf': result['csrf']}

            current = account()
            emit({'type': 'ready', 'origin': 'http://testserver', 'session': current,
                  'synthetic': True, 'opensNetworkSocket': False})
            for line in sys.stdin:
                command = None
                try:
                    command = json.loads(line)
                    identity = command['id']
                    if command.get('op') == 'close':
                        emit({'id': identity, 'closed': True})
                        break
                    if command.get('op') == 'switch-account':
                        current = account()
                        emit({'id': identity, 'session': current})
                        continue
                    if command.get('op', 'request') != 'request':
                        raise ValueError('Unknown fixture operation.')
                    path = command['path']
                    if not isinstance(path, str) or not path.startswith('/') or path.startswith('//'):
                        raise ValueError('Only relative application routes are accepted.')
                    method = command.get('method', 'GET').upper()
                    if method not in ('GET', 'POST', 'PUT', 'PATCH', 'DELETE'):
                        raise ValueError('Unsupported fixture method.')
                    headers = command.get('headers') or {}
                    headers['Origin'] = 'http://testserver'
                    body = command.get('body')
                    kwargs = {'headers': headers}
                    if body is not None:
                        kwargs['content'] = body if isinstance(body, str) else json.dumps(body)
                        headers.setdefault('Content-Type', 'application/json')
                    response = client.request(method, path, **kwargs)
                    emit({'id': identity, 'status': response.status_code, 'text': response.text,
                          'headers': {'content-type': response.headers.get('content-type', 'text/plain'),
                                      'cache-control': response.headers.get('cache-control', '')}})
                except Exception as error:
                    # Diagnostic details stay in the isolated test process; no
                    # body, password or token is included in error output.
                    emit({'id': command.get('id') if isinstance(command, dict) else None,
                          'fixtureError': type(error).__name__ + ': ' + str(error)[:400]})


if __name__ == '__main__':
    main()
