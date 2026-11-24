"""Optional, operator-approved scope and durable reservation limits for Lexa.

This policy is a local authorization record, not proof of provider billing or
qualified content review. Reservations are never released automatically: a
timeout, rejection or process death can still have incurred external cost.
Provider-side spend limits and their operator evidence remain required before
live milestone acceptance. Existing installations without this optional policy
retain their explicitly reported legacy/unscoped behavior.
"""
from __future__ import annotations

from contextlib import closing
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import time
import uuid

from intents import LANGUAGES

TASKS = frozenset(('term-cards', 'context-analysis', 'line-translations', 'question', 'contextual-grammar'))
_MODEL = re.compile(r'^claude-[A-Za-z0-9_.-]{1,100}$')
_DIGEST = re.compile(r'^[a-f0-9]{64}$')
_ID = re.compile(r'^[A-Za-z0-9_.:-]{1,100}$')
_FIELDS = {'schemaVersion', 'enabled', 'id', 'approvedBy', 'approvalReference',
           'expiresAt', 'provider', 'model', 'returnedModels', 'sourceScope',
           'tasks', 'outputLanguages', 'maxRequests', 'spendingLimitMicroUsd',
           'reservePerRequestMicroUsd', 'providerSpendLimitEvidence'}


class PolicyError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code, self.message = code, message


def _bad(message='The operating policy is invalid; ask the server owner to review it.'):
    raise PolicyError('operating_policy_invalid', message)


def _pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            _bad()
        result[key] = value
    return result


def _text(value, maximum=500):
    return isinstance(value, str) and bool(value.strip()) and len(value) <= maximum and not any(ord(c) < 32 for c in value)


@dataclass(frozen=True)
class OperatingPolicy:
    document: dict
    digest: str

    @property
    def id(self):
        return self.document['id']

    def check_scope(self, *, task, source_digest, source_language, output_language):
        d = self.document
        if time.time() >= d['expiresAt']:
            raise PolicyError('operating_policy_expired', 'The provider authorization expired; ask the server owner to review it.')
        if task not in d['tasks'] or output_language not in d['outputLanguages'] or not any(
                row['sha256'] == source_digest and row['language'] == source_language for row in d['sourceScope']):
            raise PolicyError('source_scope_not_permitted', 'This source, help type or explanation language is outside the approved provider scope.')

    def public(self):
        d = self.document
        return {'status': 'scoped', 'enforced': True, 'policyId': d['id'],
                'policySha256': self.digest, 'expiresAt': d['expiresAt'],
                'permittedSourceCount': len(d['sourceScope']),
                'maxRequests': d['maxRequests'], 'spendingLimitMicroUsd': d['spendingLimitMicroUsd'],
                'reservePerRequestMicroUsd': d['reservePerRequestMicroUsd'],
                'currency': 'USD', 'providerSpendLimitEvidenceRecorded': True,
                'providerSpendLimitIndependentlyVerified': False,
                'reservationMeaning': 'Operator-declared conservative per-request reservation, not measured billing. No automatic refunds.',
                'liveAcceptanceEligible': True, 'liveAccepted': False}


