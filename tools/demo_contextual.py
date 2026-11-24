#!/usr/bin/env python3
"""Run the contextual HTTP protocol in an isolated, disposable account.

No browser, production database, paid provider, or audio network request is used.
The clock advances explicitly for the next-day protocol check. Answers remain
unscored because this demo uses the draft bank, not human-reviewed item keys.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import tempfile
import time
import uuid
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient
import contextual_evaluation as evaluation
from contextual_grammar import project_occurrence
from lexa_contracts import language_registry, parse_text_import, utf16_length
from server import create_app

API = '/api/lexa/contextual-grammar'


def key():
    return str(uuid.uuid4())


def accept(response):
    if response.status_code not in (200, 201):
        raise RuntimeError(f'{response.status_code}: {response.text}')
    return response.json()


def bound(source):
    meta = source['_nabu']
    return {'requestId': key(), 'documentId': meta['documentId'], 'expectedRevision': meta['revision'],
            'sourceHash': meta['sourceHash'], 'sourceRef': meta['sourceRef']}


def source_document(code, text, **extra):
    return {'id': key(), 'title': 'Synthetic protocol source', 'language': code, 'lang': 'latin',
            'text': text, 'sub': '', 'tags': [], 'audio': '', 'gloss': {}, 'status': {}, 'lines': {},
            'notes': {}, 'added': 1000, 'opened': 1000, **extra}


def demonstrate():
    fixtures = json.loads((ROOT / 'public/contextual-grammar-fixtures.json').read_text())['entries']
    entries = [next(f for f in fixtures if f['language'] == language['code']) for language in language_registry()]
    sources = [source_document(entry['language'], entry['frame']) for entry in entries]
    subtitle = parse_text_import('1\n00:00:01,000 --> 00:00:03,000\nShe does not leave.\n', 'synthetic.srt')
    sources.append(source_document('en', subtitle['text'], **{k: v for k, v in subtitle.items() if k != 'text'},
                                   media={'kind': 'audio', 'url': 'https://example.invalid/synthetic.wav', 'mimeType': 'audio/wav'}))
    clock = int(time.time() * 1000)
    clock_token = evaluation._DEMO_CLOCK.set(clock)
    try:
        with tempfile.TemporaryDirectory(prefix='nabu-contextual-demo-') as directory:
            app = create_app(Path(directory) / 'demo.sqlite3', 'http://testserver', invite='', translation_key='')
            with TestClient(app, headers={'Origin': 'http://testserver'}) as client:
                account = accept(client.post('/api/register', json={'handle': 'context_demo', 'password': 'Synthetic isolated demo 42!'}))
                client.headers.update({'X-CSRF-Token': account['csrf'], 'X-Nabu-Account': account['user']['id']})
                saved = accept(client.post('/api/lexa/state', json={
                    'requestId': key(), 'expectedRevision': 0, 'state': {'v': 3, 'texts': sources, 'sys': 'en'}}))['state']['texts']
                languages, episodes = [], []
                for source, fixture in zip(saved, entries):
                    index = source['text'].index(fixture['target'])
                    start = utf16_length(source['text'][:index])
                    end = start + utf16_length(fixture['target'])
                    spans = [{'start': start, 'end': end}]
                    episode = accept(client.post(API + '/episodes', json={
                        **bound(source), 'spans': spans, 'outputLanguage': 'en', 'modality': 'reading',
                        'variant': 'gloss-only', 'constructionId': fixture['constructionId']}))['episode']
                    help_result = accept(client.post(API + '/episodes/' + episode['id'] + '/help', json=bound(source)))
                    accept(client.post(API + '/episodes/' + episode['id'] + '/complete', json=bound(source)))
                    attempt = accept(client.post(API + '/episodes/' + episode['id'] + '/assessments',
                                                 json={**bound(source), 'phase': 'immediate'}))['attempt']
                    assert 'answerKey' not in json.dumps(attempt)
                    outcome = accept(client.post(API + '/assessments/' + attempt['id'] + '/responses',
                                                 json={**bound(source), 'response': attempt['options'][0]['id']}))['result']
                    early = client.post(API + '/episodes/' + episode['id'] + '/assessments', json={**bound(source), 'phase': 'next-day'})
                    assert early.status_code == 409
                    assert outcome['correct'] is None and outcome['outcome'] == 'unscored'
                    languages.append({'language': fixture['language'], 'analysisStatus': help_result['analysis']['analysisStatus'],
                                      'helpBasis': help_result['analysis']['meaningKind'], 'assignedVariant': episode['assignedVariant'],
                                      'helpReceiptCount': len(help_result['receiptIds']), 'immediate': outcome['outcome'],
                                      'earlyNextDayRejected': True})
                    episodes.append((source, episode, attempt['sourceText']))

                evaluation._DEMO_CLOCK.set(clock + evaluation.DAY_MS)
                for source, episode, immediate_text in episodes:
                    attempt = accept(client.post(API + '/episodes/' + episode['id'] + '/assessments',
                                                 json={**bound(source), 'phase': 'next-day'}))['attempt']
                    assert attempt['sourceText'] != immediate_text and attempt['sourceText'] != source['text']
                    result = accept(client.post(API + '/assessments/' + attempt['id'] + '/responses',
                                                json={**bound(source), 'response': attempt['options'][0]['id']}))['result']
                    assert result['correct'] is None and result['outcome'] == 'unscored'
                report = accept(client.get(API + '/evaluation/report'))
                assert report['totalIssued'] == 2 * len(entries)

                audio_source = saved[-1]
                view = accept(client.post(API + '/listening', json={**bound(audio_source), 'spans': [{'start': 4, 'end': 12}],
                                      'outputLanguage': 'en', 'modality': 'listening', 'variant': 'gloss-highlight-rule'}))
                assert view['captions'] is None
                path = API + '/listening/' + view['sessionId']
                requested = accept(client.post(path + '/actions', json={**bound(audio_source),
                                   'expectedSessionRevision': view['revision'], 'action': 'play'}))
                reconciled = accept(client.post(path + '/actions', json={**bound(audio_source),
                                    'expectedSessionRevision': requested['revision'], 'action': 'playback-unconfirmed',
                                    'playbackToken': requested['playback']['token']}))
                revealed = accept(client.post(path + '/help', json={**bound(audio_source),
                                  'expectedSessionRevision': reconciled['revision']}))
                assert revealed['session']['assistance']['captionsUsed'] is True
                assert revealed['session']['playbackCount'] == 0

                novel = {'text': 'Elle ne dessine pas.', 'language': 'fr'}
                span = [{'start': 5, 'end': 7}, {'start': 16, 'end': 19}]
                variants = [project_occurrence(novel, 5, 19, target_spans=span, output_language='tr', variant=arm)
                            for arm in evaluation.VARIANTS]
                return {'schemaVersion': 1, 'demonstration': 'isolated authenticated HTTP protocol; synthetic actor',
                        'persistentUserDataUsed': False, 'externalProviderCalls': 0, 'audioFetchedOrHeard': False,
                        'clockAdvancedForTest': True, 'clockAdvanceMs': evaluation.DAY_MS,
                        'humanLearningValidated': False, 'masteryUpdated': False,
                        'testedLanguages': sorted(language['language'] for language in languages),
                        'languages': languages, 'issuedAssessments': report['totalIssued'],
                        'unscoredResponses': sum(group['unscored'] for group in report['groups']),
                        'freshNextDayContexts': len(episodes),
                        'audio': {'initiallyHidden': True, 'timingStatus': view['audio']['status'],
                                  'playbackUnconfirmed': reconciled['assistance']['playbackUnconfirmed'],
                                  'confirmedPlaybackCount': 0, 'explicitCaptionHelp': True},
                        'discontinuousExample': {'text': novel['text'], 'spans': span, 'outputLanguage': 'tr',
                                                'variants': [{'variant': value['variant'], 'cueCount': len(value['cues']),
                                                              'hasRule': bool(value['explanation']), 'meaningKind': value['meaningKind']}
                                                             for value in variants]},
                        'limits': ['draft language content and assessment bank', 'no human review or measured learning',
                                   'no provider call or real media playback', 'no active reader integration']}
    finally:
        evaluation._DEMO_CLOCK.reset(clock_token)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    result = json.dumps(demonstrate(), ensure_ascii=False, indent=2) + '\n'
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(result, encoding='utf-8')
        print(f'Isolated contextual protocol completed; report: {args.output}')
    else:
        print(result, end='')
