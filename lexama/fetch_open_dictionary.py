"""One bounded bulk download; no per-entry scraping or requests from the reader."""
import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import io
import json
from pathlib import Path
import time
import urllib.request
from .open_dictionary import LANGUAGE_MAP

URL = 'https://kaikki.org/dictionary/raw-wiktextract-data.jsonl.gz'


class Meter(io.RawIOBase):
    def __init__(self, response):
        self.response, self.count, self.sha = response, 0, hashlib.sha256()
    def readable(self):
        return True
    def readinto(self, buffer):
        data = self.response.read(len(buffer))
        self.count += len(data)
        if self.count > 4 * 1024**3:
            raise ValueError('Bulk file exceeds 4 GiB; inspect the new source before raising the bound')
        self.sha.update(data)
        buffer[:len(data)] = data
        return len(data)


def fetch(destination, dump_date):
    dest = Path(destination)
    dest.mkdir(parents=True, exist_ok=True)
    target = dest / 'nabu-raw.jsonl.gz'
    if target.exists() or (dest/'download.json').exists():
        raise ValueError('Use a new destination; published snapshots are immutable')
    codes = {c for values in LANGUAGE_MAP.values() for c in values}
    needles = [b'"lang_code": "' + code.encode() + b'"' for code in codes]
    digest, counts, lines, expanded, started = hashlib.sha256(), {}, 0, 0, time.time()
    request = urllib.request.Request(URL, headers={'User-Agent': 'Lexama open dictionary import; official bulk download'})
    with urllib.request.urlopen(request, timeout=60) as response:
        headers, meter = dict(response.headers), Meter(response)
        with gzip.GzipFile(fileobj=io.BufferedReader(meter, buffer_size=1024*1024)) as stream, gzip.open(target.with_suffix('.partial'), 'wb', compresslevel=3) as output:
            while True:
                raw = stream.readline(64*1024**2 + 1)
                if not raw:
                    break
                if len(raw) > 64*1024**2:
                    raise ValueError('Raw line exceeds bound')
                lines += 1
                expanded += len(raw)
                if expanded > 40*1024**3:
                    raise ValueError('Expanded source exceeds bound')
                if not any(needle in raw for needle in needles):
                    continue
                row = json.loads(raw)
                code = row.get('lang_code')
                if code in codes:
                    output.write(raw)
                    digest.update(raw)
                    counts[code] = counts.get(code, 0) + 1
    if set(counts) != codes:
        raise ValueError('Source is missing a configured language; do not publish')
    target.with_suffix('.partial').rename(target)
    metadata = {'url': URL, 'dumpDate': dump_date, 'retrievedAt': datetime.now(timezone.utc).isoformat(),
        'headers': headers, 'compressedBytes': meter.count, 'compressedSha256': meter.sha.hexdigest(),
        'rawRowsScanned': lines, 'rawBytesScanned': expanded, 'selectedRows': sum(counts.values()),
        'selectedLanguages': counts, 'selectedRawSha256': digest.hexdigest(), 'elapsedSeconds': time.time()-started}
    (dest/'download.json').write_text(json.dumps(metadata, indent=2)+'\n')
    print(json.dumps(metadata))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination')
    parser.add_argument('--dump-date', required=True, help='Date published on the official raw-data page; inspect it before refresh')
    args = parser.parse_args()
    fetch(args.destination, args.dump_date)
