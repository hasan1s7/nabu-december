#!/usr/bin/env python3
"""Run the graph/evidence/planning workflow over real loopback HTTP.

Starts the maintained server with a disposable SQLite database and fictional
account. No provider, real learner, licensed song, native app or deployment is
involved. --output writes an inspectable full trace; existing files are refused.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import uuid

import httpx

ROOT = Path(__file__).resolve().parents[1]


def key():
    return str(uuid.uuid4())


def run(client):
    operations = []
    def call(method, path, body=None):
        response = client.request(method, path, json=body) if body is not None else client.request(method, path)
        if response.status_code not in (200, 201):
            raise RuntimeError(f'{method} {path}: {response.status_code} {response.text}')
        value = response.json()
        operations.append({'method': method, 'path': path, 'status': response.status_code})
        return value

    account = call('POST', '/api/register', {'handle': 'synthetic_research_demo', 'password': 'Synthetic demo account 49!'})
    client.headers.update({'X-CSRF-Token': account['csrf'], 'X-Nabu-Account': account['user']['id']})

    def source(language, text, title, **extra):
        return call('POST', '/api/circuit/intake', {'requestId': key(), 'language': language, 'text': text, 'title': title, **extra})['source']

    def ref(value):
        return {k: value[k] for k in ('contentId', 'version', 'language')}

    def analyze(value, synthetic=False):
        return call('POST', '/api/research/sources/analyze', {'requestId': key(), 'sourceRef': ref(value),
                    'assessmentMode': 'synthetic-fixture' if synthetic else 'unscored'})['analysis']

    def snapshot(analysis):
        return call('POST', '/api/research/posterior/snapshot', {'requestId': key(), 'analysisId': analysis['id']})['receipt']

    french_source = source('fr', "Je comprends et j'aime", 'Authored French composition fixture')
    french = analyze(french_source, True)
    before = snapshot(french)
    requirement = call('GET', '/api/research/analyses/' + french['id'] + '/required-nodes')
    bundle = call('POST', '/api/research/exercises/propose', {'analysisId': french['id'], 'timeBudgetSeconds': 60})
    item = next(i for i in french['graph']['exercises'] if i['family'] == 'supported-interpretation')
    attempt = call('POST', '/api/research/attempts/start', {'requestId': key(), 'analysisId': french['id'],
                    'itemId': item['id'], 'sessionId': key()})['attempt']
    answer_body = {'requestId': key(), 'expectedRevision': attempt['revision'], 'response': 'a'}
    answer_path = '/api/research/attempts/' + attempt['id'] + '/answer'
    answer = call('POST', answer_path, answer_body)
    retried = call('POST', answer_path, answer_body)
    assert answer == retried
    after = answer['posteriorReceipt']
    replay = call('GET', '/api/research/receipts/' + after['id'] + '/replay')
    assert replay['historicalResultVerified'] and replay['recomputedMatches']
    assert all(m['evidence']['unassistedResponses'] == 0 for m in after['result']['marginals'])
    assert all(not m['evidence']['independentCertification'] for m in after['result']['marginals'])
    old_means = {(m['nodeId'], m['modality']): m['mean'] for m in before['result']['marginals']}
    changes = [{'nodeId': m['nodeId'], 'modality': m['modality'], 'before': old_means[m['nodeId'], m['modality']],
                'after': m['mean'], 'directConditionalComponentResponses': m['evidence']['directUnaidedComponentResponses'],
                'fullyUnassistedResponses': m['evidence']['unassistedResponses'],
                'independentCertification': m['evidence']['independentCertification']}
               for m in after['result']['marginals']]

    context = {'sourceRef': ref(french_source), 'requested': True, 'requestedAction': 'practice', 'boundary': True, 'timeBudgetSeconds': 60}
    prepared = call('POST', '/api/research/interventions/prepare', {'requestId': key(), 'analysisId': french['id'], 'sessionId': key(), 'context': context})
    cancelled = call('POST', '/api/research/interventions/' + prepared['plan']['id'] + '/deliver', {
        'requestId': key(), 'expectedRevision': prepared['plan']['revision'], 'context': {**context, 'timeBudgetSeconds': 0}})
    assert cancelled['plan']['status'] == 'cancelled'

    arabic = analyze(source('ar', 'كاتب', 'Authored Arabic ambiguity fixture'), True)
    arabic_requirement = call('GET', '/api/research/analyses/' + arabic['id'] + '/required-nodes')
    script = """
import {rootPatternIdentifiability} from './public/nabu-joint-model.js';
process.stdout.write(JSON.stringify({before:rootPatternIdentifiability(),
 rootFailures:rootPatternIdentifiability({rootIncorrect:3}),
 rootSuccesses:rootPatternIdentifiability({rootCorrect:3})}));
