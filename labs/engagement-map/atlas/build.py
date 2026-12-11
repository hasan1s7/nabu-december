"""Build the standalone Nabu Exercise Atlas from the v1 engagement map catalogue."""
import argparse
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def public_catalog(catalog):
    names = ('id', 'label', 'family', 'position', 'range', 'status', 'positionKind',
             'reason', 'cueRoles', 'responseRoles', 'x', 'y', 'order')
    rows = [{key: row[key] for key in names} for row in catalog['rows']]
    return {'revision': catalog['revision'], 'rows': rows}


def build(catalog, dest):
    data = public_catalog(json.loads(catalog.read_text(encoding='utf-8')))
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    icon = base64.b64encode((ROOT / 'nabu-icon.svg').read_bytes()).decode('ascii')
    page = (ROOT / 'atlas.template.html').read_text(encoding='utf-8')
    for marker, value in {'__ICON__': 'data:image/svg+xml;base64,' + icon,
                          '__STYLES__': (ROOT / 'atlas.css').read_text(encoding='utf-8'),
                          '__CATALOG__': payload,
                          '__SCRIPT__': (ROOT / 'atlas.js').read_text(encoding='utf-8')}.items():
        page = page.replace(marker, value)
    dest.parent.mkdir(exist_ok=True, parents=True)
    dest.write_text(page, encoding='utf-8')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--catalog', type=Path, required=True)
    p.add_argument('--out', type=Path, default=ROOT / 'index.html')
    args = p.parse_args()
    build(args.catalog, args.out)
