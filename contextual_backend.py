"""Authenticated contextual-help, audio, and evaluation contracts; no UI.

The existing Lexa installer supplies its account/scope and document authority
checks. Every mutation binds a current immutable source before reading an
idempotency receipt. Nothing in this module updates authoritative mastery.
"""
from __future__ import annotations

from copy import deepcopy
import hashlib
import json
import time
from typing import Literal
import uuid

from fastapi import Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator

import contextual_evaluation as evaluation
import lexa_provider
from contextual_audio import (audio_alignment, create_listening_session,
                              apply_listening_action, listening_view)
from contextual_grammar import project_occurrence, capability_matrix
from lexa_contracts import ContractError, language_code, language_registry, utf16_slice

UUID_PATTERN = r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
HASH_PATTERN = r'^[0-9a-f]{64}$'
MAX_RECORDS = 5000
MAX_EVENTS = 20000
VARIANTS = Literal['gloss-only', 'gloss-highlight', 'gloss-highlight-rule']
EXTRA_TABLES = ('context_presentations', 'context_listening', 'context_commands')
SCHEMA = """
CREATE TABLE IF NOT EXISTS lexa_context_presentations (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, id TEXT NOT NULL, document_id TEXT NOT NULL,
 source_revision INTEGER NOT NULL, source_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL, payload TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,id));
CREATE INDEX IF NOT EXISTS lexa_context_presentation_owner
 ON lexa_context_presentations(owner_user_id,scope,document_id);
CREATE TABLE IF NOT EXISTS lexa_context_listening (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, id TEXT NOT NULL, document_id TEXT NOT NULL,
 source_revision INTEGER NOT NULL, source_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,id));
CREATE INDEX IF NOT EXISTS lexa_context_listening_owner
 ON lexa_context_listening(owner_user_id,scope,document_id);
CREATE TABLE IF NOT EXISTS lexa_context_commands (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, request_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
 created_at INTEGER NOT NULL, result TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,request_id));
""" + evaluation.SCHEMA


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def now_ms():
    return int(time.time() * 1000)


def migrate_context_events(conn):
    """Preserve every draft event while replacing the globally unique event ID."""
    columns = list(conn.execute('PRAGMA table_info(lexa_context_events)'))
    primary = [row['name'] for row in sorted(columns, key=lambda row: row['pk']) if row['pk']]
    if primary == ['owner_user_id', 'id']:
        return
    if primary != ['id']:
        raise RuntimeError('Unsupported contextual event schema; preserve the database for review.')
    conn.execute('BEGIN IMMEDIATE')
    try:
        conn.execute('CREATE TABLE lexa_context_events_migrating ('
                     'id TEXT NOT NULL, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,'
                     'scope TEXT NOT NULL, document_id TEXT NOT NULL, source_revision INTEGER NOT NULL,'
                     'source_hash TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL,'
                     'PRIMARY KEY(owner_user_id,id))')
        conn.execute('INSERT INTO lexa_context_events_migrating SELECT id,owner_user_id,scope,document_id,'
                     'source_revision,source_hash,created_at,payload FROM lexa_context_events')
        conn.execute('DROP TABLE lexa_context_events')
        conn.execute('ALTER TABLE lexa_context_events_migrating RENAME TO lexa_context_events')
        conn.execute('CREATE INDEX lexa_context_events_owner ON lexa_context_events(owner_user_id,scope,created_at)')
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def evaluation_storage_bytes(conn, uid):
    total = 0
    for table, columns in {'commands': ('result',), 'responses': ('payload',),
                           'receipts': ('payload',), 'attempts': ('payload', 'answer_key'),
                           'episodes': ('payload',)}.items():
        expression = '+'.join('COALESCE(length(CAST(' + column + ' AS BLOB)),0)' for column in columns)
        total += conn.execute('SELECT COALESCE(SUM(' + expression + '),0) FROM contextual_eval_' + table +
                              ' WHERE owner_user_id=?', (uid,)).fetchone()[0]
    return total


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Command(Model):
    requestId: str = Field(pattern=UUID_PATTERN)


class BoundCommand(Command):
    documentId: str = Field(pattern=UUID_PATTERN)
    expectedRevision: int = Field(ge=1, le=1000000000)
    sourceHash: str = Field(pattern=HASH_PATTERN)
    sourceRef: dict | None = None


class Span(Model):
    start: int = Field(ge=0, le=20000)
    end: int = Field(gt=0, le=20000)

    @model_validator(mode='after')
    def nonempty(self):
        if self.end <= self.start:
            raise ValueError('Select a nonempty source span.')
        return self


class Selection(BoundCommand):
    spans: list[Span] = Field(min_length=1, max_length=8)
    outputLanguage: str = Field(min_length=2, max_length=16)
    modality: Literal['reading', 'listening'] = 'reading'
    variant: VARIANTS = 'gloss-highlight'