def load_policy(path, *, provider, model, now=None):
    try:
        path = Path(path)
        if not path.is_absolute() or path.is_symlink() or path.stat().st_size > 65536:
            _bad()
        d = json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=_pairs)
    except PolicyError:
        raise
    except (OSError, ValueError, TypeError, UnicodeError, RecursionError):
        _bad()
    if not isinstance(d, dict) or d.get('enabled') is not True:
        raise PolicyError('operating_policy_disabled', 'Scoped provider execution is disabled by its operating policy.')
    if set(d) != _FIELDS or type(d.get('schemaVersion')) is not int or d['schemaVersion'] != 1:
        _bad()
    if not isinstance(d.get('id'), str) or not _ID.fullmatch(d['id']):
        _bad()
    if any(not _text(d.get(key)) for key in ('approvedBy', 'approvalReference', 'providerSpendLimitEvidence')):
        _bad('The provider authorization and provider-side spending-limit evidence must be recorded privately.')
    if d.get('provider') != 'anthropic' or d['provider'] != provider or d.get('model') != model or not _MODEL.fullmatch(str(model)):
        _bad('The operating policy does not authorize the configured provider and model.')
    if (not isinstance(d.get('returnedModels'), list) or not 1 <= len(d['returnedModels']) <= 32 or
            any(not isinstance(x, str) or not _MODEL.fullmatch(x) for x in d['returnedModels']) or
            len(set(d['returnedModels'])) != len(d['returnedModels'])):
        _bad()
    for key, maximum in [('maxRequests', 10000), ('spendingLimitMicroUsd', 1000000000), ('reservePerRequestMicroUsd', 1000000000)]:
        if type(d.get(key)) is not int or not 1 <= d[key] <= maximum:
            _bad()
    if d['reservePerRequestMicroUsd'] > d['spendingLimitMicroUsd']:
        _bad()
    if type(d.get('expiresAt')) is not int or d['expiresAt'] <= (time.time() if now is None else now):
        raise PolicyError('operating_policy_expired', 'The provider authorization expired; ask the server owner to review it.')
    for key, allowed in [('tasks', TASKS), ('outputLanguages', LANGUAGES)]:
        value = d.get(key)
        if not isinstance(value, list) or not value or any(not isinstance(x, str) or x not in allowed for x in value) or len(set(value)) != len(value):
            _bad()
    sources = d.get('sourceScope')
    if not isinstance(sources, list) or not 1 <= len(sources) <= 100:
        _bad()
    seen = set()
    for row in sources:
        if (not isinstance(row, dict) or set(row) != {'sha256', 'language', 'rightsBasis', 'approvalReference'} or
                not isinstance(row.get('sha256'), str) or not _DIGEST.fullmatch(row['sha256']) or
                not isinstance(row.get('language'), str) or row['language'] not in LANGUAGES or not _text(row.get('rightsBasis')) or not _text(row.get('approvalReference'))):
            _bad()
        pair = (row['sha256'], row['language'])
        if pair in seen:
            _bad()
        seen.add(pair)
    canonical = json.dumps(d, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False)
    return OperatingPolicy(d, hashlib.sha256(canonical.encode()).hexdigest())


def policy_status(path, ledger_path, *, provider, model):
    if not path:
        return {'status': 'legacy-unscoped', 'enforced': False,
                'liveAcceptanceEligible': False, 'liveAccepted': False,
                'reasonCode': 'operating_policy_not_configured',
                'nextAction': 'The server owner must record permitted sources, model identities, a finite request/spending scope and provider-side spending-limit evidence before live milestone acceptance.'}
    if not ledger_path or not Path(ledger_path).is_absolute() or Path(ledger_path).is_symlink():
        return {'status': 'unavailable', 'enforced': True, 'liveAcceptanceEligible': False,
                'liveAccepted': False, 'reasonCode': 'operating_ledger_not_configured'}
    try:
        policy = load_policy(path, provider=provider, model=model)
        result = policy.public()
        result['dispatchAvailable'] = True
        result['reasonCode'] = None
        summary = ledger_summary(ledger_path, policy)
        result['ledger'] = summary
        result['remainingRequests'] = max(0, policy.document['maxRequests'] - summary['requestsReserved'])
        result['remainingReservationMicroUsd'] = max(0, policy.document['spendingLimitMicroUsd'] - summary['amountReservedMicroUsd'])
        if result['remainingRequests'] < 1 or result['remainingReservationMicroUsd'] < policy.document['reservePerRequestMicroUsd']:
            result.update(status='budget-exhausted', dispatchAvailable=False, liveAcceptanceEligible=False,
                          reasonCode='operating_budget_exhausted',
                          nextAction='Ask the server owner to review the preserved reservation ledger and approve a new scope if appropriate. Do not delete pending reservations. Reading remains available.')
        return result
    except PolicyError as error:
        result = policy.public() if 'policy' in locals() else {}
        return {**result, 'status': 'unavailable', 'enforced': True, 'liveAcceptanceEligible': False,
                'dispatchAvailable': False, 'liveAccepted': False, 'reasonCode': error.code}
    except (OSError, sqlite3.Error, ValueError):
        result = policy.public() if 'policy' in locals() else {}
        return {**result, 'status': 'unavailable', 'enforced': True, 'liveAcceptanceEligible': False,
                'dispatchAvailable': False, 'liveAccepted': False, 'reasonCode': 'operating_ledger_unavailable'}


