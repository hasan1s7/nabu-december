"""Stream an authorized, explicitly mapped JSONL export into a private staging index.

This is Lexama's input contract, not a claim about Doha's unpublished export format.
No networking, website scraping, inferred licenses, training or learner writes.
"""
from collections import Counter
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import tempfile

from lexa_contracts import language_registry, utf16_slice
from lexama.lexicon import canonical, marks

SCHEMA = 1
MAX_LINE = 2 * 1024 * 1024
MAX_ROWS = 1_000_000
MAX_BYTES = 4 * 1024**3
USES = {'index', 'nabu-retrieval', 'training', 'redistribution'}


def load_json(value):
    def pairs(items):
        result = {}
        for key, item in items:
            if key in result:
                raise ValueError('Duplicate JSON field: ' + key)
            result[key] = item
        return result
    return json.loads(value, object_pairs_hook=pairs,
                      parse_constant=lambda x: (_ for _ in ()).throw(ValueError('Non-finite JSON number')))


def required_text(obj, key, maximum=4000):
    value = obj.get(key)
    if not isinstance(value, str) or not value.strip() or len(value) > maximum:
        raise ValueError('Missing or invalid ' + key)
    value.encode('utf8')  # reject unpaired Unicode surrogates
    return value


def authorize(manifest, purpose):
    if purpose not in USES:
        raise ValueError('Unknown use scope')
    if not isinstance(manifest, dict) or manifest.get('schemaVersion') != SCHEMA:
        raise ValueError('Unsupported manifest')
    source, authorization = manifest.get('source'), manifest.get('authorization')
    if not isinstance(source, dict) or not isinstance(authorization, dict):
        raise ValueError('Source and authorization metadata are required')
    for key in ('id', 'title', 'version', 'reference'):
        required_text(source, key)
    if authorization.get('status') != 'recorded':
        raise ValueError('No authorization recorded; ingestion was not started')
    required_text(authorization, 'reference')
    required_text(authorization, 'recordedBy')
    permitted = authorization.get('permittedUses')
    if not isinstance(permitted, list) or any(not isinstance(p, str) or p not in USES for p in permitted):
        raise ValueError('Invalid permitted-use list')
    if 'index' not in permitted or purpose not in permitted:
        raise ValueError('Requested use is not included in recorded permission')
    return source


def valid_date(value):
    if not isinstance(value, dict):
        return False
    if not isinstance(value.get('label'), str) or not value['label'].strip():
        return False
    if value.get('calendar') not in ('gregorian', 'hijri', 'unknown'):
        return False
    lo, hi, precision = value.get('fromYear'), value.get('toYear'), value.get('precision')
    year = lambda n: type(n) is int and -10000 <= n <= 10000
    if precision == 'unknown':
        return lo is None and hi is None
    if value['calendar'] == 'unknown':
        return False
    if precision == 'before':
        return lo is None and year(hi)
    if precision == 'after':
        return year(lo) and hi is None
    return (precision in ('exact', 'range') and year(lo) and year(hi) and lo <= hi
            and (precision != 'exact' or lo == hi))