class Interaction(BoundCommand):
    start: int = Field(ge=0, le=20000)
    end: int = Field(gt=0, le=20000)
    kind: Literal['encounter', 'gloss', 'cue-highlight', 'explanation', 'resume',
                  'assisted-answer', 'unaided-response', 'caption-opened', 'audio-replay']
    modality: Literal['reading', 'listening']
    variant: VARIANTS
    presentationId: str | None = Field(default=None, pattern=UUID_PATTERN)
    episodeId: str | None = Field(default=None, pattern=UUID_PATTERN)
    attemptId: str | None = Field(default=None, pattern=UUID_PATTERN)
    constructionId: str | None = Field(default=None, min_length=1, max_length=160)
    latencyMs: int | None = Field(default=None, ge=0, le=86400000)
    # Accepted for old draft callers, but never trusted to define assistance.
    assistanceUsed: bool = False
    captionsUsed: bool = False
    replayUsed: bool = False
    hintUsed: bool = False
    itemId: str | None = Field(default=None, max_length=160)
    isFreshItem: bool = False
    responseCorrect: bool | None = None

    @model_validator(mode='after')
    def interaction_only(self):
        if self.end <= self.start:
            raise ValueError('Invalid source occurrence.')
        if self.kind in ('assisted-answer', 'unaided-response') or self.responseCorrect is not None or self.isFreshItem or self.itemId:
            raise ValueError('Submit responses to a server-issued assessment; interactions cannot assert correctness or freshness.')
        if self.kind in ('caption-opened', 'audio-replay'):
            raise ValueError('Use the source-bound listening action endpoint for captions or playback.')
        if self.kind in ('gloss', 'cue-highlight', 'explanation') and not self.presentationId:
            raise ValueError('Displayed help needs its server-issued presentation identity.')
        return self


class ListeningStart(Selection):
    episodeId: str | None = Field(default=None, pattern=UUID_PATTERN)


class ListeningAction(BoundCommand):
    expectedSessionRevision: int = Field(ge=1, le=1000000000)
    action: Literal['play', 'replay', 'playback-started', 'playback-failed', 'playback-unconfirmed',
                    'show-captions', 'hide-captions', 'close']
    playbackToken: str | None = Field(default=None, min_length=1, max_length=240)
    mediaContentHash: str | None = Field(default=None, pattern=HASH_PATTERN)


class HelpRequest(BoundCommand):
    providerJobId: str | None = Field(default=None, pattern=UUID_PATTERN)


class ListeningHelp(HelpRequest):
    expectedSessionRevision: int = Field(ge=1, le=1000000000)


class EpisodeStart(Selection):
    constructionId: str = Field(min_length=1, max_length=160)


class ProviderAnalysis(Selection):
    spans: list[Span] = Field(min_length=1, max_length=16)
    providerJobId: str = Field(pattern=UUID_PATTERN)


class IssueAssessment(BoundCommand):
    phase: Literal['immediate', 'next-day']


class Response(BoundCommand):
    response: str | None = Field(default=None, max_length=2000)
    outcome: Literal['response', 'skip'] = 'response'


class Assistance(BoundCommand):
    kind: Literal['gloss', 'cue-highlight', 'explanation', 'hint', 'answer-reveal']
    attemptId: str | None = Field(default=None, pattern=UUID_PATTERN)


