"""Capture asset delivery and its actual server CSP; no browser-rendering claim."""
from html.parser import HTMLParser
from pathlib import Path

from fastapi.testclient import TestClient

from server import create_app


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []
        self.styles = []
        self.icons = []
        self.inline_style_count = 0

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if tag == 'script':
            self.scripts.append(data.get('src'))
        if tag == 'style':
            self.inline_style_count += 1
        if tag == 'link' and data.get('rel') == 'stylesheet':
            self.styles.append(data['href'])
        if tag == 'link' and data.get('rel') == 'icon':
            self.icons.append(data['href'])


def test_capture_assets_are_executable_under_the_actual_strict_server_policy(tmp_path):
    app = create_app(tmp_path / 'capture.sqlite3', 'http://testserver',
                     invite='', translation_key='')
    with TestClient(app) as client:
        page = client.get('/capture-demo.html')
        assert page.status_code == 200
        assets = Assets()
        assets.feed(page.text)
        assert assets.scripts == ['./capture-demo.js?v=capture-r3']
        assert assets.styles == ['./capture-demo.css?v=capture-r3']
        assert assets.inline_style_count == 0
        assert len(assets.icons) == 1
        policy = {parts[0]: parts[1:] for directive in
                  page.headers['content-security-policy'].split(';')
                  if (parts := directive.strip().split())}
        for directive in ('script-src', 'style-src'):
            assert "'self'" in policy[directive]
            assert "'unsafe-inline'" not in policy[directive]
            assert "'unsafe-eval'" not in policy[directive]
        assert policy['script-src-attr'] == ["'none'"]
        assert policy['frame-ancestors'] == ["'none'"]
        for relative, content_type in [(assets.scripts[0], 'javascript'),
                                       (assets.styles[0], 'text/css'),
                                       (assets.icons[0], 'image/png')]:
            response = client.get('/' + relative.removeprefix('./'))
            assert response.status_code == 200
            assert content_type in response.headers['content-type']
            assert response.headers['x-content-type-options'] == 'nosniff'
            assert response.content == (Path(__file__).resolve().parents[1] /
                                        'public' / relative.removeprefix('./').split('?')[0]).read_bytes()
        video = client.get('/capture-reels-demo.mp4', headers={'Range': 'bytes=0-31'})
        assert video.status_code == 206
        assert video.headers['content-type'] == 'video/mp4'
        assert len(video.content) == 32
