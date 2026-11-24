"""Validated dictionary packs. No scraping, network calls or source-text cache."""
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
import hashlib
import json
import os
import unicodedata


def canonical(text):
    return ''.join(c for c in unicodedata.normalize('NFC', text)
                   if not unicodedata.category(c).startswith('M') and c != 'ـ')


def marks(text):
    groups = []
    for char in unicodedata.normalize('NFC', text):
        if unicodedata.category(char).startswith('M') and groups:
            groups[-1][1].add(char)
        elif char != 'ـ':
            groups.append([char, set()])
    return tuple((char, frozenset(values)) for char, values in groups)


class Lexicon:
    def __init__(self, payload):
        if not isinstance(payload, dict) or payload.get('schemaVersion') != 1:
            raise ValueError('Unsupported dictionary schema')
        source = payload.get('source', {})
        if not isinstance(source, dict):
            raise ValueError('Malformed dictionary source')
        for key in ('id', 'title', 'version', 'license', 'permissionBasis'):
            if not isinstance(source.get(key), str) or not source[key].strip():
                raise ValueError('Dictionary source requires identity, version and permitted-use metadata')
        entries = payload.get('entries')
        if not isinstance(entries, list) or len(entries) > 100000:
            raise ValueError('Dictionary pack must contain at most 100000 entries')
        self.source = source
        self.index = defaultdict(list)
        self._marks = {}
        self._cues = {}
        self.ids = set()
        for entry in entries:
            if not isinstance(entry, dict):
                raise ValueError('Malformed lexical entry')
            for key in ('id', 'lemma', 'pos', 'definition', 'variety', 'reviewStatus'):
                if not isinstance(entry.get(key), str) or not 0 < len(entry[key]) <= 4000:
                    raise ValueError('Malformed lexical entry')
            if entry['id'] in self.ids:
                raise ValueError('Duplicate sense ID')
            self.ids.add(entry['id'])
            examples = entry.get('examples', [])
            cues = entry.get('contextCues', [])
            if not isinstance(cues, list) or len(cues) > 64 or any(not isinstance(x, str) or not 0 < len(x) <= 100 for x in cues):
                raise ValueError('Malformed context cues')
            if not isinstance(examples, list) or len(examples) > 32:
                raise ValueError('Malformed lexical examples')
            for example in examples:
                if not isinstance(example, dict):
                    raise ValueError('Malformed lexical example')
                if any(not isinstance(example.get(k), str) or not example[k] or len(example[k]) > 4000 for k in ('text', 'reference', 'kind')):
                    raise ValueError('An example needs text, reference and provenance kind')
            self.index[(canonical(entry['lemma']), entry['pos'], entry['variety'])].append(entry)
            self._marks[entry['id']] = marks(entry['lemma'])
            self._cues[entry['id']] = tuple((cue, canonical(cue)) for cue in cues)
        self.version = hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()

    @staticmethod
    def context_words(context):
        return frozenset(canonical(context).split())

    def lookup(self, lemma, pos, profile, context, *, prepared_words=None):
        # The toy context ranker counts explicit cues. Scores are not probabilities.
        words = self.context_words(context) if prepared_words is None else prepared_words
        left = marks(lemma)
        rows = []
        for entry in self.index.get((canonical(lemma), pos, profile), []):
            # Specified vowels constrain homographic entries such as school/teacher.
            right = self._marks[entry['id']]
            if len(left) != len(right) or any(a != b or (m and n and not (m <= n or n <= m)) for (a,m),(b,n) in zip(left,right)):
                continue
            hits = [original for original, normalized in self._cues[entry['id']] if normalized in words]
            rows.append({**entry, 'source': dict(self.source), 'contextMatches': hits,
                         'contextScore': len(hits), 'confidence': None})
        return sorted(rows, key=lambda x: (-x['contextScore'], x['id']))


@lru_cache(maxsize=1)
def bundled():
    override = os.environ.get('NABU_LEXAMA_DICTIONARY', '')
    if not override:
        from .open_dictionary import OpenDictionary
        dictionary = OpenDictionary(Path(__file__).parent / 'data')
        # The source distribution contains the manifest; the optional multi-GB
        # data pack is installed separately. Missing files are not empty senses
        # and must not turn a source-exact help request into an HTTP 500.
        if all((dictionary.directory / name).is_file() for name in dictionary.manifest['files']):
            return dictionary
        pilot = Lexicon(json.loads((Path(__file__).parent / 'pilot-lexicon.json').read_text(encoding='utf-8')))
        pilot.availability = {'status': 'fallback', 'reason': 'optional-dictionary-not-installed',
                              'source': 'bundled-original-pilot', 'generalDictionaryAvailable': False}
        return pilot
    path = Path(override)
    if path.stat().st_size > 32 * 1024 * 1024:
        raise ValueError('Dictionary pack exceeds 32 MiB')
    return Lexicon(json.loads(path.read_text(encoding='utf8')))