def inspect_record(row):
    """Validate shape; report evidence omissions without inventing replacements."""
    if not isinstance(row, dict):
        raise ValueError('Each JSONL row must be an object')
    for key in ('id', 'sourceEntryId', 'lemma', 'pos', 'language', 'variety', 'definition'):
        required_text(row, key)
    if row['language'] not in {r['code'] for r in language_registry()}:
        raise ValueError('Unregistered language')
    if len(row['id']) > 240 or len(row['sourceEntryId']) > 240:
        raise ValueError('Entry identity too long')
    # Root is optional and never used to merge senses or assign a modern variety.
    if row.get('root') is not None and (not isinstance(row['root'], str) or len(row['root']) > 100):
        raise ValueError('Invalid root metadata')
    issues = set()
    review = row.get('review')
    if not isinstance(review, dict) or review.get('status') != 'reviewed':
        issues.add('review-not-recorded')
    elif any(not isinstance(review.get(k), str) or not review[k].strip() for k in ('reviewer', 'reference')):
        issues.add('review-provenance-missing')
    attestations = row.get('attestations', [])
    if not isinstance(attestations, list) or len(attestations) > 256:
        raise ValueError('Invalid attestation collection')
    if not attestations:
        issues.add('attestation-missing')
    for witness in attestations:
        if not isinstance(witness, dict):
            raise ValueError('Attestation must be an object')
        text = witness.get('text')
        if not isinstance(text, str) or not text.strip() or len(text) > 24000:
            issues.add('attestation-text-invalid')
        if witness.get('kind') != 'attested':
            issues.add('constructed-or-unknown-evidence')
        for key in ('reference', 'locator', 'attribution'):
            if not isinstance(witness.get(key), str) or not witness[key].strip():
                issues.add('attestation-' + key + '-missing')
        date = witness.get('date')
        if not valid_date(date):
            issues.add('date-invalid')
        elif date['precision'] == 'unknown':
            issues.add('date-unknown')
        elif not isinstance(date.get('basis'), str) or not date['basis'].strip():
            issues.add('date-basis-missing')
        occurrence = witness.get('occurrence')
        if not isinstance(occurrence, dict):
            issues.add('occurrence-missing')
        else:
            try:
                a, b = occurrence.get('start'), occurrence.get('end')
                if type(a) is not int or type(b) is not int or a >= b:
                    raise ValueError('Invalid span')
                exact = utf16_slice(text, a, b)
                if exact != occurrence.get('text'):
                    raise ValueError('Occurrence differs from original')
            except (ValueError, TypeError, AttributeError):
                issues.add('occurrence-invalid')
    # Metadata can be forged or mistaken. A complete record is not certification.
    return sorted(issues)


DDL = '''
CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE entries (
 id TEXT PRIMARY KEY, source_entry_id TEXT NOT NULL, lemma TEXT NOT NULL,
 lemma_key TEXT NOT NULL, language TEXT NOT NULL, pos TEXT NOT NULL, variety TEXT NOT NULL,
 quality_status TEXT NOT NULL, issues_json TEXT NOT NULL,
 payload_json TEXT NOT NULL, raw_json BLOB NOT NULL, raw_sha256 TEXT NOT NULL);
CREATE INDEX lexical_lookup ON entries
 (quality_status, language, variety, pos, lemma_key, id);
'''


