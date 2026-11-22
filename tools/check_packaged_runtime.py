#!/usr/bin/env python3
"""Exercise the runtime from the Dockerfile's declared local final-stage inputs.

This uses installed host Python/Node, synthetic accounts and disposable SQLite.
It does not build an OCI image, install dependencies, call providers or deploy.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import fnmatch
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.backup_database import private_staging, publish_new


def ignore_rules(root):
    """Support this build's simple rooted globs; refuse unimplemented syntax.

    Docker patterns without a slash match the context root, not arbitrary
    basenames. Directory exclusion applies to descendants; last match wins.
    https://docs.docker.com/build/concepts/context/#dockerignore-files
    """
    path = root / 'Dockerfile.dockerignore'
    if not path.exists():
        path = root / '.dockerignore'
    if not path.exists():
        return []
    rules = []
    for raw in path.read_text().splitlines():
        if raw.startswith('#') or not raw.strip():
            continue
        value = raw.strip()
        include = value.startswith('!')
        value = (value[1:] if include else value).strip('/')
        if value == '.':
            continue
        if not value or '**' in value or any(c in value for c in '\\[]') or any(part in ('', '.', '..') for part in value.split('/')):
            raise ValueError('Unsupported .dockerignore syntax; verify the real build or extend the check explicitly.')
        rules.append((value.split('/'), include))
    return rules


def excluded(relative, rules):
    parts = Path(relative).parts
    omitted = False
    for pattern, include in rules:
        # Every candidate prefix represents this entry or one of its parents.
        if len(pattern) <= len(parts) and all(fnmatch.fnmatchcase(value, glob)
                for value, glob in zip(parts[:len(pattern)], pattern)):
            omitted = not include
    return omitted


def logical_lines(text):
    pending = ''
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        if line.endswith('\\'):
            pending += line[:-1] + ' '
            continue
        yield pending + line
        pending = ''
    if pending:
        raise ValueError('Unfinished Dockerfile continuation.')


def stage_inputs(root, destination):
    root = Path(root).resolve(strict=True)
    rules = ignore_rules(root)
    lines = list(logical_lines((root / 'Dockerfile').read_text()))
    last_from = max(i for i, line in enumerate(lines) if line.upper().startswith('FROM '))
    copied = []
    for line in lines[last_from + 1:]:
        if not line.upper().startswith('COPY '):
            continue
        tokens = shlex.split(line)[1:]
        if any(token.startswith('--from=') for token in tokens):
            if tokens != ['--from=circuit_node', '/usr/local/bin/node', '/usr/local/bin/node']:
                raise ValueError('Unsupported cross-stage COPY; only the current Node binary copy is recognized.')
            continue  # Host Node is an explicitly separate prerequisite.
        tokens = [token for token in tokens if token.startswith('--chown=') is False]
        if len(tokens) < 2 or any(token.startswith('--') for token in tokens):
            raise ValueError('Unsupported COPY syntax; update this packaging check explicitly.')
        sources, target = tokens[:-1], tokens[-1]
        if target.startswith('/') or '..' in Path(target).parts:
            raise ValueError('Only the current relative /app COPY destinations are supported.')
        target_dir = destination / target
        target_dir.mkdir(parents=True, exist_ok=True)
        for name in sources:
            relative = Path(name)
            if '..' in relative.parts or relative.is_absolute():
                raise ValueError('Missing or unsupported local COPY input.')
            source = root
            for component in relative.parts:
                source = source / component
                if source.is_symlink():
                    raise ValueError('Symlink COPY inputs require an actual container build.')
            if not source.exists() or not source.resolve(strict=True).is_relative_to(root):
                raise ValueError('Missing or unsupported local COPY input.')
            if source.is_dir():
                admitted = False
                for child in source.rglob('*'):
                    if child.is_symlink():
                        raise ValueError('Symlink COPY inputs require an actual container build.')
                    if excluded(child.relative_to(root), rules):
                        continue
                    admitted = True
                    target_child = target_dir / child.relative_to(source)
                    if child.is_dir():
                        target_child.mkdir(parents=True, exist_ok=True)
                    else:
                        target_child.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copy2(child, target_child)
                if not admitted and excluded(source.relative_to(root), rules):
                    raise ValueError('COPY input excluded by .dockerignore: ' + name)
            else:
                if excluded(source.relative_to(root), rules):
                    raise ValueError('COPY input excluded by .dockerignore: ' + name)
                shutil.copy2(source, target_dir / source.name)
            copied.append(name)
    if 'server.py' not in copied:
        raise ValueError('No final-stage Nabu server input.')
    return copied


SMOKE = r'''
import json,os,socket,sys,time,uuid,subprocess
from pathlib import Path
sys.path.insert(0,str(Path.cwd()))
import server,circuit_runtime,circuit_media,research_backend,lexa_backend,lexa_contracts,lexa_provider
import httpx
from fastapi.testclient import TestClient
assert Path(server.__file__).resolve().parent == Path.cwd()
assert Path(circuit_media.__file__).resolve().parent == Path.cwd()
assert Path(research_backend.__file__).resolve().parent == Path.cwd()
assert Path(lexa_backend.__file__).resolve().parent == Path.cwd()
assert Path(lexa_contracts.__file__).resolve().parent == Path.cwd()
assert Path(lexa_provider.__file__).resolve().parent == Path.cwd()
registry=subprocess.run(['node','--input-type=module','-e',"import {LANGUAGES} from './public/nabu-core.js'; console.log(JSON.stringify(LANGUAGES.map(([code])=>code)));"],capture_output=True,text=True,check=True,timeout=10)
registry_languages=sorted(json.loads(registry.stdout))
assert set(registry_languages)==server.LANGUAGES, 'Packaged server and language registry differ.'
origin='http://127.0.0.1:8000'
with TestClient(server.app,base_url=origin,headers={'Origin':origin}) as client:
    assert client.get('/api/health').status_code == 200
    assert client.get('/learn').status_code == 200
    lexa=client.get('/lexa')
    assert lexa.status_code == 200 and '/lexa.js' in lexa.text
    assert "script-src 'self'" in lexa.headers['content-security-policy']
    assert client.get('/lexa.js').status_code==200 and client.get('/lexa.css').status_code==200
    register=client.post('/api/register',json={'handle':'packaged_fixture','password':'Synthetic package check 73!'})
    assert register.status_code == 201, 'Packaged account creation failed.'
    identity=register.json()
    client.headers['X-CSRF-Token']=identity['csrf']
    client.headers['X-Nabu-Account']=identity['user']['id']
    catalogue=client.get('/api/circuit/catalogue')
    assert catalogue.status_code == 200, 'Packaged catalogue failed.'
    scenes=catalogue.json()['scenes']
    assert set(s['language'] for s in scenes) == server.LANGUAGES
    languages=[]
    for language in sorted(server.LANGUAGES):
        source=next(s for s in scenes if s['language']==language and s['reviewedTasks'])
        r=client.post('/api/circuit/snapshot',json={'language':language,'contentId':source['contentId'],'sessionId':str(uuid.uuid4()),'context':{'requested':False}})
        assert r.status_code == 200, 'Packaged decision failed for '+language
        assert r.json()['evidenceSummary']['responses']==0
        languages.append(language)
    assert circuit_runtime.capability()['available']
    assert len(circuit_runtime.implementation_hash())==64

# Exercise the staged server over a real loopback socket as well as ASGI.
# The new account, intake sources, cookies and SQLite data are disposable.
with socket.socket() as bound:
    bound.bind(('127.0.0.1',0))
    port=bound.getsockname()[1]
http_origin='http://127.0.0.1:'+str(port)
http_environment={**os.environ,'NABU_HOST':'127.0.0.1','PORT':str(port),'NABU_ORIGIN':http_origin}
runner="import runpy,sys; from pathlib import Path; sys.path.insert(0,str(Path.cwd())); runpy.run_path('server.py',run_name='__main__')"
research_languages=[]
lexa_languages=[]
with Path('http-server.log').open('w+') as log:
    process=subprocess.Popen([sys.executable,'-I','-c',runner],env=http_environment,stdout=log,stderr=subprocess.STDOUT)
    try:
        with httpx.Client(base_url=http_origin,headers={'Origin':http_origin},timeout=15,trust_env=False) as client:
            for _ in range(150):
                if process.poll() is not None:
                    log.seek(0)
                    raise RuntimeError('Packaged HTTP server stopped during startup: '+log.read()[-2000:])
                try:
                    if client.get('/api/health',timeout=1).status_code==200:
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(.1)
            else:
                raise RuntimeError('Packaged HTTP server did not become ready.')
            assert client.get('/api/research/capabilities').status_code==401, 'Research capabilities must require an authenticated HTTP session.'
            response=client.post('/api/register',json={'handle':'packaged_research','password':'Synthetic package research 73!'})
            assert response.status_code==201, 'Packaged HTTP account creation failed.'
            identity=response.json()
            assert client.cookies, 'Packaged HTTP registration did not issue a session cookie.'
            client.headers['X-CSRF-Token']=identity['csrf']
            client.headers['X-Nabu-Account']=identity['user']['id']
            lexa_caps=client.get('/api/lexa/capabilities').json()
            assert sorted(r['code'] for r in lexa_caps['languages'])==registry_languages
            assert lexa_caps['provider']['available'] is False
            lexa_state={'v':3,'texts':[],'sys':'en'}
            lexa_revision=0
            for language in registry_languages:
                response=client.get('/api/research/capabilities')
                assert response.status_code==200, 'Packaged research capabilities failed for '+language
                capabilities=response.json()
                assert capabilities['graph'] and capabilities['jointPosterior'] and capabilities['multiNodeLadder']
                scene=next(s for s in scenes if s['language']==language)
                response=client.post('/api/circuit/intake',json={'requestId':str(uuid.uuid4()),'language':language,'text':scene['text'],'title':'Synthetic packaged research source'})
                assert response.status_code==200, 'Packaged HTTP intake failed for '+language
                source=response.json()['source']
                response=client.post('/api/research/sources/analyze',json={'requestId':str(uuid.uuid4()),'sourceRef':{k:source[k] for k in ('contentId','version','language')},'assessmentMode':'unscored'})
                assert response.status_code==200, 'Packaged research analysis failed for '+language
                analyzed=response.json()
                analysis=analyzed['analysis']
                assert analysis['graph']['source']['language']==language and analysis['graph']['source']['text']==scene['text']
                assert not analyzed['learningEvidenceCreated']
                response=client.post('/api/research/exercises/propose',json={'analysisId':analysis['id'],'timeBudgetSeconds':120})
                assert response.status_code==200, 'Packaged research proposal failed for '+language
                proposed=response.json()
                candidates=proposed['proposal']['candidates']
                assert candidates and proposed['proposal']['selectedItemIds'], 'Packaged research returned no usable rehearsal for '+language
                assert all(not candidate['scoreAllowed'] for candidate in candidates)
                assert proposed['assessmentMode']=='unscored' and not proposed['learningEvidenceCreated']
                assert proposed['posterior']['marginals'] and proposed['posterior']['trace']['admittedObservationIds']==[]
                research_languages.append(language)
                lexa_state['texts'].append({'id':'packaged-'+language,'title':'Packaged Lexa source','language':language,'text':scene['text'],'gloss':{},'status':{}})
                response=client.post('/api/lexa/state',json={'requestId':str(uuid.uuid4()),'expectedRevision':lexa_revision,'state':lexa_state})
                assert response.status_code==200,'Packaged Lexa state failed for '+language
                lexa_saved=response.json()
                lexa_state,lexa_revision=lexa_saved['state'],lexa_saved['revision']
                assert lexa_state['texts'][-1]['_nabu']['sourceRef']['language']==language
                assert lexa_saved['learningEvidenceCreated'] is False
                lexa_languages.append(language)
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=10)
for tool in ['backup_database.py','restore_database.py','backup_status.py','verify_offsite_backup.py','check_providers.py']:
    r=subprocess.run([sys.executable,'tools/'+tool,'--help'],capture_output=True,text=True,timeout=30)
    assert r.returncode==0, 'Packaged operator tool failed: '+tool
print(json.dumps({'health':True,'learn':True,'lexa':True,'lexaLanguages':lexa_languages,'lexaProviderNetworkCalls':0,'accountCreation':True,'catalogue':True,'registryLanguages':registry_languages,'decisionLanguages':languages,'decisionSnapshots':len(languages),'realHttp':True,'researchLanguages':research_languages,'researchCapabilities':len(research_languages),'researchAnalyses':len(research_languages),'researchProposals':len(research_languages),'researchScoredResponses':0,'scoredResponses':0,'operatorTools':5,'implementationHash':circuit_runtime.implementation_hash()}))
'''


def run_check(root=ROOT):
    root = Path(root).resolve()
    if not shutil.which('node'):
        raise RuntimeError('Installed Node is required for the packaged decision check.')
    with tempfile.TemporaryDirectory(prefix='nabu-packaged-runtime-') as name:
        directory = Path(name)
        inputs = stage_inputs(root, directory)
        environment = {key: value for key, value in os.environ.items()
                       if key in {'PATH', 'LANG', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP'}}
        environment.update(NABU_DB=str(directory / 'fixture.sqlite3'),
                           NABU_ORIGIN='http://127.0.0.1:8000',
                           NABU_BACKUP_ENABLED='false', NABU_OPEN_SIGNUP='false')
        result = subprocess.run([sys.executable, '-I', '-c', SMOKE], cwd=directory,
                                env=environment, text=True, capture_output=True, timeout=90)
        if result.returncode:
            raise RuntimeError('Packaged runtime failed:\n' + result.stderr[-5000:])
        evidence = json.loads(result.stdout)
    return {'schemaVersion':1,'status':'passed','checkedAt':datetime.now(timezone.utc).isoformat(),
            'copyInputs':inputs,'checks':evidence,'temporaryFilesRemoved':True,
            'containerImageBuilt':False,'dependenciesInstalled':False,
            'externalProviderCalls':0,'productionMutation':False,
            'boundary':'Isolated execution of declared final-stage COPY inputs with host Python/Node. Does not verify an OCI build, base-image packages, container permissions, network deployment or installed clients.'}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    if args.output.exists():
        parser.error('Use a new output path; earlier evidence is preserved.')
    try:
        report=run_check()
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as error:
        print(str(error),file=sys.stderr)
        return 1
    staging = private_staging(args.output)
    try:
        staging.write_text(json.dumps(report,indent=2)+'\n')
        publish_new(staging,args.output)
    except OSError:
        staging.unlink(missing_ok=True)
        print('Could not publish the report; an existing destination was preserved.',file=sys.stderr)
        return 1
    print(json.dumps({'status':report['status'],'output':str(args.output),'decisionLanguages':report['checks']['decisionLanguages'],'containerImageBuilt':False}))
    return 0


if __name__=='__main__':
    raise SystemExit(main())
