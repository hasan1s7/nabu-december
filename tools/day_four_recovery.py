#!/usr/bin/env python3
"""Disposable populated recovery and calendar-return drills against real APIs.

Run: .venv/bin/python tools/day_four_recovery.py --output /tmp/nabu-day4-recovery.json
Uses synthetic accounts, original fixture text and controlled clocks. No people,
network provider, production database or actual two-year interval is involved.
"""
from __future__ import annotations

import argparse
from contextlib import closing
from datetime import datetime
import hashlib
import json
from pathlib import Path
import secrets
import sqlite3
import subprocess
import sys
import tempfile
import uuid
from unittest.mock import patch
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import circuit_backend
from backup_service import restore, file_digest, validate_database
from fastapi.testclient import TestClient
from server import create_app, SCHEMA, password_hash
from social import SCHEMA as SOCIAL_SCHEMA
from upgrades import SCHEMA as UPGRADE_SCHEMA
from tools.backup_database import backup

ORIGIN = 'http://testserver'
START = datetime(2026, 11, 19, 15, 0, tzinfo=ZoneInfo('America/New_York'))


def add_calendar_years(value, years):
    """Keep local wall time; Feb 29 maps explicitly to Feb 28 in a non-leap year."""
    try:
        return value.replace(year=value.year + years)
    except ValueError:
        if value.month != 2 or value.day != 29:
            raise
        return value.replace(year=value.year + years, day=28)


def new_id():
    return str(uuid.uuid4())


def checked(response):
    if response.status_code not in (200, 201):
        raise RuntimeError(f'{response.request.method} {response.request.url.path}: HTTP {response.status_code}')
    return response.json()


def reference(source):
    return {key: source[key] for key in ('contentId', 'version', 'language')}


def headers(client, result):
    client.headers['X-CSRF-Token'] = result['csrf']
    client.headers['X-Nabu-Account'] = result['user']['id']


def register(app, label):
    client = TestClient(app, headers={'Origin': ORIGIN})
    account = {'handle': 'recovery_' + label + '_' + secrets.token_hex(3),
               'password': secrets.token_urlsafe(32)}
    result = checked(client.post('/api/register', json=account))
    headers(client, result)
    return client, account


def login(client, account):
    headers(client, checked(client.post('/api/login', json=account)))


