"""Rebuild the offline reader and check that both graphs and the bank describe the same entries."""
from html.parser import HTMLParser
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())


class Reader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []
        self.ids = []
        self.dots = {'plane': [], 'spectrum': []}
        self.rows = []
        self.asset_urls = []
        self.questions = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        element = attrs.get('id')
        if element:
            self.ids.append(element)
        ancestors = {item[1] for item in self.stack}
        if tag == 'circle' and 'bank-point' in attrs.get('class', '').split():
            for name in self.dots.keys() & ancestors:
                self.dots[name].append(attrs['data-id'])
        if tag == 'tr' and 'data-id' in attrs and 'catalogue' in ancestors:
            self.rows.append(attrs['data-id'])
        if 'qrow' in attrs.get('class', '').split() and 'questions' in ancestors:
            self.questions.append(element)
        if tag in {'script', 'link', 'img', 'iframe', 'source'}:
            url = attrs.get('src') or attrs.get('href')
            if url and not url.startswith('data:'):
                self.asset_urls.append(url)
        if tag not in VOID:
            self.stack.append((tag, element))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break


def check(condition, message):
    if not condition:
        raise ValueError(message)


def main():
    reader = ROOT / 'Nabu-Consume-Produce.html'
    with TemporaryDirectory() as temp:
        rebuilt = Path(temp) / 'reader.html'
        subprocess.run([sys.executable, str(ROOT / 'build_reader.py'), '--out', str(rebuilt)], check=True)
        check(rebuilt.read_bytes() == reader.read_bytes(), 'Generated HTML differs from committed file')
    p = Reader()
    p.feed(reader.read_text(encoding='utf-8'))
    catalog = json.loads((ROOT / 'data/catalog.json').read_text(encoding='utf-8'))
    register = json.loads((ROOT / 'research/questions.json').read_text(encoding='utf-8'))
    rows = sorted(catalog['rows'], key=lambda r: (
        r['positionKind'] in ('workflow-marker', 'unresolved-marker'), r['position'], r['order'], r['id']))
    expected = [row['id'] for row in rows]
    for view, actual in p.dots.items():
        check(sorted(actual) == sorted(expected), 'Incomplete or duplicated exercise in ' + view)
    check(p.rows == expected, 'The bank and the catalogue order differ')
    check(p.questions == [q['id'] for phase in register['phases'] for q in register['questions']
                          if q['phase'] == phase['id']], 'A question disappeared or changed phase in the reader')
    check(len(set(p.ids)) == len(p.ids), 'Reader contains duplicate HTML element IDs')
    check(not p.asset_urls, 'The offline reader depends on another file')
    print(f'Verified reproducible offline reader, both graphs, {len(p.rows)} entries and {len(p.questions)} questions.')


if __name__ == '__main__':
    main()