def ingest(manifest_path, rows_path, destination, purpose='index', *, max_rows=MAX_ROWS):
    manifest_path, rows_path, destination = map(Path, (manifest_path, rows_path, destination))
    if manifest_path.stat().st_size > 65536:
        raise ValueError('Manifest too large')
    manifest_raw = manifest_path.read_bytes()
    manifest = load_json(manifest_raw.decode('utf8'))
    source = authorize(manifest, purpose)  # before opening the lexical export
    if destination.exists():
        raise ValueError('Destination exists; choose a new versioned database')
    if type(max_rows) is not int or not 1 <= max_rows <= MAX_ROWS:
        raise ValueError('Invalid row bound')
    if not destination.parent.is_dir():
        raise ValueError('Destination directory must already exist')
    handle, temporary = tempfile.mkstemp(prefix='.lexama-staging-', suffix='.sqlite3', dir=destination.parent)
    os.close(handle)
    digest, issues, count, complete, byte_count = hashlib.sha256(), Counter(), 0, 0, 0
    try:
        with closing(sqlite3.connect(temporary)) as conn, rows_path.open('rb') as stream:
            conn.executescript(DDL)
            while True:
                raw = stream.readline(MAX_LINE + 1)
                if not raw:
                    break
                byte_count += len(raw)
                if len(raw) > MAX_LINE or byte_count > MAX_BYTES:
                    raise ValueError('Export exceeds the byte bound')
                digest.update(raw)
                if not raw.strip():
                    continue
                count += 1
                if count > max_rows:
                    raise ValueError('Export exceeds the row bound')
                row = load_json(raw.decode('utf8'))
                record_issues = inspect_record(row)
                issues.update(record_issues)
                status = 'metadata-complete' if not record_issues else 'needs-review'
                complete += not record_issues
                try:
                    conn.execute('INSERT INTO entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
                        (row['id'], row['sourceEntryId'], row['lemma'], canonical(row['lemma']),
                         row['language'], row['pos'], row['variety'], status,
                         json.dumps(record_issues), json.dumps(row, ensure_ascii=False),
                         raw, hashlib.sha256(raw).hexdigest()))
                except sqlite3.IntegrityError as exc:
                    raise ValueError('Duplicate sense ID at row ' + str(count)) from exc
                if count % 1000 == 0:
                    conn.commit()
            if count == 0:
                raise ValueError('No lexical records in export')
            report = {'schemaVersion': SCHEMA, 'source': source, 'records': count,
                      'metadataComplete': complete, 'needsReview': count-complete,
                      'issueCounts': dict(issues), 'inputBytes': byte_count,
                      'inputSha256': digest.hexdigest(),
                      'manifestSha256': hashlib.sha256(manifest_raw).hexdigest(),
                      'requestedUse': purpose, 'rightsIndependentlyVerified': False,
                      'linguisticAccuracyEstablished': False, 'dohaParityEstablished': False,
                      'learnerEvidenceCreated': False, 'productionProviderInstalled': False}
            conn.executemany('INSERT INTO metadata VALUES (?,?)',
                [('manifest', json.dumps(manifest, ensure_ascii=False)), ('report', json.dumps(report))])
            conn.commit()
            assert conn.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
        # Atomic, no-clobber publication on the same filesystem. The SQLite file
        # stays mode 0600; failed or conflicting imports expose no final database.
        os.link(temporary, destination)
        return report
    finally:
        Path(temporary).unlink(missing_ok=True)


def open_index(path):
    path = Path(path).resolve(strict=True)
    conn = sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def audit(path):
    with closing(open_index(path)) as conn:
        return load_json(conn.execute("SELECT value FROM metadata WHERE key='report'").fetchone()[0])


def lookup(path, *, language, variety, pos, lemma, limit=20, after_id=''):
    if type(limit) is not int or not 1 <= limit <= 100:
        raise ValueError('Page size must be between 1 and 100')
    with closing(open_index(path)) as conn:
        def compatible(left, right):
            a, b = marks(left), marks(right)
            return len(a) == len(b) and all(x == y and (not m or not n or m <= n or n <= m)
                for (x, m), (y, n) in zip(a, b))
        conn.create_function('vowels_compatible', 2, compatible, deterministic=True)
        manifest = load_json(conn.execute("SELECT value FROM metadata WHERE key='manifest'").fetchone()[0])
        authorize(manifest, 'nabu-retrieval')
        rows = conn.execute('''SELECT id,payload_json,raw_sha256 FROM entries
            WHERE quality_status='metadata-complete' AND language=? AND variety=? AND pos=?
              AND lemma_key=? AND id>? AND vowels_compatible(lemma,?) ORDER BY id LIMIT ?''',
            (language, variety, pos, canonical(lemma), after_id, lemma, limit+1)).fetchall()
        page = rows[:limit]
        return {'items': [{'record': load_json(r['payload_json']), 'rawSha256': r['raw_sha256'],
                          'source': manifest['source']} for r in page],
                'nextAfterId': page[-1]['id'] if page and len(rows)>limit else None,
                'selection': 'unresolved', 'candidateRetrievalOnly': True,
                'learnerEvidenceCreated': False, 'rightsIndependentlyVerified': False}
