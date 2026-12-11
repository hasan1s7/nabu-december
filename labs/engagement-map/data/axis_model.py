"""Validate a V1 catalogue or apply an author edit set atomically.

python axis_model.py validate catalog.json
python axis_model.py apply catalog.json edits.json new-catalog.json
"""
import argparse
from copy import deepcopy
import hashlib
import json
import math
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

SCHEMA_VERSION = 'nabu.consume-produce.v1'
EDIT_VERSION = 'nabu.consume-produce.overrides.v1'
MODES = {'reading', 'listening', 'writing', 'speaking'}
EDIT_FIELDS = {'position','range','status','positionKind','order','reason','x','y','cueRoles','responseRoles'}
VALID_KINDS = {
    'defined':{'task'}, 'conditional':{'example','task'},
    'format-dependent':{'example','unresolved-marker'}, 'support':{'workflow-marker'},
}
MARKERS = {'workflow-marker','unresolved-marker'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def bounded_number(value, low, high):
    return type(value) in (int,float) and math.isfinite(value) and low<=value<=high


def text(value, max_length=None):
    return isinstance(value,str) and bool(value.strip()) and (max_length is None or len(value)<=max_length)


def unique_object(pairs):
    value = {}
    for key,item in pairs:
        require(key not in value,'Duplicate JSON property: '+key)
        value[key] = item
    return value


def read_file(path):
    def invalid_constant(value):
        raise ValueError('Non-finite JSON number: '+value)
    return json.loads(Path(path).read_text(encoding='utf-8'),object_pairs_hook=unique_object,parse_constant=invalid_constant)


def validate_row(row):
    require(isinstance(row,dict) and text(row.get('id')),'Missing row ID')
    key = row['id']
    for field in ('label','family','description','implementation','reason'):
        require(text(row.get(field),2000 if field=='reason' else None),f'{key}: invalid {field}')
    p = row.get('position')
    require(type(p) is int and 0<=p<=100,f'{key}: integer position must be between 0 and 100')
    bounds = row.get('range')
    require(isinstance(bounds,list) and len(bounds)==2 and all(type(n) is int and 0<=n<=100 for n in bounds)
            and bounds[0]<=p<=bounds[1],f'{key}: range must contain its position')
    status,kind = row.get('status'),row.get('positionKind')
    require(isinstance(status,str) and isinstance(kind,str) and kind in VALID_KINDS.get(status,set()),
            f'{key}: invalid status and positionKind combination')
    if kind in MARKERS:
        expected = (0,[0,0]) if kind=='workflow-marker' else (50,[0,100])
        require((p,bounds)==expected,f'{key}: marker has fixed coordinates; assign a task or example for a substantive placement')
    require(type(row.get('order')) is int and row['order']>=1,f'{key}: order must be a positive integer')
    for axis in ('x','y'):
        require(bounded_number(row.get(axis),0,100),f'{key}: plane {axis} must be between 0 and 100')
    for field in ('cueRoles','responseRoles'):
        roles = row.get(field)
        require(isinstance(roles,dict) and set(roles)<=MODES,f'{key}: invalid {field} categories')
        require(all(bounded_number(v,0,1) for v in roles.values()) and
                (not roles or math.isclose(sum(roles.values()),1,abs_tol=1e-7)),f'{key}: {field} shares must sum to 1 or be empty')
    require(type(row.get('termSpecific')) is bool,f'{key}: termSpecific must be a boolean')


def validate(doc):
    require(isinstance(doc,dict) and doc.get('schemaVersion')==SCHEMA_VERSION, 'Unknown catalogue schema')
    require(text(doc.get('revision')),'Missing catalogue revision')
    axis = doc.get('axis')
    require(isinstance(axis,dict) and axis.get('min')==0 and axis.get('max')==100,'Invalid axis endpoints')
    keys = doc.get('modeAxes')
    require(isinstance(keys,dict) and set(keys)==MODES,'Catalogue must contain the four mode axes')
    rows = doc.get('rows')
    require(isinstance(rows,list) and rows,'Catalogue must have rows')
    for r in rows:
        validate_row(r)
    require(len({r['id'] for r in rows})==len(rows),'Duplicate exercise ID')
    require({r['order'] for r in rows}==set(range(1,len(rows)+1)),'Catalogue order must be a permutation of all row numbers')
    source = doc.get('source')
    require(isinstance(source,dict) and source.get('variantCount')==len(rows),'Variant count disagrees with the source')
    require(source.get('familyCount')==len({r['family'] for r in rows}),'Family count disagrees with the source')
    require(source.get('termSpecificCount')==sum(r['termSpecific'] for r in rows),'Term-specific count disagrees with the source')
    return doc


def display_order(doc):
    """Place term actions along the line, and display non-task markers separately."""
    return sorted(doc['rows'],key=lambda r:(r['positionKind'] in MARKERS,r['position'],r['order'],r['id']))


def apply(doc, overrides):
    validate(doc)
    require(isinstance(overrides,dict) and set(overrides)=={'schemaVersion','baseRevision','edits'},'Invalid author edit document')
    require(overrides['schemaVersion']==EDIT_VERSION,'Unknown author edit schema')
    require(overrides['baseRevision']==doc['revision'],'The edits belong to another catalogue revision')
    edits = overrides['edits']
    require(isinstance(edits,list),'Edits must be a list')
    require(len(edits)<=len(doc['rows']),'More edits than exercises')

    result = deepcopy(doc)
    indexed = {r['id']:r for r in result['rows']}
    seen = set()
    for edit in edits:
        require(isinstance(edit,dict) and text(edit.get('id')),'An edit needs a stable ID')
        key = edit['id']
        require(key in indexed,'Unknown exercise ID: '+key)
        require(key not in seen,'Duplicate edit: '+key)
        require(set(edit)<=(EDIT_FIELDS|{'id'}),f'{key}: an edit contains an immutable or unrecognized field')
        seen.add(key)
        for name,value in edit.items():
            if name!='id':
                indexed[key][name] = deepcopy(value)
    validate(result)
    if result['rows']!=doc['rows']:
        payload=json.dumps(result['rows'],sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
        family_revision=doc['revision'].split('+')[0]
        result['revision']=family_revision+'+'+hashlib.sha256(payload).hexdigest()[:16]
    return result


def write_file(path, doc):
    path = Path(path)
    path.parent.mkdir(parents=True,exist_ok=True)
    staging = None
    try:
        with NamedTemporaryFile('w',dir=path.parent,prefix='.nabu-',delete=False,encoding='utf-8') as handle:
            staging=Path(handle.name)
            json.dump(doc,handle,indent=2,ensure_ascii=False,allow_nan=False)
            handle.write('\n')
        os.replace(staging,path)
    finally:
        if staging is not None: staging.unlink(missing_ok=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    verbs=parser.add_subparsers(dest='verb',required=True)
    check=verbs.add_parser('validate')
    check.add_argument('catalog')
    edit=verbs.add_parser('apply')
    edit.add_argument('catalog'); edit.add_argument('overrides'); edit.add_argument('output')
    args=parser.parse_args()
    try:
        doc=validate(read_file(args.catalog))
        if args.verb=='apply':
            doc=apply(doc,read_file(args.overrides))
            write_file(args.output,doc)
        print(f"Verified {len(doc['rows'])} exercises at revision {doc['revision']}")
    except (ValueError,OSError) as error:
        parser.exit(1,str(error)+'\n')

if __name__=='__main__':
    main()
