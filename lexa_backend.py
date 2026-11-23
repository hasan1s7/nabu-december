"""Account-bound Lexa state, immutable source history and controlled generation.

Annotations and manual organization never enter the assessment ledger. Generation
uses a two-transaction lifecycle; provider work never holds a SQLite write lock.
External execution can be uncertain, so durable commands are not a billing claim.
"""
from __future__ import annotations

from copy import deepcopy
import hashlib
import json
import os
import time
from typing import Literal
import uuid

from fastapi import Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator

from circuit_backend import TENANT, MAX_INPUTS
from circuit_media import build_private_source
from circuit_runtime import canonical, digest
from media_services import safe_source_url
from lexa_contracts import (ContractError, validate_state, preview_import,
                            prepare_migration, language_registry, language_code,
                            utf16_slice, utf16_length)
import lexa_provider
from lexa_structure import project_structure
from contextual_grammar import project_occurrence, capability_matrix

SCHEMA = """
CREATE TABLE IF NOT EXISTS lexa_states (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL,
 updated_at INTEGER NOT NULL, PRIMARY KEY(owner_user_id,scope));
CREATE TABLE IF NOT EXISTS lexa_documents (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, client_id TEXT NOT NULL, revision INTEGER NOT NULL,
 source_ref TEXT, source_hash TEXT, payload TEXT NOT NULL, created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL, deleted_at INTEGER,
 UNIQUE(owner_user_id,scope,client_id));
CREATE INDEX IF NOT EXISTS lexa_document_owner ON lexa_documents(owner_user_id,scope,deleted_at);
CREATE TABLE IF NOT EXISTS lexa_document_history (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, document_id TEXT NOT NULL, revision INTEGER NOT NULL,
 source_ref TEXT, payload TEXT NOT NULL, created_at INTEGER NOT NULL, reason TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS lexa_history_owner ON lexa_document_history(owner_user_id,scope,document_id);
CREATE TABLE IF NOT EXISTS lexa_commands (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, request_id TEXT NOT NULL, request_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL, result TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,request_id));
CREATE TABLE IF NOT EXISTS lexa_imports (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, source_digest TEXT NOT NULL, created_at INTEGER NOT NULL,
 payload TEXT NOT NULL, result TEXT NOT NULL,
 UNIQUE(owner_user_id,scope,source_digest));
CREATE TABLE IF NOT EXISTS lexa_jobs (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, document_id TEXT NOT NULL, document_revision INTEGER NOT NULL,
 source_ref TEXT NOT NULL, source_hash TEXT NOT NULL, status TEXT NOT NULL,
 revision INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 dispatched_at INTEGER, reserved_units INTEGER NOT NULL, payload TEXT NOT NULL,
 result TEXT, result_hash TEXT, error TEXT);
CREATE INDEX IF NOT EXISTS lexa_job_owner ON lexa_jobs(owner_user_id,scope,status);
CREATE INDEX IF NOT EXISTS lexa_job_admission ON lexa_jobs(created_at,status);
CREATE TABLE IF NOT EXISTS lexa_admission (
 job_id TEXT PRIMARY KEY, owner_key TEXT NOT NULL, scope TEXT NOT NULL,
 created_at INTEGER NOT NULL, dispatched_at INTEGER, reserved_units INTEGER NOT NULL,
 lease_until INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS lexa_admission_owner ON lexa_admission(owner_key,created_at);
CREATE TABLE IF NOT EXISTS lexa_context_events (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, document_id TEXT NOT NULL, source_revision INTEGER NOT NULL,
 source_hash TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL,
 UNIQUE(owner_user_id,id));
CREATE INDEX IF NOT EXISTS lexa_context_events_owner ON lexa_context_events(owner_user_id,scope,created_at);
"""

TABLES = ('states', 'documents', 'document_history', 'commands', 'imports', 'jobs', 'context_events')
UUID_PATTERN = r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
MAX_RECORDS = 5000
MAX_STORAGE_BYTES = 32 * 1024 * 1024
MAX_ACTIVE_ACCOUNT = 2
MAX_ACTIVE_GLOBAL = 8
MAX_DAILY_ACCOUNT_JOBS = 100
MAX_DAILY_ACCOUNT_UNITS = 1000000
MAX_DAILY_GLOBAL_UNITS = 20000000
MAX_IMPORT_PREVIEWS_HOUR = 60
MAX_NEW_JOB_ADMISSIONS_HOUR = 180
SOURCE_FIELDS = ('gloss', 'status', 'lines', 'notes', 'lt', 'qa', 'gl', 'll', 'tl', 'lexicalFacts')
ACTIVE = ('queued', 'running')
OUTPUT_RESERVATION_BYTES = 196608
QUEUE_LEASE_MS = 300000


def now_ms():
    return int(time.time() * 1000)


