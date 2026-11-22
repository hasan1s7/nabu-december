#!/usr/bin/env python3
"""Exercise the actual backend with one disposable SYNTHETIC learner.

Run from the repository root with the Python environment used by Nabu:
    .venv/bin/python tools/demo_circuit_backend.py

No running service, provider, production account, or external request is used.
The temporary SQLite database is deleted on exit. Outcomes below are assertions
about software behavior, not measurements of real learning.
"""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient
from server import create_app


def identity():
    return str(uuid.uuid4())


def checked(response):
    if response.status_code not in (200, 201):
        raise RuntimeError(f'{response.status_code}: {response.text}')
    return response.json()


def synthetic_events(user_id, task_id):
    # This fixture has explicit SYNTHETIC provenance in its source. It is never
    # imported into the application or appended to an existing learner store.
    program = """
import {createSupportFixture} from './tools/support_cycle_fixtures.mjs';
const f=createSupportFixture({actor:{userId:process.argv[1],tenantId:null},at:Number(process.argv[3])});
const attempt=f.begin(process.argv[2]);
f.respond(attempt,{choice:attempt.task.correctChoice});
process.stdout.write(JSON.stringify(f.events));
"""
    return json.loads(subprocess.check_output([
        'node', '--input-type=module', '-e', program, user_id, task_id,
        str(int(time.time() * 1000) - 10000),
    ], cwd=ROOT, text=True))


def demonstrate():
    with tempfile.TemporaryDirectory(prefix='nabu-circuit-demo-') as directory:
        app = create_app(Path(directory) / 'synthetic.sqlite3', 'http://testserver',
                         invite='', translation_key='')
        with TestClient(app, headers={'Origin': 'http://testserver'}) as client:
            account = checked(client.post('/api/register', json={
                'handle': 'synthetic_circuit', 'password': identity() + identity(),
            }))
            client.headers['X-CSRF-Token'] = account['csrf']
            client.headers['X-Nabu-Account'] = account['user']['id']
            catalogue = checked(client.get('/api/circuit/catalogue'))
            source = next(s for s in catalogue['scenes'] if s['language'] == 'es')
            common = {'language': 'es', 'contentId': source['contentId'], 'sessionId': identity()}
            context = {'goalMode': 'practice', 'boundary': True,
                       'requested': True, 'requestedAction': 'recognition'}

            checked(client.post('/api/circuit/keep', json={
                'requestId': identity(), 'contentId': source['contentId'], 'mode': 'practice',
            }))
            before = checked(client.post('/api/circuit/snapshot', json={**common, 'context': context}))
            assert before['ladder']['reading']['independentResponseCount'] == 0
            preparation = checked(client.post('/api/circuit/prepare', json={
                **common, 'context': context, 'requestId': identity(), 'mode': 'shadow',
            }))
            first = preparation['decision']
            task_before = first['result']['selected']['taskRef']['id']

            events = synthetic_events(account['user']['id'], task_before)
            checked(client.post('/api/content-progress', json={'events': events}))
            item = preparation['intervention']
            later = checked(client.post(f"/api/circuit/interventions/{item['id']}/evaluate", json={
                'requestId': identity(), 'expectedRevision': item['revision'], 'context': context,
            }))
            task_after = later['decision']['result']['selected']['taskRef']['id']
            assert task_after != task_before, 'New direct evidence should change the next authored task.'
            replay = checked(client.post(f"/api/circuit/decisions/{first['id']}/replay", json={}))
            assert replay['matched']
            assert replay['result']['selected']['taskRef']['id'] == task_before

            # Current consent, rather than consent at preparation, governs a
            # live delivery. This is still a disposable software demonstration.
            settings = checked(client.get('/api/circuit/preferences'))
            opted_in = checked(client.put('/api/circuit/preferences', json={
                'expectedRevision': settings['revision'],
                'preferences': {**settings['preferences'], 'unsolicitedEnabled': True,
                                'goalMode': 'practice', 'directions': ['reading']},
            }))
            live_context = {'goalMode': 'practice', 'boundary': True, 'requested': False}
            live = checked(client.post('/api/circuit/prepare', json={
                **common, 'context': live_context, 'requestId': identity(), 'mode': 'live',
            }))
            assert live['decision']['result']['selected']['action'] == 'recognition'
            checked(client.put('/api/circuit/preferences', json={
                'expectedRevision': opted_in['revision'],
                'preferences': {**opted_in['preferences'], 'unsolicitedEnabled': False},
            }))
            evidence_before_delivery = checked(client.get('/api/content-progress'))
            item = live['intervention']
            stopped = checked(client.post(f"/api/circuit/interventions/{item['id']}/deliver", json={
                'requestId': identity(), 'expectedRevision': item['revision'], 'context': live_context,
            }))
            assert stopped['intervention']['status'] == 'cancelled'
            assert checked(client.get('/api/content-progress')) == evidence_before_delivery
            assert stopped['decision']['result']['burden']['deliveredCount'] == 0

            raw = checked(client.post('/api/circuit/intake', json={
                'requestId': identity(), 'language': 'es',
                'title': 'Synthetic source', 'text': 'Cuando llegué, el tren ya había salido.',
            }))
            assert raw['card']['practice']['available'] is False
            arabic = checked(client.post('/api/circuit/snapshot', json={
                'language': 'ar', 'sessionId': identity(), 'context': {'requested': True},
            }))
            assert arabic['card']['source']['language'] == 'ar'
            assert client.get('/circuit-lab.html').status_code == 200
            after = later['decision']['result']['ladder']['reading']
            return {
                'scenario': 'SYNTHETIC disposable backend walkthrough; not a learning experiment',
                'registeredLanguages': len(catalogue['languages']),
                'savedSourceCreatesKnowledge': False,
                'preparedTask': task_before,
                'taskAfterSyntheticUnaidedResponse': task_after,
                'readingIndependentResponses': after['independentResponseCount'],
                'retentionStatus': after['retention']['status'],
                'originalReceiptReplayMatched': replay['matched'],
                'deliveryAfterOptOut': stopped['intervention']['status'],
                'unsolicitedBurdenCharged': stopped['decision']['result']['burden']['deliveredCount'],
                'deliveryCreatedLearningEvidence': stopped['learningEvidenceCreated'],
                'arbitrarySourceHasInventedRubric': raw['card']['practice']['available'],
                'arabicSourceLanguage': arabic['card']['source']['language'],
                'inspectorServed': True,
                'temporaryDatabaseRemovedOnExit': True,
            }


if __name__ == '__main__':
    print(json.dumps(demonstrate(), indent=2, ensure_ascii=False))
