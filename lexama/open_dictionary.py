"""Indexed, offline Wiktionary evidence. Never a learner-state or network store."""
from contextlib import closing
from pathlib import Path
import hashlib
import json
import sqlite3
import unicodedata
from urllib.parse import quote
import zlib

from .lexicon import canonical, marks

LANGUAGE_MAP = {'en': ('en',), 'ar': ('ar', 'apc', 'ajp'), 'zh-CN': ('zh',),
                'fr': ('fr',), 'ru': ('ru',), 'es': ('es',), 'de': ('de',),
                'it': ('it',), 'ja': ('ja',), 'ko': ('ko',), 'pt': ('pt',), 'tr': ('tr',)}
SHARDS = 16
MAX_ENTRY_BYTES = 8 * 1024 * 1024


def lookup_key(word, language):
    # Arabic optional vowels are constraints at retrieval, not merged sense IDs.
    # Other scripts retain accents, case, dotted I and simplified/traditional forms.
    return canonical(word) if language in ('ar', 'apc', 'ajp') else unicodedata.normalize('NFC', word)


def shard_number(language, key):
    return hashlib.sha256((language + '\0' + key).encode()).digest()[0] % SHARDS


def vowel_compatible(query, candidate):
    left, right = marks(query), marks(candidate)
    fully_vocalized = bool(left) and all(m.intersection('ًٌٍَُِْ') for _, m in left)
    return len(left) == len(right) and all(a == b and (not m or not n or m <= n)
        and (not fully_vocalized or ('ّ' in m) == ('ّ' in n))
        for (a, m), (b, n) in zip(left, right))


class OpenDictionary:
    def __init__(self, directory):
        self.directory = Path(directory).resolve()
        manifest = json.loads((self.directory / 'manifest.json').read_text())
        if manifest.get('schemaVersion') != 1 or manifest.get('languageMap') != {k: list(v) for k, v in LANGUAGE_MAP.items()}:
            raise ValueError('Unsupported open dictionary manifest')
        self.manifest = manifest
        self.source = manifest['source']
        self.version = manifest['version']
        self._verified = set()

    @staticmethod
    def context_words(context):
        return frozenset()  # No fabricated context cues or confidence.

    def _path(self, shard):
        return self._asset_path(f'words-{shard:02d}.lexdb')

    def _asset_path(self, name):
        path = self.directory / name
        if name not in self._verified:
            expected = self.manifest['files'][name]
            if path.stat().st_size != expected['bytes']:
                raise ValueError('Dictionary size differs from its manifest')
            with path.open('rb') as stream:
                actual = hashlib.file_digest(stream, 'sha256').hexdigest()
            if actual != expected['sha256']:
                raise ValueError('Dictionary hash differs from its manifest')
            self._verified.add(name)
        return path

    def lookup(self, lemma, pos, profile, context, *, prepared_words=None):
        return self.lookup_language('ar', lemma, pos=pos, profile=profile)

    def lookup_language(self, language, word, *, pos=None, profile=None):
        if not isinstance(word, str) or len(word) > 512:
            return []
        codes = LANGUAGE_MAP.get(language, ())
        if language == 'ar':
            codes = ('apc', 'ajp') if profile == 'levantine' else ('ar',)
        visited = set()
        def collect(code, term):
            key = lookup_key(term, code)
            if (code, key) in visited:
                return []
            if len(visited) >= 64:
                raise ValueError('Dictionary reference graph exceeds its bound')
            visited.add((code, key))
            values = self._direct(code, term, pos)
            path = self._asset_path('redirects.lexdb')
            with closing(sqlite3.connect(path.as_uri()+'?mode=ro&immutable=1', uri=True)) as conn:
                links = conn.execute('SELECT target,sourceWord,kind FROM links WHERE lang=? AND key=? ORDER BY target,sourceWord,kind', (code, key)).fetchall()
            for target, source_word, kind in links:
                for sense in collect(code, target):
                    step = {'from': term, 'target': target, 'kind': kind,
                        'sourceUrl': 'https://en.wiktionary.org/wiki/' + quote(source_word.replace(' ', '_'), safe='')}
                    values.append({**sense, 'via': [step, *sense.get('via', [])]})
            return values
        output = []
        for code in codes:
            output.extend(collect(code, word))
        # A source-declared spelling link can reach a sense already indexed directly.
        unique = {}
        for sense in output:
            unique.setdefault(sense['id'], sense)
        return list(unique.values())

    def _direct(self, code, word, pos):
        output = []
        key = lookup_key(word, code)
        path = self._path(shard_number(code, key))
        with closing(sqlite3.connect(path.as_uri() + '?mode=ro&immutable=1', uri=True)) as conn:
            conn.execute('PRAGMA query_only=ON')
            rows = conn.execute('SELECT body FROM entries WHERE lang=? AND key=? ORDER BY id', (code, key))
            for (compressed,) in rows:
                decompressor = zlib.decompressobj()
                raw = decompressor.decompress(compressed, MAX_ENTRY_BYTES + 1)
                if len(raw) > MAX_ENTRY_BYTES or not decompressor.eof:
                    raise ValueError('Dictionary entry exceeds its bound')
                entry = json.loads(raw)
                if pos is not None and entry['pos'] != pos:
                    continue
                written_forms = entry['canonicalForms'] + [f['form'] for f in entry['forms']
                    if 'alternative' in f.get('tags', []) and 'romanization' not in f.get('tags', [])]
                if code in ('ar', 'apc', 'ajp') and not any(vowel_compatible(word, f) for f in written_forms):
                    continue
                page = 'https://en.wiktionary.org/wiki/' + quote(entry['word'].replace(' ', '_'), safe='')
                for sense in entry['senses']:
                    output.append({**sense, 'lemma': entry['word'], 'pos': entry['pos'],
                        'language': code, 'variety': entry['languageName'],
                        'reviewStatus': 'community-edited; not reviewed by Nabu',
                        'source': dict(self.source), 'sourceUrl': page,
                        'historyUrl': 'https://en.wiktionary.org/w/index.php?title=' + quote(entry['word'], safe='') + '&action=history',
                        'canonicalForms': entry['canonicalForms'], 'etymologyNumber': entry.get('etymologyNumber'),
                        'examples': [], 'contextMatches': [], 'contextScore': 0, 'confidence': None})
        return output


    def attach(self, value, profile=None):
        """Exact selected expression lookup; do not invent a split or select a sense."""
        from . import VERSION
        language = value['language']
        if language not in LANGUAGE_MAP:
            return value
        from .engine import resolve_profile
        profile = resolve_profile(value.get('variety'), profile or value.get('lexama', {}).get('profile')) if language == 'ar' else None
        senses = self.lookup_language(language, value['selection']['text'], profile=profile)
        value['lexama'] = {**value.get('lexama', {}), 'engine': VERSION,
            'profile': profile, 'choice': None, 'candidates': [], 'senses': senses,
            'dictionaryOnly': True, 'confidence': None, 'senseSelection': 'unresolved',
            'lexiconVersion': self.version, 'provenance': self.source['title'],
            'doha': 'not-connected', 'scope': 'Exact dictionary lookup; morphology is unchanged'}
        identity = [VERSION, self.version, value.get('artifactId'), language, value['selection']]
        value['artifactId'] = 'lexama-' + hashlib.sha256(json.dumps(identity, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:24]
        return value
