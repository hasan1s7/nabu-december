"""Report executed tests and local lookup timings from the installed real snapshot."""
from datetime import datetime, timezone
import json
from pathlib import Path
import statistics
import re
import sys
import time
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from lexa_contracts import language_registry
from lexama.lexicon import bundled
from lexama.open_dictionary import LANGUAGE_MAP

WORDS = {'en': 'book', 'ar': 'كتاب', 'zh-CN': '学生', 'fr': 'livre', 'ru': 'книга',
         'es': 'libro', 'de': 'Buch', 'it': 'libro', 'ja': '猫', 'ko': '학교', 'pt': 'livro', 'tr': 'kitap'}
OUT = ROOT / 'docs/lexama03'


def suite(name, filename, exclude_class=None):
    cases = ET.parse(OUT/filename).findall('.//testcase')
    if exclude_class:
        cases = [c for c in cases if c.attrib.get('classname') != exclude_class]
    failed = [c.attrib['name'] for c in cases if c.find('failure') is not None or c.find('error') is not None]
    skipped = sum(c.find('skipped') is not None for c in cases)
    return {'name': name, 'tests': len(cases), 'passed': len(cases)-len(failed)-skipped, 'failures': failed, 'skipped': skipped}


def main():
    dictionary = bundled()
    suites = [suite('Backend, access boundaries & morphology', 'python.xml', 'tests.test_open_dictionary'),
              suite('Actual dictionary data & all-language API', 'dictionary.xml'),
              suite('Reader, pieces, dictionary & all 12 language flows', 'reader.xml'),
              suite('Build identity & container inputs', 'identity.xml')]
    morphology = (OUT/'morphology.log').read_text()
    found = re.search(r'Ran (\d+) tests', morphology)
    if not found or not morphology.rstrip().endswith('OK'):
        raise ValueError('Morphology suite did not pass')
    n = int(found[1])
    suites.append({'name': 'Morphology grammar & offsets', 'tests': n, 'passed': n, 'failures': [], 'skipped': 0})
    if not all(s['tests'] and not s['failures'] and not s['skipped'] for s in suites):
        raise ValueError('A verification suite did not pass')
    languages, timings = [], []
    for language in language_registry():
        code, word = language['code'], WORDS[language['code']]
        start = time.perf_counter()
        senses = dictionary.lookup_language(code, word)
        cold = (time.perf_counter()-start)*1000
        samples = []
        for _ in range(100):
            start = time.perf_counter()
            assert dictionary.lookup_language(code, word) == senses
            samples.append((time.perf_counter()-start)*1000)
        timings.extend(samples)
        stats = [dictionary.manifest['statistics'][c] for c in LANGUAGE_MAP[code]]
        languages.append({**language, 'example': word, 'exampleSenses': len(senses),
            'entries': sum(s['entries'] for s in stats), 'senses': sum(s['senses'] for s in stats),
            'sourceLanguages': LANGUAGE_MAP[code], 'distinctLookupKeys': sum(s['distinctLookupKeys'] for s in stats),
            'firstLookupMs': cold, 'warmMedianMs': statistics.median(samples), 'warmP95Ms': sorted(samples)[94]})
    result = {'engine': 'Lexama 0.3.0', 'createdAt': datetime.now(timezone.utc).isoformat(),
        'suites': suites, 'engineeringPassed': True, 'languages': languages,
        'source': dictionary.source, 'dictionaryVersion': dictionary.version,
        'entries': sum(l['entries'] for l in languages), 'senses': sum(l['senses'] for l in languages),
        'dataBytes': sum(f['bytes'] for f in dictionary.manifest['files'].values()),
        'timing': {'medianMs': statistics.median(timings), 'p95Ms': sorted(timings)[1139], 'samples': len(timings),
                   'scope': 'Warm Python dictionary lookup; 100 repeats of one real word per language. Excludes HTTP/rendering. First accesses include shard verification, sometimes shared between examples.'},
        'researchGates': [{'name': 'Independent linguistic accuracy', 'status': 'Not measured'},
                         {'name': 'LLM comparison', 'status': 'Not measured'},
                         {'name': 'Human learning benefit', 'status': 'Not measured'},
                         {'name': 'Productive morphology in 12 languages', 'status': 'Not implemented; Arabic candidate generator and existing authored pieces retained'}],
        'browser': {'status': 'See separately recorded screenshots'},
        'verificationNote': 'The final dictionary.xml run supersedes dictionary cases in python.xml. A too-narrow test assertion was corrected to allow source-declared indirect Chinese redirect targets; the original run log is retained.',
        'scope': 'All registered languages have dictionary evidence. This is not a universal morphological analyzer.'}
    for path in (OUT/'verification.json', ROOT/'public/lexama-results.json'):
        path.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n')
    header = '# Lexama 0.3 — real dictionary coverage\n\nCounts describe imported records, including inflected forms. They are not independently verified word counts or accuracy scores.\n\n| Language | Lexical entries | Sense records | Example | Returned senses | Warm p95 (ms) |\n|---|---:|---:|---|---:|---:|\n'
    rows = [f"| {l['name']} | {l['entries']:,} | {l['senses']:,} | {l['example']} | {l['exampleSenses']} | {l['warmP95Ms']:.3f} |" for l in languages]
    (OUT/'COVERAGE.md').write_text(header+'\n'.join(rows)+'\n\n'+result['timing']['scope']+'\n')
    print(json.dumps({'tests': sum(s['tests'] for s in suites), 'entries': result['entries'], 'senses': result['senses'], 'p95Ms': result['timing']['p95Ms']}))


if __name__ == '__main__':
    main()
