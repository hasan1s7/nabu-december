"""Render machine results from this run, with separate engineering/research status."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import statistics
import sys
import time
import xml.etree.ElementTree as ET
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from lexa_structure import project_structure

def suite(name, filename):
    tree = ET.parse(ROOT / 'docs/lexama' / filename)
    rows = tree.findall('.//testcase')
    failed = [r.attrib['name'] for r in rows if r.find('failure') is not None or r.find('error') is not None]
    skipped = sum(r.find('skipped') is not None for r in rows)
    return {'name': name, 'tests': len(rows), 'passed': len(rows)-len(failed)-skipped,
            'failures': failed, 'skipped': skipped}

def main():
    suites = [suite('Backend, accounts & source authority', 'python.xml'),
              suite('Reader & all 12 language flows', 'reader.xml'),
              suite('Build identity & container inputs', 'identity.xml')]
    log = (ROOT/'docs/lexama/morphology.log').read_text()
    count = re.search(r'Ran (\d+) tests', log)
    if not count or not log.rstrip().endswith('OK'):
        raise ValueError('Morphology tests did not finish successfully')
    suites.append({'name':'Morphology grammar & exact offsets', 'tests':int(count[1]), 'passed':int(count[1]), 'failures':[], 'skipped':0})
    words = ['فسيكتبونها','وبمدرستهم','فسيستخدمونها','فاستسلمتُ','علم','زظزظز']
    elapsed=[]
    for word in words: project_structure({'text':word,'language':'ar'},0,len(word))
    for _ in range(100):
        for word in words:
            begin=time.perf_counter_ns()
            project_structure({'text':word,'language':'ar'},0,len(word))
            elapsed.append((time.perf_counter_ns()-begin)/1e6)
    elapsed.sort()
    report={'schemaVersion':1,'engine':'Lexama 0.1.0','createdAt':datetime.now(timezone.utc).isoformat(),
        'suites':suites,'engineeringPassed':all(not s['failures'] and not s['skipped'] for s in suites),
        'timing':{'samples':len(elapsed),'distinctExamples':len(words),'medianMs':statistics.median(elapsed),
                  'p95Ms':elapsed[int(.95*len(elapsed))-1],'scope':'Warm single-process projection + lexical retrieval on six authored examples; excludes HTTP and rendering.'},
        'corpus':json.loads((ROOT/'docs/lexama/corpus-evaluation.json').read_text()),
        'researchGates':[{'name':name,'status':'not established'} for name in ['98% joint MSA accuracy','90% contextual sense accuracy','Calibrated confidence','20% advantage over strongest baseline','Independent dialect review','Delayed human learning benefit']],
        'data':{'pilotSenses':12,'doha':'Not connected','corpusStatus':'Development evaluation; candidate inclusion, not segmentation or sense accuracy.'},
        'browser':json.loads((ROOT/'docs/lexama/browser.json').read_text()) if (ROOT/'docs/lexama/browser.json').exists() else {'status':'pending visual verification'},
        'supremacyEstablished':False}
    for path in [ROOT/'docs/lexama/verification.json',ROOT/'public/lexama-results.json']:
        path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'tests':sum(s['tests'] for s in suites),'engineeringPassed':report['engineeringPassed'],'p95Ms':report['timing']['p95Ms']}))

if __name__=='__main__':main()
