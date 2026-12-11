"""Catch missing catalogue records, broken local navigation and stale public assets."""
from html.parser import HTMLParser
from pathlib import Path
import json
import tempfile
import unittest

from build import build
from build_notes import build as build_notes


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.links = []
        self.resources = []
        self.catalog = ''
        self.reading_catalog = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if (element := attrs.get('id')):
            self.ids.append(element)
        if tag == 'a' and (url := attrs.get('href')):
            self.links.append(url.removeprefix('./'))
        if tag == 'script' and element == 'catalog-data':
            self.reading_catalog = True
        if tag in ('link', 'img', 'script'):
            url = attrs.get('src') or attrs.get('href')
            if url and not url.startswith('data:'):
                self.resources.append(url)

    def handle_endtag(self, tag):
        if tag == 'script':
            self.reading_catalog = False

    def handle_data(self, content):
        if self.reading_catalog:
            self.catalog += content


class PublicBuild(unittest.TestCase):
    def test_public_pages_link_each_other_and_serve_the_complete_bank(self):
        lab = Path(__file__).resolve().parents[1]
        source = lab / 'data/catalog.json'
        with tempfile.TemporaryDirectory() as temp:
            atlas = Path(temp) / 'index.html'
            notes = Path(temp) / 'notes.html'
            build(source, atlas)
            build_notes(lab, notes)
            parsed = []
            for path in (atlas, notes):
                html = path.read_text(encoding='utf-8')
                p = Page()
                p.feed(html)
                self.assertFalse(p.resources, p.resources)
                self.assertEqual(len(set(p.ids)), len(p.ids))
                self.assertIn('../', p.links)
                parsed.append(p)
            map_page, notes_page = parsed
            self.assertIn('notes.html', map_page.links)
            self.assertIn('index.html', notes_page.links)
            self.assertTrue({'questions', 'bank', 'evidence'}.issubset(notes_page.ids))
            expected = json.loads(source.read_text(encoding='utf-8'))['rows']
            observed = json.loads(map_page.catalog)['rows']
            self.assertEqual([(x['id'],x['position'],x['positionKind']) for x in observed],
                             [(x['id'],x['position'],x['positionKind']) for x in expected])


if __name__ == '__main__':
    unittest.main()
