#!/usr/bin/env python3
"""Build the recovered Lexa reader, preserving the supplied immutable reference."""
from pathlib import Path
import argparse
import hashlib
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MODULES = ['10-core.js', '20-state-and-library.js', '30-views.js', '40-claude.js',
           '50-tutorial.js', '60-system-language.js', '70-events.js']


def reference():
    src = ROOT / 'lexa/recovered/src'
    read = lambda name: (src / name).read_bytes()
    page = read('00-page-head.html') + read('01-styles.css') + read('02-page-body.html') + read(MODULES[0])
    page += b'\n' + b''.join(read(name) + b'\n' for name in MODULES[1:]) + b'</script>\n</body>\n</html>\n'
    original = (ROOT / 'lexa/reference/index.html').read_bytes()
    if page != original:
        raise SystemExit('Recovered reference differs from the supplied index.html.')
    return hashlib.sha256(page).hexdigest()


def build(check=False, standalone=None):
    src = ROOT / 'lexa/src'
    read = lambda name: (src / name).read_text(encoding='utf-8')
    head, body = read('00-page-head.html'), read('02-page-body.html')
    assert head.endswith('<style>') and body.startswith('</style>') and body.endswith('<script>')
    page = head[:-len('<style>')] + '<link rel="stylesheet" href="/lexa.css">' + body[len('</style>'):-len('<script>')]
    page += '<script defer src="/lexa.js"></script>\n</body>\n</html>\n'
    css = read('01-styles.css') + '\n' + read('81-nabu.css')
    entry = read('00-imports.js') + '\n'.join(read(name) for name in MODULES + ['80-nabu.js', '82-accessibility.js', '83-puzzles.js'])
    with tempfile.TemporaryDirectory(prefix='lexa-build-') as temp:
        js = Path(temp) / 'lexa.js'
        subprocess.run([str(ROOT / 'node_modules/.bin/esbuild'), '--bundle', '--format=iife', '--target=es2022',
                        '--sourcefile=lexa-entry.js', '--log-level=warning', '--outfile=' + str(js)],
                       input=entry.encode('utf-8'), cwd=ROOT, check=True)
        javascript = js.read_bytes()
        # A new HTML response must select the current assets even when a browser
        # still has an older heuristic cache entry for the constant file names.
        page = page.replace('href="/lexa.css"', 'href="/lexa.css?v=' + hashlib.sha256(css.encode('utf-8')).hexdigest()[:12] + '"')
        page = page.replace('src="/lexa.js"', 'src="/lexa.js?v=' + hashlib.sha256(javascript).hexdigest()[:12] + '"')
        if standalone:
            offline = re.sub(r'<link[^>]+href="https?://[^>]+>', '', page)
            offline = offline.replace('<html ', '<html data-standalone ')
            offline = re.sub(r'<link rel="stylesheet" href="/lexa.css[^"]*">', lambda _: '<style>' + css + '</style>', offline)
            js_text = re.sub(r'</script', lambda _: r'<\/script', javascript.decode(), flags=re.I)
            offline = re.sub(r'<script defer src="/lexa.js[^"]*"></script>', lambda _: '<script>' + js_text + '</script>', offline)
            Path(standalone).write_text(offline, encoding='utf-8')
        outputs = {'lexa.html': page.encode('utf-8'), 'lexa.css': css.encode('utf-8'), 'lexa.js': javascript}
        for name, content in outputs.items():
            target = ROOT / 'public' / name
            if check:
                if not target.exists() or target.read_bytes() != content:
                    raise SystemExit(name + ' is stale. Run python tools/build_lexa.py.')
            else:
                target.write_bytes(content)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--reference-check', action='store_true')
    parser.add_argument('--standalone', type=Path)
    args = parser.parse_args()
    digest = reference()
    if not args.reference_check:
        build(args.check, args.standalone)
    print('Lexa reference verified: ' + digest)
    if not args.reference_check:
        print('Lexa public assets ' + ('verified.' if args.check else 'built.'))
