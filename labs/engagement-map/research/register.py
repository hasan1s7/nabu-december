"""Maintain the versioned Nabu question register. Requires only Python 3.9+."""
import argparse
from contextlib import contextmanager
from datetime import date
import json
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

BASE = Path(__file__).resolve().parent
STATES = {'design-decision', 'open', 'deferred', 'resolved', 'reopened'}
FIELDS = ('phase', 'question', 'example', 'when', 'decision', 'check', 'dependsOn', 'sources')
TEXT = ('question', 'example', 'when', 'decision', 'check')

def load(path):
    return json.loads(path.read_text(encoding='utf-8'))

def require(test, message):
    if not test:
        raise ValueError(message)

def identifiers(rows, label):
    values = [r['id'] for r in rows]
    require(all(isinstance(v, str) and v.strip() for v in values) and len(values)==len(set(values)),
            f'{label} IDs must be unique nonempty strings')
    return set(values)

def validate(r, previous=None):
    require(r.get('schemaVersion')==1, 'Unsupported question register version')
    phases = identifiers(r['phases'], 'Phase')
    sources = identifiers(r['sources'], 'Source')
    identifiers(r['hintCases'], 'Hint example')
    require(all(isinstance(s.get('url'),str) and s['url'].startswith('https://') for s in r['sources']),
            'Each literature source needs an HTTPS URL')
    require(all(h.get('prompt') and h.get('answerShown') and h.get('interpretation') for h in r['hintCases']),
            'A hint example is missing its prompt, disclosure, or interpretation')
    qs = {q['id']: q for q in r['questions']}
    identifiers(r['questions'], 'Question')
    for k,q in qs.items():
        require(re.fullmatch(r'Q[0-9]{2,}', k), f'Invalid question ID {k}')
        require(q['phase'] in phases and q['status'] in STATES, f'Unknown phase or status for {k}')
        require(all(isinstance(q.get(t), str) and q[t].strip() for t in TEXT), f'Incomplete question {k}')
        for key,allowed in [('dependsOn',qs.keys()),('sources',sources)]:
            require(isinstance(q.get(key),list) and set(q[key])<=set(allowed) and len(set(q[key]))==len(q[key]),f'Unknown or repeated {key} for {k}')
        for event in q.get('history',[]):
            require(event['kind'] in ('added','revised','status') and
                    all(isinstance(event.get(field),str) and event[field].strip() for field in ('summary','scope','evidence')),
                    f'Invalid history on {k}')
            date.fromisoformat(event['at'])
        history=q.get('history',[])
        state=None
        if history and history[0]['kind']=='added':
            state=history[0].get('initial')
            require(isinstance(state,dict) and set(state)==set((*FIELDS,'status')),f'No initial snapshot for {k}')
            state=state.copy()
        for event in history[1:] if state is not None else history:
            require(event['kind'] in ('revised','status'),f'Unexpected history event for {k}')
            if state is None: state={}
            changes=event.get('changes')
            require(isinstance(changes,dict) and changes and set(changes)<=set((*FIELDS,'status')),f'Unknown history field for {k}')
            for field, change in changes.items():
                require(set(change)=={'from','to'},f'Incomplete change for {k}.{field}')
                require(field not in state or state[field]==change['from'],f'History discontinuity on {k}.{field}')
                state[field]=change['to']
        if state is not None:
            require(all(q[field]==value for field,value in state.items()),f'Silent field or status change on {k}')
    done=set()
    def visit(k,path):
        if k in done:return
        require(k not in path,f'Dependency cycle involving {k}')
        for dep in qs[k]['dependsOn']: visit(dep,path|{k})
        done.add(k)
    for k in qs:visit(k,set())
    if previous is None:return
    by_id = {q['id']:q for q in previous['questions']}
    require(by_id.keys()<=qs.keys(),'A published question ID has disappeared')
    for k,old in by_id.items():
        updated=qs[k]
        old_history=old.get('history',[]); new_history=updated.get('history',[])
        require(new_history[:len(old_history)]==old_history,f'History was rewritten for {k}')
        current={f:old[f] for f in (*FIELDS,'status')}
        for event in new_history[len(old_history):]:
            require(event['kind'] in ('revised','status'),f'Unexpected event on existing {k}')
            changes=event['changes']
            require(changes and set(changes)<=current.keys(),f'Unknown or missing change in {k}')
            for field,change in changes.items():
                require(current[field]==change['from'],f'History discontinuity on {k}.{field}')
                current[field]=change['to']
        require(current=={f:updated[f] for f in current},f'Silent field or status change on {k}. Use revise or record.')
    for k in qs.keys()-by_id.keys():
        h=qs[k].get('history',[])
        require(bool(h) and h[0]['kind']=='added',f'New question {k} needs its creation record')