def table_fingerprints(path):
    """Compare whole database content without writing private rows to the report."""
    with closing(sqlite3.connect(path)) as conn:
        tables = [row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
        result = {}
        for table in tables:
            rows = sorted(json.dumps(row, ensure_ascii=False, separators=(',', ':'), default=str)
                          for row in conn.execute('SELECT * FROM "' + table.replace('"', '""') + '"'))
            result[table] = {'rows': len(rows), 'sha256': hashlib.sha256('\n'.join(rows).encode()).hexdigest()}
        return result


def note_card(at):
    return {'id': new_id(), 'front': 'water', 'back': 'agua', 'sourceLang': 'en', 'targetLang': 'es',
            'context': 'Original synthetic fixture', 'note': 'Synthetic private note preserved by recovery',
            'deck': 'Recovery fixture', 'tags': [], 'attribution': '', 'conceptId': 'food.water',
            'createdAt': at, 'updatedAt': at, 'revision': 0, 'archived': False,
            'schedule': {'algorithm': 'nabu-srs-v1', 'state': 'new', 'step': 0,
                         'due': at, 'interval': 0, 'ease': 2.5, 'reps': 0, 'lapses': 0, 'lastReview': None}}


def snapshot(client, source, **context):
    return checked(client.post('/api/circuit/snapshot', json={
        'language': source['language'], 'contentId': source['contentId'], 'sessionId': new_id(),
        'context': context}))


def events(client):
    return checked(client.get('/api/content-progress'))['events']


def populated_scenarios(directory):
    database = Path(directory) / 'representative.sqlite3'
    app = create_app(database, ORIGIN, invite='', translation_key='')
    clock = [int(START.timestamp() * 1000)]
    frozen_hash = circuit_backend.implementation_hash()
    clients = []
    with patch.object(circuit_backend, 'now_ms', lambda: clock[0]), patch.object(circuit_backend, 'implementation_hash', lambda: frozen_hash):
        try:
            with TestClient(app, headers={'Origin': ORIGIN}):
                owner, account = register(app, 'owner'); clients.append(owner)
                other, other_account = register(app, 'other'); clients.append(other)
                uid, other_uid = owner.headers['X-Nabu-Account'], other.headers['X-Nabu-Account']
                card = checked(owner.post('/api/library/translations', json={'card': note_card(clock[0]), 'provider': 'Word graph'}))['card']
                friend = checked(owner.post('/api/friends', json={'handle': other_account['handle']}))
                checked(other.patch('/api/friends/' + friend['id'], json={'status': 'accepted'}))
                shared = checked(owner.post('/api/shared-libraries', json={
                    'title': 'Synthetic shared fixture', 'description': '', 'cardIds': [card['id']],
                    'recipients': [other_account['handle']]}))
                source = checked(owner.post('/api/circuit/intake', json={
                    'requestId': new_id(), 'language': 'es', 'text': 'Uno dos.\nUno tres.',
                    'title': 'Original synthetic recovery passage', 'selectionStart': 4, 'selectionEnd': 7,
                    'sourceUrl': 'https://example.org/permitted-fixture-reference', 'seconds': 42}))['source']
                peer_source = checked(other.post('/api/circuit/intake', json={
                    'requestId': new_id(), 'language': 'ar', 'text': 'نص تجريبي خاص', 'title': 'Other synthetic private passage'}))['source']
                keep = checked(owner.post('/api/circuit/keep', json={
                    'requestId': new_id(), 'contentId': source['contentId'], 'mode': 'reference'}))
                assert keep['knowledgeClaim'] is None
                assert not any(e.get('cycle', {}).get('observation') == 'response' for e in events(owner))
                goal = checked(owner.post('/api/circuit/goal', json={
                    'requestId': new_id(), 'expectedIntentRef': None, 'goal': {
                        'activity': 'Understand one line at my own pace.', 'destination': None,
                        'language': 'es', 'modalities': ['reading'], 'minutes': 5, 'explanationLanguage': 'en',
                        'sourceRef': reference(source), 'deadlineAt': clock[0] + 2 * 86400000,
                        'deadlineTimeZone': 'America/New_York'}}))
                assert goal['goal']['deadlineStatus'] == 'upcoming'
                initial = checked(owner.get('/api/circuit/workspace'))
                workspace = checked(owner.put('/api/circuit/workspace', json={
                    'requestId': new_id(), 'expectedRevision': initial['revision'],
                    'workspace': {**initial['workspace'], 'sourceRef': reference(source),
                                  'intentRef': goal['goal']['intentRef'], 'position': {
                                      'selectionStart': 4, 'selectionEnd': 7, 'seconds': 42, 'scrollFraction': .6}}}))
                prefs = checked(owner.get('/api/circuit/preferences'))
                checked(owner.put('/api/circuit/preferences', json={
                    'expectedRevision': prefs['revision'], 'preferences': {**prefs['preferences'], 'maxPerSession': 2}}))
                exposure = checked(owner.post('/api/circuit/sources/exposure', json={
                    'requestId': new_id(), 'sourceRef': reference(source), 'kind': 'lookup-opened'}))
                revised = checked(owner.post('/api/circuit/sources/revise', json={
                    'requestId': new_id(), 'sourceRef': reference(source),
                    'text': 'Nuevo: Uno dos.\nUno tres.', 'reason': 'Synthetic transcription correction'}))['source']
                assert revised['revisionOf'] == reference(source)
                analysis = checked(owner.post('/api/circuit/sources/analysis', json={
                    'language': 'es', 'contentId': revised['contentId'], 'sessionId': new_id()}))
                bridge = checked(owner.post('/api/circuit/sources/bridge', json={
                    'requestId': new_id(), 'sourceRef': reference(revised),
                    'segmentId': analysis['preparation']['bridges'][0]['segmentId']}))
                assert bridge['source']['bridge']['destinationRef'] == reference(revised)

                authored = next(s for s in checked(owner.get('/api/circuit/catalogue'))['scenes']
                                if s['language'] == 'es' and s['reviewedTasks'])
                task = authored['reviewedTasks'][0]['taskRef']
                answers = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
                    "import {SUPPORT_TASKS} from './public/nabu-support-tasks.js';console.log(JSON.stringify(Object.fromEntries(SUPPORT_TASKS.map(t=>[t.id,t.correctChoice]))));"], cwd=ROOT, text=True))
                started = checked(owner.post('/api/circuit/practice/start', json={
                    'requestId': new_id(), 'language': 'es', 'contentId': authored['contentId'],
                    'sessionId': new_id(), 'taskRef': task}))
                clock[0] += 100
                attempt = started['attempt']
                answer = checked(owner.post('/api/circuit/practice/' + attempt['id'] + '/answer', json={
                    'requestId': new_id(), 'expectedRevision': attempt['revision'],
                    'response': {'choice': answers[task['id']]}}))
                assert answer['result']['independent'] is True and answer['result']['scoring']['outcome'] == 'correct'
                clock[0] += 100
                before = snapshot(owner, authored)
                assert before['ladder']['reading']['retention']['status'] == 'not-yet-due'
                prepared = checked(owner.post('/api/circuit/prepare', json={
                    'requestId': new_id(), 'language': 'es', 'contentId': authored['contentId'],
                    'sessionId': new_id(), 'mode': 'live', 'context': {'requested': True, 'goalMode': 'practice'}}))
                old_cookie = owner.cookies.get('nabu_session')
                token = checked(owner.post('/api/extension-tokens', json={'extensionId': 'a' * 32, 'label': 'Synthetic recovery', 'days': 7}))
                recovery_code = checked(owner.post('/api/account/recovery', json={'password': account['password']}))['recoveryCode']
                word = {'front': 'water', 'back': 'agua', 'sourceLang': 'en', 'targetLang': 'es', 'context': ''}
                link = checked(owner.post('/api/word-links', json={'requestId': new_id(), 'card': word, 'expiresDays': 30}))
                feedback_request = {'requestId': new_id(), 'category': 'bug', 'message': 'Synthetic recovery acceptance note',
                                    'context': {'space': 'read', 'language': 'es'}}
                feedback = checked(owner.post('/api/circuit/feedback', json=feedback_request))
                assert checked(owner.post('/api/circuit/feedback', json=feedback_request)) == feedback
                assert checked(other.get('/api/circuit/feedback'))['total'] == 0
                historical = events(owner)
                original_export = checked(owner.get('/api/circuit/export'))
                assert peer_source['contentId'] not in json.dumps(original_export)
                original_tables = table_fingerprints(database)
                frozen = Path(directory) / 'snapshot.sqlite3'
                backup(database, frozen)
                assert table_fingerprints(frozen) == original_tables
                checksum = file_digest(frozen)

            restored = restore(frozen, Path(directory) / 'clean' / 'restored.sqlite3', expected_sha256=checksum)
            restored_tables = table_fingerprints(restored)
            exempt = {'sessions', 'extension_tokens', 'recovery_codes', 'word_links'}
            learner_tables = {name: rows for name, rows in original_tables.items() if name not in exempt}
            assert all(restored_tables[name] == rows for name, rows in learner_tables.items())
            for name in ('sessions', 'extension_tokens', 'recovery_codes'):
                assert restored_tables[name]['rows'] == 0
            assert table_fingerprints(database) == original_tables
            fresh = create_app(restored, ORIGIN, invite='', translation_key='')
            with TestClient(fresh, headers={'Origin': ORIGIN}) as resumed:
                resumed.cookies.set('nabu_session', old_cookie)
                assert resumed.get('/api/circuit/workspace').status_code == 401
                resumed.cookies.clear()
                assert resumed.post('/api/recover', json={**account, 'code': recovery_code}).status_code == 400
                assert resumed.get('/api/word-links/' + link['slug']).status_code == 404
                with TestClient(fresh, headers={'Origin': 'chrome-extension://' + 'a' * 32,
                                               'Authorization': 'Bearer ' + token['token']}) as extension:
                    assert extension.get('/api/extension/circuit/workspace').status_code == 401
                login(resumed, account)
                assert checked(resumed.get('/api/library'))['cards'][0] == card
                current = checked(resumed.get('/api/circuit/workspace'))
                assert current['workspace'] == workspace['workspace']
                assert events(resumed) == historical
                assert checked(resumed.get('/api/circuit/feedback'))['items'][0]['id'] == feedback['id']
                for key in ('inputs', 'attempts', 'workspaces', 'exposures', 'decisions', 'interventions', 'preferences', 'evidenceEvents'):
                    assert checked(resumed.get('/api/circuit/export'))[key] == original_export[key]
                original_analysis = checked(resumed.post('/api/circuit/sources/analysis', json={
                    'language': 'es', 'contentId': source['contentId'], 'sessionId': new_id()}))
                assert reference(original_analysis['revisionState']['successorRef']) == reference(revised)

                end = add_calendar_years(START, 2)
                clock[0] = int(end.timestamp() * 1000)
                future = snapshot(resumed, authored)
                assert future['continuation']['available'] is True and future['selected']['action'] == 'continue'
                assert future['ladder']['reading']['demonstratedContexts'] == before['ladder']['reading']['demonstratedContexts']
                assert future['ladder']['reading']['retention']['status'] == 'due'
                earlier_estimate = before['belief']['estimates'][0]
                later_estimate = future['belief']['estimates'][0]
                assert later_estimate['atObservation'] == earlier_estimate['atObservation']
                assert later_estimate['eventIds'] == earlier_estimate['eventIds']
                assert later_estimate['predictionTransition']['observation'] is False
                assert later_estimate['prediction']['mean'] < earlier_estimate['prediction']['mean']
                deadline = checked(resumed.get('/api/circuit/workspace'))['goal']
                assert deadline['deadlineStatus'] == 'passed'
                assert deadline['deadlineAt'] == goal['goal']['deadlineAt']
                terminal = checked(resumed.post('/api/circuit/interventions/' + prepared['intervention']['id'] + '/deliver', json={
                    'requestId': new_id(), 'expectedRevision': prepared['intervention']['revision'],
                    'context': {'requested': True, 'goalMode': 'practice'}}))
                assert terminal['intervention']['status'] == 'expired'
                assert terminal['decision']['result']['selected']['reasonCodes'] == ['preparation-expired']
                assert events(resumed) == historical
                # Explicit release mismatch proves preserved history can be read
                # while old exact replay is refused. This is a lifecycle test,
                # not a claim that a different mathematical model was evaluated.
                with patch.object(circuit_backend, 'implementation_hash', lambda: 'synthetic-next-release'):
                    assert resumed.post('/api/circuit/decisions/' + started['decision']['id'] + '/replay', json={}).status_code == 409
                    assert checked(resumed.get('/api/circuit/practice/' + attempt['id']))['attempt']['result'] == answer['result']
                    assert snapshot(resumed, authored)['evidenceSummary']['responses'] == 1
                assert events(resumed) == historical

                # Destructive operations run only on the restored disposable copy.
                retained = checked(resumed.request('DELETE', '/api/circuit/history', json={'confirm': 'delete-circuit-history'}))
                assert retained['retainsEvidence'] is True
                assert events(resumed) == historical
                assert checked(resumed.get('/api/library'))['cards'][0] == card
                assert checked(resumed.get('/api/circuit/workspace'))['goal'] is not None
                assert checked(resumed.get('/api/circuit/feedback'))['total'] == 1
                checked(resumed.request('DELETE', '/api/account', json={'password': account['password']}))
                with closing(sqlite3.connect(restored)) as conn:
                    assert conn.execute('SELECT COUNT(*) FROM users WHERE id=?', (uid,)).fetchone()[0] == 0
                    assert conn.execute('SELECT COUNT(*) FROM users WHERE id=?', (other_uid,)).fetchone()[0] == 1
                    for table, owner_column in (('cloud_cards','owner_id'), ('content_events','user_id'), ('nabu_intents','owner_user_id'),
                                                ('circuit_feedback','owner_user_id'), ('circuit_inputs','owner_user_id'), ('circuit_exposures','owner_user_id')):
                        assert conn.execute('SELECT COUNT(*) FROM ' + table + ' WHERE ' + owner_column + '=?', (uid,)).fetchone()[0] == 0
                    assert not conn.execute('PRAGMA foreign_key_check').fetchall()
                with TestClient(fresh, headers={'Origin': ORIGIN}) as peer:
                    login(peer, other_account)
                    assert checked(peer.get('/api/circuit/export'))['inputs'][0]['content_id'] == peer_source['contentId']

            return {
                'restore': {'allLearnerTablesMatched': True, 'tablesCompared': len(learner_tables),
                            'populatedTablesCompared': sum(v['rows'] > 0 for v in learner_tables.values()),
                            'backupSHA256': checksum, 'snapshotContainsCommittedData': True,
                            'privateFileMode': oct(frozen.stat().st_mode & 0o777),
                            'oldCredentialsRejected': True, 'invalidatedCredentials': ['web sessions', 'extension bearer tokens', 'recovery codes', 'public word links'],
                            'originalDatabaseUnchanged': True, 'versionedSourcesAndAnswersPreserved': True,
                            'privateNotesPreferencesGoalsRelationshipsPreserved': True, 'feedbackReceiptsPreserved': True,
                            'ownerScopedExportVerified': True, 'circuitVsAccountDeletionVerified': True,
                            'offsiteDisasterRecovery': False},
                'calendarReturn': {'calendarYears': 2, 'start': START.isoformat(), 'end': end.isoformat(),
                                   'elapsedDays': (end.timestamp() - START.timestamp()) / 86400,
                                   'calendarRule': 'same local wall time; February 29 maps to February 28 if needed',
                                   'eventsUnchanged': True, 'historicalAchievementsPreserved': True,
                                   'predictionChangedWithoutObservation': True, 'deadlineStatus': 'passed',
                                   'pendingOfferStatus': 'expired', 'forcedRetest': False,
                                   'changedReleaseRefusesExactReplayButReadsEvidence': True,
                                   'newMathematicalModelEvaluated': False, 'outsidePractice': 'unobserved'},
            }
        finally:
            for client in clients:
                client.close()


