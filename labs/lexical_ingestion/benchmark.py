"""Synthetic bulk-ingest engineering check. Never downloads dictionary content."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import platform
import resource
import sqlite3
import tempfile
import time
from .ingest import ingest, lookup
from .test_ingest import example, manifest

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--rows',type=int,default=300000);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
    if not 1<=a.rows<=1000000:p.error('Use 1 to 1000000 synthetic rows')
    with tempfile.TemporaryDirectory(prefix='lexama-synthetic-bulk-') as temp:
        root=Path(temp);m=root/'manifest.json';rows=root/'synthetic.jsonl';db=root/'index.sqlite3'
        m.write_text(json.dumps(manifest()))
        with rows.open('w',encoding='utf8') as f:
            for i in range(a.rows):
                row=example(identifier='fixture:'+str(i).zfill(9));row['sourceEntryId']='fixture-entry-'+str(i)
                f.write(json.dumps(row,ensure_ascii=False,separators=(',',':'))+'\n')
        start=time.perf_counter();report=ingest(m,rows,db,'nabu-retrieval');elapsed=time.perf_counter()-start
        timings=[]
        for _ in range(50):
            start=time.perf_counter();result=lookup(db,language='ar',variety='historical-arabic',pos='verb',lemma='كَتَبَ',limit=20);timings.append((time.perf_counter()-start)*1000)
            assert len(result['items'])==min(20,a.rows)
        value={'createdAt':datetime.now(timezone.utc).isoformat(),'syntheticRecords':a.rows,'dohaRecords':0,
            'inputBytes':rows.stat().st_size,'databaseBytes':db.stat().st_size,'ingestSeconds':elapsed,
            'rowsPerSecond':a.rows/elapsed,'peakProcessRssKiB':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
            'platform':platform.platform(),'python':platform.python_version(),'sqlite':sqlite3.sqlite_version,
            'lookupSamples':len(timings),'lookupMedianMs':sorted(timings)[len(timings)//2],
            'lookupP95Ms':sorted(timings)[int(len(timings)*.95)-1],
            'engineeringReport':report,'scope':'One local process; synthetic repeated lemma and citation, distinct IDs. Includes SQLite lookup connection and JSON parsing. Not real dictionary performance or linguistic validation.'}
        a.output.write_text(json.dumps(value,indent=2)+'\n');print(json.dumps(value))
if __name__=='__main__':main()