def install_contextual(app, connection, authenticated, *, prefix, authority,
                       document_for, metadata, storage_bound, job_output):
    def fail(status, code, detail):
        raise HTTPException(status, {'code': code, 'message': detail})

    def checked(function, *args, **kwargs):
        try:
            return function(*args, **kwargs)
        except evaluation.EvaluationError as error:
            fail(error.status, error.code, error.detail)
        except lexa_provider.ProviderError as error:
            fail(error.http_status, error.code, error.message)
        except ContractError as error:
            status = 409 if any(word in error.code for word in ('changed', 'stale', 'expired', 'closed', 'pending')) else 422
            fail(status, error.code, str(error))

    def document(conn, session, request, body):
        row = document_for(conn, 'documents', session['user_id'], body.documentId)
        authority(conn, session, request, row['scope'])
        if body.expectedRevision != row['revision'] or body.sourceHash != row['source_hash']:
            fail(409, 'source-changed', 'The source revision changed.')
        binding = metadata(row)
        if body.sourceRef is not None and body.sourceRef != binding['sourceRef']:
            fail(409, 'source-changed', 'The immutable source reference changed.')
        return row, json.loads(row['payload']), binding

    def limit(conn, table, uid, maximum=MAX_RECORDS):
        if conn.execute('SELECT COUNT(*) FROM lexa_' + table + ' WHERE owner_user_id=?', (uid,)).fetchone()[0] >= maximum:
            fail(409, 'contextual-capacity', 'Private contextual history reached its bound; export before clearing.')

    def retry(conn, uid, scope, body, operation):
        fingerprint = hashlib.sha256(canonical({'operation': operation, 'scope': scope,
                                                'body': body.model_dump()}).encode()).hexdigest()
        old = conn.execute('SELECT * FROM lexa_context_commands WHERE owner_user_id=? AND request_id=?',
                           (uid, body.requestId)).fetchone()
        if old:
            if old['scope'] != scope or old['fingerprint'] != fingerprint:
                fail(409, 'contextual-command-conflict', 'This request identity already has different content.')
            return json.loads(old['result']), fingerprint
        limit(conn, 'context_commands', uid, MAX_EVENTS)
        return None, fingerprint

    def finish(conn, uid, scope, body, fingerprint, result):
        conn.execute('INSERT INTO lexa_context_commands VALUES(?,?,?,?,?,?)',
                     (uid, scope, body.requestId, fingerprint, now_ms(), canonical(result)))
        storage_bound(conn, uid)
        conn.commit()
        return result

    def record_event(conn, uid, row, event_id, payload):
        if conn.execute('SELECT 1 FROM lexa_context_events WHERE owner_user_id=? AND id=?',
                        (uid, event_id)).fetchone():
            fail(409, 'contextual-event-conflict', 'This event identity already exists in private history.')
        limit(conn, 'context_events', uid, MAX_EVENTS)
        conn.execute('INSERT INTO lexa_context_events VALUES(?,?,?,?,?,?,?,?)',
                     (event_id, uid, row['scope'], row['id'], row['revision'], row['source_hash'],
                      now_ms(), canonical({**payload, 'sourceRef': metadata(row)['sourceRef'],
                                           'learningEvidenceCreated': False, 'masteryUpdated': False})))

    def select(body, source):
        spans = [span.model_dump() for span in body.spans]
        previous = -1
        for span in spans:
            checked(utf16_slice, source['text'], span['start'], span['end'])
            if span['start'] < previous:
                fail(422, 'invalid-span', 'Source spans must be ordered and nonoverlapping.')
            previous = span['end']
        if not language_code(body.outputLanguage):
            fail(422, 'unsupported-output-language', 'Choose a registered explanation language.')
        return spans, spans[0]['start'], spans[-1]['end']

    def alignment(binding):
        # Populated only by the server operator's reviewed registry, never JSON
        # accepted from a learner. No URL is fetched by these routes.
        registry = getattr(app.state, 'contextual_alignment_records', {})
        return registry.get(binding['sourceRef']['contentId']) if binding.get('sourceRef') else None

    def projection(source, binding, spans, output_language, modality, variant):
        start, end = spans[0]['start'], spans[-1]['end']
        value = checked(project_occurrence, source, start, end, target_spans=spans,
                        output_language=output_language, modality=modality, variant=variant,
                        binding=binding, alignment_record=alignment(binding))
        return value

    def provider_projection(conn, uid, row, source, binding, spans, output_language, modality, variant, job_id):
        job_row = document_for(conn, 'jobs', uid, job_id)
        job = job_output(conn, job_row, include_contextual_result=True)
        if (job_row['scope'] != row['scope'] or job['documentId'] != row['id'] or
                job['documentRevision'] != row['revision'] or job['sourceRef'] != binding['sourceRef'] or
                job['sourceHash'] != binding['sourceHash'] or job['task'] != 'contextual-grammar' or
                job['outputLanguage'] != output_language or job['status'] != 'completed' or
                job['historicalResultVerified'] is not True or job['applicableToCurrentSource'] is not True):
            fail(409, 'contextual-job-unavailable', 'This completed job does not match the current source and output language.')
        payload = json.loads(job_row['payload'])
        if len(payload['items']) != 1:
            fail(409, 'contextual-job-unavailable', 'The contextual job must contain one exact occurrence.')
        item = payload['items'][0]
        targets = [{key: target[key] for key in ('start', 'end')} for target in
                   item.get('targetSpans', [{'start': item['start'], 'end': item['end']}])]
        if targets != [{key: span[key] for key in ('start', 'end')} for span in spans]:
            fail(409, 'contextual-job-unavailable', 'The completed job belongs to another source occurrence.')
        value = checked(lexa_provider.contextual_projection, job['result'], item, source_text=source['text'],
                        language=language_code(source['language']), output_language=output_language,
                        variant=variant, modality=modality, binding=binding)
        value['audio'] = audio_alignment(source, item['start'], item['end'], target_spans=spans,
                                         binding=binding, alignment_record=alignment(binding))
        value['provenance']['jobId'] = job_id
        return value

    def presentation(conn, uid, row, value):
        limit(conn, 'context_presentations', uid)
        identifier = str(uuid.uuid4())
        conn.execute('INSERT INTO lexa_context_presentations VALUES(?,?,?,?,?,?,?,?)',
                     (uid, row['scope'], identifier, row['id'], row['revision'], row['source_hash'], now_ms(), canonical(value)))
        return identifier

    def own_record(conn, table, uid, identifier):
        row = conn.execute('SELECT * FROM lexa_' + table + ' WHERE owner_user_id=? AND id=?', (uid, identifier)).fetchone()
        if not row:
            fail(404, 'contextual-record-unavailable', 'This contextual record is unavailable in this account.')
        return row

    def current_record(record, row):
        if record['scope'] != row['scope'] or record['document_id'] != row['id'] or record['source_revision'] != row['revision'] or record['source_hash'] != row['source_hash']:
            fail(409, 'source-changed', 'This contextual record belongs to another source revision.')

    def identity(binding):
        return {key: binding[key] for key in ('documentId', 'revision', 'sourceHash', 'sourceRef')}

    def receipt_key(request_id, name):
        return str(uuid.uuid5(uuid.UUID(request_id), name))

    def constructions(value):
        ids = {value.get('provenance', {}).get('constructionId')}
        ids.update(item.get('constructionId') for item in value.get('hypotheses', []))
        return sorted(item for item in ids if isinstance(item, str) and item)

    def help_fields(value):
        return [kind for kind, available in (
            ('gloss', bool(value.get('meaning'))), ('cue-highlight', bool(value.get('cues'))),
            ('explanation', bool(value.get('explanation')))) if available]

    def open_source_attempts(conn, uid, scope, binding, construction_ids=None):
        result = []
        for record in conn.execute('SELECT a.id,e.payload,e.construction_id FROM contextual_eval_episodes e '
                                   'JOIN contextual_eval_attempts a ON a.owner_user_id=e.owner_user_id AND a.episode_id=e.id '
                                   "WHERE e.owner_user_id=? AND e.scope=? AND a.status='open'", (uid, scope)):
            if (json.loads(record['payload'])['binding'] == identity(binding) and
                    (construction_ids is None or record['construction_id'] in construction_ids)):
                result.append(record['id'])
        return sorted(result)

    def source_help(conn, uid, row, binding, request_id, kind, reference, *, value=None):
        ids = (constructions(value) or None) if value is not None else None
        active = open_source_attempts(conn, uid, row['scope'], binding, ids)
        if not active:
            return
        # A previously fetched result may be delivered again during a new check.
        # Deduplicate within that active set, not forever before it existed.
        delivery_key = 'related-source:' + kind + ':' + hashlib.sha256(canonical(active).encode()).hexdigest()
        return checked(evaluation.record_source_assistance, conn, uid, row['scope'],
                       receipt_key(request_id, delivery_key), binding=binding,
                       language=binding['sourceRef']['language'],
                       construction_ids=ids,
                       kind=kind, delivered_support={'kind': kind, **reference})

    def delivered_help(conn, uid, row, binding, request_id, value, presentation_id, *, episode_id=None,
                       attempt_id=None, basis='server-delivered-support'):
        references = []
        for kind in help_fields(value):
            reference = {'kind': kind, 'receiptId': presentation_id, 'basis': basis,
                         'helpBasis': value.get('meaningKind'), 'variant': value['variant']}
            if episode_id:
                references.append(checked(evaluation.record_assistance, conn, uid, row['scope'],
                                          receipt_key(request_id, 'help:' + kind), episode_id=episode_id,
                                          kind=kind, current_binding=binding, attempt_id=attempt_id,
                                          delivered_support=reference)['receipt']['id'])
            if not attempt_id:
                source_help(conn, uid, row, binding, request_id, kind, reference, value=value)
        return references

    def cached_help(conn, uid, row, binding, request_id, result):
        if isinstance(result.get('analysis'), dict):
            delivered_help(conn, uid, row, binding, request_id, result['analysis'], result['presentationId'])
        view = result.get('session', result)
        if view.get('captions') and not view.get('attemptId'):
            source_help(conn, uid, row, binding, request_id, 'caption-opened',
                        {'kind': 'caption-opened', 'receiptId': view['sessionId'], 'basis': 'caption-view-delivery'})
        storage_bound(conn, uid)
        conn.commit()
        return result

    def listening_material(conn, uid, row, state, source, binding):
        attempt_id = state.get('evaluationAttemptId')
        if attempt_id:
            material = checked(evaluation.get_attempt_material, conn, uid, row['scope'], attempt_id)
            if material['episodeBinding'] != identity(binding):
                fail(409, 'episode-changed', 'The listening assessment belongs to another source.')
            return material['document'], material['binding'], material['alignmentRecord']
        return source, binding, alignment(binding)

    def public_listening(state, source, binding, record, authority_binding):
        view = checked(listening_view, state, source, binding, alignment_record=record)
        if state.get('evaluationAttemptId'):
            view.update(requestBinding=identity(authority_binding), attemptId=state['evaluationAttemptId'],
                        episodeId=state['evaluationEpisodeId'])
        return view

    def save_listening(conn, uid, identifier, state):
        conn.execute('UPDATE lexa_context_listening SET payload=?,updated_at=? WHERE owner_user_id=? AND id=?',
                     (canonical(state), now_ms(), uid, identifier))

    def listening_event(conn, uid, row, binding, request_id, state, event):
        if not event:
            return
        kind = 'playback-started' if event['kind'] == 'audio-started' else event['kind']
        attempt_id, episode_id = state.get('evaluationAttemptId'), state.get('evaluationEpisodeId')
        record_event(conn, uid, row, request_id,
                     {**event, 'sessionId': state['sessionId'], 'modality': 'listening',
                      'attemptId': attempt_id, 'audioBinding': state['sourceBinding']})
        reference = {'kind': kind, 'receiptId': request_id, 'basis': 'audio-session-event'}
        if episode_id:
            episode = checked(evaluation.get_episode, conn, uid, row['scope'], episode_id)['episode']
            if attempt_id or episode['trainingCompletedAt'] is None:
                delivered = {'consumed': True, 'deliveryId': request_id, 'attemptId': attempt_id} if kind in ('playback-started', 'audio-replay') else None
                checked(evaluation.record_assistance, conn, uid, row['scope'],
                        receipt_key(request_id, 'audio-receipt'), episode_id=episode_id, kind=kind,
                        current_binding=binding, attempt_id=attempt_id,
                        verified_audio_delivery=delivered, delivered_support=reference)
        if not attempt_id:
            # Hearing the training source during a fresh check is related help,
            # never the assessment item's initial playback.
            source_help(conn, uid, row, binding, request_id, kind, reference)

    def no_pending_playback(conn, uid, scope, binding, *, episode_id=None, attempt_id=None):
        for record in conn.execute('SELECT payload FROM lexa_context_listening WHERE owner_user_id=? AND scope=?', (uid, scope)):
            state = json.loads(record['payload'])
            matches = state.get('evaluationAttemptId') == attempt_id if attempt_id else (
                state.get('evaluationEpisodeId') == episode_id and not state.get('evaluationAttemptId'))
            related_source = not state.get('evaluationAttemptId') and state.get('sourceBinding') == identity(binding)
            if (matches or related_source) and state.get('pendingPlayback'):
                fail(409, 'playback-receipt-pending', 'Finish or reconcile the pending playback before completing this response.')

    @app.get(prefix + '/contextual-grammar/capabilities')
    def capabilities(request: Request, session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, '')
        return {'schemaVersion': 1, 'languages': capability_matrix(), 'outputLanguages': language_registry(),
                'reviewStatus': 'draft-unreviewed', 'audioFirstSessions': True,
                'evaluation': 'server-issued-items; unscored-until-reviewed',
                'uiIntegration': 'owned-by-Patrick', 'learningEvidenceCreated': False, 'masteryUpdated': False}

    @app.get(prefix + '/documents/{document_id}/contextual-grammar')
    def contextual_projection(document_id: str, request: Request, start: int = Query(ge=0, le=20000),
                              end: int = Query(gt=0, le=20000), revision: int = Query(ge=1),
                              sourceHash: str = Query(pattern=HASH_PATTERN), outputLanguage: str | None = None,
                              modality: Literal['reading', 'listening'] = 'reading',
                              variant: VARIANTS = 'gloss-highlight', session=Depends(authenticated)):
        if modality == 'listening':
            fail(422, 'listening-session-required', 'Use an audio-first listening session before requesting transcript help.')
        with connection() as conn:
            row = document_for(conn, 'documents', session['user_id'], document_id)
            authority(conn, session, request, row['scope'])
            if revision != row['revision'] or sourceHash != row['source_hash']:
                fail(409, 'source-changed', 'The source revision changed.')
            source, binding = json.loads(row['payload']), metadata(row)
            if open_source_attempts(conn, session['user_id'], row['scope'], binding):
                fail(409, 'assessment-help-receipt-required', 'Request contextual analysis with a command identity while an assessment is open.')
            return projection(source, binding, [{'start': start, 'end': end}], outputLanguage, modality, variant)

    @app.post(prefix + '/contextual-grammar/analyses', status_code=201)
    def analyze(body: Selection, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, source, binding = document(conn, session, request, body)
            old, fingerprint = retry(conn, uid, row['scope'], body, 'analysis')
            if old is not None:
                return cached_help(conn, uid, row, binding, body.requestId, old)
            if body.modality == 'listening':
                fail(422, 'listening-session-required', 'Use an audio-first listening session before requesting transcript help.')
            spans, _, _ = select(body, source)
            value = projection(source, binding, spans, body.outputLanguage, body.modality, body.variant)
            result = {'schemaVersion': 1, 'presentationId': presentation(conn, uid, row, value), 'analysis': value,
                      'learningEvidenceCreated': False, 'masteryUpdated': False}
            # Delivery during an open check is conservatively retained as help;
            # fetching is still not an interaction, attention or mastery event.
            delivered_help(conn, uid, row, binding, body.requestId, value, result['presentationId'])
            return finish(conn, uid, row['scope'], body, fingerprint, result)

    @app.post(prefix + '/contextual-grammar/provider-analyses', status_code=201)
    def analyze_provider(body: ProviderAnalysis, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, source, binding = document(conn, session, request, body)
            old, fingerprint = retry(conn, uid, row['scope'], body, 'provider-analysis')
            if old is not None:
                return cached_help(conn, uid, row, binding, body.requestId, old)
            if body.modality != 'reading':
                fail(422, 'listening-session-required', 'Use explicit listening help to reveal a provider transcript analysis.')
            spans, _, _ = select(body, source)
            value = provider_projection(conn, uid, row, source, binding, spans, body.outputLanguage,
                                        body.modality, body.variant, body.providerJobId)
            result = {'schemaVersion': 1, 'analysis': value, 'presentationId': presentation(conn, uid, row, value),
                      'learningEvidenceCreated': False, 'masteryUpdated': False}
            delivered_help(conn, uid, row, binding, body.requestId, value, result['presentationId'])
            return finish(conn, uid, row['scope'], body, fingerprint, result)

    @app.post(prefix + '/contextual-grammar/events', status_code=201)
    def interaction(body: Interaction, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, source, binding = document(conn, session, request, body)
            old, fingerprint = retry(conn, uid, row['scope'], body, 'interaction')
            if old is not None:
                return old
            checked(utf16_slice, source['text'], body.start, body.end)
            supported = body.kind in ('gloss', 'cue-highlight', 'explanation')
            payload = body.model_dump(exclude_none=True)
            if body.presentationId:
                record = own_record(conn, 'context_presentations', uid, body.presentationId)
                current_record(record, row)
                value = json.loads(record['payload'])
                if value['selection']['start'] != body.start or value['selection']['end'] != body.end or value['variant'] != body.variant or value['modality'] != body.modality:
                    fail(409, 'presentation-changed', 'The displayed help does not match this occurrence and condition.')
                available = {'gloss': bool(value.get('meaning') or value.get('constructionMeaning')),
                             'cue-highlight': bool(value.get('cues')), 'explanation': bool(value.get('explanation'))}
                if supported and not available[body.kind]:
                    fail(422, 'unavailable-assistance', 'This presentation contains no such assistance.')
                if body.constructionId and body.constructionId not in constructions(value):
                    fail(409, 'presentation-changed', 'The construction must match the delivered analysis.')
                payload['serverElapsedMs'] = max(0, now_ms() - record['created_at'])
            payload.update(assistanceUsed=supported, captionsUsed=False, replayUsed=False, hintUsed=False,
                           classification='client-reported-interaction', measurement='reported-display-or-resume')
            if supported:
                reference = {'kind': body.kind, 'receiptId': body.presentationId,
                             'basis': 'client-reported-display', 'helpBasis': value.get('meaningKind'),
                             'variant': value['variant']}
                payload['constructionIds'] = constructions(value)
                payload['helpBasis'] = value.get('meaningKind')
                if body.episodeId:
                    episode = checked(evaluation.get_episode, conn, uid, row['scope'], body.episodeId)['episode']
                    if episode['binding'] != identity(binding) or episode['constructionId'] not in constructions(value):
                        fail(409, 'episode-changed', 'This help belongs to another source or construction.')
                    if body.attemptId:
                        attempt = checked(evaluation.get_attempt, conn, uid, row['scope'], body.attemptId)['attempt']
                        if attempt['episodeId'] != body.episodeId or attempt['status'] != 'open':
                            fail(409, 'evaluation-attempt-closed', 'This attempt cannot accept new assistance.')
                    elif episode['trainingCompletedAt'] is None:
                        checked(evaluation.record_assistance, conn, uid, row['scope'],
                                receipt_key(body.requestId, 'reported-help'), episode_id=body.episodeId,
                                kind=body.kind, current_binding=binding, delivered_support=reference)
                elif body.attemptId:
                    fail(422, 'episode-required', 'An explicit attempt reference needs its episode identity.')
                source_help(conn, uid, row, binding, body.requestId, body.kind, reference, value=value)
            record_event(conn, uid, row, body.requestId, payload)
            return finish(conn, uid, row['scope'], body, fingerprint,
                          {'recorded': True, 'learningEvidenceCreated': False, 'masteryUpdated': False})

    @app.post(prefix + '/contextual-grammar/listening', status_code=201)
    def listening_start(body: ListeningStart, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, source, binding = document(conn, session, request, body)
            old, fingerprint = retry(conn, uid, row['scope'], body, 'listening-start')
            if old is not None:
                return old
            if body.modality != 'listening':
                fail(422, 'invalid-modality', 'A listening session requires the listening modality.')
            spans, start, end = select(body, source)
            variant = body.variant
            if body.episodeId:
                episode = checked(evaluation.get_episode, conn, uid, row['scope'], body.episodeId)
                episode = episode.get('episode', episode)
                if episode['modality'] != 'listening' or episode['binding'] != identity(binding):
                    fail(409, 'episode-changed', 'The listening episode belongs to another source or modality.')
                material = checked(evaluation.get_episode_material, conn, uid, row['scope'], body.episodeId)
                expected_spans = [{key: target[key] for key in ('start', 'end')} for target in material['targetSpans']]
                if spans != expected_spans or body.outputLanguage != material['outputLanguage']:
                    fail(409, 'episode-changed', 'Use the occurrence and output language assigned to this episode.')
                variant = episode['assignedVariant']
            state = checked(create_listening_session, source, binding, start, end, target_spans=spans,
                            variant=variant, now_ms=now_ms(), alignment_record=alignment(binding))
            state['outputLanguage'] = body.outputLanguage
            state['evaluationEpisodeId'] = body.episodeId
            identifier = state['sessionId']
            limit(conn, 'context_listening', uid)
            conn.execute('INSERT INTO lexa_context_listening VALUES(?,?,?,?,?,?,?,?,?)',
                         (uid, row['scope'], identifier, row['id'], row['revision'], row['source_hash'],
                          now_ms(), now_ms(), canonical(state)))
            view = public_listening(state, source, binding, alignment(binding), binding)
            return finish(conn, uid, row['scope'], body, fingerprint, view)

    @app.post(prefix + '/contextual-grammar/listening/{session_id}/actions')
    def listening_action(session_id: str, body: ListeningAction, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, source, binding = document(conn, session, request, body)
            old, fingerprint = retry(conn, uid, row['scope'], body, 'listening-action:' + session_id)
            if old is not None:
                return cached_help(conn, uid, row, binding, body.requestId, old)
            record = own_record(conn, 'context_listening', uid, session_id)
            current_record(record, row)
            state = json.loads(record['payload'])
            if state['revision'] != body.expectedSessionRevision:
                fail(409, 'listening-session-changed', 'The listening session changed; load the current session.')
            audio_source, audio_binding, audio_record = listening_material(conn, uid, row, state, source, binding)
            result = checked(apply_listening_action, state, audio_source, audio_binding, body.action, now_ms=now_ms(),
                             playback_token=body.playbackToken, media_content_hash=body.mediaContentHash,
                             alignment_record=audio_record)
            save_listening(conn, uid, session_id, result['session'])
            listening_event(conn, uid, row, binding, body.requestId, result['session'], result.get('event'))
            view = public_listening(result['session'], audio_source, audio_binding, audio_record, binding)
            return finish(conn, uid, row['scope'], body, fingerprint, view)

    @app.get(prefix + '/contextual-grammar/listening/{session_id}')
    def listening_get(session_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            record = own_record(conn, 'context_listening', session['user_id'], session_id)
            row = document_for(conn, 'documents', session['user_id'], record['document_id'])
            authority(conn, session, request, row['scope'])
            current_record(record, row)
            binding = metadata(row)
            state = json.loads(record['payload'])
            source, audio_binding, audio_record = listening_material(conn, session['user_id'], row, state, json.loads(row['payload']), binding)
            view = public_listening(state, source, audio_binding, audio_record, binding)
            return cached_help(conn, session['user_id'], row, binding,
                               receipt_key(session_id, 'listening-view:' + str(state['revision'])), view)

    @app.post(prefix + '/contextual-grammar/listening/{session_id}/help')
    def listening_help(session_id: str, body: ListeningHelp, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, source, binding = document(conn, session, request, body)
            old, fingerprint = retry(conn, uid, row['scope'], body, 'listening-help:' + session_id)
            if old is not None:
                return cached_help(conn, uid, row, binding, body.requestId, old)
            record = own_record(conn, 'context_listening', uid, session_id)
            current_record(record, row)
            state = json.loads(record['payload'])
            if state['revision'] != body.expectedSessionRevision:
                fail(409, 'listening-session-changed', 'The listening session changed.')
            audio_source, audio_binding, audio_record = listening_material(conn, uid, row, state, source, binding)
            revealed = checked(apply_listening_action, state, audio_source, audio_binding, 'show-captions',
                               now_ms=now_ms(), alignment_record=audio_record)
            state = revealed['session']
            save_listening(conn, uid, session_id, state)
            listening_event(conn, uid, row, binding, body.requestId, state, revealed.get('event'))
            spans = state['targetSpans']
            if body.providerJobId:
                if state.get('evaluationAttemptId'):
                    fail(422, 'assessment-job-unavailable', 'Fresh listening assessments use their server-held support material.')
                value = provider_projection(conn, uid, row, source, binding, spans, state['outputLanguage'],
                                            'listening', state['variant'], body.providerJobId)
            else:
                value = checked(project_occurrence, audio_source, spans[0]['start'], spans[-1]['end'],
                                target_spans=spans, output_language=state['outputLanguage'], modality='listening',
                                variant=state['variant'], binding=audio_binding, alignment_record=audio_record)
            identifier = presentation(conn, uid, row, value)
            episode_id = state.get('evaluationEpisodeId')
            if episode_id and not state.get('evaluationAttemptId'):
                episode = checked(evaluation.get_episode, conn, uid, row['scope'], episode_id)['episode']
                if episode['trainingCompletedAt'] is not None:
                    episode_id = None
            receipts = delivered_help(conn, uid, row, binding, body.requestId, value, identifier,
                                      episode_id=episode_id, attempt_id=state.get('evaluationAttemptId'))
            return finish(conn, uid, row['scope'], body, fingerprint,
                          {'schemaVersion': 1, 'analysis': value, 'presentationId': identifier,
                           'session': public_listening(state, audio_source, audio_binding, audio_record, binding),
                           'receiptIds': receipts, 'learningEvidenceCreated': False, 'masteryUpdated': False})

    @app.post(prefix + '/contextual-grammar/episodes', status_code=201)
    def episode_start(body: EpisodeStart, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, source, binding = document(conn, session, request, body)
            spans, _, _ = select(body, source)
            analysis = projection(source, binding, spans, body.outputLanguage, body.modality, 'gloss-highlight-rule')
            constructions = {analysis.get('provenance', {}).get('constructionId')}
            constructions.update(value.get('constructionId') for value in analysis.get('hypotheses', []))
            if body.constructionId not in constructions:
                fail(422, 'unsupported-construction', 'The selected occurrence has no evidence for this construction.')
            mode = getattr(app.state, 'contextual_assessment_mode', 'unscored')
            if mode not in ('unscored', 'reviewed'):
                fail(503, 'invalid-evaluation-configuration', 'A public server cannot enroll synthetic study participants.')
            result = checked(evaluation.begin_episode, conn, uid, row['scope'], body.requestId,
                             binding=binding, language=language_code(source['language']), construction_id=body.constructionId,
                             modality=body.modality, source_text=source['text'], target_spans=spans,
                             output_language=body.outputLanguage, assessment_mode=mode,
                             help_basis=analysis.get('meaningKind') or 'unavailable')
            storage_bound(conn, uid)
            conn.commit()
            return result

    @app.post(prefix + '/contextual-grammar/episodes/{episode_id}/help')
    def episode_help(episode_id: str, body: HelpRequest, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, source, binding = document(conn, session, request, body)
            old, fingerprint = retry(conn, uid, row['scope'], body, 'episode-help:' + episode_id)
            if old is not None:
                return cached_help(conn, uid, row, binding, body.requestId, old)
            episode = checked(evaluation.get_episode, conn, uid, row['scope'], episode_id)['episode']
            material = checked(evaluation.get_episode_material, conn, uid, row['scope'], episode_id)
            if episode['binding'] != identity(binding):
                fail(409, 'episode-changed', 'This episode belongs to another source revision.')
            if episode['trainingCompletedAt'] is not None:
                fail(409, 'evaluation-training-frozen', 'Training has finished; request support on the current assessment.')
            if episode['modality'] == 'listening':
                fail(422, 'listening-session-required', 'Reveal transcript help through the listening session.')
            value = (provider_projection(conn, uid, row, source, binding, material['targetSpans'], episode['outputLanguage'],
                                         episode['modality'], episode['assignedVariant'], body.providerJobId)
                     if body.providerJobId else projection(source, binding, material['targetSpans'], episode['outputLanguage'],
                                                          episode['modality'], episode['assignedVariant']))
            identifier = presentation(conn, uid, row, value)
            receipts = delivered_help(conn, uid, row, binding, body.requestId, value, identifier, episode_id=episode_id)
            record_event(conn, uid, row, body.requestId, {'kind': 'help-delivered', 'episodeId': episode_id,
                         'presentationId': identifier, 'variant': value['variant'], 'helpBasis': value.get('meaningKind'),
                         'modality': value['modality'], 'classification': 'server-delivered-support', 'attentionObserved': False})
            return finish(conn, uid, row['scope'], body, fingerprint,
                          {'schemaVersion': 1, 'analysis': value, 'presentationId': identifier, 'receiptIds': receipts,
                           'learningEvidenceCreated': False, 'masteryUpdated': False})

    @app.post(prefix + '/contextual-grammar/episodes/{episode_id}/complete')
    def episode_complete(episode_id: str, body: BoundCommand, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, _, binding = document(conn, session, request, body)
            episode = checked(evaluation.get_episode, conn, session['user_id'], row['scope'], episode_id)['episode']
            if episode['trainingCompletedAt'] is None:
                no_pending_playback(conn, session['user_id'], row['scope'], binding, episode_id=episode_id)
            result = checked(evaluation.complete_learning, conn, session['user_id'], row['scope'], body.requestId,
                             episode_id=episode_id, current_binding=binding)
            storage_bound(conn, session['user_id']); conn.commit()
            return result

    @app.post(prefix + '/contextual-grammar/episodes/{episode_id}/assessments', status_code=201)
    def assessment_issue(episode_id: str, body: IssueAssessment, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, _, binding = document(conn, session, request, body)
            episode = checked(evaluation.get_episode, conn, session['user_id'], row['scope'], episode_id)['episode']
            if episode['trainingCompletedAt'] is None:
                no_pending_playback(conn, session['user_id'], row['scope'], binding, episode_id=episode_id)
            result = checked(evaluation.issue_assessment, conn, session['user_id'], row['scope'], body.requestId,
                             episode_id=episode_id, phase=body.phase, current_binding=binding,
                             item_bank=getattr(app.state, 'contextual_item_bank', None))
            storage_bound(conn, session['user_id']); conn.commit()
            return result

    @app.post(prefix + '/contextual-grammar/assessments/{attempt_id}/listening', status_code=201)
    def assessment_listening(attempt_id: str, body: BoundCommand, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, _, binding = document(conn, session, request, body)
            old, fingerprint = retry(conn, uid, row['scope'], body, 'assessment-listening:' + attempt_id)
            if old is not None:
                return old
            attempt = checked(evaluation.get_attempt, conn, uid, row['scope'], attempt_id)['attempt']
            material = checked(evaluation.get_attempt_material, conn, uid, row['scope'], attempt_id)
            if material['episodeBinding'] != identity(binding):
                fail(409, 'episode-changed', 'This assessment belongs to another source revision.')
            # One session per issued item prevents opening another session from
            # resetting replay history or bypassing pending playback receipts.
            for record in conn.execute('SELECT payload FROM lexa_context_listening WHERE owner_user_id=? AND scope=?', (uid, row['scope'])):
                state = json.loads(record['payload'])
                if state.get('evaluationAttemptId') == attempt_id:
                    return finish(conn, uid, row['scope'], body, fingerprint,
                                  public_listening(state, material['document'], material['binding'], material['alignmentRecord'], binding))
            state = checked(create_listening_session, material['document'], material['binding'], material['start'], material['end'],
                            target_spans=material['targetSpans'], variant=attempt['assignedVariant'], now_ms=now_ms(),
                            alignment_record=material['alignmentRecord'])
            state.update(evaluationEpisodeId=attempt['episodeId'], evaluationAttemptId=attempt_id,
                         outputLanguage=attempt['outputLanguage'])
            limit(conn, 'context_listening', uid)
            conn.execute('INSERT INTO lexa_context_listening VALUES(?,?,?,?,?,?,?,?,?)',
                         (uid, row['scope'], state['sessionId'], row['id'], row['revision'], row['source_hash'],
                          now_ms(), now_ms(), canonical(state)))
            return finish(conn, uid, row['scope'], body, fingerprint,
                          public_listening(state, material['document'], material['binding'], material['alignmentRecord'], binding))

    @app.post(prefix + '/contextual-grammar/episodes/{episode_id}/assistance')
    def assessment_assistance(episode_id: str, body: Assistance, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, _, binding = document(conn, session, request, body)
            result = checked(evaluation.record_assistance, conn, session['user_id'], row['scope'], body.requestId,
                             episode_id=episode_id, kind=body.kind, current_binding=binding, attempt_id=body.attemptId)
            storage_bound(conn, session['user_id']); conn.commit()
            return result

    @app.post(prefix + '/contextual-grammar/assessments/{attempt_id}/responses', status_code=201)
    def assessment_response(attempt_id: str, body: Response, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row, _, binding = document(conn, session, request, body)
            attempt = checked(evaluation.get_attempt, conn, session['user_id'], row['scope'], attempt_id)['attempt']
            if attempt['status'] == 'open':
                no_pending_playback(conn, session['user_id'], row['scope'], binding, attempt_id=attempt_id)
            result = checked(evaluation.submit_response, conn, session['user_id'], row['scope'], body.requestId,
                             attempt_id=attempt_id, current_binding=binding, response=body.response, outcome=body.outcome)
            storage_bound(conn, session['user_id']); conn.commit()
            return result

    @app.get(prefix + '/contextual-grammar/evaluation/due')
    def evaluation_due(request: Request, tenantId: str | None = Query(default=None, max_length=80), session=Depends(authenticated)):
        scope = tenantId or ''
        with connection() as conn:
            authority(conn, session, request, scope)
            return checked(evaluation.due_assessments, conn, session['user_id'], scope)

    @app.get(prefix + '/contextual-grammar/evaluation/report')
    def evaluation_report(request: Request, tenantId: str | None = Query(default=None, max_length=80), session=Depends(authenticated)):
        scope = tenantId or ''
        with connection() as conn:
            authority(conn, session, request, scope)
            return checked(evaluation.evaluation_report, conn, session['user_id'], scope)
