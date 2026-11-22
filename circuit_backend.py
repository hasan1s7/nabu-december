"""Owner-scoped UX Circuit orchestration over the existing evidence ledger.

The live policy is a transparent ladder. Conditional learner estimates use the
maintained JS core and remain provisional. Preparation and delivery are separate
commands; every delivery rechecks current permissions, evidence and burden.
Receipts pin exact input identities, timestamps and code, never future outcomes.
"""
from __future__ import annotations

from copy import deepcopy
from functools import lru_cache
import json
import re
import time
from typing import Literal
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from circuit_runtime import canonical, digest, run_worker, implementation_hash, capability
from content_progress import validate_event, _authorize_evidence, MAX_EVENTS
from moments import validate_moment_sequence
from support_cycles import validate_support_sequence, MODEL as SUPPORT_MODEL, POLICIES as SUPPORT_POLICIES
from media_services import safe_source_url
from circuit_media import analyze_source, build_private_source, validate_segments, media_url
from intents import (IntentContent, FIELDS as INTENT_FIELDS, LANGUAGES as INTENT_LANGUAGES, MAX_RECORDS_PER_SCOPE,
                     checked_text as checked_intent_text, encode as encode_intent,
                     output as intent_output)

SCHEMA = """
CREATE TABLE IF NOT EXISTS circuit_preferences (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL,
 updated_at INTEGER NOT NULL, PRIMARY KEY(owner_user_id,scope));
CREATE TABLE IF NOT EXISTS circuit_inputs (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, content_id TEXT NOT NULL, payload TEXT NOT NULL,
 source_hash TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY(owner_user_id,scope,content_id));
CREATE TABLE IF NOT EXISTS circuit_interventions (
 id TEXT PRIMARY KEY,
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, session_id TEXT NOT NULL, content_id TEXT NOT NULL,
 language TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('shadow','live')),
 status TEXT NOT NULL CHECK(status IN ('prepared','delivered','cancelled','expired','shadowed')),
 revision INTEGER NOT NULL, created_at INTEGER NOT NULL,
 execute_after INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 candidate_ids TEXT NOT NULL, implementation_hash TEXT NOT NULL,
 last_decision_id TEXT, context TEXT NOT NULL, delivered_at INTEGER,
 estimated_seconds INTEGER NOT NULL DEFAULT 0, requested INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS circuit_pending ON circuit_interventions(owner_user_id,scope,status);
CREATE INDEX IF NOT EXISTS circuit_burden ON circuit_interventions(owner_user_id,scope,session_id,delivered_at);
CREATE TABLE IF NOT EXISTS circuit_decisions (
 id TEXT PRIMARY KEY,
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, intervention_id TEXT,
 stage TEXT NOT NULL, decided_at INTEGER NOT NULL,
 inputs TEXT NOT NULL, result TEXT NOT NULL, result_hash TEXT NOT NULL,
 implementation_hash TEXT NOT NULL, policy_version TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS circuit_decision_owner ON circuit_decisions(owner_user_id,scope,decided_at);
CREATE TABLE IF NOT EXISTS circuit_commands (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL, scope TEXT NOT NULL, request_hash TEXT NOT NULL,
 result TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY(owner_user_id,request_id));
CREATE TABLE IF NOT EXISTS circuit_attempts (
 id TEXT PRIMARY KEY,
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, content_id TEXT NOT NULL, language TEXT NOT NULL,
 session_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('open','answered','cancelled')),
 revision INTEGER NOT NULL, payload TEXT NOT NULL, implementation_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS circuit_attempt_owner ON circuit_attempts(owner_user_id,scope,created_at);
CREATE TABLE IF NOT EXISTS circuit_workspaces (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=1),
 updated_at INTEGER NOT NULL, PRIMARY KEY(owner_user_id,scope));
CREATE TABLE IF NOT EXISTS circuit_exposures (
 id TEXT PRIMARY KEY,
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, content_id TEXT NOT NULL, destination_id TEXT,
 payload TEXT NOT NULL, received_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS circuit_exposure_source ON circuit_exposures(owner_user_id,scope,content_id,received_at);
"""

IDENTIFIER = r'^[A-Za-z0-9_-]{16,80}$'
TENANT = r'^[A-Za-z0-9_-]{3,64}$'
DIRECTIONS = ('reading', 'listening', 'writing', 'speaking')
MAX_INPUTS = 2000
MAX_RECEIPTS = 5000
MAX_COMMANDS = 10000


def now_ms():
    return int(time.time() * 1000)


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, allow_inf_nan=False)

    @model_validator(mode='after')
    def encodable_text(self):
        def check(value):
            if isinstance(value, str) and re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]', value):
                raise ValueError('Fields must contain valid Unicode without control characters.')
            if isinstance(value, dict):
                for key, item in value.items():
                    check(key); check(item)
            elif isinstance(value, list):
                for item in value:
                    check(item)
        check(self.model_dump())
        return self


class Preferences(Model):
    unsolicitedEnabled: bool = False
    maxPerSession: int = Field(default=3, ge=0, le=100)
    maxSecondsPerSession: int = Field(default=90, ge=0, le=36000)
    minGapMs: int = Field(default=120000, ge=0, le=86400000)
    allowAudio: bool = True
    directions: list[Literal['reading', 'listening', 'writing', 'speaking']] = Field(default_factory=lambda: list(DIRECTIONS), min_length=1, max_length=4)
    goalMode: Literal['understand', 'practice', 'browse'] = 'understand'

    @field_validator('directions')
    @classmethod
    def unique_directions(cls, value):
        if len(set(value)) != len(value):
            raise ValueError('Directions must be distinct.')
        return value


class PreferenceChange(Model):
    expectedRevision: int = Field(ge=0)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    preferences: Preferences


class PlayableAsset(Model):
    id: str = Field(min_length=1, max_length=160)
    version: int = Field(ge=1, le=1000000)
    kind: Literal['speech-synthesis', 'audio', 'video']


class ClientCapabilities(Model):
    schemaVersion: Literal[1] = 1
    renderers: list[Literal['text', 'speech-synthesis', 'audio', 'video']] = Field(default_factory=lambda: ['text'], min_length=1, max_length=4)
    responseModes: list[Literal['choice', 'text']] = Field(default_factory=lambda: ['choice', 'text'], min_length=1, max_length=2)
    playableAssets: list[PlayableAsset] = Field(default_factory=list, max_length=80)

    @model_validator(mode='after')
    def distinct_capabilities(self):
        if len(set(self.renderers)) != len(self.renderers) or len(set(self.responseModes)) != len(self.responseModes):
            raise ValueError('Capabilities must be distinct.')
        keys = [(x.id, x.version, x.kind) for x in self.playableAssets]
        if len(set(keys)) != len(keys):
            raise ValueError('Playable assets must be distinct.')
        if any(x.kind not in self.renderers for x in self.playableAssets):
            raise ValueError('An asset needs its actual renderer.')
        return self


class Context(Model):
    goalMode: Literal['understand', 'practice', 'browse'] | None = None
    boundary: bool = False
    busy: bool = False
    requested: bool = False
    requestedAction: Literal['hint', 'explain', 'save', 'recognition', 'recall', 'bridge'] | None = None
    clientCapabilities: ClientCapabilities | None = None
    timeBudgetSeconds: float | None = Field(default=None, ge=0, le=36000)

    @model_validator(mode='after')
    def explicit_request(self):
        if self.requestedAction is not None and not self.requested:
            raise ValueError('An explicitly requested action must be marked requested.')
        return self


class SnapshotRequest(Model):
    language: str = Field(min_length=2, max_length=16)
    contentId: str | None = Field(default=None, min_length=1, max_length=200)
    sessionId: str = Field(pattern=IDENTIFIER)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    context: Context = Field(default_factory=Context)


class Preparation(SnapshotRequest):
    requestId: str = Field(pattern=IDENTIFIER)
    mode: Literal['shadow', 'live'] = 'shadow'
    executionAfterMs: int = Field(default=0, ge=0, le=3600000)
    expiresAfterMs: int = Field(default=600000, ge=1000, le=86400000)

    @model_validator(mode='after')
    def useful_window(self):
        if self.expiresAfterMs <= self.executionAfterMs:
            raise ValueError('Expiration must follow the first permitted delivery time.')
        return self


class Lifecycle(Model):
    requestId: str = Field(pattern=IDENTIFIER)
    expectedRevision: int = Field(ge=1)
    context: Context = Field(default_factory=Context)


class Cancellation(Lifecycle):
    reason: str = Field(default='learner-cancelled', min_length=1, max_length=160)


class SourceMedia(Model):
    kind: Literal['audio', 'video']
    url: str = Field(min_length=1, max_length=2000)
    mimeType: str | None = Field(default=None, max_length=100)

    @field_validator('url')
    @classmethod
    def safe_media_url(cls, value):
        return media_url(value)


class SourceSegment(Model):
    id: str = Field(min_length=1, max_length=80, pattern=r'^[A-Za-z0-9_-]+$')
    start: int = Field(ge=0, le=20000)
    end: int = Field(ge=1, le=20000)
    startSeconds: float | None = Field(default=None, ge=0, le=86400)
    endSeconds: float | None = Field(default=None, ge=0, le=86400)
    timingStatus: Literal['provided', 'estimated', 'none'] = 'none'


class SourceReference(Model):
    contentId: str = Field(min_length=1, max_length=160)
    version: int = Field(ge=1, le=1000000)
    language: str = Field(min_length=2, max_length=16)


class Intake(Model):
    parentSourceRef: SourceReference | None = None
    requestId: str = Field(pattern=IDENTIFIER)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    language: str = Field(min_length=2, max_length=16)
    text: str = Field(min_length=1, max_length=20000)
    title: str = Field(default='My source', min_length=1, max_length=100)
    origin: Literal['typed', 'pasted', 'highlight', 'extension', 'institution', 'friend', 'uploaded'] = 'pasted'
    selectionStart: int | None = Field(default=None, ge=0, le=20000)
    selectionEnd: int | None = Field(default=None, ge=0, le=20000)
    sourceUrl: str | None = Field(default=None, max_length=2000)
    seconds: int | None = Field(default=None, ge=0, le=86400)
    media: SourceMedia | None = None
    variety: str | None = Field(default=None, max_length=100)
    segments: list[SourceSegment] | None = Field(default=None, max_length=80)
    sourceImport: dict | None = None
    context: Context = Field(default_factory=Context)

    @field_validator('sourceUrl')
    @classmethod
    def safe_url(cls, value):
        return safe_source_url(value) or None

    @field_validator('text', 'title')
    @classmethod
    def safe_text(cls, value, info):
        if not value.strip() or re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]', value):
            raise ValueError('Text must be nonempty, valid Unicode.')
        limit = 20000 if info.field_name == 'text' else 100
        if len(value.encode('utf-16-le')) // 2 > limit:
            raise ValueError(f'{info.field_name} exceeds its {limit} UTF-16 unit limit.')
        return value


class Keep(Model):
    requestId: str = Field(pattern=IDENTIFIER)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    contentId: str = Field(min_length=1, max_length=200)
    mode: Literal['practice', 'reference', 'familiar'] = 'practice'


class SourceRevision(Model):
    requestId: str = Field(pattern=IDENTIFIER)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    sourceRef: SourceReference
    text: str = Field(min_length=1, max_length=20000)
    title: str | None = Field(default=None, max_length=100)
    media: SourceMedia | None = None
    segments: list[SourceSegment] | None = Field(default=None, max_length=80)
    selectionStart: int | None = Field(default=None, ge=0, le=20000)
    selectionEnd: int | None = Field(default=None, ge=0, le=20000)
    reason: str = Field(min_length=1, max_length=240)

    @field_validator('text', 'title', 'reason')
    @classmethod
    def valid_revision_text(cls, value):
        if value is not None and (not value.strip() or re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]', value)):
            raise ValueError('Use nonempty valid Unicode.')
        return value


