"""Actual ASGI page headers/meta; no external media or device is contacted."""
import re

from fastapi.testclient import TestClient

from server import create_app
from circuit_media import media_url


def directives(policy):
    return {parts[0]: parts[1:] for entry in policy.split(';')
            if (parts := entry.strip().split())}


def test_reader_header_and_meta_allow_declared_media_without_remote_scripts(tmp_path):
    app = create_app(tmp_path / 'media-policy.sqlite3', 'http://testserver',
                     invite='', translation_key='')
    with TestClient(app) as client:
        response = client.get('/learn')
        assert response.status_code == 200
        meta = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)">', response.text)
        assert meta
        policies = [directives(meta[1]), directives(response.headers['content-security-policy'])]
        for policy in policies:
            for source in ("'self'", 'blob:', 'https:', 'http://localhost:*', 'http://127.0.0.1:*'):
                assert source in policy['media-src']
            assert 'http:' not in policy['media-src'] and '*' not in policy['media-src']
            for broad_source in ('https:', '*', "'unsafe-inline'", "'unsafe-eval'"):
                assert broad_source not in policy['script-src']
            assert policy['connect-src'] == ["'self'", 'https://api.mymemory.translated.net']
        assert policies[1]['frame-ancestors'] == ["'none'"]
        for address in ('https://media.example/song.mp3', 'http://localhost:8989/song.mp3', 'http://127.0.0.1:8989/song.mp3'):
            assert media_url(address) == address
