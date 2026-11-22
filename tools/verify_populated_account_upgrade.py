#!/usr/bin/env python3
"""Exercise a real prior-source installation and current source on one populated DB.

All accounts/content are disposable synthetic fixtures; no external provider is
called. ASGI/SQLite evidence is not Windows/browser installation acceptance.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build_identity import runtime_identity

WORKER = r'''
from copy import deepcopy
import hashlib,json,sqlite3,sys,time,uuid
from fastapi.testclient import TestClient
from server import create_app
from social import schedule_review
db,phase,record_path=sys.argv[1:]
password='Synthetic upgrade password 42!'
def uid():return str(uuid.uuid4())
def ok(response):
    assert response.status_code in (200,201), (response.status_code,response.text)
    return response.json()
def bind(client,result):
    client.headers['X-CSRF-Token']=result['csrf'];client.headers['X-Nabu-Account']=result['user']['id']
def signin(client,handle):
    result=ok(client.post('/api/login',json={'handle':handle,'password':password}));bind(client,result);return result
def lexasave(client,state,revision):
    body={'requestId':uid(),'expectedRevision':revision,'state':state}
    return body,ok(client.post('/api/lexa/state',json=body))
def history(client,state):
    return [ok(client.get('/api/lexa/documents/'+t['_nabu']['documentId']+'/history')) for t in state['texts']]
app=create_app(db,'http://testserver',invite='',translation_key='')
with TestClient(app,headers={'Origin':'http://testserver'}) as a:
    if phase=='populate':
        registration=ok(a.post('/api/register',json={'handle':'upgrade_alice','password':password}));bind(a,registration)
        with TestClient(app,headers={'Origin':'http://testserver'}) as b:
            bob=ok(b.post('/api/register',json={'handle':'upgrade_bob','password':password}));bind(b,bob)
            assert ok(b.get('/api/library'))['cards']==[]
        now=int(time.time()*1000)
        card={'id':uid(),'front':'water','back':'agua','sourceLang':'en','targetLang':'es','context':'A glass of water','note':'fixture private note','deck':'Travel','tags':['fixture'],'attribution':'','conceptId':'food.water','createdAt':now,'updatedAt':now,'revision':0,'archived':False,'schedule':{'algorithm':'nabu-srs-v1','state':'new','step':0,'due':now,'interval':0,'ease':2.5,'reps':0,'lapses':0,'lastReview':None}}
        card=ok(a.post('/api/library/translations',json={'card':card,'provider':'fixture authored'}))['card']
        ok(a.post('/api/library/cards/'+card['id']+'/review',json={'revision':card['revision'],'rating':3,'durationMs':1200,'practiceMode':'production'}))
        doc={'id':'old-source','title':'Previous installation fixture','language':'French','text':'Je comprends.','gloss':{'Je':{'m':'legacy annotation'}},'status':{'Je':2},'lines':{},'notes':{'Je':'historical private note'},'tags':[]}
        _,first=lexasave(a,{'v':3,'texts':[doc],'sys':'en','positions':{'old-source':{'start':0,'end':2,'kind':'term'}}},0)
        corrected=deepcopy(first['state']);corrected['texts'][0]['text']='Je comprends encore.'
        _,second=lexasave(a,corrected,first['revision'])
        marked=deepcopy(second['state']);marked['texts'][0]['notes']={'Je':'current private note'};marked['texts'][0]['status']={'Je':1}
        _,third=lexasave(a,marked,second['revision'])
        snapshot={'v':3,'texts':[{'id':'guest-source','language':'Russian','text':'Я читаю.','notes':{'Я':'guest note'},'status':{'Я':2}}],'positions':{'guest-source':{'start':0,'end':1}}}
        ok(a.post('/api/lexa/import/preview',json={'snapshot':snapshot}))
        import_body={'requestId':uid(),'expectedRevision':third['revision'],'snapshot':snapshot,'confirmImport':True}
        import_result=ok(a.post('/api/lexa/import',json=import_body))
        accepted_body,accepted_result=lexasave(a,import_result['state'],import_result['revision'])
        pending_state=deepcopy(accepted_result['state']);pending_state['texts'][0]['notes']['pending']='unfinished browser edit'
        pending_body={'requestId':uid(),'expectedRevision':accepted_result['revision'],'state':pending_state}
        expected={'library':ok(a.get('/api/library')),'lexa':ok(a.get('/api/lexa/state')),'history':history(a,accepted_result['state']),'export':ok(a.get('/api/lexa/export')),'acceptedBody':accepted_body,'acceptedResult':accepted_result,'pendingBody':pending_body,'importBody':import_body,'importResult':import_result,'recoveryCode':registration['recoveryCode']}
        with sqlite3.connect(db) as c:expected['schemaVersion']=c.execute('PRAGMA user_version').fetchone()[0]
        with open(record_path,'w') as f:json.dump(expected,f)
        print(json.dumps({'populated':True,'accounts':2,'cards':len(expected['library']['cards']),'reviewEvents':len(expected['library']['logs']),'translationHistory':len(expected['library']['history']),'texts':len(expected['lexa']['state']['texts']),'sourceHistoryRows':sum(len(x['history']) for x in expected['history']),'schemaVersion':expected['schemaVersion']}))
    else:
        with open(record_path) as f:expected=json.load(f)
        signin(a,'upgrade_alice')
        assert ok(a.get('/api/library'))==expected['library']
        assert ok(a.get('/api/lexa/state'))==expected['lexa']
        assert history(a,expected['lexa']['state'])==expected['history']
        exported=ok(a.get('/api/lexa/export'))
        assert isinstance(exported['archive'].pop('exportedAt'),int)
        expected['export']['archive'].pop('exportedAt')
        assert exported==expected['export']
        assert ok(a.post('/api/lexa/state',json=expected['acceptedBody']))==expected['acceptedResult']
        pending=ok(a.post('/api/lexa/state',json=expected['pendingBody']))
        assert ok(a.post('/api/lexa/state',json=expected['pendingBody']))==pending
        assert pending['state']['texts'][0]['notes']['pending']=='unfinished browser edit'
        assert ok(a.post('/api/lexa/import',json=expected['importBody']))==expected['importResult']
        assert len(ok(a.get('/api/lexa/state'))['state']['texts'])==2
        with TestClient(app,headers={'Origin':'http://testserver'}) as b:
            signin(b,'upgrade_bob')
            assert ok(b.get('/api/library'))=={'cards':[],'logs':[],'history':[]}
            assert ok(b.get('/api/lexa/state'))['state']['texts']==[]
            identifier=expected['lexa']['state']['texts'][0]['_nabu']['documentId']
            assert b.get('/api/lexa/documents/'+identifier+'/history').status_code==404
        ok(a.post('/api/logout',json={}))
        signin(a,'upgrade_alice')
        assert ok(a.get('/api/library'))==expected['library']
        reset=ok(a.post('/api/recover',json={'handle':'upgrade_alice','code':expected['recoveryCode'],'password':'Recovered fixture password 42!'}))
        assert a.get('/api/session').json()['user'] is None
        assert reset['recoveryCode']!=expected['recoveryCode']
        assert a.post('/api/recover',json={'handle':'upgrade_alice','code':expected['recoveryCode'],'password':password}).status_code==400
        with sqlite3.connect(db) as c:
            version=c.execute('PRAGMA user_version').fetchone()[0]
            assert c.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
            assert c.execute('PRAGMA foreign_key_check').fetchall()==[]
        print(json.dumps({'verified':True,'preserved':['account credentials','account isolation','private card notes','review events','translation history','Lexa text','current manual marks and notes','source-correction history','source positions','original import archives','accepted command receipts'],'pendingCommandReplay':'one effect for two submissions after upgrade','logoutRelogin':True,'previousRecoveryCodeUsableOnce':True,'schemaBefore':expected['schemaVersion'],'schemaAfter':version,'databaseIntegrity':'ok'}))
'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline-ref', default='be9cf2d')
    parser.add_argument('--history-repository', type=Path,
                        help='Read prior source from a separately recovered Git bundle; run current code from this extracted application.')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.output and args.output.exists():
        parser.error('Use a new output path; preserve previous evidence.')
    history = args.history_repository.resolve() if args.history_repository else ROOT
    baseline = subprocess.check_output(['git','rev-parse','--verify',args.baseline_ref+'^{commit}'],cwd=history,text=True).strip()
    identity = runtime_identity(ROOT)
    current = identity.get('currentCommit') or identity.get('sourceCommit')
    env = os.environ.copy()
    for key in list(env):
        if key.startswith(('NABU_', 'DEEPL_', 'ELEVENLABS_', 'AWS_')):
            env.pop(key)
    env.update(NABU_BACKUP_ENABLED='false', NABU_LEXA_PROVIDER='disabled', DEEPL_API_KEY='', ELEVENLABS_API_KEY='')
    for key in ('PYTHONPATH','PYTHONHOME','VIRTUAL_ENV'):
        env.pop(key,None)
    with tempfile.TemporaryDirectory(prefix='nabu-populated-upgrade-') as temporary:
        directory=Path(temporary);old=directory/'previous';old.mkdir();archive=directory/'previous.tar'
        with archive.open('wb') as output:
            subprocess.run(['git','archive',baseline],cwd=history,stdout=output,check=True)
        with tarfile.open(archive) as stream:stream.extractall(old,filter='data')
        db=directory/'existing.sqlite3';record=directory/'synthetic-fixture.json'
        results=[]
        for phase,cwd in [('populate',old),('verify',ROOT)]:
            response=subprocess.run([sys.executable,'-c',WORKER,str(db),phase,str(record)],cwd=cwd,env=env,text=True,capture_output=True)
            if response.returncode:
                sys.stderr.write(response.stderr);raise SystemExit(response.returncode)
            results.append(json.loads(response.stdout.strip().splitlines()[-1]))
    evidence={'kind':'synthetic-populated-prior-source-upgrade','baselineCommit':baseline,'currentHead':current,
              'currentWorkingTreeAlsoExercised':True,'currentBuild':identity,
              'currentSourceLocation':'extracted-application' if args.history_repository else 'working-repository',
              'baselineHistoryLocation':'separately-recovered-repository' if args.history_repository else 'working-repository',
              'platform':platform.platform(),'python':platform.python_version(),
              'transport':'in-process actual ASGI endpoints with persistent SQLite across independent Python processes',
              'windowsAcceptance':False,'realBrowserProfile':False,'externalProviderCalls':False,
              'populate':results[0],'upgrade':results[1]}
    encoded=json.dumps(evidence,indent=2)+'\n'
    if args.output:args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(encoded)
    print(encoded)


if __name__=='__main__':main()