def atomic(path, contents):
    with NamedTemporaryFile('w',encoding='utf-8',dir=path.parent,delete=False) as tmp:
        name=tmp.name
        try:
            tmp.write(contents);tmp.flush();os.fsync(tmp.fileno())
        except BaseException:
            os.unlink(name);raise
    try:
        os.replace(name,path)
    finally:
        if os.path.exists(name): os.unlink(name)

@contextmanager
def lock(register):
    name=register.parent/'.questions.lock'
    try:
        fd=os.open(name,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    except FileExistsError:
        raise ValueError('Concurrent edit or interrupted editor. Inspect .questions.lock before retrying.')
    try:
        os.write(fd,str(os.getpid()).encode());yield
    finally:
        os.close(fd);name.unlink()

def apply(r,args):
    by_id={q['id']:q for q in r['questions']}
    stamp=args.date or date.today().isoformat()
    event={'at':stamp,'kind':None,'summary':args.reason,'scope':args.scope,'evidence':args.evidence}
    if args.command=='add':
        q=load(args.file)
        require(set(FIELDS)==set(q),f'New question fields must be {", ".join(FIELDS)}')
        serial=max((int(k[1:]) for k in by_id),default=0)+1
        key=f'Q{serial:02d}'
        event['kind']='added'
        event['initial']={**q,'status':'open'}
        r['questions'].append(dict(id=key,**q,status='open',history=[event]))
    else:
        key=args.id
        require(key in by_id,f'Unknown question {key}')
        q=by_id[key]
        if args.command=='record':
            patch={'status':args.status}
            event['kind']='status'
        else:
            patch=load(args.file)
            require(isinstance(patch,dict) and bool(patch) and set(patch)<=set(FIELDS),
                    'Use a patch of descriptive fields. Status changes use record.')
            event['kind']='revised'
        changes={field:{'from':q[field],'to':val} for field,val in patch.items() if q[field]!=val}
        require(len(changes)>0,'No change to record')
        event['changes']=changes
        q.update(patch)
        q.setdefault('history',[]).append(event)
    return key
def render(record):
    rows, phases, hints, sources = record["questions"], record["phases"], record["hintCases"], record["sources"]
    srcidx={s['id']:s for s in sources}
    md=['# Questions in decision order','','V1 describes what a person receives and what they contribute on one turn. Reading, listening, writing and speaking identify the channels. The endpoints are consumption (0) and production (100). Positions in between are editable design judgments. A value of 60 has a meaning in the catalogue only after its example and rationale are specified. A difference of ten points has no established unit.','','The same spoken sentence can be copied from a prompt, retrieved after a delay or invented on the spot. The outward action can occupy a similar region while the evidence for memory differs. The questions below keep these two decisions in order.','','| When | Decision |','| --- | --- |']
    for ph in phases:md.append('| '+ph['label']+' | '+ph['decision']+' |')
    for ph in phases:
        md+=['','## '+ph['label'],'']
        for q in [r for r in rows if r['phase']==ph['id']]:
            md+=['### '+q['id']+' · '+q['question'],'',q['example'],'','**Revisit** — '+q['when'],'','**Decision** — '+q['decision'],'','**Check** — '+q['check'],'']
            if q.get('history'):
                md += ['**Current status** — '+q['status'],'']
                for ev in q['history']:
                    md += ['- '+ev['at']+' · '+ev['kind']+' · '+ev['summary']+' Scope: '+ev['scope']+'. Evidence: '+ev['evidence']+'.','']
            if q['dependsOn']:md+=['Builds on '+', '.join(q['dependsOn'])+'.','']
            if q['sources']:md+=[' '.join('['+srcidx[i]['title']+']('+srcidx[i]['url']+')' for i in q['sources']),'']
            if q['id']=='Q06':
                md+=['#### One target under six cue conditions','','Here, the requested response is a Spanish common noun for the pictured animal. Reference scoring would define the intended sense, acceptable regional wording and how a legitimate alternative is reviewed. A visual cue can identify the referent, add diagnostic meaning or display the requested word itself. That relationship to the answer determines the interpretation.','','| Condition | What the learner gets | Interpretation |','| --- | --- | --- |']
                for h in hints:md+=['| '+h['label']+' | '+h['prompt']+' '+h['answerShown']+' | '+h['interpretation']+' |']
                md+=['']
    md+=['## Where the literature bears on the design','']
    for s in sources:md+=[s['finding']+' ['+s['title']+']('+s['url']+')','']
    md+=['## Keeping a question alive','','New questions get a stable ID, a decision point and an explicit dependency. Keep the earlier answer, date, scope, evidence and any remaining disagreement when a convention changes. A resolved question can be reopened under its original ID. The original sixteen entries opened with five v1 design decisions and eleven questions for later measurement, sequencing and extension work.','']
    md += ['### Maintain the register','','Run the following commands from this folder. The JSON is authoritative and the Markdown is generated. A status change or wording revision appends dated history to the same question ID. A new question receives the next available ID.','','```sh','python register.py check','python register.py add new-question.json --reason "New field question" --scope "French pilot" --evidence "Instructor observation 3"','python register.py revise Q11 patch.json --reason "Narrow the decision point" --scope "French pilot" --evidence "Review minutes"','python register.py record Q11 --status reopened --reason "New counterexample" --scope "French pilot" --evidence "Case 14"','python register.py check --against previous-questions.json','python -m unittest discover -s . -p test_register.py','```','','A new-question JSON object contains `phase`, `question`, `example`, `when`, `decision`, `check`, `dependsOn` and `sources`. The final two fields are arrays of existing IDs. A revision file contains only the descriptive fields being changed. To verify continuity against a released revision, materialize its questions.json from git, then pass its path to `check --against`. Use `render` to regenerate the Markdown.','']
    return "\n".join(md)

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--dir',type=Path,default=BASE,help='Folder containing questions.json and questions.md')
    sub=ap.add_subparsers(dest='command',required=True)
    chk=sub.add_parser('check');chk.add_argument('--against',type=Path,help='Previous JSON version to check for dropped IDs, rewritten history or silent edits')
    sub.add_parser('render')
    for name in ['add','record','revise']:
        cmd=sub.add_parser(name)
        if name!='add':cmd.add_argument('id')
        if name!='record':cmd.add_argument('file',type=Path)
        else:cmd.add_argument('--status',choices=sorted(STATES),required=True)
        for field in ['reason','scope','evidence']:cmd.add_argument('--'+field,required=True)
        cmd.add_argument('--date',help='Effective date, YYYY-MM-DD. Default is the local date.')
    args=ap.parse_args()
    store=args.dir/'questions.json'; doc=args.dir/'questions.md'
    try:
        if args.command=='check':
            r=load(store);validate(r,load(args.against) if args.against else None)
            require(doc.is_file() and doc.read_text(encoding='utf-8')==render(r),'Markdown has drifted. Run render.')
        else:
            with lock(store):
                r=load(store);validate(r)
                if args.command!='render':
                    previous=json.loads(json.dumps(r))
                    key=apply(r,args);validate(r,previous)
                    atomic(store,json.dumps(r,ensure_ascii=False,indent=2)+'\n')
                    print(key)
                atomic(doc,render(r))
        print('Register valid')
    except (ValueError,KeyError,TypeError,OSError) as e:
        ap.exit(1,'Register error: '+str(e)+'\n')
if __name__=='__main__':main()