class SourceBridge(Model):
    requestId: str = Field(pattern=IDENTIFIER)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    sourceRef: SourceReference
    segmentId: str = Field(min_length=1, max_length=80)
    returnPosition: SourcePosition | None = None


class SourceExposure(Model):
    requestId: str = Field(pattern=IDENTIFIER)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    sourceRef: SourceReference
    kind: Literal['playback-started', 'playback-ended', 'answer-reveal', 'lookup-opened']
    mediaRef: dict | None = None
    positionSeconds: float | None = Field(default=None, ge=0, le=86400)
    observedAt: int | None = Field(default=None, ge=0, le=4102444800000)

    @field_validator('mediaRef')
    @classmethod
    def media_reference(cls, value):
        if value is not None and (set(value) != {'id', 'version'} or not isinstance(value['id'], str) or not 1 <= len(value['id']) <= 160 or type(value['version']) is not int or not 1 <= value['version'] <= 1000000):
            raise ValueError('Use the exact media identity and version.')
        return value


class IntentReference(Model):
    id: str = Field(pattern=IDENTIFIER)
    revision: int = Field(ge=1)


class SourcePosition(Model):
    selectionStart: int | None = Field(default=None, ge=0, le=20000)
    selectionEnd: int | None = Field(default=None, ge=0, le=20000)
    seconds: int | None = Field(default=None, ge=0, le=86400)
    scrollFraction: float | None = Field(default=None, ge=0, le=1)

    @model_validator(mode='after')
    def paired_selection(self):
        if (self.selectionStart is None) != (self.selectionEnd is None):
            raise ValueError('Both selection offsets are required together.')
        if self.selectionStart is not None and self.selectionEnd <= self.selectionStart:
            raise ValueError('Choose a nonempty selection.')
        return self


class Workspace(Model):
    # Navigation spaces are not the unrecovered three product modes.
    space: Literal['read', 'saved', 'practice'] = 'read'
    productMode: None = None
    sourceRef: SourceReference | None = None
    position: SourcePosition = Field(default_factory=SourcePosition)
    intentRef: IntentReference | None = None
    explanationLanguage: str | None = Field(default=None, min_length=2, max_length=16)
    minutes: int | None = Field(default=None, ge=1, le=240)

    @model_validator(mode='after')
    def position_requires_source(self):
        if self.sourceRef is None and any(v is not None for v in self.position.model_dump().values()):
            raise ValueError('A source is required for a reading position.')
        return self


class WorkspaceChange(Model):
    requestId: str = Field(pattern=IDENTIFIER)
    expectedRevision: int = Field(ge=0)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    workspace: Workspace


class Goal(Model):
    activity: str = Field(min_length=1, max_length=1200)
    destination: str | None = Field(default=None, max_length=400)
    timeHorizon: str | None = Field(default=None, max_length=120)
    language: str = Field(min_length=2, max_length=16)
    modalities: list[Literal['reading', 'listening', 'writing', 'speaking', 'watching']] = Field(default_factory=lambda: ['reading'], min_length=1, max_length=5)
    minutes: int | None = Field(default=None, ge=1, le=240)
    explanationLanguage: str | None = Field(default=None, min_length=2, max_length=16)
    sourceRef: SourceReference | None = None
    deadlineAt: int | None = Field(default=None, ge=0, le=4102444800000)
    deadlineTimeZone: str | None = Field(default=None, min_length=1, max_length=100)

    @model_validator(mode='after')
    def explicit_deadline(self):
        if (self.deadlineAt is None) != (self.deadlineTimeZone is None):
            raise ValueError('Confirm a deadline instant and its timezone together.')
        if self.deadlineTimeZone is not None:
            try:
                ZoneInfo(self.deadlineTimeZone)
            except (ZoneInfoNotFoundError, ValueError):
                raise ValueError('Choose an IANA timezone.') from None
        return self

    @field_validator('activity', 'destination', 'timeHorizon')
    @classmethod
    def goal_text(cls, value, info):
        result = checked_intent_text(value, {'activity': 1200, 'destination': 400, 'timeHorizon': 120}[info.field_name])
        if info.field_name == 'activity' and not result:
            raise ValueError('Enter what you want to do now.')
        return result

    @field_validator('modalities')
    @classmethod
    def distinct_modalities(cls, value):
        if len(set(value)) != len(value):
            raise ValueError('Modalities must be distinct.')
        return value


class GoalChange(Model):
    requestId: str = Field(pattern=IDENTIFIER)
    tenantId: str | None = Field(default=None, pattern=TENANT)
    expectedIntentRef: IntentReference | None
    goal: Goal | None


class DeleteHistory(Model):
    confirm: Literal['delete-circuit-history']
    tenantId: str | None = Field(default=None, pattern=TENANT)


class Empty(Model):
    pass


class TaskReference(Model):
    id: str = Field(min_length=1, max_length=160)
    version: int = Field(default=1, ge=1, le=1000000)


class PracticeStart(SnapshotRequest):
    requestId: str = Field(pattern=IDENTIFIER)
    taskRef: TaskReference
    readOnly: bool = False


class PracticeCommand(Model):
    requestId: str = Field(pattern=IDENTIFIER)
    expectedRevision: int = Field(ge=1)


class PracticeSupport(PracticeCommand):
    supportId: str = Field(min_length=1, max_length=160)


class PracticePlayback(PracticeCommand):
    mediaRef: TaskReference
    kind: Literal['speech-synthesis', 'audio', 'video']
    event: Literal['started', 'completed', 'error']
    positionMs: int = Field(default=0, ge=0, le=600000)


class PracticeAnswer(PracticeCommand):
    response: dict

    @field_validator('response')
    @classmethod
    def bounded_response(cls, value):
        if set(value) == {'choice'} and type(value['choice']) is int and 0 <= value['choice'] <= 99:
            return value
        if set(value) == {'answer'} and isinstance(value['answer'], str):
            answer = value['answer']
            if answer.strip() and not re.search(r'[\x00-\x1f\x7f\ud800-\udfff]', answer) and len(answer.encode('utf-16-le')) // 2 <= 300:
                return value
        raise ValueError('Submit one bounded choice or written answer.')


SourceBridge.model_rebuild()


def command_body(body):
    """Keep prior command hashes stable when new optional fields are absent."""
    value = body.model_dump()
    new_optional = {'clientCapabilities', 'timeBudgetSeconds'}

    def clean(item):
        if isinstance(item, dict):
            return {key: clean(v) for key, v in item.items() if key not in new_optional or v is not None}
        if isinstance(item, list):
            return [clean(x) for x in item]
        return item

    if isinstance(body, Intake):
        for key in ('media', 'variety', 'segments', 'sourceImport'):
            if value[key] is None:
                value.pop(key)
        if 'context' not in body.model_fields_set:
            value.pop('context')
    if isinstance(body, GoalChange) and body.goal is not None:
        for key in ('deadlineAt', 'deadlineTimeZone'):
            if key not in body.goal.model_fields_set:
                value['goal'].pop(key)
    return clean(value)


@lru_cache(maxsize=1)
def catalogue():
    return run_worker({'op': 'catalogue'})


def language_checked(language):
    if language not in {entry['code'] for entry in catalogue()['languages']}:
        raise HTTPException(422, 'Choose a supported language.')


def default_content(language):
    language_checked(language)
    scene = next((entry for entry in catalogue()['scenes'] if entry['language'] == language), None)
    if not scene:
        raise HTTPException(422, 'Choose an explicit source for this language.')
    return scene['contentId']


def compact_result(snapshot):
    """Receipts retain decisions and provenance, not another private passage."""
    result = deepcopy(snapshot)
    card = result.get('card')
    if isinstance(card, dict):
        result['card'] = {key: card[key] for key in (
            'id', 'contentId', 'version', 'language', 'kept', 'mode', 'targetIds',
            'senseStatus', 'practiceAvailability', 'sourceRef', 'occurrenceRef',
        ) if key in card}
        source = card.get('source')
        if isinstance(source, dict):
            result['card']['sourceRef'] = {key: source[key] for key in (
                'contentId', 'version', 'language', 'origin', 'momentKey', 'pieceId', 'offset', 'seconds',
            ) if key in source}
    return result


def intervention_output(row):
    return {
        'id': row['id'], 'status': row['status'], 'revision': row['revision'],
        'mode': row['mode'], 'contentId': row['content_id'], 'language': row['language'],
        'sessionId': row['session_id'], 'tenantId': row['scope'] or None,
        'createdAt': row['created_at'], 'executeAfter': row['execute_after'],
        'expiresAt': row['expires_at'], 'lastDecisionId': row['last_decision_id'],
        'deliveredAt': row['delivered_at'], 'estimatedSeconds': row['estimated_seconds'],
        'requested': bool(row['requested']),
    }


def receipt_output(row):
    inputs = json.loads(row['inputs'])
    return {
        'id': row['id'], 'stage': row['stage'], 'decidedAt': row['decided_at'],
        'interventionId': row['intervention_id'], 'policyVersion': row['policy_version'],
        'implementationHash': row['implementation_hash'], 'result': json.loads(row['result']),
        'inputManifest': inputs['eventManifest'], 'preferencesRevision': inputs['preferencesRevision'],
        'exposureManifest': inputs.get('exposureManifest', []),
        'intentRefs': inputs['intentRefs'], 'resultHash': row['result_hash'],
    }


