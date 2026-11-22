"""Compare full projection output and wall time to the frozen Lexama 0.1 commit."""
import argparse
from datetime import datetime, timezone
import hashlib
import io
import json
from pathlib import Path
import statistics
import subprocess
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BASELINE = 'a8ae623fbf61bde950fd9a607fd8f8967bdcfb8d'

RUNNER = r'''
import hashlib,json,sys,time,unicodedata
from pathlib import Path
from lexama.engine import project
from labs.arabic_morphology.analyzer import utf16
words=['فسيكتبونها','وبمدرستهم','فسيستخدمونها','فاستسلمتُ','علم','زظزظز']
scenarios=[('single-word',''),('long-ascii-prefix','word '*3500),('long-mixed-prefix','😀 علم '*2000)]
cases={name:[({'text':prefix+word,'language':'ar'},utf16(prefix),utf16(prefix+word)) for word in words] for name,prefix in scenarios}
def canonical(value):
 if value is None:return None
 # Explicit engine/version identifiers are expected to change between releases.
 value.pop('artifactId',None)
 value.get('lexama',{}).pop('engine',None)
 return value
digest=hashlib.sha256()
def record(value):digest.update(json.dumps(canonical(value),ensure_ascii=False,sort_keys=True,separators=(',',':')).encode())
for group in cases.values():
 for args in group:
  result=project(*args);record(result)
  if result:
   for i in range(len(result['lexama']['candidates'])):record(project(*args,choice=i))
source=Path(sys.argv[1]);raw=source.read_bytes()
assert hashlib.sha256(raw).hexdigest()=='befc6dd18b5b8803644ae8208e2e5f52c0957a36437627c05110914ec42281a3'
count=0;document_id=None
for line in raw.decode('utf8').splitlines():
 if line.startswith('# newdoc id = '):document_id=line.partition(' = ')[2]
 elif line and not line.startswith('#'):
  f=line.split('\t')
  if not f[0].isdigit() or f[3] not in ('NOUN','ADJ','VERB'):continue
  if int.from_bytes(hashlib.sha256(document_id.encode()).digest()[:4],'big')%5:continue
  if not all(unicodedata.category(c)[0] in 'LM' and 'ARABIC' in unicodedata.name(c,'') for c in f[1]):continue
  prefix='🌿 e\u0301 before\r\n';text=prefix+f[1]+' after 😀'
  record(project({'text':text,'language':'ar'},utf16(prefix),utf16(prefix+f[1])));count+=1
timing={}
for name,group in cases.items():
 samples=[]
 for _ in range(30):
  for args in group:
   begin=time.perf_counter_ns();project(*args);samples.append((time.perf_counter_ns()-begin)/1e6)
 timing[name]=samples
print(json.dumps({'timing':timing,'semanticDigest':digest.hexdigest(),'pudOccurrences':count}))
'''


def run(directory):
    source = ROOT/'research/milestones31_40/data/arabic-pud/ar_pud-ud-test.conllu'
    result = subprocess.run([sys.executable, '-c', RUNNER, str(source)], cwd=directory,
                            check=True, text=True, capture_output=True)
    return json.loads(result.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT/'docs/lexama02/performance.json')
    parser.add_argument('--rounds', type=int, default=3)
    args = parser.parse_args()
    if not 1 <= args.rounds <= 10:
        parser.error('Use 1 to 10 rounds')
    archive = subprocess.check_output(['git', 'archive', BASELINE, 'lexama', 'labs/arabic_morphology'], cwd=ROOT)
    runs = {'baseline': [], 'optimized': []}
    with tempfile.TemporaryDirectory(prefix='lexama-baseline-') as temp:
        with tarfile.open(fileobj=io.BytesIO(archive)) as source:
            source.extractall(temp, filter='data')
        for round_index in range(args.rounds):
            # Alternate order to reduce systematic warm/load ordering effects.
            order = ('baseline', 'optimized') if round_index % 2 == 0 else ('optimized', 'baseline')
            for name in order:
                runs[name].append(run(temp if name == 'baseline' else ROOT))
    digests = {r['semanticDigest'] for values in runs.values() for r in values}
    counts = {r['pudOccurrences'] for values in runs.values() for r in values}
    if len(digests) != 1 or counts != {1510}:
        raise SystemExit('Semantic parity failed; no speed claim is permitted')
    summary = {}
    for scenario in runs['baseline'][0]['timing']:
        row = {}
        for name in runs:
            values = sorted(v for r in runs[name] for v in r['timing'][scenario])
            row[name] = {'samples': len(values), 'medianMs': statistics.median(values),
                         'p95Ms': values[(95*len(values)-1)//100]}
        row['medianSpeedup'] = row['baseline']['medianMs']/row['optimized']['medianMs']
        summary[scenario] = row
    report = {'schemaVersion': 1, 'baselineCommit': BASELINE, 'createdAt': datetime.now(timezone.utc).isoformat(),
              'python': sys.version.split()[0], 'rounds': args.rounds, 'scenarios': summary,
              'optimizedSourceHashes': {name: hashlib.sha256((ROOT/name).read_bytes()).hexdigest() for name in
                  ('lexama/__init__.py', 'lexama/engine.py', 'lexama/lexicon.py',
                   'labs/arabic_morphology/analyzer.py', 'labs/arabic_morphology/lexa_adapter.py')},
              'semanticParity': {'passed': True, 'digest': next(iter(digests)), 'pudOccurrences': 1510,
                                 'comparison': 'Full projection values excluding release artifact IDs and engine version; includes candidate order, senses, boundaries, provenance and uncertainty.'},
              'boundary': 'Warm single-process Python projection; six authored word forms per scenario, including ambiguous and unresolved forms. Excludes HTTP, rendering, concurrency and independent linguistic accuracy.',
              'rawRuns': runs}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({'semanticParity': report['semanticParity'], 'scenarios': summary}, indent=2))

if __name__ == '__main__':
    main()