def _connection(path):
    path = Path(path)
    if not path.is_absolute() or path.is_symlink():
        raise PolicyError('operating_ledger_unavailable', 'The private provider reservation ledger is unavailable.')
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        os.close(fd)
    except FileExistsError:
        pass
    conn = sqlite3.connect(path, timeout=10, isolation_level=None)
    conn.execute('PRAGMA busy_timeout=10000')
    conn.executescript('''CREATE TABLE IF NOT EXISTS policies(id TEXT PRIMARY KEY, digest TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS reservations(id TEXT PRIMARY KEY, policy_id TEXT NOT NULL,
          amount_micro_usd INTEGER NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL,
          completed_at INTEGER, error_code TEXT);''')
    return conn


def reserve(policy, ledger_path):
    """Atomically reserve the declared worst-case call charge before dispatch.

The policy hash is immutable within its ID. Restarts/concurrent calls use the
same ledger; deleting or rolling it back is an operator incident, not a refill.
"""
    try:
        with closing(_connection(ledger_path)) as conn:
            conn.execute('BEGIN IMMEDIATE')
            old = conn.execute('SELECT digest FROM policies WHERE id=?', (policy.id,)).fetchone()
            if old and old[0] != policy.digest:
                raise PolicyError('operating_policy_changed', 'This authorization changed after use; review the existing ledger instead of resetting its budget.')
            count, amount = conn.execute('SELECT COUNT(*),COALESCE(SUM(amount_micro_usd),0) FROM reservations WHERE policy_id=?', (policy.id,)).fetchone()
            d = policy.document
            if time.time() >= d['expiresAt']:
                raise PolicyError('operating_policy_expired', 'The provider authorization expired before dispatch.')
            if count >= d['maxRequests'] or amount + d['reservePerRequestMicroUsd'] > d['spendingLimitMicroUsd']:
                raise PolicyError('operating_budget_exhausted', 'The approved request or spending reservation limit is exhausted. Reading remains available; ask the server owner to review the ledger.')
            conn.execute('INSERT OR IGNORE INTO policies VALUES(?,?)', (policy.id, policy.digest))
            identifier = str(uuid.uuid4())
            conn.execute('INSERT INTO reservations VALUES(?,?,?,?,?,NULL,NULL)',
                         (identifier, policy.id, d['reservePerRequestMicroUsd'], 'reserved', int(time.time())))
            conn.commit()
            return identifier
    except PolicyError:
        raise
    except (OSError, sqlite3.Error, ValueError):
        raise PolicyError('operating_ledger_unavailable', 'The private provider reservation ledger is unavailable; nothing was dispatched.') from None


def finish(ledger_path, reservation, *, state, error_code=None):
    if state not in ('completed', 'failed', 'uncertain'):
        raise ValueError('Invalid reservation outcome.')
    try:
        with closing(_connection(ledger_path)) as conn:
            conn.execute('BEGIN IMMEDIATE')
            changed = conn.execute('UPDATE reservations SET state=?,completed_at=?,error_code=? WHERE id=? AND state=?',
                (state, int(time.time()), error_code, reservation, 'reserved')).rowcount
            if changed != 1:
                raise PolicyError('operating_receipt_unavailable', 'The provider outcome could not be reconciled with its existing reservation.')
            conn.commit()
    except PolicyError:
        raise
    except (OSError, sqlite3.Error, ValueError):
        raise PolicyError('operating_receipt_unavailable', 'The provider outcome could not be recorded; its original reservation remains held.') from None


def ledger_summary(ledger_path, policy):
    """Content-free operator summary. Reading it never creates a ledger."""
    path = Path(ledger_path)
    if not path.exists():
        return {'requestsReserved': 0, 'amountReservedMicroUsd': 0, 'actualBillingMeasured': False}
    with closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as conn:
        registered = conn.execute('SELECT digest FROM policies WHERE id=?', (policy.id,)).fetchone()
        if registered and registered[0] != policy.digest:
            raise PolicyError('operating_policy_changed', 'This authorization differs from its durable reservation ledger.')
        count, amount = conn.execute('SELECT COUNT(*),COALESCE(SUM(amount_micro_usd),0) FROM reservations WHERE policy_id=?', (policy.id,)).fetchone()
        states = dict(conn.execute('SELECT state,COUNT(*) FROM reservations WHERE policy_id=? GROUP BY state', (policy.id,)).fetchall())
    return {'requestsReserved': count, 'amountReservedMicroUsd': amount,
            'states': states, 'actualBillingMeasured': False}
