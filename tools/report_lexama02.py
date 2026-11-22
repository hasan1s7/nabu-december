"""Publish measured 0.2 engineering results; retain the 0.1 historical record."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/lexama02'
def suite(name, filename):
    rows=ET.parse(OUT/filename).findall('.//testcase')
    failed=[r.attrib['name'] for r in rows if r.find('failure') is not None or r.find('error') is not None]
    skipped=sum(r.find('skipped') is not None for r in rows)
    return dict(name=name,tests=len(rows),passed=len(rows)-len(failed)-skipped,failures=failed,skipped=skipped)
def main():
    r=json.loads((ROOT/'docs/lexama/verification.json').read_text())
    r.update(engine='Lexama 0.2.0',createdAt=datetime.now(timezone.utc).isoformat())
    r['suites']=[suite('Backend, authority, composition & parity','python.xml'),suite('Reader, assembly & all 12 language flows','reader.xml'),suite('Build identity & container inputs','identity.xml')]
    log=(OUT/'morphology.log').read_text();count=re.search(r'Ran (\d+) tests',log)
    if not count or not log.rstrip().endswith('OK'):raise ValueError('Incomplete morphology run')
    r['suites'].append(dict(name='Morphology grammar & exact offsets',tests=int(count[1]),passed=int(count[1]),failures=[],skipped=0))
    r['engineeringPassed']=all(s['tests'] and not s['failures'] and not s['skipped'] for s in r['suites'])
    if not r['engineeringPassed']:raise ValueError('An engineering suite did not pass')
    r['performance']=json.loads((OUT/'performance.json').read_text())
    r['timing']={**r['performance']['scenarios']['single-word']['optimized'],'scope':'Warm Python projection only; excludes HTTP, rendering and cold start.'}
    catalog=json.loads((ROOT/'public/lexama-puzzles.json').read_text())
    r['composition']={'languages':len(catalog['packs']),'recipes':sum(len(p['recipes']) for p in catalog['packs']),'reviewStatus':'authored-unreviewed','assessmentEvidenceCreated':False}
    r['browser']=json.loads((OUT/'browser.json').read_text()) if (OUT/'browser.json').exists() else {'status':'pending visual verification'}
    r['corpus']['releaseNote']='Historical 0.1 development evaluation; 0.2 full projection parity verified on the same 1510 occurrences.'
    for p in (OUT/'verification.json',ROOT/'public/lexama-results.json'):p.write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'tests':sum(s['tests'] for s in r['suites']),'passed':r['engineeringPassed']}))
if __name__=='__main__':main()
