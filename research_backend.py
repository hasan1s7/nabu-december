"""Additive owner-scoped graph, joint evidence and planning service.

The maintained JavaScript models perform all linguistic/inference work. SQLite
stores immutable observations and interpretation receipts separately. Authored
unreviewed exercises may be scored only in explicitly synthetic fixture mode;
ordinary imports keep useful unscored rehearsal and existing reviewed attempts.
"""
from __future__ import annotations

from copy import deepcopy
import hashlib
import json
import time
from typing import Literal
import uuid

from fastapi import Depends, HTTPException, Query, Request
from pydantic import Field, model_validator

from circuit_backend import (Model, SourceReference, SourcePosition, Preferences,
                             IDENTIFIER, TENANT, catalogue, language_checked)
from circuit_runtime import canonical, digest, run_worker, implementation_hash

SCHEMA = """
CREATE TABLE IF NOT EXISTS research_analyses (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, content_id TEXT NOT NULL, source_version INTEGER NOT NULL,
 language TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL,
 payload_hash TEXT NOT NULL, assessment_mode TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS research_analysis_owner ON research_analyses(owner_user_id,scope,content_id);
CREATE TABLE IF NOT EXISTS research_attempts (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, analysis_id TEXT NOT NULL, session_id TEXT NOT NULL,
 status TEXT NOT NULL, revision INTEGER NOT NULL, created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS research_observations (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, analysis_id TEXT NOT NULL, event_key TEXT NOT NULL,
 occurred_at INTEGER NOT NULL, received_at INTEGER NOT NULL, payload TEXT NOT NULL,
 payload_hash TEXT NOT NULL, UNIQUE(owner_user_id,scope,analysis_id,event_key));
CREATE INDEX IF NOT EXISTS research_observation_owner ON research_observations(owner_user_id,scope,analysis_id,received_at);
CREATE TABLE IF NOT EXISTS research_receipts (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, analysis_id TEXT NOT NULL, kind TEXT NOT NULL,
 created_at INTEGER NOT NULL, inputs TEXT NOT NULL, result TEXT NOT NULL,
 result_hash TEXT NOT NULL, implementation_hash TEXT NOT NULL, supersedes TEXT);
CREATE TABLE IF NOT EXISTS research_plans (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, analysis_id TEXT NOT NULL, session_id TEXT NOT NULL,
 status TEXT NOT NULL, revision INTEGER NOT NULL, created_at INTEGER NOT NULL,
 execute_after INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 estimated_seconds REAL NOT NULL DEFAULT 0, requested INTEGER NOT NULL,
 delivered_at INTEGER, payload TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS research_plan_burden ON research_plans(owner_user_id,scope,session_id,status);
CREATE TABLE IF NOT EXISTS research_commands (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, request_id TEXT NOT NULL, request_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL, result TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,request_id));
"""

TABLES = ('commands', 'plans', 'receipts', 'observations', 'attempts', 'analyses')
MAX_RECORDS = 5000


def now_ms():
    return int(time.time() * 1000)


def research_call(operation, **payload):
    result = run_worker({'op': 'research', 'operation': operation, **payload})
    if result.get('valid') is not True:
        raise HTTPException(422, result.get('detail', 'The research contract is invalid.'))
    return result['result']


def clear_research(conn, uid, scope):
    for table in TABLES:
        conn.execute('DELETE FROM research_' + table + ' WHERE owner_user_id=? AND scope=?', (uid, scope))


def export_research(conn, uid, scope):
    return {'schemaVersion': 1, **{table: [dict(row) for row in conn.execute(
        'SELECT * FROM research_' + table + ' WHERE owner_user_id=? AND scope=?', (uid, scope))]
        for table in TABLES}}


def local_cancellation(inputs):
    return {'schemaVersion': 1, 'policyVersion': 'research-local-cancel-v1',
            'selected': {'candidateId': 'continue', 'action': 'no-intervention', 'itemIds': [],
                         'estimatedSeconds': 0, 'reasonCodes': ['learner-cancelled']},
            'cancelledAt': inputs['at'], 'sourceRef': inputs['sourceRef'],
            'runtimeRequired': False, 'learningEvidenceCreated': False}


class Command(Model):
    requestId: str = Field(pattern=IDENTIFIER)


class Analyze(Command):
    tenantId: str | None = Field(default=None, pattern=TENANT)
    sourceRef: SourceReference
    annotations: dict | None = None
    assessmentMode: Literal['unscored', 'synthetic-fixture'] = 'unscored'


class AnalysisRequest(Model):
    analysisId: str = Field(pattern=IDENTIFIER)


class Span(Model):
    start: int = Field(ge=0, le=100000)
    end: int = Field(ge=1, le=100000)

    @model_validator(mode='after')
    def nonempty(self):
        if self.start >= self.end:
            raise ValueError('A span must be nonempty.')
        return self


class Resolve(AnalysisRequest):
    span: Span
    sourceRevision: str | None = Field(default=None, max_length=160)


class Propose(AnalysisRequest):
    timeBudgetSeconds: int | None = Field(default=None, ge=0, le=7200)
    policy: Literal['v1', 'v2'] = 'v2'
    maxItems: int = Field(default=3, ge=1, le=8)
    requestedSupport: bool = False


class Snapshot(Command, AnalysisRequest):
    asOf: int | None = Field(default=None, ge=0, le=8640000000000000)


class ImportObservation(Command, AnalysisRequest):
    circuitAttemptId: str = Field(pattern=IDENTIFIER)


class AttemptStart(Command, AnalysisRequest):
    itemId: str = Field(min_length=1, max_length=512)
    sessionId: str = Field(pattern=IDENTIFIER)
    timeBudgetSeconds: int | None = Field(default=None, ge=0, le=7200)


class AttemptChange(Command):
    expectedRevision: int = Field(ge=1, le=1000000)


class AttemptAnswer(AttemptChange):
    response: str | None = Field(default=None, max_length=4000)
    outcome: Literal['response', 'skip'] = 'response'

    @model_validator(mode='after')
    def response_present(self):
        if self.outcome == 'response' and (self.response is None or not self.response.strip()):
            raise ValueError('A submitted response must be nonempty.')
        if self.outcome == 'skip' and self.response is not None:
            raise ValueError('Skipping is not a response.')
        return self


class PlanContext(Model):
    sourceRef: SourceReference
    position: SourcePosition | None = None
    requested: bool = False
    requestedAction: Literal['support', 'practice'] | None = None
    boundary: bool = False
    busy: bool = False
    timeBudgetSeconds: int | None = Field(default=None, ge=0, le=7200)

    @model_validator(mode='after')
    def explicit_request(self):
        if self.requestedAction is not None and not self.requested:
            raise ValueError('An action request must be explicit.')
        return self


