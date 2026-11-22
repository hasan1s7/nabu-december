"""Build reproducible public dictionary shards from the official raw bulk dump.

python -m lexama.build_open_dictionary INPUT.jsonl.gz DOWNLOAD.json OUTPUT_DIR
Input may contain all languages; filter against Nabu's authoritative registry.
No crawling, credentials, third-party quotations, audio or images are imported.
"""
from collections import Counter
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import time
import zlib
from .open_dictionary import LANGUAGE_MAP, SHARDS, MAX_ENTRY_BYTES, lookup_key, shard_number


def compact_json(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()


def bounded_lines(stream):
    total = 0
    while True:
        raw = stream.readline(64 * 1024 * 1024 + 1)
        if not raw:
            return
        total += len(raw)
        if len(raw) > 64 * 1024 * 1024 or total > 40 * 1024**3:
            raise ValueError('Raw dictionary input exceeds its byte bound')
        yield raw


def convert(row):
    word, code, pos = row.get('word'), row.get('lang_code'), row.get('pos')
    if not all(isinstance(x, str) and x for x in (word, code, pos)) or row.get('source') == 'thesaurus':
        return None
    senses = []
    for index, original in enumerate(row.get('senses', [])):
        glosses = original.get('glosses', [])
        if not glosses or not all(isinstance(g, str) for g in glosses):
            continue
        sense = {k: original[k] for k in ('glosses', 'tags', 'topics', 'form_of', 'alt_of', 'links', 'raw_tags') if k in original}
        # Identity includes the page, POS and etymology, not just a normalized spelling.
        identity = [word, code, pos, row.get('etymology_number'), row.get('etymology_text'),
                    [f for f in row.get('forms', []) if 'canonical' in f.get('tags', [])], index, sense]
        sense['id'] = 'wikt-' + hashlib.sha256(compact_json(identity)).hexdigest()
        sense['gloss'] = glosses[-1]
        sense['definition'] = ' → '.join(glosses)
        senses.append(sense)
    if not senses:
        return None
    forms = [{k: f[k] for k in ('form', 'tags', 'source') if k in f}
             for f in row.get('forms', []) if isinstance(f.get('form'), str)]
    canonical = [f['form'] for f in forms if 'canonical' in f.get('tags', [])] or [word]
    aliases = {word, *canonical}
    aliases.update(f['form'] for f in forms if 'alternative' in f.get('tags', []) and 'romanization' not in f.get('tags', []))
    entry = {'word': word, 'language': code, 'languageName': row.get('lang', code), 'pos': pos,
        'canonicalForms': canonical, 'forms': forms, 'senses': senses,
        'etymologyNumber': row.get('etymology_number'), 'etymologyText': row.get('etymology_text')}
    raw = compact_json(entry)
    if len(raw) > MAX_ENTRY_BYTES:
        raise ValueError('Oversized entry; inspect it rather than silently dropping linguistic data')
    return entry, aliases, raw


def build(input_path, download_path, destination):
    from lexa_contracts import language_registry
    if {row['code'] for row in language_registry()} != set(LANGUAGE_MAP):
        raise ValueError('Language registry changed: add a reviewed source mapping')
    dest = Path(destination)
    dest.mkdir(parents=True, exist_ok=True)
    if any(dest.glob('*.lexdb')):
        raise ValueError('Use an empty destination; never overwrite a published snapshot')
    codes = {c for values in LANGUAGE_MAP.values() for c in values}
    connections = []
    for shard in range(SHARDS):
        conn = sqlite3.connect(dest / f'words-{shard:02d}.lexdb')
        conn.execute('PRAGMA journal_mode=OFF')
        conn.execute('PRAGMA synchronous=OFF')
        conn.execute('CREATE TABLE entries(lang TEXT NOT NULL,key TEXT NOT NULL,id TEXT NOT NULL,body BLOB NOT NULL, PRIMARY KEY(lang,key,id)) WITHOUT ROWID')
        connections.append(conn)
    stats = {c: Counter() for c in sorted(codes)}
    digest, count, started = hashlib.sha256(), 0, time.time()
    with gzip.open(input_path, 'rb') as stream:
        for raw in bounded_lines(stream):
            if len(raw) > 64 * 1024 * 1024:
                raise ValueError('Raw row exceeds bound')
            digest.update(raw)
            row = json.loads(raw)
            code = row.get('lang_code')
            if code not in codes:
                continue
            stat = stats[code]
            stat['inputRows'] += 1
            stat['examplesOmitted'] += sum(len(s.get('examples', [])) for s in row.get('senses', []))
            result = convert(row)
            if result is None:
                stat['rowsWithoutLexicalGloss'] += 1
                continue
            entry, aliases, encoded = result
            identity = hashlib.sha256(encoded).hexdigest()
            blob = zlib.compress(encoded, level=6)
            keys = {lookup_key(alias, code) for alias in aliases}
            inserted = False
            for key in sorted(keys):
                conn = connections[shard_number(code, key)]
                cursor = conn.execute('INSERT OR IGNORE INTO entries VALUES (?,?,?,?)', (code, key, identity, blob))
                inserted = inserted or cursor.rowcount > 0
                stat['indexedKeys'] += cursor.rowcount
            if inserted:
                stat['entries'] += 1
                stat['senses'] += len(entry['senses'])
                stat['forms'] += len(entry['forms'])
            else:
                stat['exactDuplicateRows'] += 1
            count += 1
            if count % 100000 == 0:
                for conn in connections: conn.commit()
                print(json.dumps({'entriesProcessed': count, 'elapsedSeconds': round(time.time()-started)}), flush=True)
    for conn in connections:
        conn.commit()
        for code, n in conn.execute('SELECT lang,COUNT(DISTINCT key) FROM entries GROUP BY lang'):
            stats[code]['distinctLookupKeys'] += n
        assert conn.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
        conn.execute('VACUUM')
        conn.close()
    from .reference_links import build_links
    link_stats = build_links(input_path, dest/'redirects.lexdb')
    for code, n in link_stats.items():
        stats[code]['referenceLinks'] = n
    download = json.loads(Path(download_path).read_text())
    if digest.hexdigest() != download['selectedRawSha256']:
        raise ValueError('Input differs from downloaded snapshot')
    files = {}
    for path in sorted(dest.glob('*.lexdb')):
        with path.open('rb') as stream:
            sha = hashlib.file_digest(stream, 'sha256').hexdigest()
        files[path.name] = {'bytes': path.stat().st_size, 'sha256': sha}
    source = {'id': 'enwiktionary-via-wiktextract', 'title': 'Wiktionary contributors · Wiktextract / Kaikki',
        'version': download['compressedSha256'], 'license': 'CC BY-SA 4.0',
        'licenseUrl': 'https://creativecommons.org/licenses/by-sa/4.0/',
        'permissionBasis': 'Wiktionary text reuse under CC BY-SA 4.0; attribution and share-alike retained',
        'url': download['url'], 'dumpDate': download.get('dumpDate', 'not recorded'), 'retrievedAt': download['retrievedAt'],
        'changes': 'Selected lexical fields; omitted quotations and media; generated IDs and normalized lookup indexes',
        'reviewStatus': 'Community-edited; no Nabu linguistic review or independent accuracy evaluation'}
    manifest = {'schemaVersion': 1, 'source': source, 'languageMap': LANGUAGE_MAP,
        'statistics': stats, 'files': files, 'download': download,
        'version': hashlib.sha256(compact_json({'files': files, 'source': source})).hexdigest(),
        'buildSeconds': round(time.time()-started, 2)}
    (dest / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'statistics': stats, 'bytes': sum(f['bytes'] for f in files.values()), 'buildSeconds': manifest['buildSeconds']}), flush=True)
    return manifest


if __name__ == '__main__':
    build(*sys.argv[1:])
