#!/usr/bin/env python3
"""Disposable Day One API journeys and a real local HTTP startup check.

Run: .venv/bin/python tools/day_one_acceptance.py --output /tmp/nabu-day-one.json

Hasan, Patrick and Beginner below are explicit synthetic role labels, not real
accounts or observed people. Random credentials remain in memory. All databases
are temporary and deleted at exit. No provider, published song, or human response
is used; there is no deployment or external request.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient
from server import create_app


FIXTURE = {
    'title': 'Original Mandarin engineering fixture — not a released song',
    'text': '今天我们一起听歌。明天我们再唱一遍。',
    'selection': '我们一起听歌',
    'language': 'zh-CN',
    'provenance': 'Original synthetic text for software acceptance. No audio or independent linguistic review.',
}
SCENARIOS = (
    {'label': 'Hasan — synthetic', 'slug': 'hasan',
     'activity': 'Understand the chorus of my chosen song.',
     'destination': 'Understand the chorus without translation', 'timeHorizon': 'In two days',
     'modalities': ['reading', 'listening'], 'minutes': 12, 'explanationLanguage': 'en'},
    {'label': 'Patrick — synthetic', 'slug': 'patrick',
     'activity': 'Practise performing one line of my chosen song.',
     'destination': 'Perform one line', 'timeHorizon': 'In two days',
     'modalities': ['listening', 'speaking'], 'minutes': 15, 'explanationLanguage': 'de'},
    {'label': 'Monolingual beginner — synthetic', 'slug': 'beginner',
     'activity': 'Understand this one phrase.', 'destination': None, 'timeHorizon': None,
     'modalities': ['reading'], 'minutes': 5, 'explanationLanguage': 'en'},
)


def identity():
    return str(uuid.uuid4())


def checked(response):
    if response.status_code not in (200, 201):
        # Do not print request bodies, cookies, or random credentials.
        raise RuntimeError(f'{response.request.method} {response.request.url.path} returned {response.status_code}')
    return response.json()


def source_ref(source):
    return {key: source[key] for key in ('contentId', 'version', 'language')}


def login(client, account):
    result = checked(client.post('/api/login', json={'handle': account['handle'], 'password': account['password']}))
    client.headers['X-CSRF-Token'] = result['csrf']
    client.headers['X-Nabu-Account'] = result['user']['id']


def assert_no_scores(client):
    events = checked(client.get('/api/content-progress'))['events']
    assert not any(event.get('cycle', {}).get('observation') == 'response' for event in events)
    assert not any(event.get('evidence', {}).get('observation') == 'response' for event in events)
    return events


def journeys(directory):
    database = Path(directory) / 'journeys.sqlite3'
    app = create_app(database, 'http://testserver', invite='', translation_key='')
    accounts, cases, clients = [], [], []
    with TestClient(app, headers={'Origin': 'http://testserver'}):
        try:
            for scenario in SCENARIOS:
                client = TestClient(app, headers={'Origin': 'http://testserver'})
                clients.append(client)
                credentials = {'handle': 'day1_' + scenario['slug'] + '_' + secrets.token_hex(3),
                               'password': secrets.token_urlsafe(30)}
                account = checked(client.post('/api/register', json=credentials))
                client.headers['X-CSRF-Token'] = account['csrf']
                client.headers['X-Nabu-Account'] = account['user']['id']
                accounts.append(credentials)
                start = len(FIXTURE['text'].split(FIXTURE['selection'])[0].encode('utf-16-le')) // 2
                end = start + len(FIXTURE['selection'].encode('utf-16-le')) // 2
                intake_body = {'requestId': identity(), 'language': FIXTURE['language'],
                               'text': FIXTURE['text'], 'title': FIXTURE['title'] + ' / ' + scenario['slug'],
                               'origin': 'pasted', 'selectionStart': start, 'selectionEnd': end,
                               'sourceUrl': 'https://example.org/nabu-original-engineering-fixture', 'seconds': 12}
                imported = checked(client.post('/api/circuit/intake', json=intake_body))
                assert checked(client.post('/api/circuit/intake', json=intake_body)) == imported
                source = imported['source']
                goal_body = {'requestId': identity(), 'tenantId': None, 'expectedIntentRef': None,
                             'goal': {key: scenario[key] for key in ('activity', 'destination', 'timeHorizon', 'modalities', 'minutes', 'explanationLanguage')}}
                goal_body['goal'].update(language='zh-CN', sourceRef=source_ref(source))
                goal = checked(client.post('/api/circuit/goal', json=goal_body))
                assert checked(client.post('/api/circuit/goal', json=goal_body)) == goal
                assert goal['intent']['destination'] == scenario['destination']

                # Explicitly request contextual help. An arbitrary imported
                # fixture has no reviewed local explanation; continue is honest.
                session = identity()
                context = {'goalMode': 'understand', 'requested': True, 'requestedAction': 'explain'}
                help_request = checked(client.post('/api/circuit/prepare', json={
                    'requestId': identity(), 'language': 'zh-CN', 'contentId': source['contentId'],
                    'sessionId': session, 'mode': 'live', 'context': context}))
                item = help_request['intervention']
                help_result = checked(client.post('/api/circuit/interventions/' + item['id'] + '/deliver', json={
                    'requestId': identity(), 'expectedRevision': item['revision'], 'context': context}))
                assert help_result['learningEvidenceCreated'] is False
                assert help_result['decision']['result']['selected']['action'] == 'continue'

                keep_body = {'requestId': identity(), 'contentId': source['contentId'], 'mode': 'practice'}
                kept = checked(client.post('/api/circuit/keep', json=keep_body))
                assert checked(client.post('/api/circuit/keep', json=keep_body)) == kept
                assert kept['knowledgeClaim'] is None
                initial = checked(client.get('/api/circuit/workspace'))
                state = {**initial['workspace'], 'space': 'read', 'sourceRef': source_ref(source),
                         'intentRef': goal['goal']['intentRef'], 'minutes': scenario['minutes'],
                         'explanationLanguage': scenario['explanationLanguage'],
                         'position': {'selectionStart': start, 'selectionEnd': end, 'seconds': 18, 'scrollFraction': .5}}
                workspace_body = {'requestId': identity(), 'expectedRevision': initial['revision'], 'tenantId': None, 'workspace': state}
                resumed = checked(client.put('/api/circuit/workspace', json=workspace_body))
                assert checked(client.put('/api/circuit/workspace', json=workspace_body)) == resumed

                # The same-language catalogue task remains unrelated to this
                # imported text. Refusing it is part of the acceptance contract.
                catalogue = checked(client.get('/api/circuit/catalogue'))
                authored = next(s for s in catalogue['scenes'] if s['language'] == 'zh-CN' and s['reviewedTasks'])
                unrelated = client.post('/api/circuit/practice/start', json={
                    'requestId': identity(), 'language': 'zh-CN', 'contentId': source['contentId'],
                    'sessionId': session, 'taskRef': authored['reviewedTasks'][0]['taskRef']})
                assert unrelated.status_code == 422
                events = assert_no_scores(client)
                assert len([e for e in events if e.get('moment', {}).get('action') == 'keep']) == 1
                projection = checked(client.post('/api/circuit/snapshot', json={
                    'language': 'zh-CN', 'contentId': source['contentId'], 'sessionId': session}))
                assert projection['evidenceSummary']['responses'] == 0
                assert projection['evidenceSummary']['exposureIsMastery'] is False
                assert projection['evidenceSummary']['knowledgeFromNonClicks'] is False
                assert projection['card']['practice']['available'] is False
                credentials.update(workspace=resumed, source=source)
                cases.append({'scenario': scenario['label'], 'synthetic': True,
                              'goal': goal['goal'], 'captureRetryMatched': True, 'goalRetryMatched': True,
                              'keepRetryMatched': True, 'workspaceRetryMatched': True,
                              'sourceVersion': source['version'], 'selectedText': source['selectedText'],
                              'mediaLocatorSeconds': 18, 'recordedPlayback': False,
                              'scoredResponses': 0, 'saveKnowledgeClaim': None,
                              'reviewedHelpStatus': 'unavailable-for-imported-fixture',
                              'unrelatedPracticeRejected': True,
                              'rehearsalStatus': 'not-auto-scored', 'restartResumeMatched': False})
        finally:
            for client in clients:
                client.close()

    # A new application object reads the same database: no in-memory state is
    # retained as the authority for source, goal, save or resume.
    restarted = create_app(database, 'http://testserver', invite='', translation_key='')
    with TestClient(restarted, headers={'Origin': 'http://testserver'}) as client:
        for account, case in zip(accounts, cases):
            login(client, account)
            current = checked(client.get('/api/circuit/workspace'))
            assert current == account['workspace']
            saved = checked(client.get('/api/circuit/saved'))['items']
            assert len(saved) == 1 and saved[0]['contentId'] == account['source']['contentId']
            assert saved[0]['title'].endswith(account['handle'].split('_')[1])
            assert len(assert_no_scores(client)) == 1
            case['restartResumeMatched'] = True
            # Stable public summary excludes internal account/intent IDs.
            case['goal'].pop('intentRef', None)
            checked(client.post('/api/logout', json={}))
            client.headers.pop('X-CSRF-Token', None)
            client.headers.pop('X-Nabu-Account', None)
    return cases


def http_smoke(directory):
    """Start, reach and stop uvicorn inside this one process/network namespace."""
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    environment = os.environ.copy()
    environment.update(NABU_DB=str(Path(directory) / 'http-smoke.sqlite3'), NABU_ORIGIN=origin,
                       NABU_INVITE_CODE='', NABU_OPEN_SIGNUP='false', NABU_BACKUP_ENABLED='false')
    command = [sys.executable, '-m', 'uvicorn', 'server:app', '--host', '127.0.0.1', '--port', str(port), '--log-level', 'warning']
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    process = None
    with (Path(directory) / 'uvicorn.log').open('wb') as log:
        try:
            process = subprocess.Popen(command, cwd=ROOT, env=environment, stdout=log, stderr=subprocess.STDOUT)
            deadline = time.monotonic() + 20
            health = None
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    break
                try:
                    with opener.open(origin + '/api/health', timeout=1) as response:
                        health = json.load(response)
                    break
                except (urllib.error.URLError, TimeoutError, OSError):
                    time.sleep(.15)
            if not health or health.get('ok') is not True:
                return {'status': 'blocked', 'health': False, 'learn': False,
                        'reason': 'Local uvicorn did not become reachable within the bounded startup window.'}
            with opener.open(origin + '/learn', timeout=3) as response:
                document = response.read().decode('utf-8')
                learn_ok = response.status == 200 and 'nabu' in document.lower() and '<html' in document.lower()
            if not learn_ok:
                raise RuntimeError('The /learn route did not return the Nabu HTML document.')
            return {'status': 'passed', 'transport': 'actual loopback HTTP to uvicorn subprocess',
                    'health': health, 'learn': {'status': 200, 'nabuHtml': True},
                    'productionDeployment': False, 'browserVisualAcceptance': False}
        except (OSError, urllib.error.URLError, TimeoutError) as error:
            return {'status': 'blocked', 'health': False, 'learn': False,
                    'reason': 'Local startup/HTTP capability unavailable: ' + type(error).__name__}
        finally:
            if process and process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--skip-http-smoke', action='store_true', help='Explicitly mark the subprocess HTTP check as not attempted.')
    options = parser.parse_args()
    # Even when invoked from a configured production shell, synthetic fixture
    # databases must never enter an offsite backup destination.
    with patch.dict(os.environ, {'NABU_BACKUP_ENABLED': 'false'}), tempfile.TemporaryDirectory(prefix='nabu-day-one-acceptance-') as directory:
        cases = journeys(directory)
        smoke = {'status': 'not-attempted'} if options.skip_http_smoke else http_smoke(directory)
    result = {'schemaVersion': 1, 'status': 'passed' if smoke['status'] == 'passed' else 'api-journeys-passed-http-not-verified',
              'scope': 'Synthetic software acceptance; no human-learning or production-readiness claim.',
              'fixture': FIXTURE, 'cases': cases, 'httpSmoke': smoke,
              'temporaryDatabasesRemoved': True, 'realAccountsCreated': False,
              'credentialsPublished': False, 'externalProviderRequests': 0,
              'remainingLimits': ['The fixture is not the founders’ chosen released Chinese song.',
                                  'No real audio, pronunciation assessment, or independently reviewed exercise exists for this imported fixture.',
                                  'Unavailable reviewed help and unrelated practice remain explicit instead of fabricating content or evidence.',
                                  'HTTP acceptance does not establish browser rendering or native-device installation.'],
              'reproduce': ['.venv/bin/python tools/day_one_acceptance.py --output /tmp/nabu-day-one-acceptance.json',
                            '.venv/bin/python -m pytest -q tests/test_circuit_day_one.py']}
    encoded = json.dumps(result, indent=2, ensure_ascii=False) + '\n'
    if options.output:
        options.output.parent.mkdir(parents=True, exist_ok=True)
        options.output.write_text(encoded)
    print(encoded, end='')
    return 0 if smoke['status'] in ('passed', 'not-attempted') else 2


if __name__ == '__main__':
    raise SystemExit(main())
