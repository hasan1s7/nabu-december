"""Explicit beta feedback, separate from learning evidence and source intake."""
import re
import time
from typing import Literal

from fastapi import Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator

from circuit_runtime import canonical, digest

SCHEMA = """
CREATE TABLE IF NOT EXISTS circuit_feedback (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, request_id TEXT NOT NULL, category TEXT NOT NULL,
 message TEXT NOT NULL, context TEXT NOT NULL, request_hash TEXT NOT NULL,
 received_at INTEGER NOT NULL,
 PRIMARY KEY(owner_user_id,scope,request_id));
"""
TENANT = r'^[A-Za-z0-9_-]{3,64}$'


class FeedbackContext(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    space: Literal['read', 'saved', 'practice'] | None = None
    language: str | None = Field(default=None, pattern=r'^[a-z]{2}(?:-[A-Za-z]{2})?$')


class Feedback(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    requestId: str = Field(pattern=r'^[A-Za-z0-9_-]{16,80}$')
    category: Literal['bug', 'idea', 'confusing']
    message: str = Field(min_length=1, max_length=2000)
    context: FeedbackContext = Field(default_factory=FeedbackContext)
    tenantId: str | None = Field(default=None, pattern=TENANT)

    @field_validator('message')
    @classmethod
    def plain_message(cls, value):
        if not value.strip() or re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]', value):
            raise ValueError('Enter a plain-text feedback note.')
        if len(value.encode('utf-16-le')) // 2 > 2000:
            raise ValueError('Keep the note within 2,000 UTF-16 units.')
        return value


class DeleteFeedback(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    confirm: Literal['delete-feedback']
    tenantId: str | None = Field(default=None, pattern=TENANT)


def install_feedback(app, connection, authenticated, rate, read_intent_context, prefix='/api/circuit'):
    @app.post(prefix + '/feedback')
    def send_feedback(body: Feedback, user=Depends(authenticated)):
        uid, scope = user['user_id'], body.tenantId or ''
        request_hash = digest(body.model_dump())
        rate('circuit-feedback', uid, 60, 3600)
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            read_intent_context(conn, uid, body.tenantId)
            old = conn.execute('SELECT * FROM circuit_feedback WHERE owner_user_id=? AND scope=? AND request_id=?',
                               (uid, scope, body.requestId)).fetchone()
            if old:
                if old['request_hash'] != request_hash:
                    raise HTTPException(409, 'This feedback ID belongs to a different note.')
                return {'id': old['request_id'], 'receivedAt': old['received_at'], 'status': 'received'}
            if conn.execute('SELECT COUNT(*) FROM circuit_feedback WHERE owner_user_id=?', (uid,)).fetchone()[0] >= 1000:
                raise HTTPException(409, 'Your feedback history is full. Export and remove older notes before adding more.')
            at = int(time.time() * 1000)
            conn.execute('INSERT INTO circuit_feedback VALUES(?,?,?,?,?,?,?,?)',
                         (uid, scope, body.requestId, body.category, body.message,
                          canonical(body.context.model_dump(exclude_none=True)), request_hash, at))
            conn.commit()
        return {'id': body.requestId, 'receivedAt': at, 'status': 'received'}

    @app.get(prefix + '/feedback')
    def read_feedback(tenantId: str | None = Query(default=None, pattern=TENANT),
                      offset: int = Query(default=0, ge=0, le=1000), user=Depends(authenticated)):
        import json
        with connection() as conn:
            read_intent_context(conn, user['user_id'], tenantId)
            rows = conn.execute('SELECT request_id,category,message,context,received_at FROM circuit_feedback WHERE owner_user_id=? AND scope=? ORDER BY received_at,request_id LIMIT 100 OFFSET ?',
                                (user['user_id'], tenantId or '', offset)).fetchall()
            total = conn.execute('SELECT COUNT(*) FROM circuit_feedback WHERE owner_user_id=? AND scope=?',
                                 (user['user_id'], tenantId or '')).fetchone()[0]
        return {'items': [{'id': r['request_id'], 'category': r['category'], 'message': r['message'],
                           'context': json.loads(r['context']), 'receivedAt': r['received_at']} for r in rows],
                'total': total, 'nextOffset': offset + len(rows) if offset + len(rows) < total else None}

    @app.delete(prefix + '/feedback')
    def delete_feedback(body: DeleteFeedback, user=Depends(authenticated)):
        with connection() as conn:
            conn.execute('BEGIN IMMEDIATE')
            read_intent_context(conn, user['user_id'], body.tenantId)
            conn.execute('DELETE FROM circuit_feedback WHERE owner_user_id=? AND scope=?', (user['user_id'], body.tenantId or ''))
            conn.commit()
        return {'ok': True}
