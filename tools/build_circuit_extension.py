#!/usr/bin/env python3
"""Package exact shared Circuit UI/client modules for Chrome's local-only CSP.

Run after modifying either shared entry point. --check verifies byte identity and
dependency closure without changing files. No credentials or browser data read.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
import re

ROOT=Path(__file__).resolve().parents[1]
PUBLIC=ROOT/'public'
OUTPUT=ROOT/'chrome-extension'/'circuit'
ENTRIES=('nabu-circuit-client.js','nabu-circuit-ui.js')
IMPORT=re.compile(r"(?:import|export)\s+(?:[^;]*?\s+from\s+)?['\"]([^'\"]+)['\"]")


def inputs():
    result={}
    def visit(name):
        path=(PUBLIC/name).resolve()
        if path.parent!=PUBLIC.resolve() or path.suffix!='.js':
            raise RuntimeError('Unsupported shared dependency: '+name)
        if name in result:return
        contents=path.read_bytes();result[name]=contents
        for target in IMPORT.findall(contents.decode('utf-8')):
            if not target.startswith('./'):
                raise RuntimeError('Extension requires bundled relative modules: '+target)
            visit(target[2:])
    for entry in ENTRIES:visit(entry)
    result['nabu-circuit.css']=(PUBLIC/'nabu-circuit.css').read_bytes()
    return result


def build(check=False):
    files=inputs()
    manifest={'schemaVersion':1,'generator':'tools/build_circuit_extension.py',
              'entries':list(ENTRIES),'sources':{
                  name:hashlib.sha256(value).hexdigest() for name,value in sorted(files.items())}}
    files['shared-build.json']=(json.dumps(manifest,indent=2)+'\n').encode()
    if check:
        missing=[name for name,value in files.items() if not (OUTPUT/name).is_file() or (OUTPUT/name).read_bytes()!=value]
        extra=[path.name for path in OUTPUT.glob('*') if path.is_file() and path.name not in files]
        if missing or extra:raise RuntimeError('Shared extension package differs: '+', '.join(missing+extra))
    else:
        OUTPUT.mkdir(parents=True,exist_ok=True)
        for name,value in files.items():(OUTPUT/name).write_bytes(value)
        for path in OUTPUT.glob('*'):
            if path.is_file() and path.name not in files:path.unlink()
    return {'files':len(files),'bytes':sum(map(len,files.values())),'checked':check}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    print(json.dumps(build(parser.parse_args().check)))