class Prepare(Command, AnalysisRequest):
    sessionId: str = Field(pattern=IDENTIFIER)
    context: PlanContext
    policy: Literal['v1', 'v2', 'myopic'] = 'v2'
    executeAfterMs: int = Field(default=0, ge=0, le=86400000)
    expiresAfterMs: int = Field(default=300000, ge=1, le=86400000)

    @model_validator(mode='after')
    def window(self):
        if self.executeAfterMs >= self.expiresAfterMs:
            raise ValueError('Preparation must be ready before expiry.')
        return self


class Transition(AttemptChange):
    context: PlanContext


class Erase(Model):
    tenantId: str | None = Field(default=None, pattern=TENANT)
    confirmation: Literal['DELETE_MY_RESEARCH_DATA']


class Reinterpret(Command):
    targetModelVersion: Literal['nabu-joint-finite-v1']
    confirmReinterpretation: Literal[True]


def install_research(app, connection, authenticated, rate, read_intent_context, prefix='/api/research'):
    def authority(conn, session, request, scope):
        uid = session['user_id']
        # A second check under the write transaction closes the reset/revocation
        # race between FastAPI dependency evaluation and the actual mutation.
        if request.headers.get('x-nabu-account') != uid:
            raise HTTPException(409, 'Bind this request to the current Nabu account.')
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
            raise HTTPException(401, 'This account connection expired or was revoked.')
        return read_intent_context(conn, uid, scope or None)

    def row_for(conn, table, uid, identifier):
        row = conn.execute('SELECT * FROM research_' + table + ' WHERE owner_user_id=? AND id=?', (uid, identifier)).fetchone()
        if not row:
            raise HTTPException(404, 'This research record is unavailable in this account.')
        return row

    def bound(conn, table, uid):
        if conn.execute('SELECT COUNT(*) FROM research_' + table + ' WHERE owner_user_id=?', (uid,)).fetchone()[0] >= MAX_RECORDS:
            raise HTTPException(409, 'Research history reached its bound. Export it before clearing; no prior record was removed.')

    def retry(conn, uid, request_id, fingerprint):
        row = conn.execute('SELECT * FROM research_commands WHERE owner_user_id=? AND request_id=?', (uid, request_id)).fetchone()
        if row:
            if row['request_hash'] != fingerprint:
                raise HTTPException(409, 'This request ID already identifies different content.')
            return json.loads(row['result'])
        return None

    def remember(conn, uid, scope, body, fingerprint, result, at, terminal=False):
        if not terminal:
            bound(conn, 'commands', uid)
        conn.execute('INSERT INTO research_commands VALUES(?,?,?,?,?,?)',
                     (uid, scope, body.requestId, fingerprint, at, canonical(result)))
        return result

    def source(conn, uid, scope, ref):
        row = conn.execute('SELECT payload FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND content_id=?',
                           (uid, scope, ref.contentId)).fetchone()
        value = json.loads(row['payload']) if row else next((s for s in catalogue()['scenes'] if s['contentId'] == ref.contentId), None)
        if value is None:
            raise HTTPException(404, 'The source is unavailable in this account and workspace.')
        if value['version'] != ref.version or value['language'] != ref.language:
            raise HTTPException(409, 'The immutable source reference does not match.')
        return value

    def source_ref(analysis):
        return {'contentId': analysis['content_id'], 'version': analysis['source_version'], 'language': analysis['language']}

    def lineage(conn, uid, scope, value):
        prior, root, visited = None, value, set()
        while root.get('revisionOf'):
            identifier = root['revisionOf']['contentId']
            if identifier in visited or len(visited) >= 128:
                raise HTTPException(422, 'Source revision ancestry exceeds its explicit work bound.')
            visited.add(identifier)
            row = conn.execute('SELECT payload FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND content_id=?', (uid, scope, identifier)).fetchone()
            if row is None:
                raise HTTPException(409, 'The earlier source revision is unavailable; no replacement ancestry was invented.')
            root = json.loads(row['payload'])
            if prior is None:
                prior = root
        mappings = []
        if prior and prior.get('offset') is not None and prior.get('endOffset') is not None and prior.get('selectedText'):
            previous = {'sourceId': root['contentId'], 'revision': str(prior.get('revisionNumber', 1)),
                        'start': prior['offset'], 'end': prior['endOffset'], 'text': prior['selectedText']}
            target = None
            if value.get('anchorStatus') != 'needs-review' and value.get('offset') is not None and value.get('endOffset') is not None:
                target = {'sourceId': root['contentId'], 'revision': str(value.get('revisionNumber', 1)),
                          'start': value['offset'], 'end': value['endOffset'], 'text': value['selectedText']}
            mappings.append({'from': previous, 'to': target,
                             'status': 'unresolved' if target is None else 'exact' if previous['text'] == target['text'] else 'changed',
                             'provenance': {'source': value['contentId'], 'version': str(value['version']),
                                            'method': 'existing-versioned-source-correction', 'status': 'user-supplied'}})
        return root['contentId'], mappings

    def current_source(conn, uid, analysis):
        return conn.execute("SELECT 1 FROM circuit_inputs WHERE owner_user_id=? AND scope=? AND json_extract(payload,'$.revisionOf.contentId')=? LIMIT 1",
                            (uid, analysis['scope'], analysis['content_id'])).fetchone() is None

    def public_item(item):
        result = deepcopy(item)
        result.get('scoring', {}).pop('expected', None)
        return result

    def public_graph(graph):
        result = deepcopy(graph)
        result['exercises'] = [public_item(i) for i in result['exercises']]
        return result

    def analysis_output(row):
        data = json.loads(row['payload'])
        return {'id': row['id'], 'sourceRef': source_ref(row), 'createdAt': row['created_at'],
                'assessmentMode': row['assessment_mode'], 'graph': public_graph(data['graph']),
                'sourceHistory': data['sourceHistory'], 'hash': row['payload_hash'], 'productMode': None}

    def observation_rows(conn, uid, analysis, at):
        rows = conn.execute('SELECT * FROM research_observations WHERE owner_user_id=? AND scope=? AND analysis_id=? AND received_at<=? AND occurred_at<=? ORDER BY occurred_at,id',
                            (uid, analysis['scope'], analysis['id'], at, at)).fetchall()
        return [json.loads(r['payload']) for r in rows]

    def posterior(conn, uid, analysis, at):
        graph = json.loads(analysis['payload'])['graph']
        records = observation_rows(conn, uid, analysis, at)
        inputs = {'graph': graph, 'records': records, 'asOf': at}
        return research_call('posterior', **inputs), inputs

    def receipt(conn, uid, analysis, kind, inputs, result, at, supersedes=None, original_build=None):
        if kind != 'cancel':
            bound(conn, 'receipts', uid)
        identifier = str(uuid.uuid4())
        fingerprint = digest(result)
        conn.execute('INSERT INTO research_receipts VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                     (identifier, uid, analysis['scope'], analysis['id'], kind, at, canonical(inputs), canonical(result),
                      fingerprint, original_build if original_build is not None else implementation_hash(), supersedes))
        return {'id': identifier, 'kind': kind, 'createdAt': at, 'result': result, 'resultHash': fingerprint,
                'supersedes': supersedes, 'analysisId': analysis['id']}

    def goal_ref(context):
        return {key: {'id': context[key]['id'], 'revision': context[key]['revision']} if context.get(key) else None
                for key in ('immediateIntent', 'organizationObjective')}

    def goal_constraints(context):
        current = context.get('immediateIntent') or {}
        explicit = (current.get('provenance', {}).get('fields', {}).get('constraints', {}).get('status') == 'explicit')
        constraints = {s.strip().lower() for s in current.get('constraints', [])} if explicit else set()
        return {'practiceAllowed': not bool(constraints & {'no practice', 'avoid practice', 'no-practice', 'avoid-practice'}),
                'interruptionsAllowed': not bool(constraints & {'no interruptions', 'do not interrupt', 'no-interruptions'})}

    def planning_goal(graph, intent):
        current = intent.get('immediateIntent') or {}
        explicit = current.get('provenance', {}).get('fields', {})
        source_match = (current.get('sourceContent') or {}).get('id') == graph['source']['id']
        language_match = explicit.get('languages', {}).get('status') == 'explicit' and graph['source']['language'] in current.get('languages', [])
        if not source_match and not language_match:
            return None
        ids = {l['nodeId'] for item in graph['exercises'] for l in item['loadings']}
        counts = {identifier: sum(identifier in a['nodeIds'] for a in graph['analyses']) for identifier in ids}
        return {'nodeWeights': {identifier: 2 if source_match else 1 for identifier in ids},
                'frequencyWeights': {identifier: min(100, max(1, n)) for identifier, n in counts.items()},
                'utilityWeights': {}}

    def propose(conn, uid, analysis, body, at, intent):
        belief, _ = posterior(conn, uid, analysis, at)
        graph = json.loads(analysis['payload'])['graph']
        options = {'graph': graph, 'posterior': belief, 'observations': [r['observation'] for r in observation_rows(conn, uid, analysis, at)],
                   'timeBudgetSeconds': body.timeBudgetSeconds, 'policy': body.policy, 'maxItems': body.maxItems,
                   'requestedSupport': body.requestedSupport, 'now': at,
                   'allowUnreviewed': analysis['assessment_mode'] == 'synthetic-fixture'}
        goal = planning_goal(graph, intent)
        if goal is not None:
            options['goal'] = goal
        pref = conn.execute('SELECT payload FROM circuit_preferences WHERE owner_user_id=? AND scope=?', (uid, analysis['scope'])).fetchone()
        directions = (json.loads(pref['payload']) if pref else Preferences().model_dump())['directions']
        goal_item = intent.get('immediateIntent') or {}
        if not body.requestedSupport and goal_item.get('provenance', {}).get('fields', {}).get('modalities', {}).get('status') == 'explicit' and goal_item.get('modalities'):
            directions = [d for d in directions if d in goal_item['modalities']]
        options['allowedModalities'] = (['recognition'] if 'reading' in directions else []) + (['recall', 'production'] if 'writing' in directions else [])
        result = research_call('propose', **options)
        return result, belief

    @app.get(prefix + '/capabilities')
    def capabilities(request: Request, session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, '')
        return {'schemaVersion': 1, 'graph': True, 'jointPosterior': True, 'multiNodeLadder': True,
                'automaticDelivery': False, 'productionLexaSchemaAvailable': False, 'productMode': None,
                'newUnreviewedScoring': 'synthetic-fixture-only', 'humanLearningValidated': False}

    @app.post(prefix + '/sources/analyze')
    def analyze_source(body: Analyze, request: Request, session=Depends(authenticated)):
        uid, scope, at = session['user_id'], body.tenantId or '', now_ms()
        fingerprint = digest({'operation': 'analyze-source', 'body': body.model_dump()})
        rate('research-analyze', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, scope)
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            language_checked(body.sourceRef.language)
            value = source(conn, uid, scope, body.sourceRef)
            segments = []
            for s in value.get('segments') or []:
                segment = {k: s[k] for k in ('id', 'start', 'end')}
                if s.get('startSeconds') is not None and s.get('endSeconds') is not None:
                    segment.update(startMs=round(s['startSeconds'] * 1000), endMs=round(s['endSeconds'] * 1000),
                                   timingStatus='supplied' if s.get('timingStatus') == 'provided' else 'estimated')
                segments.append(segment)
            lineage_id, revision_mappings = lineage(conn, uid, scope, value)
            source_value = {'id': lineage_id, 'revision': str(value.get('revisionNumber', 1)), 'language': value['language'],
                            'text': value['text'], 'title': value['title'], 'kind': 'transcript' if segments else 'text',
                            'variety': value.get('variety'), 'segments': segments}
            # Source annotation is not an assessment-approval authority. All
            # supplied review claims are preserved in the draft but downscoped.
            annotations = deepcopy(body.annotations)
            if annotations is not None:
                def downscope(obj):
                    if isinstance(obj, dict):
                        if obj.get('status') == 'reviewed':
                            obj['status'] = 'user-supplied'
                        if obj.get('reviewStatus') == 'reviewed':
                            obj['reviewStatus'] = 'authored-unreviewed'
                        for child in obj.values():
                            downscope(child)
                    elif isinstance(obj, list):
                        for child in obj:
                            downscope(child)
                downscope(annotations)
            arguments = {'source': source_value, 'revisionMappings': revision_mappings}
            if annotations is not None:
                arguments['annotations'] = annotations
            graph = research_call('analyze', **arguments)
            if body.assessmentMode == 'synthetic-fixture' and (annotations is not None or not any(i['code'] == 'authored-unreviewed' for i in graph['issues'])):
                raise HTTPException(422, 'Synthetic scoring requires an exact built-in research fixture; supplied analyses stay unscored.')
            payload = {'graph': graph, 'submittedAnnotations': body.annotations,
                       'sourceHistory': {'revisionOf': value.get('revisionOf'), 'revisionNumber': value.get('revisionNumber', 1),
                                         'anchorStatus': value.get('anchorStatus'), 'oldEvidencePreserved': True}}
            identical = conn.execute('SELECT * FROM research_analyses WHERE owner_user_id=? AND scope=? AND content_id=? AND source_version=? AND payload_hash=? AND assessment_mode=? ORDER BY created_at LIMIT 1',
                                     (uid, scope, value['contentId'], value['version'], digest(payload), body.assessmentMode)).fetchone()
            if identical:
                result = {'analysis': analysis_output(identical), 'learningEvidenceCreated': False}
                remember(conn, uid, scope, body, fingerprint, result, at)
                conn.commit()
                return result
            bound(conn, 'analyses', uid)
            identifier = str(uuid.uuid4())
            conn.execute('INSERT INTO research_analyses VALUES(?,?,?,?,?,?,?,?,?,?)',
                         (identifier, uid, scope, value['contentId'], value['version'], value['language'], at,
                          canonical(payload), digest(payload), body.assessmentMode))
            result = {'analysis': analysis_output(row_for(conn, 'analyses', uid, identifier)), 'learningEvidenceCreated': False}
            remember(conn, uid, scope, body, fingerprint, result, at)
            conn.commit()
            return result

    def planning_inputs(conn, uid, analysis, context, session_id, intent, at, policy, prepared=None, cancelled=False):
        graph = json.loads(analysis['payload'])['graph']
        pref = conn.execute('SELECT * FROM circuit_preferences WHERE owner_user_id=? AND scope=?', (uid, analysis['scope'])).fetchone()
        permissions = json.loads(pref['payload']) if pref else Preferences().model_dump()
        budget = context.timeBudgetSeconds
        if prepared is not None and prepared['context']['timeBudgetSeconds'] is not None:
            budget = min(budget if budget is not None else 7200, prepared['context']['timeBudgetSeconds'])
        accumulated = conn.execute("SELECT COUNT(*) AS n,COALESCE(SUM(estimated_seconds),0) AS seconds,MAX(delivered_at) AS last FROM research_plans WHERE owner_user_id=? AND scope=? AND session_id=? AND status='delivered' AND requested=0",
                                   (uid, analysis['scope'], session_id)).fetchone()
        original = conn.execute("SELECT COUNT(*) AS n,COALESCE(SUM(estimated_seconds),0) AS seconds,MAX(delivered_at) AS last FROM circuit_interventions WHERE owner_user_id=? AND scope=? AND session_id=? AND status='delivered' AND requested=0",
                                (uid, analysis['scope'], session_id)).fetchone()
        burden_value = {'deliveredCount': accumulated['n'] + original['n'], 'estimatedSeconds': accumulated['seconds'] + original['seconds']}
        last = max(conn.execute("SELECT MAX(delivered_at) FROM research_plans WHERE owner_user_id=? AND scope=? AND status='delivered' AND requested=0", (uid, analysis['scope'])).fetchone()[0] or 0,
                   conn.execute("SELECT MAX(delivered_at) FROM circuit_interventions WHERE owner_user_id=? AND scope=? AND status='delivered' AND requested=0", (uid, analysis['scope'])).fetchone()[0] or 0)
        workspace = conn.execute('SELECT payload,revision FROM circuit_workspaces WHERE owner_user_id=? AND scope=?', (uid, analysis['scope'])).fetchone()
        workspace_value = json.loads(workspace['payload']) if workspace else {}
        current_ref = workspace_value.get('sourceRef')
        position_matches = (current_ref is None or current_ref == source_ref(analysis))
        if prepared is not None:
            position_matches = position_matches and prepared['context']['position'] == (context.position.model_dump() if context.position else None)
            if prepared.get('workspace') != (dict(workspace) if workspace else None):
                position_matches = False
        source_matches = context.sourceRef.model_dump() == source_ref(analysis)
        if context.position and context.position.selectionEnd is not None:
            length = len(graph['source']['text'].encode('utf-16-le')) // 2
            if context.position.selectionEnd > length:
                raise HTTPException(422, 'The source position is outside this exact revision.')
            if context.position.selectionStart is not None:
                try:
                    graph['source']['text'].encode('utf-16-le')[context.position.selectionStart*2:context.position.selectionEnd*2].decode('utf-16-le')
                except UnicodeDecodeError:
                    raise HTTPException(422, 'The source position splits a Unicode character.') from None
        constraints = goal_constraints(intent)
        if not constraints['interruptionsAllowed']:
            permissions['unsolicitedEnabled'] = False
        current_goal = intent.get('immediateIntent') or {}
        explicit = current_goal.get('provenance', {}).get('fields', {})
        languages = current_goal.get('languages', [])
        goals_match = context.requested or not languages or explicit.get('languages', {}).get('status') != 'explicit' or analysis['language'] in languages
        if explicit.get('constraints', {}).get('status') == 'explicit':
            for constraint in current_goal.get('constraints', []):
                if constraint.startswith('time-budget-seconds:') and constraint.split(':', 1)[1].isdigit():
                    seconds = int(constraint.split(':', 1)[1])
                    if 0 <= seconds <= 14400:
                        permissions['maxSecondsPerSession'] = min(permissions['maxSecondsPerSession'], seconds)
        allowed = []
        directions = permissions['directions']
        if context.requestedAction != 'support' and explicit.get('modalities', {}).get('status') == 'explicit' and current_goal.get('modalities'):
            directions = [d for d in directions if d in current_goal['modalities']]
        if 'reading' in directions:
            allowed.append('recognition')
        if 'writing' in directions:
            allowed += ['recall', 'production']
        actual = {**context.model_dump(exclude={'sourceRef', 'position'}), 'timeBudgetSeconds': budget,
                  'sourceCurrent': source_matches and current_source(conn, uid, analysis),
                  'positionCurrent': position_matches, 'goalCurrent': prepared is None or prepared['goalRef'] == goal_ref(intent),
                  'goalAllowsSource': goals_match, 'practiceAllowed': constraints['practiceAllowed'],
                  'implementationCurrent': prepared is None or prepared['implementationHash'] == implementation_hash(),
                  'minimumGapSatisfied': not last or at - last >= permissions['minGapMs'], 'cancelled': cancelled}
        return {'graph': graph, 'records': observation_rows(conn, uid, analysis, at), 'asOf': at,
                'context': actual, 'permissions': permissions, 'burden': burden_value, 'policy': policy,
                'goal': planning_goal(graph, intent), 'allowedModalities': allowed,
                'allowUnreviewed': analysis['assessment_mode'] == 'synthetic-fixture'}, (dict(workspace) if workspace else None)

    def plan_output(row):
        value = json.loads(row['payload'])
        return {'id': row['id'], 'analysisId': row['analysis_id'], 'status': row['status'], 'revision': row['revision'],
                'sessionId': row['session_id'], 'createdAt': row['created_at'], 'executeAfter': row['execute_after'],
                'expiresAt': row['expires_at'], 'preparedReceiptId': value['preparedReceiptId'],
                'lastReceiptId': value['lastReceiptId'], 'requested': bool(row['requested']),
                'deliveredAt': row['delivered_at'], 'deliveryMeaning': 'server-issued-offer; actual presentation is not observed'}

    @app.post(prefix + '/interventions/prepare')
    def plan_interventions(body: Prepare, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'plan-prepare', 'body': body.model_dump()})
        rate('research-plan', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            analysis = row_for(conn, 'analyses', uid, body.analysisId)
            intent = authority(conn, session, request, analysis['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            inputs, workspace = planning_inputs(conn, uid, analysis, body.context, body.sessionId, intent, at, body.policy)
            selected = research_call('plan', **inputs)
            record = receipt(conn, uid, analysis, 'prepare', inputs, selected, at)
            bound(conn, 'plans', uid)
            identifier = str(uuid.uuid4())
            value = {'preparedReceiptId': record['id'], 'lastReceiptId': record['id'], 'context': body.context.model_dump(),
                     'goalRef': goal_ref(intent), 'workspace': workspace, 'policy': body.policy,
                     'implementationHash': implementation_hash()}
            conn.execute('INSERT INTO research_plans(id,owner_user_id,scope,analysis_id,session_id,status,revision,created_at,execute_after,expires_at,estimated_seconds,requested,delivered_at,payload) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                         (identifier, uid, analysis['scope'], analysis['id'], body.sessionId, 'prepared', 1, at,
                          at + body.executeAfterMs, at + body.expiresAfterMs, 0, int(body.context.requested), None, canonical(value)))
            result = {'plan': plan_output(row_for(conn, 'plans', uid, identifier)), 'receipt': record,
                      'learningEvidenceCreated': False}
            remember(conn, uid, analysis['scope'], body, fingerprint, result, at)
            conn.commit()
            return result

    def transition(plan_id, body, request, session, operation):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'plan-' + operation, 'id': plan_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'plans', uid, plan_id)
            analysis = row_for(conn, 'analyses', uid, row['analysis_id'])
            intent = authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['status'] != 'prepared' or row['revision'] != body.expectedRevision:
                raise HTTPException(409, 'The prepared intervention changed or finished. Reload its receipt.')
            value = json.loads(row['payload'])
            if operation != 'cancel' and (body.context.requested != bool(row['requested']) or body.context.requestedAction != value['context']['requestedAction']):
                raise HTTPException(409, 'The request intent changed. Prepare a new intervention with that explicit request.')
            if operation == 'cancel':
                inputs = {'localCancellation': True, 'at': at, 'sourceRef': source_ref(analysis),
                          'planId': plan_id, 'preparationBuild': value['implementationHash']}
                selected = local_cancellation(inputs)
                record = receipt(conn, uid, analysis, operation, inputs, selected, at, original_build=value['implementationHash'])
            else:
                inputs, _ = planning_inputs(conn, uid, analysis, body.context, row['session_id'], intent, at,
                                            value['policy'], value)
                inputs['context']['expired'] = at >= row['expires_at']
                inputs['context']['ready'] = at >= row['execute_after']
                selected = research_call('plan', **inputs)
                record = receipt(conn, uid, analysis, operation, inputs, selected, at)
            status, delivered, seconds = 'prepared', None, 0
            if operation == 'cancel':
                status = 'cancelled'
            elif at >= row['expires_at']:
                status = 'expired'
            elif operation == 'deliver':
                if selected['selected']['action'] == 'no-intervention':
                    status = 'cancelled'
                else:
                    status, delivered, seconds = 'delivered', at, selected['selected']['estimatedSeconds']
            value['lastReceiptId'] = record['id']
            conn.execute('UPDATE research_plans SET status=?,revision=revision+1,estimated_seconds=?,delivered_at=?,payload=? WHERE id=?',
                         (status, seconds, delivered, canonical(value), plan_id))
            result = {'plan': plan_output(row_for(conn, 'plans', uid, plan_id)), 'receipt': record, 'learningEvidenceCreated': False}
            remember(conn, uid, row['scope'], body, fingerprint, result, at, terminal=operation == 'cancel')
            conn.commit()
            return result

    @app.post(prefix + '/interventions/{plan_id}/evaluate')
    def evaluate_plan(plan_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        return transition(plan_id, body, request, session, 'evaluate')

    @app.post(prefix + '/interventions/{plan_id}/deliver')
    def deliver_plan(plan_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        return transition(plan_id, body, request, session, 'deliver')

    @app.post(prefix + '/interventions/{plan_id}/cancel')
    def cancel_plan(plan_id: str, body: Transition, request: Request, session=Depends(authenticated)):
        return transition(plan_id, body, request, session, 'cancel')

    @app.get(prefix + '/interventions/{plan_id}')
    def get_plan(plan_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'plans', session['user_id'], plan_id)
            authority(conn, session, request, row['scope'])
            return {'plan': plan_output(row)}

    @app.get(prefix + '/analyses/{analysis_id}')
    def get_analysis(analysis_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'analyses', session['user_id'], analysis_id)
            authority(conn, session, request, row['scope'])
            return {'analysis': analysis_output(row), 'sourceCurrent': current_source(conn, session['user_id'], row)}

    @app.post(prefix + '/occurrences/resolve')
    def resolve_occurrence(body: Resolve, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            analysis = row_for(conn, 'analyses', session['user_id'], body.analysisId)
            authority(conn, session, request, analysis['scope'])
            data = {'graph': json.loads(analysis['payload'])['graph'], 'span': body.span.model_dump()}
            if body.sourceRevision is not None:
                data['sourceRevision'] = body.sourceRevision
            return research_call('resolve', **data)

    @app.get(prefix + '/analyses/{analysis_id}/required-nodes')
    def get_required_nodes(analysis_id: str, request: Request, start: int | None = Query(default=None, ge=0),
                           end: int | None = Query(default=None, ge=1), session=Depends(authenticated)):
        with connection() as conn:
            analysis = row_for(conn, 'analyses', session['user_id'], analysis_id)
            authority(conn, session, request, analysis['scope'])
            graph = json.loads(analysis['payload'])['graph']
            data = {'graph': graph, 'span': {'start': 0, 'end': len(graph['source']['text'].encode('utf-16-le')) // 2}}
            if (start is None) != (end is None):
                raise HTTPException(422, 'Both span offsets are required.')
            if start is not None:
                data['span'] = {'start': start, 'end': end}
            return research_call('required', **data)

    @app.post(prefix + '/exercises/propose')
    def propose_exercises(body: Propose, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN')
            analysis = row_for(conn, 'analyses', session['user_id'], body.analysisId)
            intent = authority(conn, session, request, analysis['scope'])
            result, belief = propose(conn, session['user_id'], analysis, body, now_ms(), intent)
            return {'proposal': research_call('public-proposal', proposal=result), 'posterior': belief,
                    'assessmentMode': analysis['assessment_mode'], 'learningEvidenceCreated': False}

    @app.post(prefix + '/posterior/snapshot')
    def posterior_snapshot(body: Snapshot, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        if body.asOf is not None and body.asOf > at:
            raise HTTPException(422, 'Use the offline simulator for future projections; stored snapshots cannot invent elapsed time.')
        fingerprint = digest({'operation': 'posterior-snapshot', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            analysis = row_for(conn, 'analyses', uid, body.analysisId)
            authority(conn, session, request, analysis['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            belief, inputs = posterior(conn, uid, analysis, body.asOf if body.asOf is not None else at)
            result = {'receipt': receipt(conn, uid, analysis, 'posterior', inputs, belief, at), 'learningEvidenceCreated': False}
            remember(conn, uid, analysis['scope'], body, fingerprint, result, at)
            conn.commit()
            return result

    @app.get(prefix + '/receipts/{receipt_id}/replay')
    def replay_decision(receipt_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'receipts', session['user_id'], receipt_id)
            authority(conn, session, request, row['scope'])
            result, inputs = json.loads(row['result']), json.loads(row['inputs'])
            historical = digest(result) == row['result_hash']
            if inputs.get('localCancellation'):
                return {'receiptId': receipt_id, 'historicalResult': result, 'historicalResultVerified': historical,
                        'implementationMatches': None, 'recomputedMatches': local_cancellation(inputs) == result,
                        'executionMode': 'local-terminal-policy', 'interpretationChanged': False, 'learningEvidenceCreated': False}
            current_hash = implementation_hash()
            recomputed = None
            if current_hash == row['implementation_hash']:
                operation = 'posterior' if row['kind'] == 'posterior' else 'plan'
                recomputed = research_call(operation, **inputs)
            return {'receiptId': receipt_id, 'historicalResult': result, 'historicalResultVerified': historical,
                    'implementationMatches': current_hash == row['implementation_hash'],
                    'recomputedMatches': None if recomputed is None else digest(recomputed) == row['result_hash'],
                    'modelVersion': result.get('modelVersion'), 'policyVersion': result.get('policyVersion'),
                    'interpretationChanged': False, 'learningEvidenceCreated': False}

    @app.get(prefix + '/export')
    def export(request: Request, tenantId: str | None = Query(default=None, pattern=TENANT), session=Depends(authenticated)):
        with connection() as conn:
            authority(conn, session, request, tenantId or '')
            return export_research(conn, session['user_id'], tenantId or '')

    @app.post(prefix + '/receipts/{receipt_id}/reinterpret')
    def reinterpret(receipt_id: str, body: Reinterpret, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'reinterpret', 'receiptId': receipt_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            previous = row_for(conn, 'receipts', uid, receipt_id)
            analysis = row_for(conn, 'analyses', uid, previous['analysis_id'])
            authority(conn, session, request, previous['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if previous['kind'] != 'posterior':
                raise HTTPException(422, 'Only posterior interpretations can be reinterpreted; historical decisions remain recorded decisions.')
            inputs = json.loads(previous['inputs'])
            updated = research_call('posterior', **inputs)
            result = {'receipt': receipt(conn, uid, analysis, 'posterior', inputs, updated, at, previous['id']),
                      'originalReceiptPreserved': True, 'originalObservationsModified': False,
                      'sameHistoryAndTime': True, 'newEvidenceIncorporated': False}
            remember(conn, uid, analysis['scope'], body, fingerprint, result, at)
            conn.commit()
            return result

    @app.delete(prefix + '/history')
    def erase(body: Erase, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            authority(conn, session, request, body.tenantId or '')
            clear_research(conn, session['user_id'], body.tenantId or '')
            conn.commit()
        return {'ok': True, 'retainsSourceAndOriginalCircuitEvidence': True}

    # Attempt and delivery routes are below. They share the same immutable
    # analysis, account, authority, retry and receipt helpers above.

    def insert_observation(conn, uid, analysis, event_key, record, at):
        old = conn.execute('SELECT payload FROM research_observations WHERE owner_user_id=? AND scope=? AND analysis_id=? AND event_key=?',
                           (uid, analysis['scope'], analysis['id'], event_key)).fetchone()
        if old:
            return json.loads(old['payload'])
        bound(conn, 'observations', uid)
        identifier = record['observation']['id']
        conn.execute('INSERT INTO research_observations VALUES(?,?,?,?,?,?,?,?,?)',
                     (identifier, uid, analysis['scope'], analysis['id'], event_key, record['observation']['at'], at,
                      canonical(record), digest(record)))
        return record

    def attempt_output(row):
        value = json.loads(row['payload'])
        return {'id': row['id'], 'analysisId': row['analysis_id'], 'sessionId': row['session_id'],
                'status': row['status'], 'revision': row['revision'], 'createdAt': row['created_at'],
                'updatedAt': row['updated_at'], 'item': public_item(value['item']),
                'assistance': value['assistance'], 'scoreAllowed': value['scoreAllowed'],
                'assessmentMode': value['assessmentMode'], 'result': value.get('result')}

    def recent_assistance(conn, uid, analysis, at, exclude_episode=None):
        # Records of actual support are authoritative. Absence of this record is
        # not a claim that outside assistance was impossible.
        rows = conn.execute('SELECT payload FROM circuit_exposures WHERE owner_user_id=? AND scope=? AND content_id=? AND received_at>=? AND received_at<=?',
                            (uid, analysis['scope'], analysis['content_id'], at - 30*60*1000, at)).fetchall()
        values = [json.loads(r['payload']) for r in rows]
        values = [v for v in values if v.get('kind') in ('lookup-opened', 'answer-reveal', 'playback-started', 'playback-ended')]
        research = conn.execute('SELECT o.payload FROM research_observations o JOIN research_analyses a ON a.id=o.analysis_id WHERE o.owner_user_id=? AND o.scope=? AND a.content_id=? AND o.received_at>=? AND o.received_at<=?',
                                (uid, analysis['scope'], analysis['content_id'], at - 30*60*1000, at)).fetchall()
        for row in research:
            record = json.loads(row['payload'])
            event = record['observation']
            aid = event.get('assistance') or {}
            if event.get('episodeId') == exclude_episode:
                continue
            if event['kind'] == 'lookup' or event['kind'] in ('exposure', 'response') and (aid.get('strength', 0) > 0 or aid.get('providedNodeIds')):
                values.append(record)
        return values

    @app.post(prefix + '/attempts/start')
    def start_attempt(body: AttemptStart, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'attempt-start', 'body': body.model_dump()})
        rate('research-attempt', uid, 300, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            analysis = row_for(conn, 'analyses', uid, body.analysisId)
            intent = authority(conn, session, request, analysis['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if not current_source(conn, uid, analysis):
                raise HTTPException(409, 'This source was revised. Analyze its current revision before starting another exercise.')
            if not goal_constraints(intent)['practiceAllowed']:
                raise HTTPException(409, 'The current goal excludes practice. Requested contextual help remains available.')
            workspace = conn.execute('SELECT payload,revision FROM circuit_workspaces WHERE owner_user_id=? AND scope=?', (uid, analysis['scope'])).fetchone()
            workspace_source = json.loads(workspace['payload']).get('sourceRef') if workspace else None
            if workspace_source is not None and workspace_source != source_ref(analysis):
                raise HTTPException(409, 'The current workspace has another source open. Reopen this exact source before starting.')
            graph = json.loads(analysis['payload'])['graph']
            item = next((i for i in graph['exercises'] if i['id'] == body.itemId), None)
            if item is None:
                raise HTTPException(404, 'This item is not part of the immutable source analysis.')
            proposal, _ = propose(conn, uid, analysis, Propose(analysisId=analysis['id'], timeBudgetSeconds=body.timeBudgetSeconds), at, intent)
            candidate = next((c for c in proposal['candidates'] if c['id'] == body.itemId), None)
            if not candidate or not candidate['eligible']:
                raise HTTPException(422, 'The item does not fit the current prerequisites, modality or available time.')
            bound(conn, 'attempts', uid)
            identifier = str(uuid.uuid4())
            score_allowed = analysis['assessment_mode'] == 'synthetic-fixture' and item['scoring']['method'] != 'none'
            exposure = recent_assistance(conn, uid, analysis, at)
            value = {'item': item, 'assistance': {'known': True, 'strength': 1 if exposure else 0,
                                                'providedNodeIds': item.get('providedNodeIds', [])},
                     'scoreAllowed': score_allowed, 'assessmentMode': analysis['assessment_mode'],
                     'goalRef': goal_ref(intent), 'implementationHash': implementation_hash(), 'result': None,
                     'workspace': dict(workspace) if workspace else None,
                     'exposureBasis': 'known-in-app-support-only', 'episodeId': str(uuid.uuid4()),
                     'retentionAnchorAt': candidate.get('retentionAnchorAt'),
                     'retentionAnchorEventId': proposal.get('retentionAnchorEvents', {}).get(item['id'])}
            conn.execute('INSERT INTO research_attempts VALUES(?,?,?,?,?,?,?,?,?,?)',
                         (identifier, uid, analysis['scope'], analysis['id'], body.sessionId, 'open', 1, at, at, canonical(value)))
            if item.get('providedNodeIds'):
                event = {'id': str(uuid.uuid4()), 'itemId': item['id'], 'itemVersion': item['version'],
                         'at': at, 'kind': 'exposure', 'correct': None, 'assistance': value['assistance'],
                         'sourceId': item['sourceId'], 'episodeId': value['episodeId']}
                insert_observation(conn, uid, analysis, 'supplied-support:' + identifier,
                                   {'observation': event, 'provenance': {'kind': 'task-supplied-support', 'synthetic': score_allowed,
                                    'deliveryBasis': 'server-issued-prompt; attention-not-observed'}}, at)
            result = {'attempt': attempt_output(row_for(conn, 'attempts', uid, identifier)), 'learningEvidenceCreated': False}
            remember(conn, uid, analysis['scope'], body, fingerprint, result, at)
            conn.commit()
            return result

    def change_attempt(attempt_id, body, request, session, operation):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'attempt-' + operation, 'id': attempt_id, 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            row = row_for(conn, 'attempts', uid, attempt_id)
            analysis = row_for(conn, 'analyses', uid, row['analysis_id'])
            intent = authority(conn, session, request, row['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            if row['revision'] != body.expectedRevision or row['status'] != 'open':
                raise HTTPException(409, 'The attempt changed or finished. Its original response is preserved.')
            value = json.loads(row['payload'])
            workspace = conn.execute('SELECT payload,revision FROM circuit_workspaces WHERE owner_user_id=? AND scope=?', (uid, row['scope'])).fetchone()
            if operation != 'cancel' and (value['implementationHash'] != implementation_hash() or not current_source(conn, uid, analysis)
                                           or value['goalRef'] != goal_ref(intent) or value['workspace'] != (dict(workspace) if workspace else None)):
                raise HTTPException(409, 'Source, goal or model changed. Cancel this attempt and reopen the current source.')
            result, status = {}, row['status']
            item = value['item']
            if operation == 'cancel':
                status = 'cancelled'
            elif operation == 'support':
                value['assistance'] = {'known': True, 'strength': 1, 'providedNodeIds': [l['nodeId'] for l in item['loadings']]}
                graph = json.loads(analysis['payload'])['graph']
                result['support'] = {'sourceText': graph['source']['text'], 'kind': 'source-and-authored-key',
                                     'referenceResponse': item['scoring'].get('expected') if value['scoreAllowed'] else None,
                                     'reviewStatus': item['reviewStatus']}
                event = {'id': str(uuid.uuid4()), 'itemId': item['id'], 'itemVersion': item['version'],
                         'at': at, 'kind': 'lookup', 'correct': None, 'assistance': value['assistance'],
                         'sourceId': item['sourceId'], 'episodeId': value['episodeId']}
                insert_observation(conn, uid, analysis, 'support:' + body.requestId,
                                   {'observation': event, 'provenance': {'kind': 'requested-support', 'synthetic': value['scoreAllowed']}}, at)
            else:
                graph = json.loads(analysis['payload'])['graph']
                if recent_assistance(conn, uid, analysis, at, exclude_episode=value['episodeId']):
                    value['assistance']['strength'] = 1
                scoring = {'score': None, 'status': 'skipped', 'learningClaim': None} if body.outcome == 'skip' else research_call(
                    'score', graph=graph, itemId=item['id'], response=body.response, allowed=value['scoreAllowed'])
                event = {'id': str(uuid.uuid4()), 'itemId': item['id'], 'itemVersion': item['version'],
                         'at': at, 'kind': 'skip' if body.outcome == 'skip' else 'response', 'correct': scoring['score'],
                         'assistance': value['assistance'], 'sourceId': item['sourceId'], 'episodeId': value['episodeId'],
                         'dependenceGroup': analysis['content_id'] + ':' + item['dependenceGroup'] + ':day:' + str(at // 86400000),
                         'contextId': item['contextKey'], 'interpretationVersion': 'research-observation-adapter-v1',
                         'transferred': item['family'] == 'cross-context-transfer',
                         'retentionDelayMs': at - value['retentionAnchorAt'] if item['family'] == 'delayed-check' and value['retentionAnchorAt'] is not None else 0}
                record = {'observation': event, 'provenance': {'kind': 'research-attempt', 'synthetic': value['scoreAllowed'],
                          'sourceRef': source_ref(analysis), 'rubricVersion': item['scoring']['rubricVersion'],
                          'responseScorer': 'server-authored-literal' if value['scoreAllowed'] else 'none',
                          'retentionAnchorEventId': value['retentionAnchorEventId']},
                          'originalResponse': body.response, 'originalScore': scoring}
                insert_observation(conn, uid, analysis, 'attempt:' + attempt_id, record, at)
                belief, inputs = posterior(conn, uid, analysis, at)
                result['posteriorReceipt'] = receipt(conn, uid, analysis, 'posterior', inputs, belief, at)
                value['result'] = {'scoring': scoring, 'eventId': event['id'], 'assistance': value['assistance'],
                                   'independentCertification': False, 'circuitEvidenceModified': False,
                                   'synthetic': value['scoreAllowed']}
                result['result'] = value['result']
                status = 'answered' if body.outcome == 'response' else 'skipped'
            conn.execute('UPDATE research_attempts SET status=?,revision=revision+1,updated_at=?,payload=? WHERE id=?',
                         (status, at, canonical(value), attempt_id))
            result['attempt'] = attempt_output(row_for(conn, 'attempts', uid, attempt_id))
            result['learningEvidenceCreated'] = False
            result['observationRecorded'] = operation in ('support', 'answer')
            remember(conn, uid, row['scope'], body, fingerprint, result, at, terminal=operation == 'cancel')
            conn.commit()
            return result

    @app.post(prefix + '/attempts/{attempt_id}/support')
    def support_attempt(attempt_id: str, body: AttemptChange, request: Request, session=Depends(authenticated)):
        return change_attempt(attempt_id, body, request, session, 'support')

    @app.post(prefix + '/attempts/{attempt_id}/answer')
    def answer_attempt(attempt_id: str, body: AttemptAnswer, request: Request, session=Depends(authenticated)):
        return change_attempt(attempt_id, body, request, session, 'answer')

    @app.post(prefix + '/attempts/{attempt_id}/cancel')
    def cancel_attempt(attempt_id: str, body: AttemptChange, request: Request, session=Depends(authenticated)):
        return change_attempt(attempt_id, body, request, session, 'cancel')

    @app.get(prefix + '/attempts/{attempt_id}')
    def get_attempt(attempt_id: str, request: Request, session=Depends(authenticated)):
        with connection() as conn:
            row = row_for(conn, 'attempts', session['user_id'], attempt_id)
            authority(conn, session, request, row['scope'])
            return {'attempt': attempt_output(row)}

    @app.post(prefix + '/observations')
    def record_observation(body: ImportObservation, request: Request, session=Depends(authenticated)):
        uid, at = session['user_id'], now_ms()
        fingerprint = digest({'operation': 'import-observation', 'body': body.model_dump()})
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            analysis = row_for(conn, 'analyses', uid, body.analysisId)
            authority(conn, session, request, analysis['scope'])
            old = retry(conn, uid, body.requestId, fingerprint)
            if old is not None:
                return old
            attempt = conn.execute('SELECT * FROM circuit_attempts WHERE owner_user_id=? AND scope=? AND id=? AND content_id=?',
                                   (uid, analysis['scope'], body.circuitAttemptId, analysis['content_id'])).fetchone()
            if not attempt:
                raise HTTPException(404, 'The original attempt is not available for this account, scope and source.')
            value = json.loads(attempt['payload'])
            if attempt['status'] != 'answered' or not value.get('result') or value.get('readOnly'):
                raise HTTPException(422, 'Only an actually submitted original response can be interpreted.')
            original = value['result']
            event_id = original.get('eventId')
            stored = conn.execute('SELECT payload,received_at FROM content_events WHERE user_id=? AND event_id=?', (uid, event_id)).fetchone()
            if not stored:
                raise HTTPException(409, 'The original evidence record is unavailable. No inferred substitute was created.')
            raw_event = json.loads(stored['payload'])
            task = value['task']
            graph = json.loads(analysis['payload'])['graph']
            reference = task['taskRef']
            node_id = 'task-aggregate:' + reference['id'] + '@' + str(reference['version'])
            item_id = 'circuit-item:' + reference['id'] + '@' + str(reference['version'])
            modality = 'recall' if task['taskType'] == 'form-recall' else 'production' if task['taskType'] == 'contextual-production' else 'recognition'
            supported = any(s.get('role') == 'extra' and (s.get('visibility') == 'visible' or s.get('openedAt') is not None or s.get('usedAt') is not None)
                            for s in value.get('supports', {}).values())
            known = original.get('independent') is True or supported
            score = original.get('scoring', {}).get('score')
            guess = 1 / len(task.get('options', [])) if len(task.get('options', [])) > 1 else 0
            record = {'extraNode': {'id': node_id, 'language': analysis['language']},
                      'extraItem': {'id': item_id, 'version': reference['version'], 'loadings': [{'nodeId': node_id, 'modality': modality, 'weight': 1}],
                                    'likelihood': 'conjunctive', 'guess': guess, 'lapse': .05, 'difficulty': 0,
                                    'sourceId': graph['source']['id'], 'familyId': 'circuit:' + reference['id']},
                      'observation': {'id': str(uuid.uuid4()), 'itemId': item_id, 'itemVersion': reference['version'],
                                      'at': raw_event['at'], 'kind': 'response', 'correct': score if type(score) in (int, float) and score in (0, 1) else None,
                                      'assistance': {'known': known, 'strength': 1 if supported else 0, 'providedNodeIds': []},
                                      'sourceId': graph['source']['id'], 'episodeId': value['base']['episodeId'],
                                      'dependenceGroup': 'circuit:' + reference['id'] + ':' + attempt['session_id'],
                                      'interpretationVersion': 'circuit-aggregate-bridge-v1'},
                      'originalScore': original, 'originalEvent': raw_event,
                      'provenance': {'kind': 'circuit-attempt', 'synthetic': False, 'eventId': event_id,
                                     'eventHash': digest(raw_event), 'sourceRef': source_ref(analysis),
                                     'scope': 'exact-original-task-aggregate', 'constituentCredit': False}}
            recorded = insert_observation(conn, uid, analysis, 'circuit:' + event_id, record, at)
            belief, inputs = posterior(conn, uid, analysis, max(at, raw_event['at']))
            result = {'observationId': recorded['observation']['id'], 'originalEventId': event_id,
                      'posteriorReceipt': receipt(conn, uid, analysis, 'posterior', inputs, belief, at),
                      'originalEvidenceModified': False, 'constituentCredit': False}
            remember(conn, uid, analysis['scope'], body, fingerprint, result, at)
            conn.commit()
            return result