def install_circuit(app, connection, authenticated, rate, read_intent_context, prefix='/api/circuit'):
    app.state.circuit_capability = capability

    def authorize(conn, uid, tenant_id):
        return read_intent_context(conn, uid, tenant_id)

    def preferences(conn, uid, scope):
        row = conn.execute('SELECT * FROM circuit_preferences WHERE owner_user_id=? AND scope=?', (uid, scope)).fetchone()
        return {'preferences': json.loads(row['payload']) if row else Preferences().model_dump(),
                'revision': row['revision'] if row else 0}

    def source(conn, uid, scope, content_id):
        row = conn.execute('SELECT * FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND content_id=?', (uid, scope, content_id)).fetchone()
        return json.loads(row['payload']) if row else None

    def intent_ref(value):
        return {'id': value['id'], 'revision': value['revision']} if value else None

    def context_refs(value):
        return {key: intent_ref(value.get(key)) for key in ('immediateIntent', 'organizationObjective')}

    def checked_source_ref(conn, uid, scope, reference, position=None):
        if reference is None:
            return None
        value = source(conn, uid, scope, reference.contentId)
        if value is None:
            value = next((s for s in catalogue()['scenes'] if s['contentId'] == reference.contentId), None)
        if value is None:
            raise HTTPException(404, 'This source is unavailable in the selected account and scope.')
        if value['version'] != reference.version:
            raise HTTPException(409, 'The source version changed. Reopen the recorded source before saving its position.')
        if value['language'] != reference.language:
            raise HTTPException(422, 'The source language does not match its reference.')
        if position is not None and position.selectionStart is not None:
            raw = value['text'].encode('utf-16-le')
            if position.selectionEnd > len(raw) // 2:
                raise HTTPException(422, 'The selection is outside this source version.')
            try:
                raw[position.selectionStart * 2:position.selectionEnd * 2].decode('utf-16-le')
            except UnicodeDecodeError:
                raise HTTPException(422, 'Selection offsets must not split a Unicode character.') from None
        return value

    def goal_view(context):
        item = context.get('immediateIntent')
        if item is None:
            return None
        minutes, explanation, deadline, timezone = None, None, None, None
        for value in item.get('constraints', []):
            if re.fullmatch(r'time-budget-seconds:[0-9]+', value):
                seconds = int(value.split(':')[1])
                if 60 <= seconds <= 14400 and seconds % 60 == 0:
                    minutes = seconds // 60
            if re.fullmatch(r'deadline-at-ms:[0-9]+', value):
                deadline = int(value.split(':', 1)[1])
            if value.startswith('deadline-timezone:'):
                timezone = value.split(':', 1)[1]
        for value in item.get('preferences', []):
            if value.startswith('explanation-language:'):
                code = value.split(':', 1)[1]
                explanation = code if code in INTENT_LANGUAGES else None
        return {'activity': item.get('immediateActivity') or item.get('rawText'),
                'destination': item.get('destination'), 'timeHorizon': item.get('timeHorizon'),
                'language': next(iter(item.get('languages', [])), None),
                'modalities': item.get('modalities', []), 'minutes': minutes,
                'explanationLanguage': explanation, 'intentRef': intent_ref(item),
                'sourceContent': item.get('sourceContent'),
                'deadlineAt': deadline, 'deadlineTimeZone': timezone,
                'deadlineStatus': 'none' if deadline is None else 'passed' if deadline <= now_ms() else 'upcoming'}

    def workspace_output(conn, uid, tenant_id, context=None):
        context = context if context is not None else authorize(conn, uid, tenant_id)
        row = conn.execute('SELECT * FROM circuit_workspaces WHERE owner_user_id=? AND scope=?', (uid, tenant_id or '')).fetchone()
        value = json.loads(row['payload']) if row else Workspace(intentRef=intent_ref(context.get('immediateIntent'))).model_dump()
        return workspace_goal_view({'schemaVersion': 1, 'revision': row['revision'] if row else 0,
                                    'updatedAt': row['updated_at'] if row else None,
                                    'workspace': value, 'productModeMapping': 'unverified'}, context)

    def workspace_goal_view(result, context):
        # Goal text is projected from its authoritative store, never retained
        # in a second workspace/retry copy that survives goal deletion.
        return {**result, 'intentContext': context, 'goal': goal_view(context),
                'intentStatus': 'current' if result['workspace']['intentRef'] == intent_ref(context.get('immediateIntent')) else 'changed'}

    def goal_content(goal, current=None):
        # A UI adapter into the existing versioned intent contract. Preserve
        # unrelated constraints/preferences and their recorded provenance.
        fields = {key: deepcopy(current[key]) for key in INTENT_FIELDS} if current else {key: None for key in INTENT_FIELDS}
        deadline_edit = bool({'deadlineAt', 'deadlineTimeZone'} & goal.model_fields_set)
        prefixes = ('time-budget-seconds:', 'deadline-at-ms:', 'deadline-timezone:') if deadline_edit else ('time-budget-seconds:',)
        constraints = [v for v in (fields.get('constraints') or []) if not v.startswith(prefixes)]
        preference_values = [v for v in (fields.get('preferences') or []) if not v.startswith('explanation-language:')]
        if goal.minutes is not None:
            constraints.append('time-budget-seconds:' + str(goal.minutes * 60))
        if goal.deadlineAt is not None:
            constraints.extend(['deadline-at-ms:' + str(goal.deadlineAt), 'deadline-timezone:' + goal.deadlineTimeZone])
        if goal.explanationLanguage is not None:
            preference_values.append('explanation-language:' + goal.explanationLanguage)
        fields.update({'immediateActivity': goal.activity, 'destination': goal.destination,
                       'timeHorizon': goal.timeHorizon, 'languages': [goal.language],
                       'modalities': goal.modalities, 'constraints': constraints,
                       'preferences': preference_values,
                       'sourceContent': {'id': goal.sourceRef.contentId, 'version': str(goal.sourceRef.version)} if goal.sourceRef else None})
        provenance = deepcopy(current['provenance']['fields']) if current else {}
        for key in INTENT_FIELDS:
            if key == 'context' and current:
                continue
            provenance[key] = {'status': 'unknown', 'source': 'none'} if fields[key] is None or fields[key] == [] else {'status': 'explicit', 'source': 'user_edit'}
        # Editing this compact form does not confirm an unrelated inferred
        # constraint or preference that the learner was never shown.
        if current:
            for key, prefix in (('constraints', prefixes), ('preferences', 'explanation-language:')):
                if any(not v.startswith(prefix) for v in current[key]) and current['provenance']['fields'][key]['status'] != 'explicit':
                    provenance[key] = deepcopy(current['provenance']['fields'][key])
        return IntentContent(rawText=goal.activity, **fields,
                             objectiveStatus='explicit', status='active',
                             provenance={'parser': 'circuit-goal-form-v1', 'fields': provenance})

    def stored_intervention(conn, uid, intervention_id):
        row = conn.execute('SELECT * FROM circuit_interventions WHERE id=? AND owner_user_id=?', (intervention_id, uid)).fetchone()
        if not row:
            raise HTTPException(404, 'Intervention not found in this account.')
        authorize(conn, uid, row['scope'] or None)
        return row

    def stored_receipt(conn, uid, decision_id):
        row = conn.execute('SELECT * FROM circuit_decisions WHERE id=? AND owner_user_id=?', (decision_id, uid)).fetchone()
        if not row:
            raise HTTPException(404, 'Decision not found in this account.')
        authorize(conn, uid, row['scope'] or None)
        return row

    def retry(conn, uid, request_id, request_hash):
        row = conn.execute('SELECT * FROM circuit_commands WHERE owner_user_id=? AND request_id=?', (uid, request_id)).fetchone()
        if not row:
            return None
        authorize(conn, uid, row['scope'] or None)
        if row['request_hash'] != request_hash:
            raise HTTPException(409, 'This request ID was reused with different content.')
        return json.loads(row['result'])

    def remember(conn, uid, scope, request_id, request_hash, result, at, terminal=False):
        count = conn.execute('SELECT COUNT(*) FROM circuit_commands WHERE owner_user_id=?', (uid,)).fetchone()[0]
        if count >= MAX_COMMANDS and not terminal:
            raise HTTPException(409, 'Command history is full. Export and clear circuit history before continuing.')
        conn.execute('INSERT INTO circuit_commands VALUES(?,?,?,?,?,?)', (uid, request_id, scope, request_hash, canonical(result), at))

    def available_events(conn, uid, tenant_id, at):
        rows = conn.execute('SELECT event_id,payload,received_at FROM content_events WHERE user_id=? AND received_at<=? ORDER BY received_at,event_id', (uid, at)).fetchall()
        events, manifest = [], []
        for row in rows:
            event = json.loads(row['payload'])
            if event['at'] > at:
                continue
            envelope = event.get('cycle') or event.get('evidence')
            if envelope is not None:
                if envelope.get('actor') != {'userId': uid, 'tenantId': tenant_id}:
                    continue
            elif tenant_id is not None:
                # Legacy personal observations have no team attribution.
                continue
            if event.get('kind') == 'moment' and event.get('moment', {}).get('userId') != uid:
                continue
            events.append(event)
            manifest.append({'eventId': row['event_id'], 'occurredAt': event['at'],
                             'availableAt': row['received_at'], 'payloadHash': digest(event)})
        if len(events) > MAX_EVENTS:
            raise HTTPException(413, 'Evidence exceeds the decision work bound. No observations were omitted.')
        return events, manifest

    def burden(conn, uid, scope, session_id, at):
        aggregate = conn.execute("SELECT COUNT(*) AS n,COALESCE(SUM(estimated_seconds),0) AS seconds FROM circuit_interventions WHERE owner_user_id=? AND scope=? AND session_id=? AND status='delivered' AND requested=0 AND delivered_at<=?", (uid, scope, session_id, at)).fetchone()
        last = conn.execute("SELECT MAX(delivered_at) FROM circuit_interventions WHERE owner_user_id=? AND scope=? AND status='delivered' AND requested=0 AND delivered_at<=?", (uid, scope, at)).fetchone()[0]
        research = conn.execute("SELECT COUNT(*) AS n,COALESCE(SUM(estimated_seconds),0) AS seconds FROM research_plans WHERE owner_user_id=? AND scope=? AND session_id=? AND status='delivered' AND requested=0 AND delivered_at<=?", (uid, scope, session_id, at)).fetchone()
        research_last = conn.execute("SELECT MAX(delivered_at) FROM research_plans WHERE owner_user_id=? AND scope=? AND status='delivered' AND requested=0 AND delivered_at<=?", (uid, scope, at)).fetchone()[0]
        return {'deliveredCount': aggregate['n'] + research['n'], 'estimatedSeconds': aggregate['seconds'] + research['seconds'],
                'lastDeliveredAt': max(last or 0, research_last or 0) or None}

    def source_exposures(conn, uid, scope, content_id, at):
        private = source(conn, uid, scope, content_id)
        anchor = (private or {}).get('sourceAnchor') or {}
        parent_id = anchor.get('sourceRef', {}).get('contentId')
        rows = conn.execute('SELECT * FROM circuit_exposures WHERE owner_user_id=? AND scope=? '
                            'AND (content_id=? OR destination_id=? OR content_id=?) AND received_at<=? ORDER BY received_at,id',
                            (uid, scope, content_id, content_id, parent_id, at)).fetchall()
        if len(rows) > MAX_EVENTS:
            raise HTTPException(413, 'Source exposure history exceeds the work bound. No events were omitted.')
        values, manifest = [], []
        for row in rows:
            value = json.loads(row['payload'])
            if parent_id and row['content_id'] == parent_id:
                span = value.get('span')
                if span and (span['end'] <= anchor['start'] or span['start'] >= anchor['end']):
                    continue
            values.append(value)
            manifest.append({'exposureId': row['id'], 'receivedAt': row['received_at'], 'payloadHash': digest(value)})
        return values, manifest

    def snapshot_inputs(conn, uid, request, at, allowed=None):
        tenant_id, scope = request.tenantId, request.tenantId or ''
        intents = authorize(conn, uid, tenant_id)
        pref = preferences(conn, uid, scope)
        language_checked(request.language)
        content_id = request.contentId or default_content(request.language)
        private_source = source(conn, uid, scope, content_id)
        events, manifest = available_events(conn, uid, tenant_id, at)
        exposures, exposure_manifest = source_exposures(conn, uid, scope, content_id, at)
        known = content_id in {entry['contentId'] for entry in catalogue()['scenes']}
        if not private_source and not known and not any(event['contentId'] == content_id for event in events):
            raise HTTPException(404, 'This source is unavailable in the selected account and scope.')
        if private_source and private_source['language'] != request.language:
            raise HTTPException(422, 'Source and requested language differ.')
        matched_scene = next((entry for entry in catalogue()['scenes'] if entry['contentId'] == content_id), None)
        if matched_scene and matched_scene['language'] != request.language:
            raise HTTPException(422, 'Source and requested language differ.')
        context = request.context.model_dump(exclude_none=True)
        context['goalMode'] = context.get('goalMode') or pref['preferences']['goalMode']
        context['directions'] = pref['preferences']['directions']
        current = intents.get('immediateIntent')
        objective = intents.get('organizationObjective')
        refs = {key: {'id': value['id'], 'revision': value['revision']} if value else None
                for key, value in [('immediateIntent', current), ('organizationObjective', objective)]}
        gate = None
        # Only explicit structured restrictions are authoritative; do not parse
        # arbitrary prose or treat an organization's preference as user consent.
        if current and current.get('status') == 'active':
            content = current.get('content', current)
            provenance = content.get('provenance', {}).get('fields', {})
            if (not context['requested'] and provenance.get('languages', {}).get('status') == 'explicit'
                    and content.get('languages') and request.language not in content['languages']):
                gate = 'goal-excludes-source-language'
            if provenance.get('modalities', {}).get('status') == 'explicit' and content.get('modalities'):
                permitted = [d for d in context['directions'] if d in content['modalities'] or d == 'listening' and 'watching' in content['modalities']]
                if permitted:
                    context['directions'] = permitted
                else:
                    gate = 'goal-excludes-available-directions'
            if provenance.get('constraints', {}).get('status') == 'explicit':
                constraints = {value.strip().lower() for value in content.get('constraints', [])}
                if constraints & {'no practice', 'avoid practice', 'no-practice', 'avoid-practice'}:
                    context['goalMode'] = 'browse'
                if not context['requested'] and constraints & {'no interruptions', 'do not interrupt', 'no-interruptions'}:
                    gate = 'goal-excludes-interruptions'
                budgets = [int(value.split(':')[1]) for value in constraints
                           if re.fullmatch(r'time-budget-seconds:[0-9]+', value)]
                budgets = [value for value in budgets if 60 <= value <= 14400]
                if budgets:
                    # A ceiling on optional help, not a claim that media time
                    # or the whole session has been measured.
                    pref['preferences']['maxSecondsPerSession'] = min(pref['preferences']['maxSecondsPerSession'], *budgets)
        worker = {
            'op': 'snapshot', 'actor': {'userId': uid, 'tenantId': tenant_id},
            'events': events, 'now': at, 'contentId': content_id, 'language': request.language,
            'context': context, 'preferences': pref['preferences'],
            'burden': burden(conn, uid, scope, request.sessionId, at),
            'sourceExposures': exposures,
        }
        if private_source:
            worker['source'] = private_source
        analyzed_source = private_source or matched_scene
        if analyzed_source:
            preparation = analyze_source(analyzed_source)['preparation']
            worker['sourcePreparation'] = {'bridges': [{k: v for k, v in b.items() if k != 'text'} for b in preparation['bridges']]}
        worker['context']['helpSecondsRemaining'] = max(0, pref['preferences']['maxSecondsPerSession'] - worker['burden']['estimatedSeconds'])
        if allowed is not None:
            worker['allowedCandidateIds'] = allowed
        frozen = {key: deepcopy(value) for key, value in worker.items() if key not in {'events', 'source'}}
        frozen.update({'eventManifest': manifest, 'sourceRef': {'contentId': content_id, 'hash': digest(private_source)} if private_source else None,
                       'preferencesRevision': pref['revision'], 'intentRefs': refs,
                       'exposureManifest': exposure_manifest,
                       'postGate': gate})
        return worker, frozen

    def apply_gate(snapshot, gate):
        if gate:
            snapshot['selected'] = {'candidateId': 'continue', 'action': 'continue', 'reasonCodes': [gate], 'estimatedSeconds': 0}
        return snapshot

    def evaluate(conn, uid, request, at, allowed=None, gate=None):
        worker, frozen = snapshot_inputs(conn, uid, request, at, allowed)
        frozen['postGate'] = gate or frozen['postGate']
        result = apply_gate(run_worker(worker), frozen['postGate'])
        return result, frozen

    def record(conn, uid, scope, intervention_id, stage, at, result, frozen, terminal=False):
        count = conn.execute('SELECT COUNT(*) FROM circuit_decisions WHERE owner_user_id=?', (uid,)).fetchone()[0]
        if count >= MAX_RECEIPTS and not terminal:
            raise HTTPException(409, 'Decision history is full. Export before clearing it; no receipts were discarded.')
        result = compact_result(result)
        decision_id = str(uuid.uuid4())
        code_hash = digest({'policyVersion': 'circuit-lifecycle-v1', 'schemaVersion': 1}) if terminal else implementation_hash()
        conn.execute('INSERT INTO circuit_decisions VALUES(?,?,?,?,?,?,?,?,?,?,?)', (
            decision_id, uid, scope, intervention_id, stage, at, canonical(frozen),
            canonical(result), digest(result), code_hash, result.get('policyVersion', 'unknown'),
        ))
        return receipt_output(conn.execute('SELECT * FROM circuit_decisions WHERE id=?', (decision_id,)).fetchone())

    @app.get(prefix + '/catalogue')
    def get_catalogue(session=Depends(authenticated)):
        result = deepcopy(catalogue())
        result['features'] = {'workspace': {'schemaVersion': 1, 'method': 'PUT'},
                              'goal': {'schemaVersion': 1, 'method': 'POST', 'supportsDeadline': True},
                              'clientCapabilities': {'schemaVersion': 1},
                              'sourceAnalysis': {'schemaVersion': 1},
                              'sourceMedia': {'schemaVersion': 1},
                              'sourceExposure': {'schemaVersion': 1},
                              'sourceRevision': {'schemaVersion': 1},
                              'sourceBridge': {'schemaVersion': 1}}
        return result

    @app.get(prefix + '/workspace')
    def get_workspace(tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            return workspace_output(conn, session['user_id'], tenantId)

    @app.put(prefix + '/workspace')
    def put_workspace(body: WorkspaceChange, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        request_hash = digest({'operation': 'workspace', 'body': command_body(body)})
        rate('circuit-workspace', uid, 1200, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            context = authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return workspace_goal_view(old, context)
            current = workspace_output(conn, uid, body.tenantId, context)
            if current['revision'] != body.expectedRevision:
                raise HTTPException(409, 'This reading workspace changed elsewhere. Reload it before saving.')
            expected = body.workspace.intentRef.model_dump() if body.workspace.intentRef else None
            if expected != intent_ref(context.get('immediateIntent')):
                raise HTTPException(409, 'Your selected goal changed. Reload it before saving the workspace.')
            checked_source_ref(conn, uid, scope, body.workspace.sourceRef, body.workspace.position)
            if body.workspace.explanationLanguage is not None:
                language_checked(body.workspace.explanationLanguage)
            revision = current['revision'] + 1
            at = max(at, (current['updatedAt'] or 0) + 1)
            conn.execute('INSERT INTO circuit_workspaces VALUES(?,?,?,?,?) ON CONFLICT(owner_user_id,scope) DO UPDATE SET payload=excluded.payload,revision=excluded.revision,updated_at=excluded.updated_at',
                         (uid, scope, canonical(body.workspace.model_dump()), revision, at))
            result = workspace_output(conn, uid, body.tenantId, context)
            receipt = {k: value for k, value in result.items() if k not in ('intentContext', 'goal', 'intentStatus')}
            remember(conn, uid, scope, body.requestId, request_hash, receipt, at)
            conn.commit()
        return result

    @app.post(prefix + '/goal')
    def set_goal(body: GoalChange, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        request_hash = digest({'operation': 'goal', 'body': command_body(body)})
        rate('circuit-goal', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            context = authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                if old['intentRef'] != intent_ref(context.get('immediateIntent')) or old['selectionMode'] != context['selection']['mode']:
                    raise HTTPException(409, 'This goal command already succeeded, and the goal changed afterward. Reload the current goal; the command was not repeated.')
                return {'intent': context.get('immediateIntent'), 'intentContext': context,
                        'goal': goal_view(context), 'learningEvidenceCreated': False}
            current = context.get('immediateIntent')
            expected = body.expectedIntentRef.model_dump() if body.expectedIntentRef else None
            if expected != intent_ref(current):
                raise HTTPException(409, 'Your selected goal changed elsewhere. Reload it before editing.')
            if body.goal is None:
                conn.execute("INSERT INTO nabu_intent_selections VALUES(?,?,?,'exploring',NULL,?) ON CONFLICT(owner_user_id,scope) DO UPDATE SET mode='exploring',intent_id=NULL,updated_at=excluded.updated_at",
                             (uid, scope, body.tenantId, at))
                item = None
            else:
                language_checked(body.goal.language)
                if body.goal.explanationLanguage is not None:
                    language_checked(body.goal.explanationLanguage)
                checked_source_ref(conn, uid, scope, body.goal.sourceRef)
                if body.goal.sourceRef and body.goal.sourceRef.language != body.goal.language:
                    raise HTTPException(422, 'The goal and its source use different languages.')
                try:
                    content = goal_content(body.goal, current)
                except ValidationError:
                    raise HTTPException(422, 'This goal exceeds the existing intent contract. Shorten its fields or edit existing constraints before retrying.') from None
                if current is None:
                    count = conn.execute("SELECT COUNT(*) FROM nabu_intents WHERE owner_user_id=? AND tenant_id IS ? AND kind='learner'", (uid, body.tenantId)).fetchone()[0]
                    if count >= MAX_RECORDS_PER_SCOPE:
                        raise HTTPException(409, 'This scope has reached its intent limit. Remove an unneeded intent first.')
                    identifier = str(uuid.uuid4())
                    conn.execute("INSERT INTO nabu_intents VALUES(?,?,?,'learner',?,'active',1,?,?,?)",
                                 (identifier, uid, body.tenantId, encode_intent(content), at, at, at))
                else:
                    identifier = current['id']
                    at = max(at, current['updatedAt'] + 1)
                    conn.execute('UPDATE nabu_intents SET payload=?,revision=revision+1,updated_at=? WHERE id=? AND owner_user_id=?',
                                 (encode_intent(content), at, identifier, uid))
                conn.execute("INSERT INTO nabu_intent_selections VALUES(?,?,?,'selected',?,?) ON CONFLICT(owner_user_id,scope) DO UPDATE SET mode='selected',intent_id=excluded.intent_id,updated_at=excluded.updated_at",
                             (uid, scope, body.tenantId, identifier, at))
                item = intent_output(conn.execute('SELECT * FROM nabu_intents WHERE id=?', (identifier,)).fetchone())
            context = authorize(conn, uid, body.tenantId)
            result = {'intent': item, 'intentContext': context, 'goal': goal_view(context),
                      'learningEvidenceCreated': False}
            remember(conn, uid, scope, body.requestId, request_hash,
                     {'intentRef': intent_ref(item), 'selectionMode': context['selection']['mode'], 'learningEvidenceCreated': False}, at)
            conn.commit()
        return result

    @app.get(prefix + '/preferences')
    def get_preferences(tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            authorize(conn, session['user_id'], tenantId)
            return preferences(conn, session['user_id'], tenantId or '')

    @app.put(prefix + '/preferences')
    def put_preferences(body: PreferenceChange, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        rate('circuit-preferences', uid, 120, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            old = preferences(conn, uid, scope)
            if old['revision'] != body.expectedRevision:
                raise HTTPException(409, 'These preferences changed elsewhere. Reload before updating them.')
            revision = old['revision'] + 1
            conn.execute('INSERT INTO circuit_preferences VALUES(?,?,?,?,?) ON CONFLICT(owner_user_id,scope) DO UPDATE SET payload=excluded.payload,revision=excluded.revision,updated_at=excluded.updated_at',
                         (uid, scope, canonical(body.preferences.model_dump()), revision, at))
            conn.commit()
        return {'preferences': body.preferences.model_dump(), 'revision': revision}

    @app.post(prefix + '/snapshot')
    def get_snapshot(body: SnapshotRequest, session=Depends(authenticated)):
        # This read, despite POST for private parameters, writes no DB metadata.
        with connection() as conn:
            conn.execute('BEGIN')
            result, _ = evaluate(conn, session['user_id'], body, now_ms())
        return result

    @app.post(prefix + '/intake')
    def intake(body: Intake, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        # Optional source-locator fields do not change old command identities
        # when absent; retries from the previous client remain valid.
        identity_body = command_body(body)
        for key in ('media', 'variety', 'segments', 'parentSourceRef'):
            if identity_body.get(key) is None:
                identity_body.pop(key, None)
        if body.sourceUrl is None and body.seconds is None:
            identity_body.pop('sourceUrl')
            identity_body.pop('seconds')
        request_hash = digest({'operation': 'intake', 'body': identity_body})
        rate('circuit-intake', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            language_checked(body.language)
            utf16 = body.text.encode('utf-16-le')
            start = body.selectionStart if body.selectionStart is not None else 0
            end = body.selectionEnd if body.selectionEnd is not None else len(utf16) // 2
            if end <= start or end > len(utf16) // 2:
                raise HTTPException(422, 'Choose a nonempty range inside this source.')
            try:
                selected = utf16[start * 2:end * 2].decode('utf-16-le')
            except UnicodeDecodeError:
                raise HTTPException(422, 'Selection offsets must not split a Unicode character.') from None
            if not selected.strip():
                raise HTTPException(422, 'Select some nonempty text.')
            anchor = None
            if body.parentSourceRef is not None:
                parent = checked_source_ref(conn, uid, scope, body.parentSourceRef)
                if parent['text'] != body.text or parent['language'] != body.language:
                    raise HTTPException(409, 'The selected text does not belong to that source revision.')
                anchor = {'sourceRef': body.parentSourceRef.model_dump(), 'start': start, 'end': end}
            try:
                value = build_private_source(language=body.language, text=body.text, title=body.title,
                    start=start, end=end, origin=body.origin, source_url=body.sourceUrl,
                    seconds=body.seconds, media=body.media, variety=body.variety, segments=body.segments,
                    source_import=body.sourceImport, source_anchor=anchor)
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
            if anchor and any(parent.get(k) != value.get(k) for k in ('sourceUrl', 'seconds', 'media', 'variety', 'segments', 'sourceImport')):
                raise HTTPException(409, 'The selected source metadata differs from its original revision.')
            content_id = value['contentId']
            existing = source(conn, uid, scope, content_id)
            if existing:
                # An immutable source keeps its initial title/provenance.
                value = existing
            else:
                count = conn.execute('SELECT COUNT(*) FROM circuit_inputs WHERE owner_user_id=?', (uid,)).fetchone()[0]
                if count >= MAX_INPUTS:
                    raise HTTPException(409, 'Source capacity reached. Export and clear circuit sources before adding more.')
                conn.execute('INSERT INTO circuit_inputs VALUES(?,?,?,?,?,?)', (uid, scope, content_id, canonical(value), digest(value), at))
            request = SnapshotRequest(language=body.language, contentId=content_id,
                                      sessionId=body.requestId, tenantId=body.tenantId, context=body.context)
            projected, _ = evaluate(conn, uid, request, at)
            result = {'contentId': content_id, 'source': value, 'card': projected['card'], 'snapshot': projected}
            # Intake acknowledgments contain this one explicitly supplied source.
            # Decision receipts below never copy its private text.
            remember(conn, uid, scope, body.requestId, request_hash, result, at)
            conn.commit()
        return result

    def insert_source(conn, uid, scope, value, at):
        existing = source(conn, uid, scope, value['contentId'])
        if existing:
            return existing
        count = conn.execute('SELECT COUNT(*) FROM circuit_inputs WHERE owner_user_id=?', (uid,)).fetchone()[0]
        if count >= MAX_INPUTS:
            raise HTTPException(409, 'Source capacity reached. Export before adding more; existing sources were preserved.')
        conn.execute('INSERT INTO circuit_inputs VALUES(?,?,?,?,?,?)', (uid, scope, value['contentId'], canonical(value), digest(value), at))
        return value

    def source_result(conn, uid, tenant_id, request_id, value, at):
        request = SnapshotRequest(language=value['language'], contentId=value['contentId'], sessionId=request_id, tenantId=tenant_id)
        projected, _ = evaluate(conn, uid, request, at)
        return {'contentId': value['contentId'], 'source': value, 'card': projected['card'], 'snapshot': projected,
                'learningEvidenceCreated': False}

    @app.post(prefix + '/sources/analysis')
    def source_analysis(body: SnapshotRequest, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            context = authorize(conn, session['user_id'], body.tenantId)
            language_checked(body.language)
            reference = SourceReference(contentId=body.contentId or default_content(body.language), version=1, language=body.language)
            value = checked_source_ref(conn, session['user_id'], body.tenantId or '', reference)
            result = analyze_source(value)
            successor = conn.execute("SELECT payload FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND json_extract(payload,'$.revisionOf.contentId')=? LIMIT 1",
                                     (session['user_id'], body.tenantId or '', reference.contentId)).fetchone()
            newer = json.loads(successor['payload']) if successor else None
            result['revisionState'] = {'sourceRef': reference.model_dump(), 'isCurrent': newer is None,
                                       'successorRef': {k: newer[k] for k in ('contentId', 'version', 'language', 'title', 'revisionNumber')} if newer else None}
            result['preparation']['goalRef'] = intent_ref(context.get('immediateIntent'))
            result['learnerRelative'] = {'knowledgeStatus': 'unknown-unless-observed', 'difficulty': None,
                                         'goal': goal_view(context), 'noExposureMastery': True}
            return result

    @app.post(prefix + '/sources/revise')
    def revise_source(body: SourceRevision, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        request_hash = digest({'operation': 'source-revise', 'body': body.model_dump(exclude_unset=True)})
        rate('circuit-source-revise', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            previous = checked_source_ref(conn, uid, scope, body.sourceRef)
            if source(conn, uid, scope, body.sourceRef.contentId) is None:
                raise HTTPException(422, 'Reviewed catalogue sources cannot be rewritten; import your own corrected source instead.')
            if conn.execute("SELECT 1 FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND json_extract(payload,'$.revisionOf.contentId')=? LIMIT 1",
                            (uid, scope, body.sourceRef.contentId)).fetchone():
                raise HTTPException(409, 'This source already has a correction. Open its newer revision before editing.')
            start, end, status = body.selectionStart, body.selectionEnd, 'mapped'
            if (start is None) != (end is None):
                raise HTTPException(422, 'Provide both corrected selection offsets.')
            if start is None and body.text == previous['text'] and previous.get('offset') is not None and previous.get('endOffset') is not None:
                start, end = previous['offset'], previous['endOffset']
            if start is None:
                excerpt = previous.get('selectedText')
                occurrences = [m.start() for m in re.finditer(re.escape(excerpt), body.text)] if excerpt else []
                if len(occurrences) == 1:
                    offset = occurrences[0]
                    start = len(body.text[:offset].encode('utf-16-le')) // 2
                    end = start + len(excerpt.encode('utf-16-le')) // 2
                else:
                    status = 'needs-review'
            try:
                provenance = dict(previous['sourceImport']) if previous.get('sourceImport') else None
                segments = body.segments
                if body.text == previous['text']:
                    if 'segments' not in body.model_fields_set:
                        segments = previous.get('segments')
                    supplied = [segment.model_dump() if hasattr(segment, 'model_dump') else segment for segment in segments] if segments is not None else None
                    if provenance and provenance['format'] != 'txt' and provenance['textStatus'] == 'original' and supplied != previous.get('segments'):
                        provenance['timingStatus'] = 'edited'
                elif provenance:
                    provenance['textStatus'] = 'edited'
                    provenance.pop('timingStatus', None)
                value = build_private_source(language=previous['language'], text=body.text,
                    title=body.title or previous['title'], start=start, end=end, origin='pasted',
                    source_url=previous.get('sourceUrl'), seconds=previous.get('seconds'),
                    media=body.media if 'media' in body.model_fields_set else previous.get('media'),
                    variety=previous.get('variety'), segments=segments,
                    source_import=provenance,
                    revision_of=body.sourceRef.model_dump(), revision_number=previous.get('revisionNumber', 1) + 1,
                    revision_reason=body.reason, anchor_status=status)
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
            value = insert_source(conn, uid, scope, value, at)
            result = source_result(conn, uid, body.tenantId, body.requestId, value, at)
            result['revision'] = {'previousSourceRef': body.sourceRef.model_dump(), 'revisionNumber': value['revisionNumber'],
                                  'anchor': {'status': status, 'selectionStart': start, 'selectionEnd': end},
                                  'oldEvidencePreserved': True}
            remember(conn, uid, scope, body.requestId, request_hash, result, at)
            conn.commit()
            return result

    @app.post(prefix + '/sources/exposure')
    def record_source_exposure(body: SourceExposure, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        request_hash = digest({'operation': 'source-exposure', 'body': body.model_dump()})
        rate('circuit-source-exposure', uid, 1200, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            value = checked_source_ref(conn, uid, scope, body.sourceRef)
            if body.observedAt is not None and body.observedAt > at + 300000:
                raise HTTPException(422, 'An exposure cannot be reported more than five minutes in the future.')
            if body.kind.startswith('playback-'):
                media = value.get('media')
                if not media or body.mediaRef != {k: media[k] for k in ('id', 'version')}:
                    raise HTTPException(422, 'Playback exposure must name this source’s actual media asset.')
            elif body.mediaRef is not None:
                raise HTTPException(422, 'A text/help exposure does not claim a media playback.')
            if conn.execute('SELECT COUNT(*) FROM circuit_exposures WHERE owner_user_id=?', (uid,)).fetchone()[0] >= MAX_EVENTS:
                raise HTTPException(409, 'Source exposure history is full. Export before clearing it; no events were discarded.')
            identifier = str(uuid.uuid4())
            destination = value.get('bridge', {}).get('destinationRef', {}).get('contentId')
            exposure = {'id': identifier, 'sourceRef': body.sourceRef.model_dump(), 'kind': body.kind,
                        'mediaRef': body.mediaRef, 'positionSeconds': body.positionSeconds,
                        'observedAt': body.observedAt, 'at': at, 'receivedAt': at,
                        'timeBasis': 'server-received-conservative-exposure-bound',
                        'observationBasis': 'client-observed-action', 'knowledgeClaim': None, 'attentionClaim': None}
            conn.execute('INSERT INTO circuit_exposures VALUES(?,?,?,?,?,?,?)',
                         (identifier, uid, scope, value['contentId'], destination, canonical(exposure), at))
            result = {'exposureId': identifier, 'receivedAt': at, 'sourceRef': body.sourceRef.model_dump(),
                      'learningEvidenceCreated': False, 'knowledgeClaim': None}
            remember(conn, uid, scope, body.requestId, request_hash, result, at)
            conn.commit()
            return result

    @app.post(prefix + '/sources/bridge')
    def open_bridge(body: SourceBridge, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        request_hash = digest({'operation': 'source-bridge', 'body': command_body(body)})
        rate('circuit-source-bridge', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            destination = checked_source_ref(conn, uid, scope, body.sourceRef, body.returnPosition)
            analysis = analyze_source(destination)
            segment = next((s for s in analysis['analysis']['segments'] if s['id'] == body.segmentId), None)
            if segment is None:
                raise HTTPException(404, 'This segment is not part of the recorded source revision.')
            if len(segment['text'].encode('utf-16-le')) // 2 > 600:
                raise HTTPException(422, 'Choose a shorter segment for this preparation.')
            position = {'selectionStart': segment['start'], 'selectionEnd': segment['end'],
                        'seconds': int(segment['startSeconds']) if segment['startSeconds'] is not None else destination.get('seconds')}
            if body.returnPosition is not None:
                position = body.returnPosition.model_dump()
            else:
                saved_workspace = workspace_output(conn, uid, body.tenantId)['workspace']
                if saved_workspace.get('sourceRef') == body.sourceRef.model_dump():
                    position = saved_workspace['position']
            bridge = {'destinationRef': body.sourceRef.model_dump(), 'position': position,
                      'segmentId': body.segmentId, 'learningClaim': None}
            excerpt = segment['text']
            timed = [{**{k: segment[k] for k in ('id', 'startSeconds', 'endSeconds', 'timingStatus')},
                      'start': 0, 'end': len(excerpt.encode('utf-16-le')) // 2}]
            value = build_private_source(language=destination['language'], text=excerpt,
                title='A part of ' + destination['title'][:80], start=0, end=len(excerpt.encode('utf-16-le')) // 2,
                source_url=destination.get('sourceUrl'), seconds=int(segment['startSeconds']) if segment['startSeconds'] is not None else destination.get('seconds'), media=destination.get('media'),
                variety=destination.get('variety'), segments=timed, bridge=bridge)
            value = insert_source(conn, uid, scope, value, at)
            result = {**source_result(conn, uid, body.tenantId, body.requestId, value, at), 'bridge': bridge}
            remember(conn, uid, scope, body.requestId, request_hash, result, at)
            conn.commit()
            return result

    @app.post(prefix + '/keep')
    def keep(body: Keep, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        request_hash = digest({'operation': 'keep', 'body': command_body(body)})
        rate('circuit-keep', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            if body.tenantId is not None:
                raise HTTPException(422, 'Saved moments are personal. Keep this source in the personal scope; team evidence stays separate.')
            private = source(conn, uid, scope, body.contentId)
            if private and private.get('anchorStatus') == 'needs-review':
                raise HTTPException(422, 'Select an occurrence in the corrected text before keeping it. The original saved occurrence is intact.')
            scene = next((x for x in catalogue()['scenes'] if x['contentId'] == body.contentId), None)
            history = [json.loads(row['payload']) for row in conn.execute('SELECT payload FROM content_events WHERE user_id=?', (uid,)).fetchall()]
            previous = next((e for e in history if e.get('kind') == 'moment' and e['contentId'] == body.contentId and e['moment']['action'] == 'keep'), None)
            if not private and not scene and not previous:
                raise HTTPException(404, 'This source is unavailable in this account.')
            saved_source = None
            if body.contentId.startswith('moment:own:'):
                if previous:
                    saved_source = previous['moment']['source']
                else:
                    excerpt = private.get('selectedText', private['text'])
                    if len(excerpt.encode('utf-16-le')) // 2 > 600:
                        raise HTTPException(422, 'Select an excerpt of at most 600 UTF-16 units to keep. Your source remains intact.')
                    saved_source = {k: private[k] for k in ('pieceId', 'origin', 'title', 'text', 'language', 'offset', 'seconds')}
                    saved_source['text'] = excerpt
            event = {'id': body.requestId, 'kind': 'moment', 'contentId': body.contentId, 'version': 1, 'at': at,
                     'moment': {'schemaVersion': 1, 'userId': uid, 'action': 'keep', 'mode': body.mode, 'source': saved_source}}
            validate_event(event)
            _authorize_evidence(conn, uid, event)
            validate_moment_sequence([*history, event])
            if conn.execute('SELECT COUNT(*) FROM content_events WHERE user_id=?', (uid,)).fetchone()[0] >= MAX_EVENTS:
                raise HTTPException(409, 'Progress history is full. Existing evidence is intact.')
            if conn.execute('SELECT 1 FROM content_events WHERE user_id=? AND event_id=?', (uid, event['id'])).fetchone():
                raise HTTPException(409, 'This request ID already identifies another evidence event.')
            conn.execute('INSERT INTO content_events VALUES(?,?,?,?,?,?)', (uid, event['id'], event['contentId'], 1, canonical(event), at))
            projected = run_worker({'op': 'moments', 'actor': {'userId': uid, 'tenantId': None},
                                    'now': at, 'events': [*history, event]})
            kept = next(row for row in projected['moments'] if row['id'] == body.contentId)
            result = {'contentId': body.contentId, 'accepted': [event['id']], 'mode': body.mode,
                      'knowledgeClaim': None, 'scheduleOwner': 'existing-moments',
                      'dueAt': kept['dueAt']}
            remember(conn, uid, scope, body.requestId, request_hash, result, at)
            conn.commit()
        return result

    @app.post(prefix + '/prepare')
    def prepare(body: Preparation, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        request_hash = digest({'operation': 'prepare', 'body': command_body(body)})
        rate('circuit-prepare', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            if body.mode == 'live' and conn.execute("SELECT 1 FROM circuit_interventions WHERE owner_user_id=? AND scope=? AND mode='live' AND status='prepared' AND expires_at>?", (uid, scope, at)).fetchone():
                raise HTTPException(409, 'An intervention is already pending. Reconsider or cancel it first.')
            decision, frozen = evaluate(conn, uid, body, at)
            content_id = frozen['contentId']
            intervention_id = str(uuid.uuid4())
            candidates = [candidate['id'] for candidate in decision['candidates']]
            conn.execute('INSERT INTO circuit_interventions(id,owner_user_id,scope,session_id,content_id,language,mode,status,revision,created_at,execute_after,expires_at,candidate_ids,implementation_hash,context,requested) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', (
                intervention_id, uid, scope, body.sessionId, content_id, body.language,
                body.mode, 'prepared', 1, at, at + body.executionAfterMs,
                at + body.expiresAfterMs, canonical(candidates), implementation_hash(),
                canonical(body.context.model_dump()), int(body.context.requested),
            ))
            receipt = record(conn, uid, scope, intervention_id, 'prepare', at, decision, frozen)
            conn.execute('UPDATE circuit_interventions SET last_decision_id=? WHERE id=?', (receipt['id'], intervention_id))
            result = {'intervention': intervention_output(stored_intervention(conn, uid, intervention_id)), 'decision': receipt}
            remember(conn, uid, scope, body.requestId, request_hash, result, at)
            conn.commit()
        return result

    def transition(intervention_id, body, operation, session):
        uid, at = session['user_id'], now_ms()
        request_hash = digest({'operation': operation, 'interventionId': intervention_id, 'body': command_body(body)})
        if operation != 'cancel':
            # Rate accounting uses its own write transaction; perform it before
            # the atomic lifecycle transaction. Expiry needs no inference slot.
            with connection() as check:
                needs_inference = at < stored_intervention(check, uid, intervention_id)['expires_at']
            if needs_inference:
                rate('circuit-command', uid, 600, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            item = stored_intervention(conn, uid, intervention_id)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            if item['revision'] != body.expectedRevision:
                raise HTTPException(409, 'This pending intervention changed. Reload before acting.')
            if item['status'] != 'prepared':
                raise HTTPException(409, 'This intervention has already finished. Nothing was delivered again.')
            current_intents = authorize(conn, uid, item['scope'] or None)
            prepared = conn.execute("SELECT inputs FROM circuit_decisions WHERE intervention_id=? AND owner_user_id=? AND stage='prepare' ORDER BY decided_at LIMIT 1", (intervention_id, uid)).fetchone()
            prepared_refs = json.loads(prepared['inputs']).get('intentRefs') if prepared else None
            goal_changed = prepared_refs != context_refs(current_intents)
            goal_change_reason = 'goal-changed-since-preparation'
            selected_intent = current_intents.get('immediateIntent')
            if goal_changed and selected_intent and not item['requested']:
                constraint_provenance = selected_intent.get('provenance', {}).get('fields', {}).get('constraints', {})
                restrictions = {v.strip().lower() for v in selected_intent.get('constraints', [])}
                if constraint_provenance.get('status') == 'explicit' and restrictions & {'no interruptions', 'do not interrupt', 'no-interruptions'}:
                    # Keep the established, more specific reason for an
                    # explicit opt-out while cancelling without inference.
                    goal_change_reason = 'goal-excludes-interruptions'
            terminal_gate = ('learner-cancelled' if operation == 'cancel' else
                             'preparation-expired' if at >= item['expires_at'] else
                             goal_change_reason if goal_changed else None)
            if terminal_gate:
                # The right to stop never depends on successful inference,
                # source availability, matching UI flags, or an unchanged build.
                pref = preferences(conn, uid, item['scope'])
                result_snapshot = {
                    'schemaVersion': 1, 'policyVersion': 'circuit-lifecycle-v1',
                    'modelVersion': None, 'asOf': at,
                    'selected': {'candidateId': 'continue', 'action': 'continue',
                                 'estimatedSeconds': 0, 'reasonCodes': [terminal_gate]},
                    'candidates': [], 'context': body.context.model_dump(),
                    'burden': burden(conn, uid, item['scope'], item['session_id'], at),
                    'learningGain': None,
                }
                frozen = {'commandOnly': terminal_gate, 'commandResult': result_snapshot,
                          'eventManifest': [], 'sourceRef': None,
                          'preferencesRevision': pref['revision'], 'intentRefs': context_refs(current_intents), 'postGate': terminal_gate}
                # Closing one existing pending item must remain possible when
                # ordinary inference history or rate budgets are exhausted.
                # Each item can reach a terminal state only once.
                receipt = record(conn, uid, item['scope'], intervention_id, operation, at, result_snapshot, frozen, terminal=True)
                status = 'expired' if terminal_gate == 'preparation-expired' else 'cancelled'
                conn.execute('UPDATE circuit_interventions SET status=?,revision=revision+1,last_decision_id=? WHERE id=?',
                             (status, receipt['id'], intervention_id))
                result = {'intervention': intervention_output(stored_intervention(conn, uid, intervention_id)),
                          'decision': receipt, 'learningEvidenceCreated': False}
                remember(conn, uid, item['scope'], body.requestId, request_hash, result, at, terminal=True)
                conn.commit()
                return result
            if item['implementation_hash'] != implementation_hash():
                raise HTTPException(409, 'The decision implementation changed. Cancel this preparation and prepare again.')
            context = body.context.model_dump()
            # A proactive preparation cannot be relabeled as user-requested at
            # delivery to evade its burden budget. Make a new requested plan.
            if context['requested'] != bool(item['requested']):
                raise HTTPException(409, 'Requested and unsolicited interventions have distinct lifecycles.')
            request = SnapshotRequest(language=item['language'], contentId=item['content_id'],
                                      sessionId=item['session_id'], tenantId=item['scope'] or None,
                                      context=body.context)
            gate = None
            if at < item['execute_after']:
                gate = 'execution-not-yet-eligible'
            decision, frozen = evaluate(conn, uid, request, at, json.loads(item['candidate_ids']), gate)
            selected = decision['selected']
            status, delivered_at, seconds = 'prepared', None, 0
            if operation == 'deliver' and gate != 'execution-not-yet-eligible':
                if item['mode'] == 'shadow':
                    status = 'shadowed'
                elif selected['action'] in ('continue', 'defer'):
                    status = 'cancelled'
                else:
                    status, delivered_at = 'delivered', at
                    seconds = int(selected.get('estimatedSeconds', 0))
            receipt = record(conn, uid, item['scope'], intervention_id, operation, at, decision, frozen)
            conn.execute('UPDATE circuit_interventions SET status=?,revision=revision+1,last_decision_id=?,context=?,delivered_at=?,estimated_seconds=? WHERE id=?',
                         (status, receipt['id'], canonical(context), delivered_at, seconds, intervention_id))
            result = {'intervention': intervention_output(stored_intervention(conn, uid, intervention_id)), 'decision': receipt,
                      'learningEvidenceCreated': False}
            remember(conn, uid, item['scope'], body.requestId, request_hash, result, at)
            conn.commit()
        return result

    @app.post(prefix + '/interventions/{intervention_id}/evaluate')
    def reevaluate(intervention_id: str, body: Lifecycle, session=Depends(authenticated)):
        return transition(intervention_id, body, 'evaluate', session)

    @app.post(prefix + '/interventions/{intervention_id}/deliver')
    def deliver(intervention_id: str, body: Lifecycle, session=Depends(authenticated)):
        return transition(intervention_id, body, 'deliver', session)

    @app.post(prefix + '/interventions/{intervention_id}/cancel')
    def cancel(intervention_id: str, body: Cancellation, session=Depends(authenticated)):
        return transition(intervention_id, body, 'cancel', session)

    @app.get(prefix + '/interventions/{intervention_id}')
    def get_intervention(intervention_id: str, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            return {'intervention': intervention_output(stored_intervention(conn, session['user_id'], intervention_id))}

    @app.get(prefix + '/decisions/{decision_id}')
    def get_decision(decision_id: str, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            return receipt_output(stored_receipt(conn, session['user_id'], decision_id))

    @app.post(prefix + '/decisions/{decision_id}/replay')
    def replay(decision_id: str, body: Empty, session=Depends(authenticated)):
        uid = session['user_id']
        with connection() as conn:
            conn.execute('BEGIN')
            stored = stored_receipt(conn, uid, decision_id)
            frozen = json.loads(stored['inputs'])
            if frozen.get('commandOnly'):
                result = compact_result(frozen['commandResult'])
                return {'decisionId': decision_id, 'matched': digest(result) == stored['result_hash'],
                        'inputManifestValid': True, 'policyVersion': stored['policy_version'],
                        'result': result, 'replayedAt': now_ms(), 'originalDecisionAt': stored['decided_at']}
            if stored['implementation_hash'] != implementation_hash():
                raise HTTPException(409, 'This receipt requires its recorded implementation version. The historical result remains available.')
            events = []
            for expected in frozen['eventManifest']:
                row = conn.execute('SELECT payload,received_at FROM content_events WHERE user_id=? AND event_id=?', (uid, expected['eventId'])).fetchone()
                if not row:
                    raise HTTPException(410, 'A required observation was deleted. Replay cannot reconstruct it.')
                event = json.loads(row['payload'])
                if digest(event) != expected['payloadHash'] or row['received_at'] != expected['availableAt'] or event['at'] != expected['occurredAt']:
                    raise HTTPException(409, 'An input no longer matches its recorded identity.')
                events.append(event)
            exposure_values = []
            for expected in frozen.get('exposureManifest', []):
                row = conn.execute('SELECT payload,received_at FROM circuit_exposures WHERE owner_user_id=? AND scope=? AND id=?',
                                   (uid, stored['scope'], expected['exposureId'])).fetchone()
                if row is None:
                    raise HTTPException(410, 'A recorded source exposure was deleted; replay cannot reconstruct it.')
                exposure = json.loads(row['payload'])
                if digest(exposure) != expected['payloadHash'] or row['received_at'] != expected['receivedAt']:
                    raise HTTPException(409, 'A source exposure no longer matches its recorded identity.')
                exposure_values.append(exposure)
            worker = {key: value for key, value in frozen.items() if key not in {'eventManifest', 'exposureManifest', 'sourceRef', 'preferencesRevision', 'intentRefs', 'postGate'}}
            worker['events'] = events
            worker['sourceExposures'] = exposure_values
            if frozen['sourceRef']:
                private = source(conn, uid, stored['scope'], frozen['sourceRef']['contentId'])
                if private is None:
                    raise HTTPException(410, 'The recorded source was deleted.')
                if digest(private) != frozen['sourceRef']['hash']:
                    raise HTTPException(409, 'The source no longer matches its recorded version.')
                worker['source'] = private
            result = compact_result(apply_gate(run_worker(worker), frozen['postGate']))
        return {'decisionId': decision_id, 'matched': digest(result) == stored['result_hash'],
                'inputManifestValid': True, 'policyVersion': stored['policy_version'],
                'result': result, 'replayedAt': now_ms(), 'originalDecisionAt': stored['decided_at']}

    @app.get(prefix + '/saved')
    def saved(language: str | None = None, tenantId: str | None = Query(default=None, pattern=TENANT),
              offset: int = Query(default=0, ge=0), limit: int = Query(default=100, ge=1, le=100),
              session=Depends(authenticated)):
        uid, scope, at = session['user_id'], tenantId or '', now_ms()
        with connection() as conn:
            conn.execute('BEGIN')
            authorize(conn, uid, tenantId)
            if language is not None:
                language_checked(language)
            events, _ = available_events(conn, uid, tenantId, at)
            projected = run_worker({'op': 'moments', 'actor': {'userId': uid, 'tenantId': tenantId}, 'now': at, 'events': events})
            scenes = {row['contentId']: row for row in catalogue()['scenes']}
            items = []
            for moment in projected['moments']:
                content_id = moment['id']
                item_source = source(conn, uid, scope, content_id) or scenes.get(content_id)
                if item_source is None:
                    item_source = next((e['moment'].get('source') for e in events if e.get('kind') == 'moment'
                                        and e['contentId'] == content_id and e['moment']['action'] == 'keep'), None)
                if not item_source or language and item_source['language'] != language:
                    continue
                excerpt = item_source.get('selectedText') or item_source.get('phrase') or item_source.get('text', '')
                preview = {key: item_source[key] for key in ('language', 'title', 'offset', 'endOffset', 'pieceId') if key in item_source}
                preview.update({'contentId': content_id, 'text': excerpt[:600], 'previewOnly': True})
                items.append({'contentId': content_id, 'language': item_source['language'],
                              'title': item_source['title'], 'text': excerpt[:600], 'phrase': item_source.get('phrase') or item_source.get('selectedText'),
                              'mode': moment['mode'], 'dueAt': moment['dueAt'], 'source': preview,
                              'practiceAvailable': bool(scenes.get(content_id, {}).get('reviewedTasks'))})
        return {'items': items[offset:offset + limit], 'total': len(items),
                'nextOffset': offset + limit if offset + limit < len(items) else None,
                'languages': catalogue()['languages']}

    def attempt_row(conn, uid, attempt_id):
        row = conn.execute('SELECT * FROM circuit_attempts WHERE id=? AND owner_user_id=?', (attempt_id, uid)).fetchone()
        if row is None:
            raise HTTPException(404, 'This check is unavailable in this account.')
        authorize(conn, uid, row['scope'] or None)
        return row

    def attempt_output(row, payload=None):
        value = payload if payload is not None else json.loads(row['payload'])
        return {'id': row['id'], 'revision': row['revision'], 'status': row['status'],
                'contentId': row['content_id'], 'language': row['language'], 'readOnly': value['readOnly'],
                'task': value['task'], 'supports': list(value['revealed'].values()),
                'playbackRecorded': value['playback'], 'result': value.get('result'),
                'decisionId': value.get('decisionId'), 'playbackEvents': value.get('playbackEvents', []),
                'playbackObservation': 'client-reported-player-events-not-attention'}

    def history_for(conn, uid):
        return [json.loads(row['payload']) for row in conn.execute('SELECT payload FROM content_events WHERE user_id=?', (uid,))]

    def append_practice_event(conn, uid, value, history, observation, at, **extra):
        # This is the existing event envelope, not a second inference model.
        # All events and their frozen cue snapshot go through its validator.
        moment = max(at, value['clock'] + 1)
        cycle = {**value['base'], 'parentEventId': value['parentEventId'],
                 'observation': observation, 'support': None, 'supportSnapshot': [],
                 'response': None, 'scoring': None, 'responseModality': 'none', **extra}
        event = {'id': str(uuid.uuid4()), 'contentId': cycle['mediaRef']['id'],
                 'version': cycle['mediaRef']['version'], 'kind': 'support-cycle', 'at': moment, 'cycle': cycle}
        validate_event(event)
        _authorize_evidence(conn, uid, event)
        validate_support_sequence([*history, event])
        if len(history) >= MAX_EVENTS:
            raise HTTPException(409, 'Progress history is full. Existing evidence remains intact.')
        conn.execute('INSERT INTO content_events VALUES(?,?,?,?,?,?)',
                     (uid, event['id'], event['contentId'], event['version'], canonical(event), at))
        history.append(event)
        value['clock'], value['parentEventId'] = moment, event['id']
        return event

    @app.post(prefix + '/practice/start')
    def start_practice(body: PracticeStart, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        request_hash = digest({'operation': 'practice-start', 'body': command_body(body)})
        rate('circuit-practice', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            requested = SnapshotRequest(language=body.language, contentId=body.contentId,
                                        sessionId=body.sessionId, tenantId=body.tenantId,
                                        context=Context(goalMode='understand' if body.readOnly else 'practice', requested=True,
                                                        clientCapabilities=body.context.clientCapabilities,
                                                        timeBudgetSeconds=body.context.timeBudgetSeconds))
            snapshot, frozen = evaluate(conn, uid, requested, at)
            candidate = next((c for c in snapshot['candidates'] if c.get('taskRef') == body.taskRef.model_dump()), None)
            if candidate is None or not body.readOnly and (not candidate['eligible'] or frozen['postGate']):
                raise HTTPException(422, 'This check is not available for the current source and choices.')
            if body.readOnly and body.context.timeBudgetSeconds is not None:
                # An explicit remaining-time request also constrains its help
                # entry. Ordinary requested help is independent of unsolicited
                # burden and stays available when no such ceiling was supplied.
                matching_help = [c for c in snapshot['candidates']
                                 if c['action'] in ('hint', 'explain') and c['eligible']
                                 and (c.get('delivery') or {}).get('taskRef') == body.taskRef.model_dump()]
                if not matching_help:
                    raise HTTPException(422, 'This help does not fit the available time and current source.')
            task = run_worker({'op': 'task', 'taskRef': body.taskRef.model_dump()})
            if task['language'] != body.language:
                raise HTTPException(422, 'This check does not match the source language.')
            if task['responseModality'] == 'speech' and not body.readOnly:
                raise HTTPException(422, 'Scored speaking is not available for this check.')
            decision = record(conn, uid, scope, None, 'practice-start', at, snapshot, frozen)
            attempt_id = str(uuid.uuid4())
            value = {'task': task, 'readOnly': body.readOnly, 'clock': at - 1, 'decisionId': decision['id'],
                     'parentEventId': None, 'supports': {}, 'revealed': {}, 'playback': False, 'result': None,
                     'playbackEvents': [], 'capabilities': body.context.clientCapabilities.model_dump() if body.context.clientCapabilities else None,
                     'base': {'schemaVersion': 1, 'episodeId': str(uuid.uuid4()), 'attemptId': attempt_id,
                              'actor': {'userId': uid, 'tenantId': body.tenantId},
                              'intentRef': frozen['intentRefs']['immediateIntent'],
                              'organizationObjectiveRef': frozen['intentRefs']['organizationObjective'],
                              'mediaRef': task['mediaRef'], 'analysisRef': task['analysisRef'],
                              'targetIds': task['targetIds'], 'taskRef': task['taskRef'],
                              'taskType': task['taskType'], 'inputModality': task['inputModality'],
                              'condition': task['condition'], 'correction': None,
                              'modelVersion': SUPPORT_MODEL, 'selectionPolicyVersion': SUPPORT_POLICIES[-1]}}
            history = history_for(conn, uid)
            append_practice_event(conn, uid, value, history, 'encounter' if body.readOnly else 'task-presented', at)
            for support in task['supports']:
                descriptor = {key: support[key] for key in ('id', 'type', 'visibility', 'role')}
                event = append_practice_event(conn, uid, value, history, 'support-available', at, support=descriptor)
                value['supports'][support['id']] = {**descriptor, 'availableAt': event['at'], 'openedAt': None, 'usedAt': None, 'useBasis': None}
            conn.execute('INSERT INTO circuit_attempts VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
                         (attempt_id, uid, scope, frozen['contentId'], body.language, body.sessionId,
                          'open', 1, canonical(value), implementation_hash(), at, at))
            result = {'attempt': attempt_output(attempt_row(conn, uid, attempt_id)),
                      'decision': decision, 'requestedTaskRef': body.taskRef.model_dump(),
                      'recommendationFollowed': snapshot['selected'].get('taskRef') == body.taskRef.model_dump(),
                      'learningEvidenceCreated': False}
            remember(conn, uid, scope, body.requestId, request_hash, result, at)
            conn.commit()
        return result

    def practice_command(attempt_id, body, operation, session):
        uid, at = session['user_id'], now_ms()
        request_hash = digest({'operation': 'practice-' + operation, 'attemptId': attempt_id, 'body': command_body(body)})
        if operation != 'cancel':
            rate('circuit-practice', uid, 600, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = attempt_row(conn, uid, attempt_id)
            old = retry(conn, uid, body.requestId, request_hash)
            if old is not None:
                return old
            if row['revision'] != body.expectedRevision:
                raise HTTPException(409, 'This check changed. Reload it before continuing.')
            if row['status'] == 'cancelled' or row['status'] == 'answered' and operation != 'support':
                raise HTTPException(409, 'This check has finished. Its original answer is preserved.')
            value = json.loads(row['payload'])
            result, status = {}, row['status']
            if operation == 'cancel':
                status = 'cancelled'
            else:
                if row['implementation_hash'] != implementation_hash():
                    raise HTTPException(409, 'This check needs reopening after the update. Its evidence remains intact.')
                history = history_for(conn, uid)
                if operation == 'support':
                    cue = value['supports'].get(body.supportId)
                    if cue is None:
                        raise HTTPException(404, 'This help is unavailable for the current check.')
                    revealed = run_worker({'op': 'support', 'taskRef': value['task']['taskRef'], 'supportId': body.supportId})['support']
                    if cue['openedAt'] is None:
                        descriptor = {key: cue[key] for key in ('id', 'type', 'visibility', 'role')}
                        event = append_practice_event(conn, uid, value, history, 'support-opened', at, support=descriptor)
                        cue['openedAt'] = event['at']
                    value['revealed'][body.supportId] = revealed
                    result['support'] = revealed
                elif operation == 'playback':
                    if value['readOnly'] or value['task']['inputModality'] != 'auditory':
                        raise HTTPException(422, 'This check does not require an auditory playback record.')
                    descriptor = value['task'].get('playback')
                    if not descriptor or body.mediaRef.model_dump() != {k: descriptor[k] for k in ('id', 'version')} or body.kind != descriptor['kind']:
                        raise HTTPException(422, 'Playback must refer to this task’s exact authored media and renderer.')
                    observations = value.setdefault('playbackEvents', [])
                    if len(observations) >= 40:
                        raise HTTPException(409, 'Playback observation limit reached for this attempt. Your prior events remain intact.')
                    last = observations[-1] if observations else None
                    if body.event == 'completed' and (last is None or last['event'] != 'started' or body.positionMs <= 0):
                        raise HTTPException(422, 'A completed playback needs a matching observed start and positive elapsed playback time.')
                    if body.event == 'started' and any(e['event'] == 'started' for e in observations) and 'circuit-replay' not in value['supports']:
                        # This is observed assistance, not an invented answer or
                        # another knowledge response. A partial failed playback
                        # followed by another start is also a repeated stimulus.
                        descriptor = {'id': 'circuit-replay', 'type': 'replay', 'visibility': 'hidden', 'role': 'extra'}
                        available = append_practice_event(conn, uid, value, history, 'support-available', at, support=descriptor)
                        opened = append_practice_event(conn, uid, value, history, 'support-opened', at, support=descriptor)
                        value['supports']['circuit-replay'] = {**descriptor, 'availableAt': available['at'], 'openedAt': opened['at'], 'usedAt': None, 'useBasis': None}
                        value['revealed']['circuit-replay'] = {**descriptor, 'text': 'The same stimulus was played again during this attempt.'}
                    observations.append({'event': body.event, 'mediaRef': body.mediaRef.model_dump(), 'kind': body.kind,
                                         'positionMs': body.positionMs, 'receivedAt': at,
                                         'basis': 'client-observed-player-event', 'attentionClaim': None})
                    if body.event == 'completed':
                        # Replays are exposures too; never collapse a later replay
                        # into the first completion or treat it as a new response.
                        append_practice_event(conn, uid, value, history, 'playback', at)
                        value['playback'] = True
                elif operation == 'answer':
                    if value['readOnly']:
                        raise HTTPException(422, 'Reading with help is not a scored check.')
                    if value['task']['requiresPlayback'] and not value['playback']:
                        raise HTTPException(422, 'Finish playback before submitting this auditory check.')
                    response_modality = value['task']['responseModality']
                    if ('choice' in body.response) != (response_modality == 'choice'):
                        raise HTTPException(422, 'This response does not match the requested task.')
                    if response_modality == 'choice' and body.response['choice'] >= len(value['task'].get('options') or []):
                        raise HTTPException(422, 'Choose one of this check\'s displayed options.')
                    exposures, _ = source_exposures(conn, uid, row['scope'], row['content_id'], at)
                    recent_exposures = [e for e in exposures if at - e['at'] <= 30 * 60 * 1000]
                    if recent_exposures and 'source-support-exposure' not in value['supports']:
                        # Preserve actual source help/recording access across
                        # surfaces in the response's frozen assistance condition.
                        cue_type = 'earlier-answer' if any(e['kind'] in ('answer-reveal', 'lookup-opened') for e in recent_exposures) else 'replay'
                        descriptor = {'id': 'source-support-exposure', 'type': cue_type, 'visibility': 'hidden', 'role': 'extra'}
                        available = append_practice_event(conn, uid, value, history, 'support-available', at, support=descriptor)
                        opened = append_practice_event(conn, uid, value, history, 'support-opened', at, support=descriptor)
                        value['supports']['source-support-exposure'] = {**descriptor, 'availableAt': available['at'], 'openedAt': opened['at'], 'usedAt': None, 'useBasis': None}
                        value['revealed']['source-support-exposure'] = {**descriptor, 'text': 'Recent help or playback from this source is recorded with this answer.'}
                        value['sourceExposureIds'] = [e['id'] for e in recent_exposures]
                    for event in history:
                        cycle = event.get('cycle', {})
                        correction = cycle.get('correction')
                        if correction and cycle.get('actor') == value['base']['actor'] and correction['uses']['id'] == value['task']['analysisRef']['id'] and correction['uses']['version'] > value['task']['analysisRef']['version']:
                            raise HTTPException(409, 'This exercise was corrected while open. Reopen the current version before answering.')
                    scoring = run_worker({'op': 'score', 'taskRef': value['task']['taskRef'],
                                          'analysisRef': value['task']['analysisRef'], 'response': body.response})['scoring']
                    event = append_practice_event(conn, uid, value, history, 'response', at,
                                                  response=body.response, responseModality=response_modality, scoring=scoring,
                                                  supportSnapshot=sorted(value['supports'].values(), key=lambda x: x['id']))
                    fresh = SnapshotRequest(language=row['language'], contentId=row['content_id'],
                                            sessionId=row['session_id'], tenantId=row['scope'] or None,
                                            context=Context(goalMode='practice', requested=True,clientCapabilities=value.get('capabilities')))
                    snapshot, _ = evaluate(conn, uid, fresh, max(at, event['at']))
                    estimate = next((e for e in snapshot['belief']['estimates'] if event['id'] in e['eventIds']), None)
                    value['result'] = {'scoring': scoring, 'independent': estimate['independent'] if estimate else False,
                                       'assistance': estimate['assistance'] if estimate else None,
                                       'admitted': estimate is not None, 'eventId': event['id'], 'learningClaim': None}
                    result.update({'result': value['result'], 'snapshot': snapshot})
                    status = 'answered'
            conn.execute('UPDATE circuit_attempts SET status=?,revision=revision+1,payload=?,updated_at=? WHERE id=?',
                         (status, canonical(value), at, attempt_id))
            result['attempt'] = attempt_output(attempt_row(conn, uid, attempt_id), value)
            result['learningEvidenceCreated'] = operation == 'answer'
            remember(conn, uid, row['scope'], body.requestId, request_hash, result, at, terminal=operation == 'cancel')
            conn.commit()
        return result

    @app.get(prefix + '/practice/{attempt_id}')
    def read_attempt(attempt_id: str, session=Depends(authenticated)):
        with connection() as conn:
            return {'attempt': attempt_output(attempt_row(conn, session['user_id'], attempt_id))}

    @app.post(prefix + '/practice/{attempt_id}/support')
    def reveal_practice(attempt_id: str, body: PracticeSupport, session=Depends(authenticated)):
        return practice_command(attempt_id, body, 'support', session)

    @app.post(prefix + '/practice/{attempt_id}/playback')
    def playback_practice(attempt_id: str, body: PracticePlayback, session=Depends(authenticated)):
        return practice_command(attempt_id, body, 'playback', session)

    @app.post(prefix + '/practice/{attempt_id}/answer')
    def answer_practice(attempt_id: str, body: PracticeAnswer, session=Depends(authenticated)):
        return practice_command(attempt_id, body, 'answer', session)

    @app.post(prefix + '/practice/{attempt_id}/cancel')
    def cancel_practice(attempt_id: str, body: PracticeCommand, session=Depends(authenticated)):
        return practice_command(attempt_id, body, 'cancel', session)

    @app.get(prefix + '/tasks/{task_id}')
    def task(task_id: str, version: int = Query(default=1, ge=1, le=1000000), session=Depends(authenticated)):
        return run_worker({'op': 'task', 'taskRef': {'id': task_id, 'version': version}})

    @app.get(prefix + '/tasks/{task_id}/supports/{support_id}')
    def support(task_id: str, support_id: str, version: int = Query(default=1, ge=1, le=1000000), session=Depends(authenticated)):
        return run_worker({'op': 'support', 'taskRef': {'id': task_id, 'version': version}, 'supportId': support_id})

    @app.get(prefix + '/export')
    def export(tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        from research_backend import export_research
        from lexa_backend import export_lexa
        uid, scope = session['user_id'], tenantId or ''
        with connection() as conn:
            conn.execute('BEGIN')
            authorize(conn, uid, tenantId)
            data = {'schemaVersion': 1, 'ownerUserId': uid, 'tenantId': tenantId, 'exportedAt': now_ms(),
                    'preferences': preferences(conn, uid, scope)}
            for name in ('inputs', 'interventions', 'decisions', 'attempts', 'workspaces', 'exposures'):
                data[name] = [dict(row) for row in conn.execute('SELECT * FROM circuit_' + name + ' WHERE owner_user_id=? AND scope=?', (uid, scope)).fetchall()]
            data['evidenceEvents'], _ = available_events(conn, uid, tenantId, now_ms())
            data['research'] = export_research(conn, uid, scope)
            data['lexa'] = export_lexa(conn, uid, scope)
        return data

    @app.delete(prefix + '/history')
    def clear(body: DeleteHistory, session=Depends(authenticated)):
        from research_backend import clear_research
        from lexa_backend import clear_lexa
        uid, scope = session['user_id'], body.tenantId or ''
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authorize(conn, uid, body.tenantId)
            clear_research(conn, uid, scope)
            clear_lexa(conn, uid, scope)
            for name in ('commands', 'decisions', 'interventions', 'attempts', 'inputs', 'preferences', 'workspaces', 'exposures'):
                conn.execute('DELETE FROM circuit_' + name + ' WHERE owner_user_id=? AND scope=?', (uid, scope))
            conn.commit()
        return {'ok': True, 'retainsEvidence': True,
                'detail': 'Circuit preparations, receipts, sources, workspaces and settings were deleted. Existing goals, saved items and learning evidence remain in their original stores. Account deletion removes all account-owned records.'}