def source_hash(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def declared_source_url(document):
    """Preserve a supplied link as a locator, without fetching or inferring audio."""
    raw = document.get('sourceUrl') or document.get('audio')
    if not isinstance(raw, str) or len(raw) > 2000:
        return None
    try:
        return safe_source_url(raw) or None
    except ValueError:
        return None


def valid_declared_variety(value):
    return value is None or (isinstance(value, str) and utf16_length(value) <= 100
                            and all(ord(c) >= 32 and ord(c) != 127 for c in value))


def declared_variety(document):
    value = document.get('variety')
    return None if isinstance(value, str) and not value.strip() else value


def declared_media(document):
    value = document.get('media')
    if not isinstance(value, dict):
        return None
    # Generated media IDs/availability are not learner declarations.
    return {key: value[key] for key in ('kind', 'url', 'mimeType')
            if value.get(key) is not None}


def source_context(document):
    return {'sourceImport': document.get('sourceImport'),
            'segments': document.get('segments'), 'media': declared_media(document)}


def empty_state():
    return {'v': 3, 'texts': [], 'sys': 'en'}


def admission_owner(uid):
    # A 24-hour anti-reset accounting key, not a claim of anonymization. No
    # source, response, credentials or prompt is retained in this ledger.
    return hashlib.sha256(('lexa-admission-v1:' + uid).encode()).hexdigest()


def maintain_lexa_jobs(conn):
    at = now_ms()
    conn.execute('UPDATE lexa_admission SET reserved_units=0 WHERE dispatched_at IS NULL AND lease_until<=?', (at,))
    for status, terminal, code in (('queued', 'cancelled', 'queue-expired'),
                                    ('running', 'uncertain', 'uncertain-completion')):
        error = canonical({'code': code, 'detail': 'The bounded generation lease expired. No external work was automatically repeated.',
                           'externalExecutionUncertain': status == 'running'})
        conn.execute('UPDATE lexa_jobs SET status=?,revision=revision+1,updated_at=?,error=? WHERE status=? AND id IN (SELECT job_id FROM lexa_admission WHERE lease_until<=?)',
                     (terminal, at, error, status, at))
    conn.execute('DELETE FROM lexa_admission WHERE created_at<? AND lease_until<=?', (at - 86400000, at))
    conn.execute('DELETE FROM lexa_admission WHERE dispatched_at IS NULL AND lease_until<=? AND reserved_units=0', (at,))


def recover_lexa_jobs(conn):
    """Conservative startup recovery: never repeat an uncertain external call."""
    error = canonical({'code': 'uncertain-completion',
                       'detail': 'The server restarted while generation was in progress. External execution may have occurred.',
                       'externalExecutionUncertain': True})
    conn.execute("UPDATE lexa_jobs SET status='uncertain',revision=revision+1,updated_at=?,error=? WHERE status='running'",
                 (now_ms(), error))
    maintain_lexa_jobs(conn)


def export_lexa(conn, uid, scope):
    return {'schemaVersion': 1, 'exportedAt': now_ms(),
            **{table: [dict(row) for row in conn.execute(
                'SELECT * FROM lexa_' + table + ' WHERE owner_user_id=? AND scope=?', (uid, scope))]
               for table in TABLES},
            'admission': [dict(row) for row in conn.execute('SELECT * FROM lexa_admission WHERE owner_key=? AND scope=?', (admission_owner(uid), scope))],
            'assessmentEvidenceIncluded': False,
            'sourceHistoryLocation': 'Existing Circuit export; immutable source references are retained here.'}


def clear_lexa(conn, uid, scope):
    """Advance state revision and retain identity tombstones, preventing old sync."""
    row = conn.execute('SELECT revision FROM lexa_states WHERE owner_user_id=? AND scope=?', (uid, scope)).fetchone()
    revision, at = (row['revision'] if row else 0) + 1, now_ms()
    conn.execute('INSERT INTO lexa_states VALUES(?,?,?,?,?) ON CONFLICT(owner_user_id,scope) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at',
                 (uid, scope, revision, canonical(empty_state()), at))
    conn.execute("UPDATE lexa_documents SET payload='{}',source_ref=NULL,source_hash=NULL,deleted_at=?,updated_at=?,revision=revision+1 WHERE owner_user_id=? AND scope=?",
                 (at, at, uid, scope))
    # Clearing content cannot reset incurred spending or free an in-flight
    # provider request. Unsent reservations can be released immediately.
    conn.execute('UPDATE lexa_admission SET reserved_units=0,lease_until=0 WHERE owner_key=? AND scope=? AND dispatched_at IS NULL',
                 (admission_owner(uid), scope))
    for table in ('document_history', 'commands', 'imports', 'jobs', 'context_events'):
        conn.execute('DELETE FROM lexa_' + table + ' WHERE owner_user_id=? AND scope=?', (uid, scope))
    return {'schemaVersion': 1, 'revision': revision, 'state': empty_state(),
            'retainsSourceAndAssessmentHistory': True,
            'detail': 'Lexa annotations and organization were cleared. Immutable Circuit sources and assessed evidence remain in their own stores. Identity tombstones prevent stale synchronization; minimal non-content spending reservations remain for up to 24 hours.'}


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Command(Model):
    requestId: str = Field(pattern=UUID_PATTERN)


class Scoped(Command):
    tenantId: str | None = Field(default=None, pattern=TENANT)


class SaveState(Scoped):
    expectedRevision: int = Field(ge=0, le=1000000000)
    state: dict


class Preview(Model):
    snapshot: dict
    tenantId: str | None = Field(default=None, pattern=TENANT)


class ComposePieces(Scoped):
    puzzleId: str = Field(min_length=1, max_length=80)
    catalogVersion: str = Field(min_length=1, max_length=80)
    pieceIds: list[str] = Field(max_length=16)

    @model_validator(mode='after')
    def bounded_ids(self):
        if any(not 0 < len(i) <= 80 for i in self.pieceIds):
            raise ValueError('Invalid piece identity.')
        return self


class ImportState(Scoped):
    expectedRevision: int = Field(ge=0, le=1000000000)
    snapshot: dict
    confirmImport: Literal[True]


class Item(Model):
    id: str = Field(min_length=1, max_length=160)
    start: int = Field(ge=0, le=20000)
    end: int = Field(ge=1, le=20000)

    @model_validator(mode='after')
    def nonempty(self):
        if self.end <= self.start:
            raise ValueError('Select a nonempty source range.')
        return self


class Generate(Command):
    documentId: str = Field(pattern=UUID_PATTERN)
    expectedRevision: int = Field(ge=1, le=1000000000)
    task: Literal['term-cards', 'context-analysis', 'line-translations', 'question']
    outputLanguage: str = Field(min_length=2, max_length=16)
    items: list[Item] = Field(min_length=1, max_length=25)
    contextScope: Literal['selection', 'line', 'nearby', 'topic'] | None = None

    @model_validator(mode='after')
    def scoped_items(self):
        if self.contextScope == 'topic' and self.task != 'question':
            raise ValueError('Topic discussion requires a Scribe question.')
        if self.contextScope in ('selection', 'line', 'topic') and len(self.items) != 1:
            raise ValueError('This context scope requires one selection.')
        return self
    question: str | None = Field(default=None, min_length=1, max_length=2000)


class Transition(Command):
    expectedRevision: int = Field(ge=1, le=1000000000)


class Exposure(Command):
    documentId: str = Field(pattern=UUID_PATTERN)
    expectedRevision: int = Field(ge=1, le=1000000000)
    kind: Literal['support-viewed']
    view: Literal['dictionary', 'scribe', 'translation', 'transliteration', 'structure', 'study', 'table', 'history', 'audio'] | None = None
    sourceContentId: str | None = Field(default=None, min_length=1, max_length=240)
    sourceVersion: int | None = Field(default=None, ge=1)
    sourceHash: str | None = Field(default=None, pattern=r'^[0-9a-f]{64}$')
    artifactId: str | None = Field(default=None, min_length=1, max_length=240)
    part: str | None = Field(default=None, min_length=1, max_length=120)
    start: int = Field(ge=0, le=20000)
    end: int = Field(ge=1, le=20000)


class ContextEvent(Model):
    requestId: str = Field(pattern=UUID_PATTERN)
    documentId: str = Field(pattern=UUID_PATTERN)
    expectedRevision: int = Field(ge=1)
    sourceHash: str = Field(pattern=r'^[0-9a-f]{64}
    expectedRevision: int = Field(ge=0, le=1000000000)
    confirmation: Literal['DELETE_MY_LEXA_DATA']


def install_lexa(app, connection, authenticated, rate, read_intent_context, prefix='/api/lexa'):
    def fail(status, code, detail):
        raise HTTPException(status, {'code': code, 'message': detail})

    def checked(function, *args, **kwargs):
        try:
            return function(*args, **kwargs)
        except ContractError as exc:
            fail(422, getattr(exc, 'code', 'invalid-input'), str(exc))

    def authority(conn, session, request, scope):
        uid = session['user_id']
        if request.headers.get('x-nabu-account') != uid:
            fail(409, 'account-changed', 'Bind this operation to the current Nabu account.')
        if prefix.startswith('/api/extension/'):
            token = request.headers.get('authorization', '')[7:]
            row = conn.execute('SELECT owner_id,extension_id FROM extension_tokens WHERE digest=? AND expires_at>?',
                               (hashlib.sha256(token.encode()).hexdigest(), int(time.time()))).fetchone()
            valid = row and row['owner_id'] == uid and request.headers.get('origin') == 'chrome-extension://' + row['extension_id']
        else:
            row = conn.execute('SELECT user_id FROM sessions WHERE token_hash=? AND expires>?',
                               (session['token_hash'], int(time.time()))).fetchone()
            valid = row and row['user_id'] == uid
        if not valid:
            fail(401, 'revoked-authority', 'This account connection expired or was revoked.')
        return read_intent_context(conn, uid, scope or None)

    def row_for(conn, table, uid, identifier, *, deleted=False):
        row = conn.execute('SELECT * FROM lexa_' + table + ' WHERE owner_user_id=? AND id=?', (uid, identifier)).fetchone()
        if not row or table == 'documents' and not deleted and row['deleted_at'] is not None:
            fail(404, 'unavailable-record', 'This Lexa record is unavailable in this account.')
        return row

    def bound(conn, table, uid):
        if conn.execute('SELECT COUNT(*) FROM lexa_' + table + ' WHERE owner_user_id=?', (uid,)).fetchone()[0] >= MAX_RECORDS:
            fail(409, 'history-capacity', 'Lexa history reached its bound. Export before clearing it; nothing was discarded.')

    def storage_bound(conn, uid):
        total = 0
        columns = {'states': ('payload',), 'documents': ('payload',), 'document_history': ('payload',),
                   'commands': ('result',), 'imports': ('payload', 'result'), 'jobs': ('payload', 'result'), 'context_events': ('payload',)}
        for table, fields in columns.items():
            expression = '+'.join('COALESCE(length(CAST(' + field + ' AS BLOB)),0)' for field in fields)
            total += conn.execute('SELECT COALESCE(SUM(' + expression + '),0) FROM lexa_' + table + ' WHERE owner_user_id=?', (uid,)).fetchone()[0]
        total += OUTPUT_RESERVATION_BYTES * conn.execute("SELECT COUNT(*) FROM lexa_jobs WHERE owner_user_id=? AND status IN ('queued','running')", (uid,)).fetchone()[0]
        if total > MAX_STORAGE_BYTES:
            fail(409, 'storage-capacity', 'Lexa private history reached its 32 MiB pilot bound. Export and clear history before adding data; the original was preserved.')

    def state_output(conn, uid, scope):
        row = conn.execute('SELECT * FROM lexa_states WHERE owner_user_id=? AND scope=?', (uid, scope)).fetchone()
        return {'schemaVersion': 1, 'revision': row['revision'] if row else 0,
                'state': json.loads(row['payload']) if row else empty_state(),
                'learningEvidenceCreated': False}

    def retry(conn, uid, request_id, fingerprint):
        row = conn.execute('SELECT * FROM lexa_commands WHERE owner_user_id=? AND request_id=?', (uid, request_id)).fetchone()
        if row:
            if row['request_hash'] != fingerprint:
                fail(409, 'command-conflict', 'This request ID already identifies a different command.')
            value = json.loads(row['result'])
            if set(value) == {'jobId'}:
                return {'job': job_output(conn, row_for(conn, 'jobs', uid, value['jobId']))}
            return value
        return None

    def remember(conn, uid, scope, request_id, fingerprint, result, *, terminal=False):
        if not terminal:
            bound(conn, 'commands', uid)
        conn.execute('INSERT INTO lexa_commands VALUES(?,?,?,?,?,?)',
                     (uid, scope, request_id, fingerprint, now_ms(), canonical(result)))

    def metadata(row, correction=None):
        value = {'documentId': row['id'], 'revision': row['revision'],
                 'sourceRef': json.loads(row['source_ref']) if row['source_ref'] else None,
                 'sourceHash': row['source_hash'],
                 'languageStatus': 'learner-declared' if row['source_ref'] else 'unresolved-or-empty',
                 'annotationReview': 'unreviewed', 'manualMarksAreAssessment': False}
        variety = declared_variety(json.loads(row['payload']))
        if variety is not None:
            value['varietyStatus'] = 'learner-declared-unreviewed' if valid_declared_variety(variety) else 'unresolved'
        if correction:
            value['correction'] = correction
        return value

    def put_source(conn, uid, scope, document, previous):
        text = document.get('text', '')
        language = language_code(document.get('language'))
        variety = declared_variety(document)
        source_url = declared_source_url(document)
        if not language or not text.strip() or not valid_declared_variety(variety):
            return None, None
        prior_ref = json.loads(previous['source_ref']) if previous and previous['source_ref'] else None
        previous_source = None
        if prior_ref:
            old = conn.execute('SELECT payload FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND content_id=?',
                               (uid, scope, prior_ref['contentId'])).fetchone()
            if not old:
                fail(409, 'source-unavailable', 'The original source is unavailable. Export this draft and reconcile before saving.')
            previous_source = json.loads(old['payload'])
        changed = previous_source is not None and (previous_source['text'] != text or previous_source['language'] != language
                  or previous_source.get('variety') != variety or previous_source.get('sourceUrl') != source_url
                  or source_context(previous_source) != source_context(document))
        if previous_source is not None and not changed:
            return prior_ref, source_hash(text)
        # Same-language text corrections use the existing immutable lineage.
        # A language correction creates a distinct source; no linguistic credit transfers.
        revision_of = prior_ref if changed and prior_ref['language'] == language else None
        if revision_of and conn.execute("SELECT 1 FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND json_extract(payload,'$.revisionOf.contentId')=? LIMIT 1",
                                        (uid, scope, prior_ref['contentId'])).fetchone():
            fail(409, 'source-correction-conflict', 'This source already has a newer correction. Reconcile its source history before editing.')
        title = document.get('title') or 'My Lexa source'
        title = title[:100]
        while utf16_length(title) > 100:
            title = title[:-1]
        value = build_private_source(language=language, text=text, title=title,
                    start=0, end=utf16_length(text), origin='uploaded',
                    source_url=source_url, variety=variety, source_import=document.get('sourceImport'),
                    segments=document.get('segments'), media=declared_media(document),
                    revision_of=revision_of,
                    revision_number=(previous_source.get('revisionNumber', 1) + 1) if revision_of else 1,
                    revision_reason='Lexa source text or declared context corrected' if revision_of else None)
        exists = conn.execute('SELECT payload FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND content_id=?',
                              (uid, scope, value['contentId'])).fetchone()
        if not exists:
            if conn.execute('SELECT COUNT(*) FROM circuit_inputs WHERE owner_user_id=?', (uid,)).fetchone()[0] >= MAX_INPUTS:
                fail(409, 'source-capacity', 'Source capacity reached. Existing sources remain intact.')
            conn.execute('INSERT INTO circuit_inputs VALUES(?,?,?,?,?,?)',
                         (uid, scope, value['contentId'], canonical(value), digest(value), now_ms()))
        return {k: value[k] for k in ('contentId', 'version', 'language')}, source_hash(text)

    def cancel_document_jobs(conn, uid, document_id, reason):
        error = canonical({'code': reason, 'detail': 'The source was removed from Lexa. Pending generation cannot restore it.',
                           'externalExecutionUncertain': True})
        conn.execute("UPDATE lexa_jobs SET status='cancelled',revision=revision+1,updated_at=?,error=? WHERE owner_user_id=? AND document_id=? AND status IN ('queued','running')",
                     (now_ms(), error, uid, document_id))
        conn.execute('UPDATE lexa_admission SET reserved_units=0,lease_until=0 WHERE dispatched_at IS NULL AND job_id IN (SELECT id FROM lexa_jobs WHERE owner_user_id=? AND document_id=?)', (uid, document_id))

    def apply_state(conn, uid, scope, state, expected):
        current = state_output(conn, uid, scope)
        if current['revision'] != expected:
            fail(409, 'state-conflict', 'Lexa changed in another tab or device. Export the local draft, reload and reconcile; nothing was overwritten.')
        values = checked(validate_state, state)
        at = now_ms()
        seen = set()
        for doc in values['texts']:
            client_id = doc['id']
            seen.add(client_id)
            doc.pop('_nabu', None)
            row = conn.execute('SELECT * FROM lexa_documents WHERE owner_user_id=? AND scope=? AND client_id=?', (uid, scope, client_id)).fetchone()
            if row and row['deleted_at'] is not None:
                fail(409, 'deleted-document', 'An older draft cannot restore a removed text. Import an explicit new copy instead.')
            old_payload = json.loads(row['payload']) if row else None
            raw_changed = old_payload is not None and (old_payload.get('text', '') != doc.get('text', '')
                          or old_payload.get('language') != doc.get('language')
                          or old_payload.get('variety') != doc.get('variety')
                          or declared_source_url(old_payload) != declared_source_url(doc)
                          or source_context(old_payload) != source_context(doc))
            correction = None
            invalidated = None
            old_position = incoming_position = None
            if raw_changed:
                invalidated = {key: deepcopy(doc[key]) for key in SOURCE_FIELDS if key in doc}
                for key in SOURCE_FIELDS:
                    if key in doc:
                        doc[key] = {}
                old_positions = current['state'].get('positions')
                incoming_positions = values.get('positions')
                if isinstance(old_positions, dict):
                    old_position = deepcopy(old_positions.get(client_id))
                if isinstance(incoming_positions, dict):
                    incoming_position = incoming_positions.pop(client_id, None)
                correction = {'status': 'changed', 'previousSourceRef': json.loads(row['source_ref']) if row['source_ref'] else None,
                              'historicalDataPreserved': True, 'activeSourceBoundDataReset': True,
                              'activePositionReset': True,
                              'mappingStatus': 'unresolved-until-exact-occurrences-are-resolved'}
            ref, text_hash = put_source(conn, uid, scope, doc, row)
            payload = canonical(doc)
            if not row:
                bound(conn, 'documents', uid)
                identifier = str(uuid.uuid4())
                conn.execute('INSERT INTO lexa_documents VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',
                             (identifier, uid, scope, client_id, 1, canonical(ref) if ref else None,
                              text_hash, payload, at, at))
            elif payload != row['payload'] or (canonical(ref) if ref else None) != row['source_ref']:
                bound(conn, 'document_history', uid)
                conn.execute('INSERT INTO lexa_document_history VALUES(?,?,?,?,?,?,?,?,?)',
                             (str(uuid.uuid4()), uid, scope, row['id'], row['revision'], row['source_ref'],
                              canonical({'document': old_payload, 'invalidatedIncomingSourceData': invalidated,
                                         **({'previousPosition': old_position,
                                             'invalidatedIncomingPosition': incoming_position} if raw_changed else {})}), at,
                              'source-corrected' if raw_changed else 'organization-or-annotation-edited'))
                conn.execute('UPDATE lexa_documents SET revision=revision+1,source_ref=?,source_hash=?,payload=?,updated_at=? WHERE id=?',
                             (canonical(ref) if ref else None, text_hash, payload, at, row['id']))
            fresh = conn.execute('SELECT * FROM lexa_documents WHERE owner_user_id=? AND scope=? AND client_id=?', (uid, scope, client_id)).fetchone()
            doc['_nabu'] = metadata(fresh, correction)
        for row in conn.execute('SELECT * FROM lexa_documents WHERE owner_user_id=? AND scope=? AND deleted_at IS NULL', (uid, scope)).fetchall():
            if row['client_id'] not in seen:
                conn.execute('UPDATE lexa_documents SET deleted_at=?,updated_at=?,revision=revision+1 WHERE id=?', (at, at, row['id']))
                cancel_document_jobs(conn, uid, row['id'], 'source-removed')
        # Server-owned references and correction metadata consume the same
        # bounded snapshot budget as user content. Never commit a state that
        # the browser or the next synchronization cannot read back. A rejection
        # rolls back source creation, history, tombstones and import receipts.
        checked(validate_state, values)
        revision = expected + 1
        conn.execute('INSERT INTO lexa_states VALUES(?,?,?,?,?) ON CONFLICT(owner_user_id,scope) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at',
                     (uid, scope, revision, canonical(values), at))
        return {'schemaVersion': 1, 'revision': revision, 'state': values, 'learningEvidenceCreated': False}

    def preferences_hash(state, version=2):
        # Interface language and the legacy browser-engine setting do not
        # change the explicitly requested help language or configured provider.
        # Preserve old queued records' exact hash contract during an upgrade.
        keys = ('explanationLanguage',) if version == 2 else ('sys', 'engine', 'explanationLanguage')
        return digest({key: state.get(key) for key in keys})

    def preferences_match(payload, state):
        return preferences_hash(state, payload.get('preferencesVersion', 1)) == payload['preferencesHash']

    def job_output(conn, row):
        payload = json.loads(row['payload'])
        doc = conn.execute('SELECT * FROM lexa_documents WHERE owner_user_id=? AND id=?', (row['owner_user_id'], row['document_id'])).fetchone()
        applicable = bool(doc and doc['deleted_at'] is None and doc['source_ref'] == row['source_ref'] and doc['source_hash'] == row['source_hash'])
        try:
            result = json.loads(row['result']) if row['result'] else None
            verified = digest(result) == row['result_hash'] if result is not None else None
        except (ValueError, TypeError):
            result, verified = None, False
        error = json.loads(row['error']) if row['error'] else None
        if verified is False:
            # Corrupt historical bytes are never returned as usable support.
            result = None
            applicable = False
            error = {'code': 'result-integrity', 'detail': 'The saved result failed its integrity check. It was withheld; inspect recovery records.',
                     'externalExecutionUncertain': False}
        return {'schemaVersion': 1, 'id': row['id'], 'documentId': row['document_id'],
                'documentRevision': row['document_revision'], 'status': row['status'], 'revision': row['revision'],
                'sourceRef': json.loads(row['source_ref']), 'sourceHash': row['source_hash'],
                'createdAt': row['created_at'], 'updatedAt': row['updated_at'],
                'task': payload['task'], 'outputLanguage': payload['outputLanguage'], 'contextScope': payload.get('contextScope'),
                'items': [{k: item[k] for k in ('id', 'start', 'end')} for item in payload['items']],
                'result': result, 'provenance': result.get('provenance') if isinstance(result, dict) else None,
                'resultHash': row['result_hash'], 'historicalResultVerified': verified,
                'applicableToCurrentSource': applicable,
                'error': error,
                'reviewStatus': 'unreviewed', 'learningEvidenceCreated': False,
                'externalExecution': 'not-dispatched' if row['dispatched_at'] is None else 'may-have-incurred-cost',
                'displayObserved': False}

    def configured_provider():
        provider = getattr(app.state, 'lexa_provider', lexa_provider)
        return provider, provider.provider_capabilities()

    @app.get(prefix + '/capabilities')
    def capabilities(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, tenantId or '')
            maintain_lexa_jobs(conn)
            conn.commit()
        _, provider = configured_provider()
        return {'schemaVersion': 1, 'languages': language_registry(), 'provider': provider,
                'productMode': None, 'annotationsReviewed': False, 'humanValidation': False,
                'automaticGeneration': False, 'streaming': False,
                'limits': {'stateBytes': 4*1024*1024, 'texts': 100, 'sourceUtf16Units': 20000,
                           'storageBytesPerAccount': MAX_STORAGE_BYTES, 'activeJobsPerAccount': MAX_ACTIVE_ACCOUNT,
                           'activeJobsGlobal': MAX_ACTIVE_GLOBAL, 'dailyJobsPerAccount': MAX_DAILY_ACCOUNT_JOBS,
                           'dailyReservationUnitsPerAccount': MAX_DAILY_ACCOUNT_UNITS,
                           'dailyReservationUnitsGlobal': MAX_DAILY_GLOBAL_UNITS,
                           'importPreviewsPerAccountHour': MAX_IMPORT_PREVIEWS_HOUR,
                           'newJobAdmissionsPerAccountHour': MAX_NEW_JOB_ADMISSIONS_HOUR,
                           'queueLeaseMs': QUEUE_LEASE_MS,
                           'reservationUnitsMeaning': 'Conservative UTF-8 source bytes plus output-token ceiling; not measured billing. Minimal non-content admission records survive content clearing for 24 hours.'}}

    @app.get(prefix + '/state')
    def get_state(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, tenantId or '')
            return state_output(conn, session['user_id'], tenantId or '')

    @app.post(prefix + '/state')
    def save_state(body: SaveState, request: Request, session=Depends(authenticated)):
        checked(validate_state, body.state)
        uid, scope = session['user_id'], body.tenantId or ''
        fingerprint = digest({'operation': 'state', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            result = apply_state(conn, uid, scope, body.state, body.expectedRevision)
            remember(conn, uid, scope, body.requestId, fingerprint, result)
            storage_bound(conn, uid)
            conn.commit()
            return result

    @app.post(prefix + '/import/preview')
    def import_preview(body: Preview, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, body.tenantId or '')
        rate('lexa-import-preview', session['user_id'], MAX_IMPORT_PREVIEWS_HOUR, 3600)
        return checked(preview_import, body.snapshot)

    @app.post(prefix + '/import')
    def import_state(body: ImportState, request: Request, session=Depends(authenticated)):
        preview = checked(preview_import, body.snapshot)
        uid, scope = session['user_id'], body.tenantId or ''
        fingerprint = digest({'operation': 'import', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            previous = conn.execute('SELECT * FROM lexa_imports WHERE owner_user_id=? AND scope=? AND source_digest=?',
                                    (uid, scope, preview['digest'])).fetchone()
            if previous:
                result = {**state_output(conn, uid, scope), 'importReceipt': json.loads(previous['result']), 'alreadyImported': True}
            else:
                current = state_output(conn, uid, scope)
                if current['revision'] != body.expectedRevision:
                    fail(409, 'state-conflict', 'Lexa changed since this import preview. Reconcile before importing.')
                migration = checked(prepare_migration, body.snapshot, current['state'], preview['digest'])
                result = apply_state(conn, uid, scope, migration['state'], body.expectedRevision)
                identifier = str(uuid.uuid4())
                receipt = {'id': identifier, 'digest': preview['digest'], 'mapping': migration['mapping'],
                           'importedAt': now_ms(), 'stateRevision': result['revision'],
                           'legacySnapshotPreserved': True, 'annotationProvenance': 'legacy-unknown-unreviewed',
                           'marksProvenance': 'legacy-user-self-report', 'assessmentEvidenceCreated': False}
                bound(conn, 'imports', uid)
                conn.execute('INSERT INTO lexa_imports VALUES(?,?,?,?,?,?,?)',
                             (identifier, uid, scope, preview['digest'], now_ms(), canonical(migration['archive']), canonical(receipt)))
                result.update(importReceipt=receipt, alreadyImported=False)
            remember(conn, uid, scope, body.requestId, fingerprint, result)
            storage_bound(conn, uid)
            conn.commit()
            return result

    @app.post(prefix + '/compose')
    def compose_pieces(body: ComposePieces, request: Request, session=Depends(authenticated)):
        from lexama.composition import compose
        with connection() as conn:
            authority(conn, session, request, body.tenantId or '')
        # Exploration only. This read-only calculation creates no event or score.
        return checked(compose, body.puzzleId, body.pieceIds, body.catalogVersion)

    @app.get(prefix + '/documents/{document_id}/structure')
    def structure(document_id: str, request: Request,
                  start: int = Query(ge=0, le=20000), end: int = Query(gt=0, le=20000),
                  revision: int = Query(ge=1), sourceHash: str = Query(pattern=r'^[a-f0-9]{64}$'),
                  profile: Literal['msa', 'levantine'] | None = None,
                  choice: int | None = Query(default=None, ge=0, le=31),
                  session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'documents', session['user_id'], document_id)
            authority(conn, session, request, row['scope'])
            if revision != row['revision'] or sourceHash != row['source_hash']:
                fail(409, 'source-changed', 'The source changed. Select the current expression again.')
            projection = checked(project_structure, json.loads(row['payload']), start, end, profile, choice)
            return {**projection, 'binding': metadata(row)}

    @app.get(prefix + '/contextual-grammar/capabilities')
    def contextual_capabilities(request: Request, session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, '')
        return {'schemaVersion': 1, 'languages': capability_matrix(),
                'reviewStatus': 'draft-unreviewed',
                'evaluation': 'instrumentation-only; no human learning outcomes'}

    @app.get(prefix + '/documents/{document_id}/contextual-grammar')
    def contextual_grammar(document_id: str, request: Request,
                           start: int = Query(ge=0, le=20000),
                           end: int = Query(gt=0, le=20000),
                           revision: int = Query(ge=1),
                           sourceHash: str = Query(pattern=r'^[a-f0-9]{64}    def history(document_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'documents', session['user_id'], document_id, deleted=True)
            authority(conn, session, request, row['scope'])
            entries = [dict(r) for r in conn.execute('SELECT id,revision,source_ref,payload,created_at,reason FROM lexa_document_history WHERE owner_user_id=? AND document_id=? ORDER BY revision', (session['user_id'], document_id))]
            return {'schemaVersion': 1, 'documentId': document_id, 'current': dict(row), 'history': entries,
                    'annotationReviewStatus': 'unreviewed', 'manualMarksAreAssessment': False}

    @app.get(prefix + '/export')
    def export(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            authority(conn, session, request, tenantId or '')
            return {**state_output(conn, session['user_id'], tenantId or ''),
                    'archive': export_lexa(conn, session['user_id'], tenantId or '')}

    @app.delete(prefix + '/history')
    def erase(body: Erase, request: Request, session=Depends(authenticated)):
        uid, scope = session['user_id'], body.tenantId or ''
        fingerprint = digest({'operation': 'erase', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if state_output(conn, uid, scope)['revision'] != body.expectedRevision:
                fail(409, 'state-conflict', 'Lexa changed before this clear request. Reload before clearing.')
            result = clear_lexa(conn, uid, scope)
            remember(conn, uid, scope, body.requestId, fingerprint, result, terminal=True)
            conn.commit()
            return result

    @app.post(prefix + '/jobs')
    def create_job(body: Generate, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'generation', 'body': body.model_dump(exclude={'contextScope'} if body.contextScope is None else set())})
        # A replay bypasses new-admission throttling, but still requires current
        # authority. The write transaction repeats both checks after this read.
        # Existing rate() owns its transaction and must never run within ours.
        with connection() as conn:
            doc = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, doc['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
        rate('lexa-job-admission', uid, MAX_NEW_JOB_ADMISSIONS_HOUR, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            doc = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, doc['scope'])
            maintain_lexa_jobs(conn)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if doc['revision'] != body.expectedRevision:
                fail(409, 'document-conflict', 'This text changed. Save/reload its current revision before requesting help.')
            if not doc['source_ref']:
                fail(422, 'unresolved-source', 'Supply nonempty text and an explicit supported source language first.')
            if language_code(body.outputLanguage) != body.outputLanguage:
                fail(422, 'invalid-language', 'Choose a registered explanation language code.')
            if len({i.id for i in body.items}) != len(body.items):
                fail(422, 'duplicate-item', 'Every requested selection needs a distinct item identity.')
            limit = 15 if body.task == 'term-cards' else 25 if body.task == 'line-translations' else 1
            if len(body.items) > limit or (body.task == 'question') != (body.question is not None):
                fail(422, 'task-contract', 'The requested task has an invalid item count or question field.')
            source = json.loads(doc['payload'])['text']
            items = [{**i.model_dump(), 'text': checked(utf16_slice, source, i.start, i.end)} for i in body.items]
            if any(not i['text'].strip() for i in items):
                fail(422, 'empty-selection', 'Select nonempty text.')
            provider, capability = configured_provider()
            if not lexa_provider.scoped_dispatch_available(capability):
                fail(503, 'provider-unavailable', capability.get('operatingPolicy', {}).get('nextAction') or 'Generation is unavailable. Reading and manual organization remain available.')
            owner_key = admission_owner(uid)
            if conn.execute('SELECT COUNT(*) FROM lexa_admission WHERE owner_key=? AND lease_until>?', (owner_key, at)).fetchone()[0] >= MAX_ACTIVE_ACCOUNT or conn.execute('SELECT COUNT(*) FROM lexa_admission WHERE lease_until>?', (at,)).fetchone()[0] >= MAX_ACTIVE_GLOBAL:
                fail(429, 'concurrency-limit', 'Generation capacity is occupied. Inspect or cancel an existing job before retrying.')
            # Conservative admission units bound source upload/output; not a dollar estimate.
            units = len(source.encode('utf-8')) + 4096
            since = at - 86400000
            account = conn.execute('SELECT COUNT(*) AS n,COALESCE(SUM(reserved_units),0) AS units FROM lexa_admission WHERE owner_key=? AND created_at>=? AND reserved_units>0', (owner_key, since)).fetchone()
            global_units = conn.execute('SELECT COALESCE(SUM(reserved_units),0) FROM lexa_admission WHERE created_at>=?', (since,)).fetchone()[0]
            if account['n'] >= MAX_DAILY_ACCOUNT_JOBS or account['units'] + units > MAX_DAILY_ACCOUNT_UNITS or global_units + units > MAX_DAILY_GLOBAL_UNITS:
                fail(429, 'quota-exhausted', 'The bounded daily generation allowance is exhausted. Cancellation and reading still work.')
            bound(conn, 'jobs', uid)
            identifier = str(uuid.uuid4())
            payload = {'task': body.task, 'items': items, 'sourceText': source,
                       'sourceVariety': declared_variety(json.loads(doc['payload'])),
                       'outputLanguage': body.outputLanguage, 'question': body.question, 'contextScope': body.contextScope,
                       'providerCapability': capability, 'preferencesVersion': 2,
                       'preferencesHash': preferences_hash(state_output(conn, uid, doc['scope'])['state'])}
            conn.execute('INSERT INTO lexa_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                         (identifier, uid, doc['scope'], doc['id'], doc['revision'], doc['source_ref'], doc['source_hash'],
                          'queued', 1, at, at, None, units, canonical(payload), None, None, None))
            conn.execute('INSERT INTO lexa_admission VALUES(?,?,?,?,?,?,?)',
                         (identifier, owner_key, doc['scope'], at, None, units, at + QUEUE_LEASE_MS))
            remember(conn, uid, doc['scope'], body.requestId, fingerprint, {'jobId': identifier})
            storage_bound(conn, uid)
            conn.commit()
            return {'job': job_output(conn, row_for(conn, 'jobs', uid, identifier))}

    @app.get(prefix + '/jobs/{job_id}')
    def get_job(job_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', session['user_id'], job_id)
            authority(conn, session, request, row['scope'])
            maintain_lexa_jobs(conn)
            row = row_for(conn, 'jobs', session['user_id'], job_id)
            conn.commit()
            return {'job': job_output(conn, row)}

    @app.post(prefix + '/jobs/{job_id}/cancel')
    def cancel_job(job_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        fingerprint = digest({'operation': 'cancel', 'jobId': job_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', uid, job_id)
            authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] not in ACTIVE:
                # No fresh command allocation is needed for an already-terminal
                # no-op; this cannot bypass history/storage admission limits.
                return {'job': job_output(conn, row), 'alreadyTerminal': True}
            else:
                if row['revision'] != body.expectedRevision:
                    fail(409, 'job-conflict', 'Generation changed. Inspect its current revision before cancelling.')
                error = {'code': 'cancelled', 'detail': 'Cancelled locally; upstream execution or billing may still have occurred.',
                         'externalExecutionUncertain': row['dispatched_at'] is not None}
                conn.execute("UPDATE lexa_jobs SET status='cancelled',revision=revision+1,updated_at=?,error=? WHERE id=?", (now_ms(), canonical(error), job_id))
                if row['dispatched_at'] is None:
                    conn.execute('UPDATE lexa_admission SET reserved_units=0,lease_until=0 WHERE job_id=?', (job_id,))
                result = {'job': job_output(conn, row_for(conn, 'jobs', uid, job_id))}
            remember(conn, uid, row['scope'], body.requestId, fingerprint, {'jobId': job_id}, terminal=True)
            conn.commit()
            return result

    @app.post(prefix + '/jobs/{job_id}/run')
    def run_job(job_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        fingerprint = digest({'operation': 'run', 'jobId': job_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', uid, job_id)
            authority(conn, session, request, row['scope'])
            maintain_lexa_jobs(conn)
            row = row_for(conn, 'jobs', uid, job_id)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] != 'queued' or row['revision'] != body.expectedRevision:
                fail(409, 'job-conflict', 'Only this queued revision can be dispatched. Inspect the existing job instead of repeating generation.')
            doc = row_for(conn, 'documents', uid, row['document_id'])
            payload = json.loads(row['payload'])
            if doc['source_ref'] != row['source_ref'] or doc['source_hash'] != row['source_hash']:
                fail(409, 'source-changed', 'The source changed before dispatch. Cancel and request help for its current revision.')
            if not preferences_match(payload, state_output(conn, uid, row['scope'])['state']):
                fail(409, 'preferences-changed', 'Explanation preferences changed. Cancel and request current help.')
            provider, capability = configured_provider()
            generation_config = lexa_provider.ProviderConfig.from_env() if provider is lexa_provider else None
            if generation_config is not None:
                capability = provider.provider_capabilities(generation_config)
            if not lexa_provider.scoped_dispatch_available(capability) or not lexa_provider.same_provider_configuration(capability, payload['providerCapability']):
                fail(409, 'provider-changed', 'Generation configuration changed. Cancel and request current help.')
            at = now_ms()
            conn.execute("UPDATE lexa_jobs SET status='running',revision=revision+1,updated_at=?,dispatched_at=? WHERE id=?", (at, at, job_id))
            lease_ms = int(capability.get('limits', {}).get('timeoutSeconds', 60) * 1000) + 15000
            conn.execute('UPDATE lexa_admission SET dispatched_at=?,lease_until=? WHERE job_id=?', (at, at + lease_ms, job_id))
            remember(conn, uid, row['scope'], body.requestId, fingerprint, {'jobId': job_id})
            storage_bound(conn, uid)
            conn.commit()
        result, error = None, None
        try:
            result = provider.generate(task=payload['task'], source_ref=json.loads(row['source_ref']),
                       source_text=payload['sourceText'], source_digest=row['source_hash'], items=payload['items'],
                       source_variety=payload.get('sourceVariety'),
                       **({'context_scope': payload['contextScope']} if payload.get('contextScope') else {}),
                       output_language=payload['outputLanguage'], question=payload['question'],
                       **({'config': generation_config} if generation_config is not None else {}))
        except lexa_provider.ProviderError as exc:
            error = {'code': exc.code, 'detail': str(exc), 'externalExecutionUncertain': exc.uncertain}
        except Exception:
            # Never echo transport errors, credentials or private prompt contents.
            error = {'code': 'uncertain-completion', 'detail': 'Generation did not complete with a verified response. Inspect this job before requesting new work.',
                     'externalExecutionUncertain': True}
        known_finished = error is None or not error['externalExecutionUncertain']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            latest = conn.execute('SELECT * FROM lexa_jobs WHERE owner_user_id=? AND id=?', (uid, job_id)).fetchone()
            try:
                # Recheck before saving or returning any result. Trusted service
                # bookkeeping below never stores private response contents.
                authority(conn, session, request, row['scope'])
            except HTTPException:
                if known_finished:
                    conn.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (job_id,))
                conn.execute("UPDATE lexa_jobs SET status='uncertain',revision=revision+1,updated_at=?,error=? WHERE owner_user_id=? AND id=? AND status='running'",
                             (now_ms(), canonical({'code': 'revoked-authority', 'detail': 'Account authority changed while generation ran. No response was retained.', 'externalExecutionUncertain': True}), uid, job_id))
                conn.commit()
                raise
            if known_finished:
                # Atomic with terminal transition: maintenance must not confuse
                # a returned response awaiting commit with an expired lease.
                conn.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (job_id,))
            if latest is None:
                conn.commit()
                fail(404, 'unavailable-record', 'This generation job was cleared; its response was not retained.')
            if latest['status'] != 'running':
                conn.commit()
                return {'job': job_output(conn, latest)}
            document = row_for(conn, 'documents', uid, latest['document_id'], deleted=True)
            if document['deleted_at'] is not None:
                error = {'code': 'source-removed', 'detail': 'Removed source; the response was not retained.', 'externalExecutionUncertain': True}
                status, result = 'cancelled', None
            elif not preferences_match(payload, state_output(conn, uid, latest['scope'])['state']):
                error = {'code': 'preferences-changed', 'detail': 'Preferences changed during generation. The response was not applied.', 'externalExecutionUncertain': True}
                status, result = 'cancelled', None
            elif not lexa_provider.same_provider_configuration(configured_provider()[1], payload['providerCapability']):
                error = {'code': 'provider-changed', 'detail': 'Provider configuration changed during generation. The response was not applied.', 'externalExecutionUncertain': False}
                status, result = 'cancelled', None
            else:
                status = ('uncertain' if error['externalExecutionUncertain'] else 'failed') if error else 'completed'
            # A correction does not rewrite the original source. Completed
            # results remain historical and report applicableToCurrentSource=false.
            conn.execute('UPDATE lexa_jobs SET status=?,revision=revision+1,updated_at=?,result=?,result_hash=?,error=? WHERE id=?',
                         (status, now_ms(), canonical(result) if result is not None else None,
                          digest(result) if result is not None else None, canonical(error) if error else None, job_id))
            try:
                storage_bound(conn, uid)
            except HTTPException as exc:
                if not isinstance(exc.detail, dict) or exc.detail.get('code') != 'storage-capacity':
                    raise
                # A concurrent write cannot strand a paid call as running.
                conn.execute("UPDATE lexa_jobs SET status='failed',result=NULL,result_hash=NULL,error=? WHERE id=?",
                             (canonical({'code': 'result-storage-capacity', 'detail': 'Generation finished but its result could not be retained within the private-history limit. No retry was dispatched.', 'externalExecutionUncertain': False}), job_id))
            conn.commit()
            return {'job': job_output(conn, row_for(conn, 'jobs', uid, job_id))}

    @app.post(prefix + '/exposures')
    def exposure(body: Exposure, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'exposure', 'body': body.model_dump(exclude_none=True)})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['revision'] != body.expectedRevision or not row['source_ref']:
                fail(409, 'document-conflict', 'The exact source revision is required to record displayed help.')
            ref = json.loads(row['source_ref'])
            if ((body.sourceHash is not None and body.sourceHash != row['source_hash']) or
                (body.sourceContentId is not None and body.sourceContentId != ref['contentId']) or
                (body.sourceVersion is not None and body.sourceVersion != ref['version'])):
                fail(409, 'document-conflict', 'The original source binding must match the displayed help.')
            checked(utf16_slice, json.loads(row['payload'])['text'], body.start, body.end)
            if conn.execute('SELECT COUNT(*) FROM circuit_exposures WHERE owner_user_id=?', (uid,)).fetchone()[0] >= 20000:
                fail(409, 'exposure-capacity', 'Source exposure history is full. Export before clearing; do not treat uncertain help as unaided.')
            ref = json.loads(row['source_ref'])
            identifier = str(uuid.uuid4())
            value = {'id': identifier, 'sourceRef': ref, 'kind': 'lookup-opened',
                     'at': at, 'receivedAt': at, 'observedAt': None,
                     'span': {'start': body.start, 'end': body.end}, 'origin': 'lexa',
                     'observationBasis': 'client-requested-help-display',
                     'timeBasis': 'server-received-conservative-exposure-bound',
                     'attentionClaim': None, 'knowledgeClaim': None,
                     **body.model_dump(include={'view', 'part', 'artifactId'}, exclude_none=True)}
            conn.execute('INSERT INTO circuit_exposures VALUES(?,?,?,?,?,?,?)',
                         (identifier, uid, row['scope'], ref['contentId'], None, canonical(value), at))
            result = {'exposureId': identifier, 'sourceRef': ref, 'receivedAt': at,
                      'learningEvidenceCreated': False, 'knowledgeClaim': None}
            remember(conn, uid, row['scope'], body.requestId, fingerprint, result)
            storage_bound(conn, uid)
            conn.commit()
            return result
),
                           modality: Literal['reading', 'listening'] = 'reading',
                           variant: Literal['gloss-only', 'gloss-highlight', 'gloss-highlight-rule'] = 'gloss-highlight',
                           session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'documents', session['user_id'], document_id)
            authority(conn, session, request, row['scope'])
            if revision != row['revision'] or sourceHash != row['source_hash']:
                fail(409, 'source-changed', 'The source changed. Select the current expression again.')
            projected = checked(project_occurrence, json.loads(row['payload']), start, end,
                                modality=modality, variant=variant)
            return {**projected, 'binding': metadata(row)}

    @app.post(prefix + '/contextual-grammar/events', status_code=201)
    def contextual_event(body: ContextEvent, request: Request, session=Depends(authenticated)):
        # Pure instrumentation, never an assessment or mastery update.
        uid, at = session['user_id'], now_ms()
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, row['scope'])
            old = conn.execute('SELECT payload FROM lexa_context_events WHERE owner_user_id=? AND id=?',
                               (uid, body.requestId)).fetchone()
            payload = body.model_dump()
            if old:
                if json.loads(old['payload']) != payload:
                    fail(409, 'event-conflict', 'This event identity already has different content.')
                return {'recorded': True, 'learningEvidenceCreated': False, 'masteryUpdated': False}
            if row['revision'] != body.expectedRevision or row['source_hash'] != body.sourceHash:
                fail(409, 'source-changed', 'Event source revision changed.')
            checked(utf16_slice, json.loads(row['payload'])['text'], body.start, body.end)
            if conn.execute('SELECT COUNT(*) FROM lexa_context_events WHERE owner_user_id=?',
                            (uid,)).fetchone()[0] >= 20000:
                fail(409, 'event-capacity', 'Private interaction event capacity reached.')
            conn.execute('INSERT INTO lexa_context_events VALUES(?,?,?,?,?,?,?,?)',
                         (body.requestId, uid, row['scope'], body.documentId, body.expectedRevision,
                          body.sourceHash, at, canonical(payload)))
            storage_bound(conn, uid)
            conn.commit()
            return {'recorded': True, 'learningEvidenceCreated': False, 'masteryUpdated': False}

    @app.get(prefix + '/documents/{document_id}/history')
    def history(document_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'documents', session['user_id'], document_id, deleted=True)
            authority(conn, session, request, row['scope'])
            entries = [dict(r) for r in conn.execute('SELECT id,revision,source_ref,payload,created_at,reason FROM lexa_document_history WHERE owner_user_id=? AND document_id=? ORDER BY revision', (session['user_id'], document_id))]
            return {'schemaVersion': 1, 'documentId': document_id, 'current': dict(row), 'history': entries,
                    'annotationReviewStatus': 'unreviewed', 'manualMarksAreAssessment': False}

    @app.get(prefix + '/export')
    def export(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            authority(conn, session, request, tenantId or '')
            return {**state_output(conn, session['user_id'], tenantId or ''),
                    'archive': export_lexa(conn, session['user_id'], tenantId or '')}

    @app.delete(prefix + '/history')
    def erase(body: Erase, request: Request, session=Depends(authenticated)):
        uid, scope = session['user_id'], body.tenantId or ''
        fingerprint = digest({'operation': 'erase', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if state_output(conn, uid, scope)['revision'] != body.expectedRevision:
                fail(409, 'state-conflict', 'Lexa changed before this clear request. Reload before clearing.')
            result = clear_lexa(conn, uid, scope)
            remember(conn, uid, scope, body.requestId, fingerprint, result, terminal=True)
            conn.commit()
            return result

    @app.post(prefix + '/jobs')
    def create_job(body: Generate, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'generation', 'body': body.model_dump(exclude={'contextScope'} if body.contextScope is None else set())})
        # A replay bypasses new-admission throttling, but still requires current
        # authority. The write transaction repeats both checks after this read.
        # Existing rate() owns its transaction and must never run within ours.
        with connection() as conn:
            doc = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, doc['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
        rate('lexa-job-admission', uid, MAX_NEW_JOB_ADMISSIONS_HOUR, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            doc = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, doc['scope'])
            maintain_lexa_jobs(conn)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if doc['revision'] != body.expectedRevision:
                fail(409, 'document-conflict', 'This text changed. Save/reload its current revision before requesting help.')
            if not doc['source_ref']:
                fail(422, 'unresolved-source', 'Supply nonempty text and an explicit supported source language first.')
            if language_code(body.outputLanguage) != body.outputLanguage:
                fail(422, 'invalid-language', 'Choose a registered explanation language code.')
            if len({i.id for i in body.items}) != len(body.items):
                fail(422, 'duplicate-item', 'Every requested selection needs a distinct item identity.')
            limit = 15 if body.task == 'term-cards' else 25 if body.task == 'line-translations' else 1
            if len(body.items) > limit or (body.task == 'question') != (body.question is not None):
                fail(422, 'task-contract', 'The requested task has an invalid item count or question field.')
            source = json.loads(doc['payload'])['text']
            items = [{**i.model_dump(), 'text': checked(utf16_slice, source, i.start, i.end)} for i in body.items]
            if any(not i['text'].strip() for i in items):
                fail(422, 'empty-selection', 'Select nonempty text.')
            provider, capability = configured_provider()
            if not lexa_provider.scoped_dispatch_available(capability):
                fail(503, 'provider-unavailable', capability.get('operatingPolicy', {}).get('nextAction') or 'Generation is unavailable. Reading and manual organization remain available.')
            owner_key = admission_owner(uid)
            if conn.execute('SELECT COUNT(*) FROM lexa_admission WHERE owner_key=? AND lease_until>?', (owner_key, at)).fetchone()[0] >= MAX_ACTIVE_ACCOUNT or conn.execute('SELECT COUNT(*) FROM lexa_admission WHERE lease_until>?', (at,)).fetchone()[0] >= MAX_ACTIVE_GLOBAL:
                fail(429, 'concurrency-limit', 'Generation capacity is occupied. Inspect or cancel an existing job before retrying.')
            # Conservative admission units bound source upload/output; not a dollar estimate.
            units = len(source.encode('utf-8')) + 4096
            since = at - 86400000
            account = conn.execute('SELECT COUNT(*) AS n,COALESCE(SUM(reserved_units),0) AS units FROM lexa_admission WHERE owner_key=? AND created_at>=? AND reserved_units>0', (owner_key, since)).fetchone()
            global_units = conn.execute('SELECT COALESCE(SUM(reserved_units),0) FROM lexa_admission WHERE created_at>=?', (since,)).fetchone()[0]
            if account['n'] >= MAX_DAILY_ACCOUNT_JOBS or account['units'] + units > MAX_DAILY_ACCOUNT_UNITS or global_units + units > MAX_DAILY_GLOBAL_UNITS:
                fail(429, 'quota-exhausted', 'The bounded daily generation allowance is exhausted. Cancellation and reading still work.')
            bound(conn, 'jobs', uid)
            identifier = str(uuid.uuid4())
            payload = {'task': body.task, 'items': items, 'sourceText': source,
                       'sourceVariety': declared_variety(json.loads(doc['payload'])),
                       'outputLanguage': body.outputLanguage, 'question': body.question, 'contextScope': body.contextScope,
                       'providerCapability': capability, 'preferencesVersion': 2,
                       'preferencesHash': preferences_hash(state_output(conn, uid, doc['scope'])['state'])}
            conn.execute('INSERT INTO lexa_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                         (identifier, uid, doc['scope'], doc['id'], doc['revision'], doc['source_ref'], doc['source_hash'],
                          'queued', 1, at, at, None, units, canonical(payload), None, None, None))
            conn.execute('INSERT INTO lexa_admission VALUES(?,?,?,?,?,?,?)',
                         (identifier, owner_key, doc['scope'], at, None, units, at + QUEUE_LEASE_MS))
            remember(conn, uid, doc['scope'], body.requestId, fingerprint, {'jobId': identifier})
            storage_bound(conn, uid)
            conn.commit()
            return {'job': job_output(conn, row_for(conn, 'jobs', uid, identifier))}

    @app.get(prefix + '/jobs/{job_id}')
    def get_job(job_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', session['user_id'], job_id)
            authority(conn, session, request, row['scope'])
            maintain_lexa_jobs(conn)
            row = row_for(conn, 'jobs', session['user_id'], job_id)
            conn.commit()
            return {'job': job_output(conn, row)}

    @app.post(prefix + '/jobs/{job_id}/cancel')
    def cancel_job(job_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        fingerprint = digest({'operation': 'cancel', 'jobId': job_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', uid, job_id)
            authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] not in ACTIVE:
                # No fresh command allocation is needed for an already-terminal
                # no-op; this cannot bypass history/storage admission limits.
                return {'job': job_output(conn, row), 'alreadyTerminal': True}
            else:
                if row['revision'] != body.expectedRevision:
                    fail(409, 'job-conflict', 'Generation changed. Inspect its current revision before cancelling.')
                error = {'code': 'cancelled', 'detail': 'Cancelled locally; upstream execution or billing may still have occurred.',
                         'externalExecutionUncertain': row['dispatched_at'] is not None}
                conn.execute("UPDATE lexa_jobs SET status='cancelled',revision=revision+1,updated_at=?,error=? WHERE id=?", (now_ms(), canonical(error), job_id))
                if row['dispatched_at'] is None:
                    conn.execute('UPDATE lexa_admission SET reserved_units=0,lease_until=0 WHERE job_id=?', (job_id,))
                result = {'job': job_output(conn, row_for(conn, 'jobs', uid, job_id))}
            remember(conn, uid, row['scope'], body.requestId, fingerprint, {'jobId': job_id}, terminal=True)
            conn.commit()
            return result

    @app.post(prefix + '/jobs/{job_id}/run')
    def run_job(job_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        fingerprint = digest({'operation': 'run', 'jobId': job_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', uid, job_id)
            authority(conn, session, request, row['scope'])
            maintain_lexa_jobs(conn)
            row = row_for(conn, 'jobs', uid, job_id)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] != 'queued' or row['revision'] != body.expectedRevision:
                fail(409, 'job-conflict', 'Only this queued revision can be dispatched. Inspect the existing job instead of repeating generation.')
            doc = row_for(conn, 'documents', uid, row['document_id'])
            payload = json.loads(row['payload'])
            if doc['source_ref'] != row['source_ref'] or doc['source_hash'] != row['source_hash']:
                fail(409, 'source-changed', 'The source changed before dispatch. Cancel and request help for its current revision.')
            if not preferences_match(payload, state_output(conn, uid, row['scope'])['state']):
                fail(409, 'preferences-changed', 'Explanation preferences changed. Cancel and request current help.')
            provider, capability = configured_provider()
            generation_config = lexa_provider.ProviderConfig.from_env() if provider is lexa_provider else None
            if generation_config is not None:
                capability = provider.provider_capabilities(generation_config)
            if not lexa_provider.scoped_dispatch_available(capability) or not lexa_provider.same_provider_configuration(capability, payload['providerCapability']):
                fail(409, 'provider-changed', 'Generation configuration changed. Cancel and request current help.')
            at = now_ms()
            conn.execute("UPDATE lexa_jobs SET status='running',revision=revision+1,updated_at=?,dispatched_at=? WHERE id=?", (at, at, job_id))
            lease_ms = int(capability.get('limits', {}).get('timeoutSeconds', 60) * 1000) + 15000
            conn.execute('UPDATE lexa_admission SET dispatched_at=?,lease_until=? WHERE job_id=?', (at, at + lease_ms, job_id))
            remember(conn, uid, row['scope'], body.requestId, fingerprint, {'jobId': job_id})
            storage_bound(conn, uid)
            conn.commit()
        result, error = None, None
        try:
            result = provider.generate(task=payload['task'], source_ref=json.loads(row['source_ref']),
                       source_text=payload['sourceText'], source_digest=row['source_hash'], items=payload['items'],
                       source_variety=payload.get('sourceVariety'),
                       **({'context_scope': payload['contextScope']} if payload.get('contextScope') else {}),
                       output_language=payload['outputLanguage'], question=payload['question'],
                       **({'config': generation_config} if generation_config is not None else {}))
        except lexa_provider.ProviderError as exc:
            error = {'code': exc.code, 'detail': str(exc), 'externalExecutionUncertain': exc.uncertain}
        except Exception:
            # Never echo transport errors, credentials or private prompt contents.
            error = {'code': 'uncertain-completion', 'detail': 'Generation did not complete with a verified response. Inspect this job before requesting new work.',
                     'externalExecutionUncertain': True}
        known_finished = error is None or not error['externalExecutionUncertain']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            latest = conn.execute('SELECT * FROM lexa_jobs WHERE owner_user_id=? AND id=?', (uid, job_id)).fetchone()
            try:
                # Recheck before saving or returning any result. Trusted service
                # bookkeeping below never stores private response contents.
                authority(conn, session, request, row['scope'])
            except HTTPException:
                if known_finished:
                    conn.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (job_id,))
                conn.execute("UPDATE lexa_jobs SET status='uncertain',revision=revision+1,updated_at=?,error=? WHERE owner_user_id=? AND id=? AND status='running'",
                             (now_ms(), canonical({'code': 'revoked-authority', 'detail': 'Account authority changed while generation ran. No response was retained.', 'externalExecutionUncertain': True}), uid, job_id))
                conn.commit()
                raise
            if known_finished:
                # Atomic with terminal transition: maintenance must not confuse
                # a returned response awaiting commit with an expired lease.
                conn.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (job_id,))
            if latest is None:
                conn.commit()
                fail(404, 'unavailable-record', 'This generation job was cleared; its response was not retained.')
            if latest['status'] != 'running':
                conn.commit()
                return {'job': job_output(conn, latest)}
            document = row_for(conn, 'documents', uid, latest['document_id'], deleted=True)
            if document['deleted_at'] is not None:
                error = {'code': 'source-removed', 'detail': 'Removed source; the response was not retained.', 'externalExecutionUncertain': True}
                status, result = 'cancelled', None
            elif not preferences_match(payload, state_output(conn, uid, latest['scope'])['state']):
                error = {'code': 'preferences-changed', 'detail': 'Preferences changed during generation. The response was not applied.', 'externalExecutionUncertain': True}
                status, result = 'cancelled', None
            elif not lexa_provider.same_provider_configuration(configured_provider()[1], payload['providerCapability']):
                error = {'code': 'provider-changed', 'detail': 'Provider configuration changed during generation. The response was not applied.', 'externalExecutionUncertain': False}
                status, result = 'cancelled', None
            else:
                status = ('uncertain' if error['externalExecutionUncertain'] else 'failed') if error else 'completed'
            # A correction does not rewrite the original source. Completed
            # results remain historical and report applicableToCurrentSource=false.
            conn.execute('UPDATE lexa_jobs SET status=?,revision=revision+1,updated_at=?,result=?,result_hash=?,error=? WHERE id=?',
                         (status, now_ms(), canonical(result) if result is not None else None,
                          digest(result) if result is not None else None, canonical(error) if error else None, job_id))
            try:
                storage_bound(conn, uid)
            except HTTPException as exc:
                if not isinstance(exc.detail, dict) or exc.detail.get('code') != 'storage-capacity':
                    raise
                # A concurrent write cannot strand a paid call as running.
                conn.execute("UPDATE lexa_jobs SET status='failed',result=NULL,result_hash=NULL,error=? WHERE id=?",
                             (canonical({'code': 'result-storage-capacity', 'detail': 'Generation finished but its result could not be retained within the private-history limit. No retry was dispatched.', 'externalExecutionUncertain': False}), job_id))
            conn.commit()
            return {'job': job_output(conn, row_for(conn, 'jobs', uid, job_id))}

    @app.post(prefix + '/exposures')
    def exposure(body: Exposure, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'exposure', 'body': body.model_dump(exclude_none=True)})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['revision'] != body.expectedRevision or not row['source_ref']:
                fail(409, 'document-conflict', 'The exact source revision is required to record displayed help.')
            ref = json.loads(row['source_ref'])
            if ((body.sourceHash is not None and body.sourceHash != row['source_hash']) or
                (body.sourceContentId is not None and body.sourceContentId != ref['contentId']) or
                (body.sourceVersion is not None and body.sourceVersion != ref['version'])):
                fail(409, 'document-conflict', 'The original source binding must match the displayed help.')
            checked(utf16_slice, json.loads(row['payload'])['text'], body.start, body.end)
            if conn.execute('SELECT COUNT(*) FROM circuit_exposures WHERE owner_user_id=?', (uid,)).fetchone()[0] >= 20000:
                fail(409, 'exposure-capacity', 'Source exposure history is full. Export before clearing; do not treat uncertain help as unaided.')
            ref = json.loads(row['source_ref'])
            identifier = str(uuid.uuid4())
            value = {'id': identifier, 'sourceRef': ref, 'kind': 'lookup-opened',
                     'at': at, 'receivedAt': at, 'observedAt': None,
                     'span': {'start': body.start, 'end': body.end}, 'origin': 'lexa',
                     'observationBasis': 'client-requested-help-display',
                     'timeBasis': 'server-received-conservative-exposure-bound',
                     'attentionClaim': None, 'knowledgeClaim': None,
                     **body.model_dump(include={'view', 'part', 'artifactId'}, exclude_none=True)}
            conn.execute('INSERT INTO circuit_exposures VALUES(?,?,?,?,?,?,?)',
                         (identifier, uid, row['scope'], ref['contentId'], None, canonical(value), at))
            result = {'exposureId': identifier, 'sourceRef': ref, 'receivedAt': at,
                      'learningEvidenceCreated': False, 'knowledgeClaim': None}
            remember(conn, uid, row['scope'], body.requestId, fingerprint, result)
            storage_bound(conn, uid)
            conn.commit()
            return result
)
    start: int = Field(ge=0, le=20000)
    end: int = Field(gt=0, le=20000)
    kind: Literal['encounter', 'gloss', 'cue-highlight', 'explanation', 'assisted-answer',
                  'unaided-response', 'caption-opened', 'audio-replay', 'resume']
    modality: Literal['reading', 'listening']
    variant: Literal['gloss-only', 'gloss-highlight', 'gloss-highlight-rule']
    constructionId: str | None = Field(default=None, max_length=100)
    itemId: str | None = Field(default=None, max_length=100)
    assistanceUsed: bool = False
    captionsUsed: bool = False
    replayUsed: bool = False
    hintUsed: bool = False
    isFreshItem: bool = False
    latencyMs: int | None = Field(default=None, ge=0, le=86400000)
    responseCorrect: bool | None = None

    @model_validator(mode='after')
    def evidence_boundary(self):
        if self.end <= self.start:
            raise ValueError('Invalid source occurrence.')
        if self.kind == 'unaided-response' and (self.assistanceUsed or self.captionsUsed or self.hintUsed):
            raise ValueError('A response with assistance cannot be labeled unaided.')
        if self.kind in ('assisted-answer', 'unaided-response') and not self.itemId:
            raise ValueError('A response needs a distinct assessment item ID.')
        if self.kind == 'unaided-response' and not self.isFreshItem:
            raise ValueError('Unaided checks require a separately identified fresh item.')
        if self.kind not in ('assisted-answer', 'unaided-response') and self.responseCorrect is not None:
            raise ValueError('Help interactions cannot report correctness.')
        return self


class Erase(Scoped):
    expectedRevision: int = Field(ge=0, le=1000000000)
    confirmation: Literal['DELETE_MY_LEXA_DATA']


def install_lexa(app, connection, authenticated, rate, read_intent_context, prefix='/api/lexa'):
    def fail(status, code, detail):
        raise HTTPException(status, {'code': code, 'message': detail})

    def checked(function, *args, **kwargs):
        try:
            return function(*args, **kwargs)
        except ContractError as exc:
            fail(422, getattr(exc, 'code', 'invalid-input'), str(exc))

    def authority(conn, session, request, scope):
        uid = session['user_id']
        if request.headers.get('x-nabu-account') != uid:
            fail(409, 'account-changed', 'Bind this operation to the current Nabu account.')
        if prefix.startswith('/api/extension/'):
            token = request.headers.get('authorization', '')[7:]
            row = conn.execute('SELECT owner_id,extension_id FROM extension_tokens WHERE digest=? AND expires_at>?',
                               (hashlib.sha256(token.encode()).hexdigest(), int(time.time()))).fetchone()
            valid = row and row['owner_id'] == uid and request.headers.get('origin') == 'chrome-extension://' + row['extension_id']
        else:
            row = conn.execute('SELECT user_id FROM sessions WHERE token_hash=? AND expires>?',
                               (session['token_hash'], int(time.time()))).fetchone()
            valid = row and row['user_id'] == uid
        if not valid:
            fail(401, 'revoked-authority', 'This account connection expired or was revoked.')
        return read_intent_context(conn, uid, scope or None)

    def row_for(conn, table, uid, identifier, *, deleted=False):
        row = conn.execute('SELECT * FROM lexa_' + table + ' WHERE owner_user_id=? AND id=?', (uid, identifier)).fetchone()
        if not row or table == 'documents' and not deleted and row['deleted_at'] is not None:
            fail(404, 'unavailable-record', 'This Lexa record is unavailable in this account.')
        return row

    def bound(conn, table, uid):
        if conn.execute('SELECT COUNT(*) FROM lexa_' + table + ' WHERE owner_user_id=?', (uid,)).fetchone()[0] >= MAX_RECORDS:
            fail(409, 'history-capacity', 'Lexa history reached its bound. Export before clearing it; nothing was discarded.')

    def storage_bound(conn, uid):
        total = 0
        columns = {'states': ('payload',), 'documents': ('payload',), 'document_history': ('payload',),
                   'commands': ('result',), 'imports': ('payload', 'result'), 'jobs': ('payload', 'result'), 'context_events': ('payload',)}
        for table, fields in columns.items():
            expression = '+'.join('COALESCE(length(CAST(' + field + ' AS BLOB)),0)' for field in fields)
            total += conn.execute('SELECT COALESCE(SUM(' + expression + '),0) FROM lexa_' + table + ' WHERE owner_user_id=?', (uid,)).fetchone()[0]
        total += OUTPUT_RESERVATION_BYTES * conn.execute("SELECT COUNT(*) FROM lexa_jobs WHERE owner_user_id=? AND status IN ('queued','running')", (uid,)).fetchone()[0]
        if total > MAX_STORAGE_BYTES:
            fail(409, 'storage-capacity', 'Lexa private history reached its 32 MiB pilot bound. Export and clear history before adding data; the original was preserved.')

    def state_output(conn, uid, scope):
        row = conn.execute('SELECT * FROM lexa_states WHERE owner_user_id=? AND scope=?', (uid, scope)).fetchone()
        return {'schemaVersion': 1, 'revision': row['revision'] if row else 0,
                'state': json.loads(row['payload']) if row else empty_state(),
                'learningEvidenceCreated': False}

    def retry(conn, uid, request_id, fingerprint):
        row = conn.execute('SELECT * FROM lexa_commands WHERE owner_user_id=? AND request_id=?', (uid, request_id)).fetchone()
        if row:
            if row['request_hash'] != fingerprint:
                fail(409, 'command-conflict', 'This request ID already identifies a different command.')
            value = json.loads(row['result'])
            if set(value) == {'jobId'}:
                return {'job': job_output(conn, row_for(conn, 'jobs', uid, value['jobId']))}
            return value
        return None

    def remember(conn, uid, scope, request_id, fingerprint, result, *, terminal=False):
        if not terminal:
            bound(conn, 'commands', uid)
        conn.execute('INSERT INTO lexa_commands VALUES(?,?,?,?,?,?)',
                     (uid, scope, request_id, fingerprint, now_ms(), canonical(result)))

    def metadata(row, correction=None):
        value = {'documentId': row['id'], 'revision': row['revision'],
                 'sourceRef': json.loads(row['source_ref']) if row['source_ref'] else None,
                 'sourceHash': row['source_hash'],
                 'languageStatus': 'learner-declared' if row['source_ref'] else 'unresolved-or-empty',
                 'annotationReview': 'unreviewed', 'manualMarksAreAssessment': False}
        variety = declared_variety(json.loads(row['payload']))
        if variety is not None:
            value['varietyStatus'] = 'learner-declared-unreviewed' if valid_declared_variety(variety) else 'unresolved'
        if correction:
            value['correction'] = correction
        return value

    def put_source(conn, uid, scope, document, previous):
        text = document.get('text', '')
        language = language_code(document.get('language'))
        variety = declared_variety(document)
        source_url = declared_source_url(document)
        if not language or not text.strip() or not valid_declared_variety(variety):
            return None, None
        prior_ref = json.loads(previous['source_ref']) if previous and previous['source_ref'] else None
        previous_source = None
        if prior_ref:
            old = conn.execute('SELECT payload FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND content_id=?',
                               (uid, scope, prior_ref['contentId'])).fetchone()
            if not old:
                fail(409, 'source-unavailable', 'The original source is unavailable. Export this draft and reconcile before saving.')
            previous_source = json.loads(old['payload'])
        changed = previous_source is not None and (previous_source['text'] != text or previous_source['language'] != language
                  or previous_source.get('variety') != variety or previous_source.get('sourceUrl') != source_url
                  or source_context(previous_source) != source_context(document))
        if previous_source is not None and not changed:
            return prior_ref, source_hash(text)
        # Same-language text corrections use the existing immutable lineage.
        # A language correction creates a distinct source; no linguistic credit transfers.
        revision_of = prior_ref if changed and prior_ref['language'] == language else None
        if revision_of and conn.execute("SELECT 1 FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND json_extract(payload,'$.revisionOf.contentId')=? LIMIT 1",
                                        (uid, scope, prior_ref['contentId'])).fetchone():
            fail(409, 'source-correction-conflict', 'This source already has a newer correction. Reconcile its source history before editing.')
        title = document.get('title') or 'My Lexa source'
        title = title[:100]
        while utf16_length(title) > 100:
            title = title[:-1]
        value = build_private_source(language=language, text=text, title=title,
                    start=0, end=utf16_length(text), origin='uploaded',
                    source_url=source_url, variety=variety, source_import=document.get('sourceImport'),
                    segments=document.get('segments'), media=declared_media(document),
                    revision_of=revision_of,
                    revision_number=(previous_source.get('revisionNumber', 1) + 1) if revision_of else 1,
                    revision_reason='Lexa source text or declared context corrected' if revision_of else None)
        exists = conn.execute('SELECT payload FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND content_id=?',
                              (uid, scope, value['contentId'])).fetchone()
        if not exists:
            if conn.execute('SELECT COUNT(*) FROM circuit_inputs WHERE owner_user_id=?', (uid,)).fetchone()[0] >= MAX_INPUTS:
                fail(409, 'source-capacity', 'Source capacity reached. Existing sources remain intact.')
            conn.execute('INSERT INTO circuit_inputs VALUES(?,?,?,?,?,?)',
                         (uid, scope, value['contentId'], canonical(value), digest(value), now_ms()))
        return {k: value[k] for k in ('contentId', 'version', 'language')}, source_hash(text)

    def cancel_document_jobs(conn, uid, document_id, reason):
        error = canonical({'code': reason, 'detail': 'The source was removed from Lexa. Pending generation cannot restore it.',
                           'externalExecutionUncertain': True})
        conn.execute("UPDATE lexa_jobs SET status='cancelled',revision=revision+1,updated_at=?,error=? WHERE owner_user_id=? AND document_id=? AND status IN ('queued','running')",
                     (now_ms(), error, uid, document_id))
        conn.execute('UPDATE lexa_admission SET reserved_units=0,lease_until=0 WHERE dispatched_at IS NULL AND job_id IN (SELECT id FROM lexa_jobs WHERE owner_user_id=? AND document_id=?)', (uid, document_id))

    def apply_state(conn, uid, scope, state, expected):
        current = state_output(conn, uid, scope)
        if current['revision'] != expected:
            fail(409, 'state-conflict', 'Lexa changed in another tab or device. Export the local draft, reload and reconcile; nothing was overwritten.')
        values = checked(validate_state, state)
        at = now_ms()
        seen = set()
        for doc in values['texts']:
            client_id = doc['id']
            seen.add(client_id)
            doc.pop('_nabu', None)
            row = conn.execute('SELECT * FROM lexa_documents WHERE owner_user_id=? AND scope=? AND client_id=?', (uid, scope, client_id)).fetchone()
            if row and row['deleted_at'] is not None:
                fail(409, 'deleted-document', 'An older draft cannot restore a removed text. Import an explicit new copy instead.')
            old_payload = json.loads(row['payload']) if row else None
            raw_changed = old_payload is not None and (old_payload.get('text', '') != doc.get('text', '')
                          or old_payload.get('language') != doc.get('language')
                          or old_payload.get('variety') != doc.get('variety')
                          or declared_source_url(old_payload) != declared_source_url(doc)
                          or source_context(old_payload) != source_context(doc))
            correction = None
            invalidated = None
            old_position = incoming_position = None
            if raw_changed:
                invalidated = {key: deepcopy(doc[key]) for key in SOURCE_FIELDS if key in doc}
                for key in SOURCE_FIELDS:
                    if key in doc:
                        doc[key] = {}
                old_positions = current['state'].get('positions')
                incoming_positions = values.get('positions')
                if isinstance(old_positions, dict):
                    old_position = deepcopy(old_positions.get(client_id))
                if isinstance(incoming_positions, dict):
                    incoming_position = incoming_positions.pop(client_id, None)
                correction = {'status': 'changed', 'previousSourceRef': json.loads(row['source_ref']) if row['source_ref'] else None,
                              'historicalDataPreserved': True, 'activeSourceBoundDataReset': True,
                              'activePositionReset': True,
                              'mappingStatus': 'unresolved-until-exact-occurrences-are-resolved'}
            ref, text_hash = put_source(conn, uid, scope, doc, row)
            payload = canonical(doc)
            if not row:
                bound(conn, 'documents', uid)
                identifier = str(uuid.uuid4())
                conn.execute('INSERT INTO lexa_documents VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',
                             (identifier, uid, scope, client_id, 1, canonical(ref) if ref else None,
                              text_hash, payload, at, at))
            elif payload != row['payload'] or (canonical(ref) if ref else None) != row['source_ref']:
                bound(conn, 'document_history', uid)
                conn.execute('INSERT INTO lexa_document_history VALUES(?,?,?,?,?,?,?,?,?)',
                             (str(uuid.uuid4()), uid, scope, row['id'], row['revision'], row['source_ref'],
                              canonical({'document': old_payload, 'invalidatedIncomingSourceData': invalidated,
                                         **({'previousPosition': old_position,
                                             'invalidatedIncomingPosition': incoming_position} if raw_changed else {})}), at,
                              'source-corrected' if raw_changed else 'organization-or-annotation-edited'))
                conn.execute('UPDATE lexa_documents SET revision=revision+1,source_ref=?,source_hash=?,payload=?,updated_at=? WHERE id=?',
                             (canonical(ref) if ref else None, text_hash, payload, at, row['id']))
            fresh = conn.execute('SELECT * FROM lexa_documents WHERE owner_user_id=? AND scope=? AND client_id=?', (uid, scope, client_id)).fetchone()
            doc['_nabu'] = metadata(fresh, correction)
        for row in conn.execute('SELECT * FROM lexa_documents WHERE owner_user_id=? AND scope=? AND deleted_at IS NULL', (uid, scope)).fetchall():
            if row['client_id'] not in seen:
                conn.execute('UPDATE lexa_documents SET deleted_at=?,updated_at=?,revision=revision+1 WHERE id=?', (at, at, row['id']))
                cancel_document_jobs(conn, uid, row['id'], 'source-removed')
        # Server-owned references and correction metadata consume the same
        # bounded snapshot budget as user content. Never commit a state that
        # the browser or the next synchronization cannot read back. A rejection
        # rolls back source creation, history, tombstones and import receipts.
        checked(validate_state, values)
        revision = expected + 1
        conn.execute('INSERT INTO lexa_states VALUES(?,?,?,?,?) ON CONFLICT(owner_user_id,scope) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,updated_at=excluded.updated_at',
                     (uid, scope, revision, canonical(values), at))
        return {'schemaVersion': 1, 'revision': revision, 'state': values, 'learningEvidenceCreated': False}

    def preferences_hash(state, version=2):
        # Interface language and the legacy browser-engine setting do not
        # change the explicitly requested help language or configured provider.
        # Preserve old queued records' exact hash contract during an upgrade.
        keys = ('explanationLanguage',) if version == 2 else ('sys', 'engine', 'explanationLanguage')
        return digest({key: state.get(key) for key in keys})

    def preferences_match(payload, state):
        return preferences_hash(state, payload.get('preferencesVersion', 1)) == payload['preferencesHash']

    def job_output(conn, row):
        payload = json.loads(row['payload'])
        doc = conn.execute('SELECT * FROM lexa_documents WHERE owner_user_id=? AND id=?', (row['owner_user_id'], row['document_id'])).fetchone()
        applicable = bool(doc and doc['deleted_at'] is None and doc['source_ref'] == row['source_ref'] and doc['source_hash'] == row['source_hash'])
        try:
            result = json.loads(row['result']) if row['result'] else None
            verified = digest(result) == row['result_hash'] if result is not None else None
        except (ValueError, TypeError):
            result, verified = None, False
        error = json.loads(row['error']) if row['error'] else None
        if verified is False:
            # Corrupt historical bytes are never returned as usable support.
            result = None
            applicable = False
            error = {'code': 'result-integrity', 'detail': 'The saved result failed its integrity check. It was withheld; inspect recovery records.',
                     'externalExecutionUncertain': False}
        return {'schemaVersion': 1, 'id': row['id'], 'documentId': row['document_id'],
                'documentRevision': row['document_revision'], 'status': row['status'], 'revision': row['revision'],
                'sourceRef': json.loads(row['source_ref']), 'sourceHash': row['source_hash'],
                'createdAt': row['created_at'], 'updatedAt': row['updated_at'],
                'task': payload['task'], 'outputLanguage': payload['outputLanguage'], 'contextScope': payload.get('contextScope'),
                'items': [{k: item[k] for k in ('id', 'start', 'end')} for item in payload['items']],
                'result': result, 'provenance': result.get('provenance') if isinstance(result, dict) else None,
                'resultHash': row['result_hash'], 'historicalResultVerified': verified,
                'applicableToCurrentSource': applicable,
                'error': error,
                'reviewStatus': 'unreviewed', 'learningEvidenceCreated': False,
                'externalExecution': 'not-dispatched' if row['dispatched_at'] is None else 'may-have-incurred-cost',
                'displayObserved': False}

    def configured_provider():
        provider = getattr(app.state, 'lexa_provider', lexa_provider)
        return provider, provider.provider_capabilities()

    @app.get(prefix + '/capabilities')
    def capabilities(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, tenantId or '')
            maintain_lexa_jobs(conn)
            conn.commit()
        _, provider = configured_provider()
        return {'schemaVersion': 1, 'languages': language_registry(), 'provider': provider,
                'productMode': None, 'annotationsReviewed': False, 'humanValidation': False,
                'automaticGeneration': False, 'streaming': False,
                'limits': {'stateBytes': 4*1024*1024, 'texts': 100, 'sourceUtf16Units': 20000,
                           'storageBytesPerAccount': MAX_STORAGE_BYTES, 'activeJobsPerAccount': MAX_ACTIVE_ACCOUNT,
                           'activeJobsGlobal': MAX_ACTIVE_GLOBAL, 'dailyJobsPerAccount': MAX_DAILY_ACCOUNT_JOBS,
                           'dailyReservationUnitsPerAccount': MAX_DAILY_ACCOUNT_UNITS,
                           'dailyReservationUnitsGlobal': MAX_DAILY_GLOBAL_UNITS,
                           'importPreviewsPerAccountHour': MAX_IMPORT_PREVIEWS_HOUR,
                           'newJobAdmissionsPerAccountHour': MAX_NEW_JOB_ADMISSIONS_HOUR,
                           'queueLeaseMs': QUEUE_LEASE_MS,
                           'reservationUnitsMeaning': 'Conservative UTF-8 source bytes plus output-token ceiling; not measured billing. Minimal non-content admission records survive content clearing for 24 hours.'}}

    @app.get(prefix + '/state')
    def get_state(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, tenantId or '')
            return state_output(conn, session['user_id'], tenantId or '')

    @app.post(prefix + '/state')
    def save_state(body: SaveState, request: Request, session=Depends(authenticated)):
        checked(validate_state, body.state)
        uid, scope = session['user_id'], body.tenantId or ''
        fingerprint = digest({'operation': 'state', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            result = apply_state(conn, uid, scope, body.state, body.expectedRevision)
            remember(conn, uid, scope, body.requestId, fingerprint, result)
            storage_bound(conn, uid)
            conn.commit()
            return result

    @app.post(prefix + '/import/preview')
    def import_preview(body: Preview, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, body.tenantId or '')
        rate('lexa-import-preview', session['user_id'], MAX_IMPORT_PREVIEWS_HOUR, 3600)
        return checked(preview_import, body.snapshot)

    @app.post(prefix + '/import')
    def import_state(body: ImportState, request: Request, session=Depends(authenticated)):
        preview = checked(preview_import, body.snapshot)
        uid, scope = session['user_id'], body.tenantId or ''
        fingerprint = digest({'operation': 'import', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            previous = conn.execute('SELECT * FROM lexa_imports WHERE owner_user_id=? AND scope=? AND source_digest=?',
                                    (uid, scope, preview['digest'])).fetchone()
            if previous:
                result = {**state_output(conn, uid, scope), 'importReceipt': json.loads(previous['result']), 'alreadyImported': True}
            else:
                current = state_output(conn, uid, scope)
                if current['revision'] != body.expectedRevision:
                    fail(409, 'state-conflict', 'Lexa changed since this import preview. Reconcile before importing.')
                migration = checked(prepare_migration, body.snapshot, current['state'], preview['digest'])
                result = apply_state(conn, uid, scope, migration['state'], body.expectedRevision)
                identifier = str(uuid.uuid4())
                receipt = {'id': identifier, 'digest': preview['digest'], 'mapping': migration['mapping'],
                           'importedAt': now_ms(), 'stateRevision': result['revision'],
                           'legacySnapshotPreserved': True, 'annotationProvenance': 'legacy-unknown-unreviewed',
                           'marksProvenance': 'legacy-user-self-report', 'assessmentEvidenceCreated': False}
                bound(conn, 'imports', uid)
                conn.execute('INSERT INTO lexa_imports VALUES(?,?,?,?,?,?,?)',
                             (identifier, uid, scope, preview['digest'], now_ms(), canonical(migration['archive']), canonical(receipt)))
                result.update(importReceipt=receipt, alreadyImported=False)
            remember(conn, uid, scope, body.requestId, fingerprint, result)
            storage_bound(conn, uid)
            conn.commit()
            return result

    @app.post(prefix + '/compose')
    def compose_pieces(body: ComposePieces, request: Request, session=Depends(authenticated)):
        from lexama.composition import compose
        with connection() as conn:
            authority(conn, session, request, body.tenantId or '')
        # Exploration only. This read-only calculation creates no event or score.
        return checked(compose, body.puzzleId, body.pieceIds, body.catalogVersion)

    @app.get(prefix + '/documents/{document_id}/structure')
    def structure(document_id: str, request: Request,
                  start: int = Query(ge=0, le=20000), end: int = Query(gt=0, le=20000),
                  revision: int = Query(ge=1), sourceHash: str = Query(pattern=r'^[a-f0-9]{64}$'),
                  profile: Literal['msa', 'levantine'] | None = None,
                  choice: int | None = Query(default=None, ge=0, le=31),
                  session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'documents', session['user_id'], document_id)
            authority(conn, session, request, row['scope'])
            if revision != row['revision'] or sourceHash != row['source_hash']:
                fail(409, 'source-changed', 'The source changed. Select the current expression again.')
            projection = checked(project_structure, json.loads(row['payload']), start, end, profile, choice)
            return {**projection, 'binding': metadata(row)}

    @app.get(prefix + '/contextual-grammar/capabilities')
    def contextual_capabilities(request: Request, session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, '')
        return {'schemaVersion': 1, 'languages': capability_matrix(),
                'reviewStatus': 'draft-unreviewed',
                'evaluation': 'instrumentation-only; no human learning outcomes'}

    @app.get(prefix + '/documents/{document_id}/contextual-grammar')
    def contextual_grammar(document_id: str, request: Request,
                           start: int = Query(ge=0, le=20000),
                           end: int = Query(gt=0, le=20000),
                           revision: int = Query(ge=1),
                           sourceHash: str = Query(pattern=r'^[a-f0-9]{64}    def history(document_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'documents', session['user_id'], document_id, deleted=True)
            authority(conn, session, request, row['scope'])
            entries = [dict(r) for r in conn.execute('SELECT id,revision,source_ref,payload,created_at,reason FROM lexa_document_history WHERE owner_user_id=? AND document_id=? ORDER BY revision', (session['user_id'], document_id))]
            return {'schemaVersion': 1, 'documentId': document_id, 'current': dict(row), 'history': entries,
                    'annotationReviewStatus': 'unreviewed', 'manualMarksAreAssessment': False}

    @app.get(prefix + '/export')
    def export(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            authority(conn, session, request, tenantId or '')
            return {**state_output(conn, session['user_id'], tenantId or ''),
                    'archive': export_lexa(conn, session['user_id'], tenantId or '')}

    @app.delete(prefix + '/history')
    def erase(body: Erase, request: Request, session=Depends(authenticated)):
        uid, scope = session['user_id'], body.tenantId or ''
        fingerprint = digest({'operation': 'erase', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if state_output(conn, uid, scope)['revision'] != body.expectedRevision:
                fail(409, 'state-conflict', 'Lexa changed before this clear request. Reload before clearing.')
            result = clear_lexa(conn, uid, scope)
            remember(conn, uid, scope, body.requestId, fingerprint, result, terminal=True)
            conn.commit()
            return result

    @app.post(prefix + '/jobs')
    def create_job(body: Generate, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'generation', 'body': body.model_dump(exclude={'contextScope'} if body.contextScope is None else set())})
        # A replay bypasses new-admission throttling, but still requires current
        # authority. The write transaction repeats both checks after this read.
        # Existing rate() owns its transaction and must never run within ours.
        with connection() as conn:
            doc = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, doc['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
        rate('lexa-job-admission', uid, MAX_NEW_JOB_ADMISSIONS_HOUR, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            doc = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, doc['scope'])
            maintain_lexa_jobs(conn)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if doc['revision'] != body.expectedRevision:
                fail(409, 'document-conflict', 'This text changed. Save/reload its current revision before requesting help.')
            if not doc['source_ref']:
                fail(422, 'unresolved-source', 'Supply nonempty text and an explicit supported source language first.')
            if language_code(body.outputLanguage) != body.outputLanguage:
                fail(422, 'invalid-language', 'Choose a registered explanation language code.')
            if len({i.id for i in body.items}) != len(body.items):
                fail(422, 'duplicate-item', 'Every requested selection needs a distinct item identity.')
            limit = 15 if body.task == 'term-cards' else 25 if body.task == 'line-translations' else 1
            if len(body.items) > limit or (body.task == 'question') != (body.question is not None):
                fail(422, 'task-contract', 'The requested task has an invalid item count or question field.')
            source = json.loads(doc['payload'])['text']
            items = [{**i.model_dump(), 'text': checked(utf16_slice, source, i.start, i.end)} for i in body.items]
            if any(not i['text'].strip() for i in items):
                fail(422, 'empty-selection', 'Select nonempty text.')
            provider, capability = configured_provider()
            if not lexa_provider.scoped_dispatch_available(capability):
                fail(503, 'provider-unavailable', capability.get('operatingPolicy', {}).get('nextAction') or 'Generation is unavailable. Reading and manual organization remain available.')
            owner_key = admission_owner(uid)
            if conn.execute('SELECT COUNT(*) FROM lexa_admission WHERE owner_key=? AND lease_until>?', (owner_key, at)).fetchone()[0] >= MAX_ACTIVE_ACCOUNT or conn.execute('SELECT COUNT(*) FROM lexa_admission WHERE lease_until>?', (at,)).fetchone()[0] >= MAX_ACTIVE_GLOBAL:
                fail(429, 'concurrency-limit', 'Generation capacity is occupied. Inspect or cancel an existing job before retrying.')
            # Conservative admission units bound source upload/output; not a dollar estimate.
            units = len(source.encode('utf-8')) + 4096
            since = at - 86400000
            account = conn.execute('SELECT COUNT(*) AS n,COALESCE(SUM(reserved_units),0) AS units FROM lexa_admission WHERE owner_key=? AND created_at>=? AND reserved_units>0', (owner_key, since)).fetchone()
            global_units = conn.execute('SELECT COALESCE(SUM(reserved_units),0) FROM lexa_admission WHERE created_at>=?', (since,)).fetchone()[0]
            if account['n'] >= MAX_DAILY_ACCOUNT_JOBS or account['units'] + units > MAX_DAILY_ACCOUNT_UNITS or global_units + units > MAX_DAILY_GLOBAL_UNITS:
                fail(429, 'quota-exhausted', 'The bounded daily generation allowance is exhausted. Cancellation and reading still work.')
            bound(conn, 'jobs', uid)
            identifier = str(uuid.uuid4())
            payload = {'task': body.task, 'items': items, 'sourceText': source,
                       'sourceVariety': declared_variety(json.loads(doc['payload'])),
                       'outputLanguage': body.outputLanguage, 'question': body.question, 'contextScope': body.contextScope,
                       'providerCapability': capability, 'preferencesVersion': 2,
                       'preferencesHash': preferences_hash(state_output(conn, uid, doc['scope'])['state'])}
            conn.execute('INSERT INTO lexa_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                         (identifier, uid, doc['scope'], doc['id'], doc['revision'], doc['source_ref'], doc['source_hash'],
                          'queued', 1, at, at, None, units, canonical(payload), None, None, None))
            conn.execute('INSERT INTO lexa_admission VALUES(?,?,?,?,?,?,?)',
                         (identifier, owner_key, doc['scope'], at, None, units, at + QUEUE_LEASE_MS))
            remember(conn, uid, doc['scope'], body.requestId, fingerprint, {'jobId': identifier})
            storage_bound(conn, uid)
            conn.commit()
            return {'job': job_output(conn, row_for(conn, 'jobs', uid, identifier))}

    @app.get(prefix + '/jobs/{job_id}')
    def get_job(job_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', session['user_id'], job_id)
            authority(conn, session, request, row['scope'])
            maintain_lexa_jobs(conn)
            row = row_for(conn, 'jobs', session['user_id'], job_id)
            conn.commit()
            return {'job': job_output(conn, row)}

    @app.post(prefix + '/jobs/{job_id}/cancel')
    def cancel_job(job_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        fingerprint = digest({'operation': 'cancel', 'jobId': job_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', uid, job_id)
            authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] not in ACTIVE:
                # No fresh command allocation is needed for an already-terminal
                # no-op; this cannot bypass history/storage admission limits.
                return {'job': job_output(conn, row), 'alreadyTerminal': True}
            else:
                if row['revision'] != body.expectedRevision:
                    fail(409, 'job-conflict', 'Generation changed. Inspect its current revision before cancelling.')
                error = {'code': 'cancelled', 'detail': 'Cancelled locally; upstream execution or billing may still have occurred.',
                         'externalExecutionUncertain': row['dispatched_at'] is not None}
                conn.execute("UPDATE lexa_jobs SET status='cancelled',revision=revision+1,updated_at=?,error=? WHERE id=?", (now_ms(), canonical(error), job_id))
                if row['dispatched_at'] is None:
                    conn.execute('UPDATE lexa_admission SET reserved_units=0,lease_until=0 WHERE job_id=?', (job_id,))
                result = {'job': job_output(conn, row_for(conn, 'jobs', uid, job_id))}
            remember(conn, uid, row['scope'], body.requestId, fingerprint, {'jobId': job_id}, terminal=True)
            conn.commit()
            return result

    @app.post(prefix + '/jobs/{job_id}/run')
    def run_job(job_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        fingerprint = digest({'operation': 'run', 'jobId': job_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', uid, job_id)
            authority(conn, session, request, row['scope'])
            maintain_lexa_jobs(conn)
            row = row_for(conn, 'jobs', uid, job_id)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] != 'queued' or row['revision'] != body.expectedRevision:
                fail(409, 'job-conflict', 'Only this queued revision can be dispatched. Inspect the existing job instead of repeating generation.')
            doc = row_for(conn, 'documents', uid, row['document_id'])
            payload = json.loads(row['payload'])
            if doc['source_ref'] != row['source_ref'] or doc['source_hash'] != row['source_hash']:
                fail(409, 'source-changed', 'The source changed before dispatch. Cancel and request help for its current revision.')
            if not preferences_match(payload, state_output(conn, uid, row['scope'])['state']):
                fail(409, 'preferences-changed', 'Explanation preferences changed. Cancel and request current help.')
            provider, capability = configured_provider()
            generation_config = lexa_provider.ProviderConfig.from_env() if provider is lexa_provider else None
            if generation_config is not None:
                capability = provider.provider_capabilities(generation_config)
            if not lexa_provider.scoped_dispatch_available(capability) or not lexa_provider.same_provider_configuration(capability, payload['providerCapability']):
                fail(409, 'provider-changed', 'Generation configuration changed. Cancel and request current help.')
            at = now_ms()
            conn.execute("UPDATE lexa_jobs SET status='running',revision=revision+1,updated_at=?,dispatched_at=? WHERE id=?", (at, at, job_id))
            lease_ms = int(capability.get('limits', {}).get('timeoutSeconds', 60) * 1000) + 15000
            conn.execute('UPDATE lexa_admission SET dispatched_at=?,lease_until=? WHERE job_id=?', (at, at + lease_ms, job_id))
            remember(conn, uid, row['scope'], body.requestId, fingerprint, {'jobId': job_id})
            storage_bound(conn, uid)
            conn.commit()
        result, error = None, None
        try:
            result = provider.generate(task=payload['task'], source_ref=json.loads(row['source_ref']),
                       source_text=payload['sourceText'], source_digest=row['source_hash'], items=payload['items'],
                       source_variety=payload.get('sourceVariety'),
                       **({'context_scope': payload['contextScope']} if payload.get('contextScope') else {}),
                       output_language=payload['outputLanguage'], question=payload['question'],
                       **({'config': generation_config} if generation_config is not None else {}))
        except lexa_provider.ProviderError as exc:
            error = {'code': exc.code, 'detail': str(exc), 'externalExecutionUncertain': exc.uncertain}
        except Exception:
            # Never echo transport errors, credentials or private prompt contents.
            error = {'code': 'uncertain-completion', 'detail': 'Generation did not complete with a verified response. Inspect this job before requesting new work.',
                     'externalExecutionUncertain': True}
        known_finished = error is None or not error['externalExecutionUncertain']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            latest = conn.execute('SELECT * FROM lexa_jobs WHERE owner_user_id=? AND id=?', (uid, job_id)).fetchone()
            try:
                # Recheck before saving or returning any result. Trusted service
                # bookkeeping below never stores private response contents.
                authority(conn, session, request, row['scope'])
            except HTTPException:
                if known_finished:
                    conn.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (job_id,))
                conn.execute("UPDATE lexa_jobs SET status='uncertain',revision=revision+1,updated_at=?,error=? WHERE owner_user_id=? AND id=? AND status='running'",
                             (now_ms(), canonical({'code': 'revoked-authority', 'detail': 'Account authority changed while generation ran. No response was retained.', 'externalExecutionUncertain': True}), uid, job_id))
                conn.commit()
                raise
            if known_finished:
                # Atomic with terminal transition: maintenance must not confuse
                # a returned response awaiting commit with an expired lease.
                conn.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (job_id,))
            if latest is None:
                conn.commit()
                fail(404, 'unavailable-record', 'This generation job was cleared; its response was not retained.')
            if latest['status'] != 'running':
                conn.commit()
                return {'job': job_output(conn, latest)}
            document = row_for(conn, 'documents', uid, latest['document_id'], deleted=True)
            if document['deleted_at'] is not None:
                error = {'code': 'source-removed', 'detail': 'Removed source; the response was not retained.', 'externalExecutionUncertain': True}
                status, result = 'cancelled', None
            elif not preferences_match(payload, state_output(conn, uid, latest['scope'])['state']):
                error = {'code': 'preferences-changed', 'detail': 'Preferences changed during generation. The response was not applied.', 'externalExecutionUncertain': True}
                status, result = 'cancelled', None
            elif not lexa_provider.same_provider_configuration(configured_provider()[1], payload['providerCapability']):
                error = {'code': 'provider-changed', 'detail': 'Provider configuration changed during generation. The response was not applied.', 'externalExecutionUncertain': False}
                status, result = 'cancelled', None
            else:
                status = ('uncertain' if error['externalExecutionUncertain'] else 'failed') if error else 'completed'
            # A correction does not rewrite the original source. Completed
            # results remain historical and report applicableToCurrentSource=false.
            conn.execute('UPDATE lexa_jobs SET status=?,revision=revision+1,updated_at=?,result=?,result_hash=?,error=? WHERE id=?',
                         (status, now_ms(), canonical(result) if result is not None else None,
                          digest(result) if result is not None else None, canonical(error) if error else None, job_id))
            try:
                storage_bound(conn, uid)
            except HTTPException as exc:
                if not isinstance(exc.detail, dict) or exc.detail.get('code') != 'storage-capacity':
                    raise
                # A concurrent write cannot strand a paid call as running.
                conn.execute("UPDATE lexa_jobs SET status='failed',result=NULL,result_hash=NULL,error=? WHERE id=?",
                             (canonical({'code': 'result-storage-capacity', 'detail': 'Generation finished but its result could not be retained within the private-history limit. No retry was dispatched.', 'externalExecutionUncertain': False}), job_id))
            conn.commit()
            return {'job': job_output(conn, row_for(conn, 'jobs', uid, job_id))}

    @app.post(prefix + '/exposures')
    def exposure(body: Exposure, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'exposure', 'body': body.model_dump(exclude_none=True)})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['revision'] != body.expectedRevision or not row['source_ref']:
                fail(409, 'document-conflict', 'The exact source revision is required to record displayed help.')
            ref = json.loads(row['source_ref'])
            if ((body.sourceHash is not None and body.sourceHash != row['source_hash']) or
                (body.sourceContentId is not None and body.sourceContentId != ref['contentId']) or
                (body.sourceVersion is not None and body.sourceVersion != ref['version'])):
                fail(409, 'document-conflict', 'The original source binding must match the displayed help.')
            checked(utf16_slice, json.loads(row['payload'])['text'], body.start, body.end)
            if conn.execute('SELECT COUNT(*) FROM circuit_exposures WHERE owner_user_id=?', (uid,)).fetchone()[0] >= 20000:
                fail(409, 'exposure-capacity', 'Source exposure history is full. Export before clearing; do not treat uncertain help as unaided.')
            ref = json.loads(row['source_ref'])
            identifier = str(uuid.uuid4())
            value = {'id': identifier, 'sourceRef': ref, 'kind': 'lookup-opened',
                     'at': at, 'receivedAt': at, 'observedAt': None,
                     'span': {'start': body.start, 'end': body.end}, 'origin': 'lexa',
                     'observationBasis': 'client-requested-help-display',
                     'timeBasis': 'server-received-conservative-exposure-bound',
                     'attentionClaim': None, 'knowledgeClaim': None,
                     **body.model_dump(include={'view', 'part', 'artifactId'}, exclude_none=True)}
            conn.execute('INSERT INTO circuit_exposures VALUES(?,?,?,?,?,?,?)',
                         (identifier, uid, row['scope'], ref['contentId'], None, canonical(value), at))
            result = {'exposureId': identifier, 'sourceRef': ref, 'receivedAt': at,
                      'learningEvidenceCreated': False, 'knowledgeClaim': None}
            remember(conn, uid, row['scope'], body.requestId, fingerprint, result)
            storage_bound(conn, uid)
            conn.commit()
            return result
),
                           modality: Literal['reading', 'listening'] = 'reading',
                           variant: Literal['gloss-only', 'gloss-highlight', 'gloss-highlight-rule'] = 'gloss-highlight',
                           session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'documents', session['user_id'], document_id)
            authority(conn, session, request, row['scope'])
            if revision != row['revision'] or sourceHash != row['source_hash']:
                fail(409, 'source-changed', 'The source changed. Select the current expression again.')
            projected = checked(project_occurrence, json.loads(row['payload']), start, end,
                                modality=modality, variant=variant)
            return {**projected, 'binding': metadata(row)}

    @app.get(prefix + '/documents/{document_id}/history')
    def history(document_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'documents', session['user_id'], document_id, deleted=True)
            authority(conn, session, request, row['scope'])
            entries = [dict(r) for r in conn.execute('SELECT id,revision,source_ref,payload,created_at,reason FROM lexa_document_history WHERE owner_user_id=? AND document_id=? ORDER BY revision', (session['user_id'], document_id))]
            return {'schemaVersion': 1, 'documentId': document_id, 'current': dict(row), 'history': entries,
                    'annotationReviewStatus': 'unreviewed', 'manualMarksAreAssessment': False}

    @app.get(prefix + '/export')
    def export(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            authority(conn, session, request, tenantId or '')
            return {**state_output(conn, session['user_id'], tenantId or ''),
                    'archive': export_lexa(conn, session['user_id'], tenantId or '')}

    @app.delete(prefix + '/history')
    def erase(body: Erase, request: Request, session=Depends(authenticated)):
        uid, scope = session['user_id'], body.tenantId or ''
        fingerprint = digest({'operation': 'erase', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if state_output(conn, uid, scope)['revision'] != body.expectedRevision:
                fail(409, 'state-conflict', 'Lexa changed before this clear request. Reload before clearing.')
            result = clear_lexa(conn, uid, scope)
            remember(conn, uid, scope, body.requestId, fingerprint, result, terminal=True)
            conn.commit()
            return result

    @app.post(prefix + '/jobs')
    def create_job(body: Generate, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'generation', 'body': body.model_dump(exclude={'contextScope'} if body.contextScope is None else set())})
        # A replay bypasses new-admission throttling, but still requires current
        # authority. The write transaction repeats both checks after this read.
        # Existing rate() owns its transaction and must never run within ours.
        with connection() as conn:
            doc = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, doc['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
        rate('lexa-job-admission', uid, MAX_NEW_JOB_ADMISSIONS_HOUR, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            doc = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, doc['scope'])
            maintain_lexa_jobs(conn)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if doc['revision'] != body.expectedRevision:
                fail(409, 'document-conflict', 'This text changed. Save/reload its current revision before requesting help.')
            if not doc['source_ref']:
                fail(422, 'unresolved-source', 'Supply nonempty text and an explicit supported source language first.')
            if language_code(body.outputLanguage) != body.outputLanguage:
                fail(422, 'invalid-language', 'Choose a registered explanation language code.')
            if len({i.id for i in body.items}) != len(body.items):
                fail(422, 'duplicate-item', 'Every requested selection needs a distinct item identity.')
            limit = 15 if body.task == 'term-cards' else 25 if body.task == 'line-translations' else 1
            if len(body.items) > limit or (body.task == 'question') != (body.question is not None):
                fail(422, 'task-contract', 'The requested task has an invalid item count or question field.')
            source = json.loads(doc['payload'])['text']
            items = [{**i.model_dump(), 'text': checked(utf16_slice, source, i.start, i.end)} for i in body.items]
            if any(not i['text'].strip() for i in items):
                fail(422, 'empty-selection', 'Select nonempty text.')
            provider, capability = configured_provider()
            if not lexa_provider.scoped_dispatch_available(capability):
                fail(503, 'provider-unavailable', capability.get('operatingPolicy', {}).get('nextAction') or 'Generation is unavailable. Reading and manual organization remain available.')
            owner_key = admission_owner(uid)
            if conn.execute('SELECT COUNT(*) FROM lexa_admission WHERE owner_key=? AND lease_until>?', (owner_key, at)).fetchone()[0] >= MAX_ACTIVE_ACCOUNT or conn.execute('SELECT COUNT(*) FROM lexa_admission WHERE lease_until>?', (at,)).fetchone()[0] >= MAX_ACTIVE_GLOBAL:
                fail(429, 'concurrency-limit', 'Generation capacity is occupied. Inspect or cancel an existing job before retrying.')
            # Conservative admission units bound source upload/output; not a dollar estimate.
            units = len(source.encode('utf-8')) + 4096
            since = at - 86400000
            account = conn.execute('SELECT COUNT(*) AS n,COALESCE(SUM(reserved_units),0) AS units FROM lexa_admission WHERE owner_key=? AND created_at>=? AND reserved_units>0', (owner_key, since)).fetchone()
            global_units = conn.execute('SELECT COALESCE(SUM(reserved_units),0) FROM lexa_admission WHERE created_at>=?', (since,)).fetchone()[0]
            if account['n'] >= MAX_DAILY_ACCOUNT_JOBS or account['units'] + units > MAX_DAILY_ACCOUNT_UNITS or global_units + units > MAX_DAILY_GLOBAL_UNITS:
                fail(429, 'quota-exhausted', 'The bounded daily generation allowance is exhausted. Cancellation and reading still work.')
            bound(conn, 'jobs', uid)
            identifier = str(uuid.uuid4())
            payload = {'task': body.task, 'items': items, 'sourceText': source,
                       'sourceVariety': declared_variety(json.loads(doc['payload'])),
                       'outputLanguage': body.outputLanguage, 'question': body.question, 'contextScope': body.contextScope,
                       'providerCapability': capability, 'preferencesVersion': 2,
                       'preferencesHash': preferences_hash(state_output(conn, uid, doc['scope'])['state'])}
            conn.execute('INSERT INTO lexa_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                         (identifier, uid, doc['scope'], doc['id'], doc['revision'], doc['source_ref'], doc['source_hash'],
                          'queued', 1, at, at, None, units, canonical(payload), None, None, None))
            conn.execute('INSERT INTO lexa_admission VALUES(?,?,?,?,?,?,?)',
                         (identifier, owner_key, doc['scope'], at, None, units, at + QUEUE_LEASE_MS))
            remember(conn, uid, doc['scope'], body.requestId, fingerprint, {'jobId': identifier})
            storage_bound(conn, uid)
            conn.commit()
            return {'job': job_output(conn, row_for(conn, 'jobs', uid, identifier))}

    @app.get(prefix + '/jobs/{job_id}')
    def get_job(job_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', session['user_id'], job_id)
            authority(conn, session, request, row['scope'])
            maintain_lexa_jobs(conn)
            row = row_for(conn, 'jobs', session['user_id'], job_id)
            conn.commit()
            return {'job': job_output(conn, row)}

    @app.post(prefix + '/jobs/{job_id}/cancel')
    def cancel_job(job_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        fingerprint = digest({'operation': 'cancel', 'jobId': job_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', uid, job_id)
            authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] not in ACTIVE:
                # No fresh command allocation is needed for an already-terminal
                # no-op; this cannot bypass history/storage admission limits.
                return {'job': job_output(conn, row), 'alreadyTerminal': True}
            else:
                if row['revision'] != body.expectedRevision:
                    fail(409, 'job-conflict', 'Generation changed. Inspect its current revision before cancelling.')
                error = {'code': 'cancelled', 'detail': 'Cancelled locally; upstream execution or billing may still have occurred.',
                         'externalExecutionUncertain': row['dispatched_at'] is not None}
                conn.execute("UPDATE lexa_jobs SET status='cancelled',revision=revision+1,updated_at=?,error=? WHERE id=?", (now_ms(), canonical(error), job_id))
                if row['dispatched_at'] is None:
                    conn.execute('UPDATE lexa_admission SET reserved_units=0,lease_until=0 WHERE job_id=?', (job_id,))
                result = {'job': job_output(conn, row_for(conn, 'jobs', uid, job_id))}
            remember(conn, uid, row['scope'], body.requestId, fingerprint, {'jobId': job_id}, terminal=True)
            conn.commit()
            return result

    @app.post(prefix + '/jobs/{job_id}/run')
    def run_job(job_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        uid = session['user_id']
        fingerprint = digest({'operation': 'run', 'jobId': job_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'jobs', uid, job_id)
            authority(conn, session, request, row['scope'])
            maintain_lexa_jobs(conn)
            row = row_for(conn, 'jobs', uid, job_id)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] != 'queued' or row['revision'] != body.expectedRevision:
                fail(409, 'job-conflict', 'Only this queued revision can be dispatched. Inspect the existing job instead of repeating generation.')
            doc = row_for(conn, 'documents', uid, row['document_id'])
            payload = json.loads(row['payload'])
            if doc['source_ref'] != row['source_ref'] or doc['source_hash'] != row['source_hash']:
                fail(409, 'source-changed', 'The source changed before dispatch. Cancel and request help for its current revision.')
            if not preferences_match(payload, state_output(conn, uid, row['scope'])['state']):
                fail(409, 'preferences-changed', 'Explanation preferences changed. Cancel and request current help.')
            provider, capability = configured_provider()
            generation_config = lexa_provider.ProviderConfig.from_env() if provider is lexa_provider else None
            if generation_config is not None:
                capability = provider.provider_capabilities(generation_config)
            if not lexa_provider.scoped_dispatch_available(capability) or not lexa_provider.same_provider_configuration(capability, payload['providerCapability']):
                fail(409, 'provider-changed', 'Generation configuration changed. Cancel and request current help.')
            at = now_ms()
            conn.execute("UPDATE lexa_jobs SET status='running',revision=revision+1,updated_at=?,dispatched_at=? WHERE id=?", (at, at, job_id))
            lease_ms = int(capability.get('limits', {}).get('timeoutSeconds', 60) * 1000) + 15000
            conn.execute('UPDATE lexa_admission SET dispatched_at=?,lease_until=? WHERE job_id=?', (at, at + lease_ms, job_id))
            remember(conn, uid, row['scope'], body.requestId, fingerprint, {'jobId': job_id})
            storage_bound(conn, uid)
            conn.commit()
        result, error = None, None
        try:
            result = provider.generate(task=payload['task'], source_ref=json.loads(row['source_ref']),
                       source_text=payload['sourceText'], source_digest=row['source_hash'], items=payload['items'],
                       source_variety=payload.get('sourceVariety'),
                       **({'context_scope': payload['contextScope']} if payload.get('contextScope') else {}),
                       output_language=payload['outputLanguage'], question=payload['question'],
                       **({'config': generation_config} if generation_config is not None else {}))
        except lexa_provider.ProviderError as exc:
            error = {'code': exc.code, 'detail': str(exc), 'externalExecutionUncertain': exc.uncertain}
        except Exception:
            # Never echo transport errors, credentials or private prompt contents.
            error = {'code': 'uncertain-completion', 'detail': 'Generation did not complete with a verified response. Inspect this job before requesting new work.',
                     'externalExecutionUncertain': True}
        known_finished = error is None or not error['externalExecutionUncertain']
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            latest = conn.execute('SELECT * FROM lexa_jobs WHERE owner_user_id=? AND id=?', (uid, job_id)).fetchone()
            try:
                # Recheck before saving or returning any result. Trusted service
                # bookkeeping below never stores private response contents.
                authority(conn, session, request, row['scope'])
            except HTTPException:
                if known_finished:
                    conn.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (job_id,))
                conn.execute("UPDATE lexa_jobs SET status='uncertain',revision=revision+1,updated_at=?,error=? WHERE owner_user_id=? AND id=? AND status='running'",
                             (now_ms(), canonical({'code': 'revoked-authority', 'detail': 'Account authority changed while generation ran. No response was retained.', 'externalExecutionUncertain': True}), uid, job_id))
                conn.commit()
                raise
            if known_finished:
                # Atomic with terminal transition: maintenance must not confuse
                # a returned response awaiting commit with an expired lease.
                conn.execute('UPDATE lexa_admission SET lease_until=0 WHERE job_id=?', (job_id,))
            if latest is None:
                conn.commit()
                fail(404, 'unavailable-record', 'This generation job was cleared; its response was not retained.')
            if latest['status'] != 'running':
                conn.commit()
                return {'job': job_output(conn, latest)}
            document = row_for(conn, 'documents', uid, latest['document_id'], deleted=True)
            if document['deleted_at'] is not None:
                error = {'code': 'source-removed', 'detail': 'Removed source; the response was not retained.', 'externalExecutionUncertain': True}
                status, result = 'cancelled', None
            elif not preferences_match(payload, state_output(conn, uid, latest['scope'])['state']):
                error = {'code': 'preferences-changed', 'detail': 'Preferences changed during generation. The response was not applied.', 'externalExecutionUncertain': True}
                status, result = 'cancelled', None
            elif not lexa_provider.same_provider_configuration(configured_provider()[1], payload['providerCapability']):
                error = {'code': 'provider-changed', 'detail': 'Provider configuration changed during generation. The response was not applied.', 'externalExecutionUncertain': False}
                status, result = 'cancelled', None
            else:
                status = ('uncertain' if error['externalExecutionUncertain'] else 'failed') if error else 'completed'
            # A correction does not rewrite the original source. Completed
            # results remain historical and report applicableToCurrentSource=false.
            conn.execute('UPDATE lexa_jobs SET status=?,revision=revision+1,updated_at=?,result=?,result_hash=?,error=? WHERE id=?',
                         (status, now_ms(), canonical(result) if result is not None else None,
                          digest(result) if result is not None else None, canonical(error) if error else None, job_id))
            try:
                storage_bound(conn, uid)
            except HTTPException as exc:
                if not isinstance(exc.detail, dict) or exc.detail.get('code') != 'storage-capacity':
                    raise
                # A concurrent write cannot strand a paid call as running.
                conn.execute("UPDATE lexa_jobs SET status='failed',result=NULL,result_hash=NULL,error=? WHERE id=?",
                             (canonical({'code': 'result-storage-capacity', 'detail': 'Generation finished but its result could not be retained within the private-history limit. No retry was dispatched.', 'externalExecutionUncertain': False}), job_id))
            conn.commit()
            return {'job': job_output(conn, row_for(conn, 'jobs', uid, job_id))}

    @app.post(prefix + '/exposures')
    def exposure(body: Exposure, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'exposure', 'body': body.model_dump(exclude_none=True)})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'documents', uid, body.documentId)
            authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['revision'] != body.expectedRevision or not row['source_ref']:
                fail(409, 'document-conflict', 'The exact source revision is required to record displayed help.')
            ref = json.loads(row['source_ref'])
            if ((body.sourceHash is not None and body.sourceHash != row['source_hash']) or
                (body.sourceContentId is not None and body.sourceContentId != ref['contentId']) or
                (body.sourceVersion is not None and body.sourceVersion != ref['version'])):
                fail(409, 'document-conflict', 'The original source binding must match the displayed help.')
            checked(utf16_slice, json.loads(row['payload'])['text'], body.start, body.end)
            if conn.execute('SELECT COUNT(*) FROM circuit_exposures WHERE owner_user_id=?', (uid,)).fetchone()[0] >= 20000:
                fail(409, 'exposure-capacity', 'Source exposure history is full. Export before clearing; do not treat uncertain help as unaided.')
            ref = json.loads(row['source_ref'])
            identifier = str(uuid.uuid4())
            value = {'id': identifier, 'sourceRef': ref, 'kind': 'lookup-opened',
                     'at': at, 'receivedAt': at, 'observedAt': None,
                     'span': {'start': body.start, 'end': body.end}, 'origin': 'lexa',
                     'observationBasis': 'client-requested-help-display',
                     'timeBasis': 'server-received-conservative-exposure-bound',
                     'attentionClaim': None, 'knowledgeClaim': None,
                     **body.model_dump(include={'view', 'part', 'artifactId'}, exclude_none=True)}
            conn.execute('INSERT INTO circuit_exposures VALUES(?,?,?,?,?,?,?)',
                         (identifier, uid, row['scope'], ref['contentId'], None, canonical(value), at))
            result = {'exposureId': identifier, 'sourceRef': ref, 'receivedAt': at,
                      'learningEvidenceCreated': False, 'knowledgeClaim': None}
            remember(conn, uid, row['scope'], body.requestId, fingerprint, result)
            storage_bound(conn, uid)
            conn.commit()
            return result