"""
    diagnostics = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', script], cwd=ROOT, text=True))
    assert diagnostics['rootFailures']['selected'] != diagnostics['rootSuccesses']['selected']

    text = '月光落在书上。\n我慢慢读这一行。\n明天还想再唱。'
    song = source('zh-CN', text, 'Original lyric-shaped Mandarin text; unreviewed synthetic fixture', variety='Mandarin (declared fixture)',
                  selectionStart=0, selectionEnd=len(text.split('\n')[0]))
    goal = call('POST', '/api/circuit/goal', {'requestId': key(), 'expectedIntentRef': None,
        'goal': {'activity': 'Understand this supplied Mandarin text.', 'destination': 'Return to the saved line without help.',
                 'timeHorizon': 'In two days', 'language': 'zh-CN', 'modalities': ['reading', 'listening'], 'minutes': 10,
                 'explanationLanguage': 'en', 'sourceRef': ref(song), 'deadlineAt': int(time.time()*1000)+2*86400000,
                 'deadlineTimeZone': 'America/New_York'}})
    chinese = analyze(song)
    kept = call('POST', '/api/circuit/keep', {'requestId': key(), 'contentId': song['contentId'], 'mode': 'reference'})
    state = call('GET', '/api/circuit/workspace')
    position = {'selectionStart': 0, 'selectionEnd': len(text.split('\n')[0]), 'seconds': None, 'scrollFraction': 0.0}
    workspace = {**state['workspace'], 'space': 'read', 'sourceRef': ref(song), 'position': position,
                 'intentRef': state['goal']['intentRef']}
    call('PUT', '/api/circuit/workspace', {'requestId': key(), 'expectedRevision': state['revision'], 'workspace': workspace})
    recovered = call('GET', '/api/circuit/workspace')
    assert recovered['workspace']['sourceRef'] == ref(song) and recovered['workspace']['position'] == position
    help_context = {'sourceRef': ref(song), 'position': position, 'requested': True, 'requestedAction': 'support', 'boundary': True, 'timeBudgetSeconds': 60}
    help_plan = call('POST', '/api/research/interventions/prepare', {'requestId': key(), 'analysisId': chinese['id'], 'sessionId': key(), 'context': help_context})
    help_delivery = call('POST', '/api/research/interventions/' + help_plan['plan']['id'] + '/deliver', {
        'requestId': key(), 'expectedRevision': help_plan['plan']['revision'], 'context': help_context})
    assert help_delivery['plan']['status'] == 'delivered'
    assert help_delivery['receipt']['result']['selected']['action'] == 'requested-support'
    assert all(c['item']['family'] == 'supported-interpretation' for c in help_delivery['receipt']['result']['proposal']['selected'])
    assert all(i['scoring']['method'] == 'none' for i in chinese['graph']['exercises'])
    events = call('GET', '/api/content-progress')['events']
    assert not any(e.get('cycle', {}).get('observation') == 'response' for e in events)

    return {'schemaVersion': 1, 'generatedAt': datetime.now(timezone.utc).isoformat(), 'transport': 'real-loopback-HTTP',
            'synthetic': True, 'humanParticipants': 0, 'nativeClientInstalled': False,
            'operations': operations,
            'french': {'source': french_source, 'analysis': french, 'requiredNodes': requirement, 'bundle': bundle,
                       'before': before, 'after': after, 'posteriorChanges': changes, 'duplicateExactlyEqual': answer == retried,
                       'replay': replay, 'claim': 'Partial-support compound observation can inform unprovided components conditionally; fully unassisted counts and certification remain absent.'},
            'arabic': {'analysis': arabic, 'requiredNodes': arabic_requirement, 'finiteDiagnostic': diagnostics,
                       'claim': 'Two stipulated latent profiles share compound prediction and diverge after targeted probes.'},
            'timing': {'prepared': prepared, 'deliveryWithZeroTime': cancelled},
            'chinese': {'source': song, 'analysis': chinese, 'goal': goal, 'keep': kept, 'resumedWorkspace': recovered,
                        'requestedHelp': help_delivery, 'sourceProvenance': 'Original AI-authored lyric-shaped text fixture, not the user\'s actual chosen song.',
                        'audio': None, 'timing': None, 'actualSongAcceptance': 'blocked: permitted actual song/audio/transcript and verified variety required',
                        'elapsedLearningOutcome': None},
            'checks': {'retryIdempotent': True, 'posteriorReplay': True, 'zeroBudgetCancelled': True,
                       'requestedHelpSeparatedFromPractice': True, 'originalCircuitResponsesUnmodified': True,
                       'savedSourceAndPositionRecovered': True}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.output and args.output.exists():
        parser.error('Choose a new trace path; prior evidence is not overwritten.')
    with tempfile.TemporaryDirectory(prefix='nabu-research-http-') as temporary:
        with socket.socket() as reservation:
            reservation.bind(('127.0.0.1', 0))
            port = reservation.getsockname()[1]
        origin = f'http://127.0.0.1:{port}'
        environment = {**os.environ, 'NABU_DB': str(Path(temporary)/'synthetic.sqlite3'), 'NABU_ORIGIN': origin,
                       'NABU_HOST': '127.0.0.1', 'PORT': str(port), 'NABU_INVITE_CODE': '', 'NABU_BACKUP_ENABLED': 'false'}
        with (Path(temporary)/'server.log').open('wb') as log:
            process = subprocess.Popen([sys.executable, 'server.py'], cwd=ROOT, env=environment, stdout=log, stderr=subprocess.STDOUT)
            try:
                with httpx.Client(base_url=origin, headers={'Origin': origin}, timeout=30, trust_env=False) as client:
                    deadline = time.monotonic()+20
                    while True:
                        try:
                            if client.get('/api/health').status_code == 200:
                                break
                        except httpx.HTTPError:
                            pass
                        if time.monotonic()>deadline or process.poll() is not None:
                            raise RuntimeError('Disposable loopback server did not become ready.')
                        time.sleep(.1)
                    result = run(client)
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill(); process.wait()
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({'transport': result['transport'], 'operations': len(result['operations']), 'checks': result['checks'],
                      'humanParticipants': 0, 'output': str(args.output) if args.output else None}))


if __name__ == '__main__':
    main()
