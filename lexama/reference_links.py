"""Preserve source-declared redirects and Chinese orthographic variants."""
import gzip
import json
from pathlib import Path
import sqlite3
from .open_dictionary import LANGUAGE_MAP, lookup_key


def build_links(raw_path, output):
    if Path(output).exists():
        raise ValueError('Reference destination already exists')
    codes = {c for values in LANGUAGE_MAP.values() for c in values}
    conn = sqlite3.connect(output)
    conn.execute('CREATE TABLE links(lang TEXT,key TEXT,target TEXT,sourceWord TEXT,kind TEXT,PRIMARY KEY(lang,key,target,sourceWord,kind)) WITHOUT ROWID')
    count = 0
    from .build_open_dictionary import bounded_lines
    with gzip.open(raw_path, 'rb') as stream:
        for raw in bounded_lines(stream):
            if not any(token in raw for token in (b'"redirects"', b'Simplified-Chinese', b'Traditional-Chinese')):
                continue
            row = json.loads(raw)
            code, word = row.get('lang_code'), row.get('word')
            if code not in codes or not isinstance(word, str):
                continue
            links = [(word, target, 'source-redirect') for target in row.get('redirects', []) if isinstance(target, str)]
            links += [(f['form'], word, 'source-spelling-variant') for f in row.get('forms', [])
                      if isinstance(f.get('form'), str) and set(f.get('tags', [])).intersection(('Simplified-Chinese', 'Traditional-Chinese'))]
            for origin, target, kind in links:
                if not target or len(target) > 512 or len(origin) > 512 or origin == target:
                    continue
                conn.execute('INSERT OR IGNORE INTO links VALUES (?,?,?,?,?)', (code, lookup_key(origin, code), target, word, kind))
            count += 1
            if count % 10000 == 0:
                conn.commit()
    conn.commit()
    counts = dict(conn.execute('SELECT lang,COUNT(*) FROM links GROUP BY lang'))
    assert conn.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
    conn.execute('VACUUM')
    conn.close()
    return counts