def legacy_migration(directory):
    """Actual supported v3 schema, populated before any current app startup."""
    path = Path(directory) / 'legacy-v3.sqlite3'
    account = {'handle': 'legacy_recovery', 'password': secrets.token_urlsafe(32)}
    card = note_card(int(START.timestamp() * 1000))
    uid = new_id()
    with closing(sqlite3.connect(path)) as conn:
        conn.executescript(SCHEMA + SOCIAL_SCHEMA + UPGRADE_SCHEMA)
        conn.execute('INSERT INTO users VALUES(?,?,?,?)', (uid, account['handle'], password_hash(account['password']), 1))
        conn.execute('INSERT INTO cloud_cards VALUES(?,?,?,?,?)', (uid, card['id'], 'legacy-original-identity', json.dumps(card), 0))
        conn.commit()
        assert conn.execute('PRAGMA user_version').fetchone()[0] == 3
        assert not conn.execute("SELECT 1 FROM sqlite_master WHERE name='circuit_workspaces'").fetchone()
    frozen = backup(path, Path(directory) / 'legacy-v3-backup.sqlite3')
    recovered = restore(frozen, Path(directory) / 'legacy-upgraded.sqlite3', expected_sha256=file_digest(frozen))
    app = create_app(recovered, ORIGIN, invite='', translation_key='')
    with TestClient(app, headers={'Origin': ORIGIN}) as client:
        login(client, account)
        assert checked(client.get('/api/library'))['cards'][0] == card
        assert checked(client.get('/api/circuit/workspace'))['revision'] == 0
        assert checked(client.get('/api/circuit/export'))['evidenceEvents'] == []
    with closing(sqlite3.connect(recovered)) as conn:
        version = conn.execute('PRAGMA user_version').fetchone()[0]
        assert version == 4
        assert conn.execute("SELECT 1 FROM sqlite_master WHERE name='circuit_exposures'").fetchone()
    validate_database(recovered)
    return {'fromVersion': 3, 'toVersion': version, 'populatedBeforeCurrentStartup': True,
            'privateCardAndSchedulePreserved': True, 'newTablesAdded': True, 'inventedEvidence': False}


def run_acceptance(directory):
    Path(directory).mkdir(parents=True, exist_ok=True)
    result = populated_scenarios(directory)
    result['legacyMigration'] = legacy_migration(directory)
    return {'schemaVersion': 1, 'suite': 'day4-populated-recovery-v1', 'status': 'passed',
            'synthetic': True, 'humanEvidence': False, 'externalProviderCalls': 0,
            'productionMutation': False, **result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='nabu-day4-recovery-') as directory:
        result = run_acceptance(directory)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'status': result['status'], 'output': str(args.output), 'synthetic': True}))


if __name__ == '__main__':
    main()
