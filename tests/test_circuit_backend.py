"""Authenticated circuit integration tests against SQLite and the real JS core.

These tests use synthetic test accounts and existing authored tasks. They do not
call providers, fabricate human learning outcomes, or touch a running service.
"""
from __future__ import annotations

import copy
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sqlite3
import subprocess
import threading
import uuid

import pytest
from fastapi import HTTPException

from test_social import env, put, card, PASSWORD
from test_intents import team, saved as save_intent, content as intent_content
from test_content_progress import event, send
from test_support_cycles import fixture as support_fixture


ROOT = Path(__file__).resolve().parents[1]


def successful(response):
    assert response.status_code in (200, 201), response.text
    return response.json()


def request(**changes):
    body = {
        "language": "es",
        "sessionId": str(uuid.uuid4()),
        "context": {"boundary": False, "busy": False, "requested": False},
    }
    body.update(changes)
    return body


def preparation(**changes):
    body = {**request(), "requestId": str(uuid.uuid4()), "mode": "shadow"}
    body.update(changes)
    return body


def snapshot(client, **changes):
    return successful(client.post("/api/circuit/snapshot", json=request(**changes)))


def prepared(client, **changes):
    return successful(client.post("/api/circuit/prepare", json=preparation(**changes)))


def prefs(client, tenant=None):
    return successful(client.get("/api/circuit/preferences", params={"tenantId": tenant} if tenant else {}))


def set_preferences(client, tenant=None, **changes):
    before = prefs(client, tenant)
    body = {
        "expectedRevision": before["revision"],
        "preferences": {**before["preferences"], **changes},
    }
    if tenant is not None:
        body["tenantId"] = tenant
    return successful(client.put("/api/circuit/preferences", json=body))


def command(client, record, operation, **changes):
    intervention = record["intervention"]
    body = {
        "requestId": str(uuid.uuid4()),
        "expectedRevision": intervention["revision"],
        "context": {"boundary": True, "busy": False, "requested": False},
    }
    body.update(changes)
    return client.post(f'/api/circuit/interventions/{intervention["id"]}/{operation}', json=body)


def database_snapshot(path):
    with sqlite3.connect(path) as connection:
        return list(connection.iterdump())


def catalogue(client):
    return successful(client.get("/api/circuit/catalogue"))


def scene(client, language="es"):
    records = catalogue(client)["scenes"]
    result = next(row for row in records if row["language"] == language and row["reviewedTasks"])
    assert all(task["taskRef"]["id"] for task in result["reviewedTasks"])
    return result


def authored_response(user_id, task_id, *, assisted=False):
    """Record a synthetic response through the same authored task contract."""
    script = """
import {createSupportFixture} from './tools/support_cycle_fixtures.mjs';
const f=createSupportFixture({actor:{userId:process.argv[1],tenantId:null},at:Date.now()-10000});
const c=f.begin(process.argv[2]);
if(process.argv[3]==='assisted') f.open(c,'translation');
f.respond(c,{choice:c.task.correctChoice});
console.log(JSON.stringify(f.events));
"""
    rows = json.loads(subprocess.check_output([
        "node", "--input-type=module", "-e", script, user_id, task_id,
        "assisted" if assisted else "unaided",
    ], cwd=ROOT, text=True))
    ids = {}
    def fresh(old):
        if old is None:
            return None
        return ids.setdefault(old, str(uuid.uuid4()))
    for row in rows:
        row["id"] = fresh(row["id"])
        for key in ("episodeId", "attemptId", "parentEventId"):
            row["cycle"][key] = fresh(row["cycle"][key])
    return rows


def intake(client, **changes):
    body = {
        "requestId": str(uuid.uuid4()), "language": "es",
        "text": "Cuando llegué, el tren ya había salido.",
        "title": "My source", "origin": "pasted",
    }
    body.update(changes)
    return successful(client.post("/api/circuit/intake", json=body))


@pytest.mark.parametrize("path", [
    "/api/circuit/catalogue", "/api/circuit/preferences", "/api/circuit/export",
])
def test_circuit_reads_require_authenticated_account(env, path):
    assert env[2].get(path).status_code == 401


def test_circuit_mutations_reuse_csrf_origin_and_account_guards(env):
    _, new, anonymous = env
    assert anonymous.post("/api/circuit/prepare", json=preparation()).status_code == 401
    owner = new("circuit_owner")
    csrf = owner.headers.pop("X-CSRF-Token")
    assert owner.post("/api/circuit/prepare", json=preparation()).status_code == 403
    owner.headers["X-CSRF-Token"] = csrf
    assert owner.post("/api/circuit/prepare", json=preparation(), headers={"Origin": "https://elsewhere.invalid"}).status_code == 403
    owner.headers["X-Nabu-Account"] = str(uuid.uuid4())
    assert owner.get("/api/circuit/preferences").status_code == 409
    assert owner.post("/api/circuit/prepare", json=preparation()).status_code == 409


def test_empty_preferences_are_conservative_and_snapshot_is_read_only(env):
    app, new, _ = env
    owner = new("circuit_owner")
    before = database_snapshot(app.state.db_path)
    initial = prefs(owner)
    assert initial["revision"] == 0
    assert initial["preferences"] == {
        "unsolicitedEnabled": False,
        "maxPerSession": 3,
        "maxSecondsPerSession": 90,
        "minGapMs": 120000,
        "allowAudio": True,
        "directions": ["reading", "listening", "writing", "speaking"],
        "goalMode": "understand",
    }
    catalogue(owner)
    result = snapshot(owner)
    assert isinstance(result, dict)
    assert database_snapshot(app.state.db_path) == before
    assert "no-store" in owner.get("/api/circuit/preferences").headers["cache-control"]
    assert owner.get("/api/content-progress").json()["events"] == []


def test_preferences_use_revision_checks_and_remain_private(env):
    _, new, _ = env
    owner, other = new("circuit_owner"), new("circuit_other")
    initial = prefs(owner)
    edited = set_preferences(owner, unsolicitedEnabled=True, directions=["reading"], maxPerSession=1)
    assert edited["revision"] == initial["revision"] + 1
    assert edited["preferences"]["directions"] == ["reading"]
    assert prefs(other)["preferences"]["unsolicitedEnabled"] is False
    stale = owner.put("/api/circuit/preferences", json={
        "expectedRevision": initial["revision"], "preferences": initial["preferences"],
    })
    assert stale.status_code == 409
    assert prefs(owner) == edited


@pytest.mark.parametrize("changes", [
    {"maxPerSession": -1}, {"maxSecondsPerSession": -1},
    {"minGapMs": -1}, {"directions": ["mind-reading"]},
    {"unsolicitedEnabled": "yes"},
])
def test_invalid_preferences_do_not_coerce_or_overwrite_valid_state(env, changes):
    _, new, _ = env
    owner = new("circuit_owner")
    original = prefs(owner)
    response = owner.put("/api/circuit/preferences", json={
        "expectedRevision": original["revision"],
        "preferences": {**original["preferences"], **changes},
    })
    assert response.status_code == 422
    assert prefs(owner) == original


def test_preparation_is_idempotent_and_reused_ids_cannot_change_inputs(env):
    _, new, _ = env
    owner = new("circuit_owner")
    body = preparation()
    first = successful(owner.post("/api/circuit/prepare", json=body))
    repeated = successful(owner.post("/api/circuit/prepare", json=body))
    assert repeated == first
    assert first["intervention"]["status"] == "prepared"
    assert first["intervention"]["revision"] == 1
    altered = copy.deepcopy(body)
    altered["context"]["busy"] = True
    assert owner.post("/api/circuit/prepare", json=altered).status_code == 409
    assert successful(owner.get('/api/circuit/decisions/' + first["decision"]["id"]))["id"] == first["decision"]["id"]


def test_decision_and_intervention_ids_never_grant_another_account_access(env):
    _, new, _ = env
    owner, other = new("circuit_owner"), new("circuit_other")
    record = prepared(owner)
    decision_id = record["decision"]["id"]
    for response in (
        other.get(f"/api/circuit/decisions/{decision_id}"),
        other.post(f"/api/circuit/decisions/{decision_id}/replay", json={}),
        command(other, record, "evaluate"),
        command(other, record, "deliver"),
    ):
        assert response.status_code in (403, 404), response.text
        assert decision_id not in response.text


def test_opt_out_and_shadow_never_deliver_or_manufacture_evidence(env):
    _, new, _ = env
    owner = new("circuit_owner")
    before = owner.get("/api/content-progress").json()
    live = prepared(owner, mode="live", context={"boundary": True, "busy": False, "requested": False})
    gated = successful(command(owner, live, "deliver"))
    assert gated["intervention"]["status"] != "delivered"
    set_preferences(owner, unsolicitedEnabled=True, minGapMs=0)
    shadow = prepared(owner, mode="shadow", context={"boundary": True, "busy": False, "requested": False})
    shadow_result = successful(command(owner, shadow, "deliver"))
    assert shadow_result["intervention"]["status"] != "delivered"
    assert owner.get("/api/content-progress").json() == before


def test_execution_delay_and_busy_context_prevent_premature_delivery(env):
    _, new, _ = env
    owner = new("circuit_owner")
    set_preferences(owner, unsolicitedEnabled=True, minGapMs=0)
    record = prepared(owner, mode="live", executionAfterMs=60000, expiresAfterMs=180000)
    early = successful(command(owner, record, "deliver"))
    assert early["intervention"]["status"] != "delivered"
    successful(owner.post(f'/api/circuit/interventions/{early["intervention"]["id"]}/cancel', json={
        "requestId": str(uuid.uuid4()), "expectedRevision": early["intervention"]["revision"], "reason": "not-now",
    }))
    ready = prepared(owner, mode="live")
    busy = successful(command(owner, ready, "deliver", context={"boundary": True, "busy": True, "requested": False}))
    assert busy["intervention"]["status"] != "delivered"


def test_expired_preparation_cannot_execute_with_injected_clock(env, monkeypatch):
    import circuit_backend
    _, new, _ = env
    owner = new("circuit_owner")
    clock = circuit_backend.now_ms()
    monkeypatch.setattr(circuit_backend, "now_ms", lambda: clock)
    record = prepared(owner, mode="live", expiresAfterMs=10000)
    clock += 20000
    expired = successful(command(owner, record, "deliver"))
    assert expired["intervention"]["status"] == "expired"
    assert expired["decision"]["result"]["burden"]["deliveredCount"] == 0


def test_preference_revocation_after_preparation_is_checked_at_delivery(env):
    _, new, _ = env
    owner = new("circuit_owner")
    set_preferences(owner, unsolicitedEnabled=True, minGapMs=0)
    record = prepared(owner, mode="live", context={"boundary": True, "busy": False, "requested": False})
    set_preferences(owner, unsolicitedEnabled=False)
    result = successful(command(owner, record, "deliver"))
    assert result["intervention"]["status"] != "delivered"


def test_new_explicit_goal_blocks_an_older_unsolicited_plan(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    set_preferences(owner, unsolicitedEnabled=True, goalMode="practice", minGapMs=0)
    successful(owner.post("/api/circuit/keep", json={"requestId": str(uuid.uuid4()), "contentId": source["contentId"], "mode": "practice"}))
    context = {"goalMode": "practice", "boundary": True, "busy": False, "requested": False}
    record = prepared(owner, mode="live", contentId=source["contentId"], context=context)
    assert record["decision"]["result"]["selected"]["action"] == "recognition"
    intent = save_intent(owner, intent_content("Finish this article without interruptions.", modalities=["reading"], constraints=["no interruptions"]))
    result = successful(command(owner, record, "deliver", context=context))
    assert result["intervention"]["status"] == "cancelled"
    assert result["decision"]["result"]["selected"]["reasonCodes"] == ["goal-excludes-interruptions"]
    assert result["decision"]["intentRefs"]["immediateIntent"] == {"id": intent["id"], "revision": intent["revision"]}
    replay = successful(owner.post('/api/circuit/decisions/' + record["decision"]["id"] + '/replay', json={}))
    assert replay["matched"] is True


def test_requested_help_is_available_without_unsolicited_permission_or_budget(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    set_preferences(owner, unsolicitedEnabled=False, maxPerSession=0, maxSecondsPerSession=0)
    context = {"goalMode": "understand", "boundary": False, "busy": True, "requested": True, "requestedAction": "explain"}
    session_id = str(uuid.uuid4())
    record = prepared(owner, mode="live", contentId=source["contentId"], sessionId=session_id, context=context)
    delivered = successful(command(owner, record, "deliver", context=context))
    assert delivered["intervention"]["status"] == "delivered"
    assert delivered["intervention"]["requested"] is True
    assert delivered["decision"]["result"]["selected"]["action"] == "explain"
    result = snapshot(owner, contentId=source["contentId"], sessionId=session_id, context=context)
    assert result["burden"]["deliveredCount"] == 0
    assert result["evidenceSummary"]["responses"] == 0
    assert result["belief"]["learningGain"] is None


def test_cancellation_is_idempotent_and_stale_revision_does_not_execute(env):
    _, new, _ = env
    owner = new("circuit_owner")
    record = prepared(owner)
    url = f'/api/circuit/interventions/{record["intervention"]["id"]}/cancel'
    body = {"requestId": str(uuid.uuid4()), "expectedRevision": 1, "reason": "not-now"}
    canceled = successful(owner.post(url, json=body))
    assert canceled["intervention"]["status"] in ("cancelled", "canceled")
    assert successful(owner.post(url, json=body)) == canceled
    assert command(owner, record, "deliver").status_code == 409


@pytest.mark.parametrize("failure", ["worker-down", "changed-build", "both", "missing-build-files"])
@pytest.mark.parametrize("operation", ["cancel", "expire"])
def test_right_to_stop_does_not_depend_on_runtime_or_original_build(env, monkeypatch, failure, operation):
    import circuit_backend
    _, new, _ = env
    owner = new("circuit_owner")
    clock = circuit_backend.now_ms()
    monkeypatch.setattr(circuit_backend, "now_ms", lambda: clock)
    record = prepared(owner, mode="live", expiresAfterMs=10000, context={
        "goalMode": "understand", "requested": True, "boundary": False, "busy": False,
    })
    calls = []
    def unavailable(payload):
        calls.append(payload)
        raise HTTPException(503, "Synthetic unavailable runtime")
    if failure in ("worker-down", "both"):
        monkeypatch.setattr(circuit_backend, "run_worker", unavailable)
    if failure in ("changed-build", "both"):
        monkeypatch.setattr(circuit_backend, "implementation_hash", lambda: "a-new-implementation-hash")
    if failure == "missing-build-files":
        def missing_files():
            raise FileNotFoundError("Synthetic missing worker file")
        monkeypatch.setattr(circuit_backend, "implementation_hash", missing_files)
        monkeypatch.setattr(circuit_backend, "run_worker", unavailable)
    if operation == "expire":
        clock += 20000
        response = command(owner, record, "deliver")
        expected = "expired"
    else:
        response = owner.post(f'/api/circuit/interventions/{record["intervention"]["id"]}/cancel', json={
            "requestId": str(uuid.uuid4()), "expectedRevision": record["intervention"]["revision"],
            "reason": "not-now",
        })
        expected = "cancelled"
    result = successful(response)
    assert result["intervention"]["status"] == expected
    assert result["intervention"]["deliveredAt"] is None
    assert result["intervention"]["estimatedSeconds"] == 0
    replay = successful(owner.post(f'/api/circuit/decisions/{result["decision"]["id"]}/replay', json={}))
    assert replay["matched"] is True
    assert replay["result"] == result["decision"]["result"]
    assert calls == [], "Stopping must never require evaluating a learner model."
    assert owner.get("/api/content-progress").json()["events"] == []


@pytest.mark.parametrize("operation", ["cancel", "expire"])
def test_stopping_survives_exhausted_history_and_command_rate_limits(env, monkeypatch, operation):
    import circuit_backend
    app, new, _ = env
    owner = new("circuit_owner")
    uid = owner.headers["X-Nabu-Account"]
    clock = circuit_backend.now_ms()
    monkeypatch.setattr(circuit_backend, "now_ms", lambda: clock)
    record = prepared(owner, mode="live", expiresAfterMs=10000)
    monkeypatch.setattr(circuit_backend, "MAX_RECEIPTS", 0)
    monkeypatch.setattr(circuit_backend, "MAX_COMMANDS", 0)
    with sqlite3.connect(app.state.db_path) as connection:
        connection.execute("INSERT OR REPLACE INTO rate_limits VALUES(?,?,?,?)", (
            "circuit-command", uid, 600, clock // 1000 + 3600,
        ))
    if operation == "expire":
        clock += 20000
    result = successful(command(owner, record, "deliver" if operation == "expire" else "cancel"))
    assert result["intervention"]["status"] == ("expired" if operation == "expire" else "cancelled")
    assert result["intervention"]["deliveredAt"] is None
    assert result["intervention"]["estimatedSeconds"] == 0
    assert owner.get("/api/content-progress").json()["events"] == []
    with sqlite3.connect(app.state.db_path) as connection:
        assert connection.execute("SELECT used FROM rate_limits WHERE bucket=? AND subject=?", (
            "circuit-command", uid,
        )).fetchone()[0] == 600


def test_replay_uses_frozen_history_after_new_events_and_settings(env):
    _, new, _ = env
    owner = new("circuit_owner")
    record = prepared(owner)
    url = '/api/circuit/decisions/' + record["decision"]["id"]
    before = successful(owner.get(url))
    assert send(owner, [event()]).status_code == 200
    set_preferences(owner, goalMode="understand", directions=["reading"], unsolicitedEnabled=True)
    replay = successful(owner.post(url + "/replay", json={}))
    assert replay["matched"] is True
    assert successful(owner.get(url)) == before


def test_same_clock_late_arrivals_cannot_enter_a_frozen_decision_manifest(env, monkeypatch):
    import circuit_backend
    app, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    clock = circuit_backend.now_ms() + 1000
    monkeypatch.setattr(circuit_backend, "now_ms", lambda: clock)
    existing = event()
    assert send(owner, [existing]).status_code == 200
    context = {"goalMode": "practice", "requested": True, "requestedAction": "recognition", "boundary": True, "busy": False}
    first = prepared(owner, contentId=source["contentId"], context=context)
    task_id = first["decision"]["result"]["selected"]["taskRef"]["id"]
    initial_ids = {item["eventId"] for item in first["decision"]["inputManifest"]}
    assert existing["id"] in initial_ids
    late_rows = authored_response(owner.headers["X-Nabu-Account"], task_id)
    assert send(owner, late_rows).status_code == 200
    with sqlite3.connect(app.state.db_path) as connection:
        connection.executemany("UPDATE content_events SET received_at=? WHERE user_id=? AND event_id=?", [
            (first["decision"]["decidedAt"], owner.headers["X-Nabu-Account"], row["id"]) for row in late_rows
        ])
    current = snapshot(owner, contentId=source["contentId"], context=context)
    assert current["selected"]["taskRef"]["id"] != task_id
    replay = successful(owner.post('/api/circuit/decisions/' + first["decision"]["id"] + '/replay', json={}))
    assert replay["matched"] is True
    assert replay["inputManifestValid"] is True
    assert replay["result"]["selected"]["taskRef"]["id"] == task_id
    saved_receipt = successful(owner.get('/api/circuit/decisions/' + first["decision"]["id"]))
    assert {item["eventId"] for item in saved_receipt["inputManifest"]} == initial_ids


@pytest.mark.parametrize("corruption", ["payload", "arrival", "missing"])
def test_replay_reports_modified_or_missing_input_instead_of_inventing_result(env, corruption):
    app, new, _ = env
    owner = new("circuit_owner")
    original = event()
    assert send(owner, [original]).status_code == 200
    record = prepared(owner)
    uid = owner.headers["X-Nabu-Account"]
    with sqlite3.connect(app.state.db_path) as connection:
        if corruption == "payload":
            altered = {**original, "at": original["at"] - 1}
            connection.execute("UPDATE content_events SET payload=? WHERE user_id=? AND event_id=?", (json.dumps(altered), uid, original["id"]))
        elif corruption == "arrival":
            connection.execute("UPDATE content_events SET received_at=received_at+1 WHERE user_id=? AND event_id=?", (uid, original["id"]))
        else:
            connection.execute("DELETE FROM content_events WHERE user_id=? AND event_id=?", (uid, original["id"]))
    response = owner.post('/api/circuit/decisions/' + record["decision"]["id"] + '/replay', json={})
    assert response.status_code == (410 if corruption == "missing" else 409)
    historical = successful(owner.get('/api/circuit/decisions/' + record["decision"]["id"]))
    assert historical["result"] == record["decision"]["result"]


def test_assisted_success_remains_conditioned_and_does_not_advance_ladder(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    task_id = next(item["taskRef"]["id"] for item in source["reviewedTasks"] if item["direction"] == "reading")
    rows = authored_response(owner.headers["X-Nabu-Account"], task_id, assisted=True)
    assert send(owner, rows).status_code == 200
    result = snapshot(owner, contentId=source["contentId"])
    assert result["evidenceSummary"]["responses"] == 1
    assert result["evidenceSummary"]["assistedResponses"] == 1
    assert result["evidenceSummary"]["exposureIsMastery"] is False
    assert result["evidenceSummary"]["knowledgeFromNonClicks"] is False
    assert result["ladder"]["reading"]["demonstratedContexts"] == 0
    assert result["ladder"]["reading"]["independentResponseCount"] == 0
    assert all(result["ladder"][direction]["demonstratedContexts"] == 0 for direction in ("listening", "writing", "speaking"))
    assert result["belief"]["learningGain"] is None
    assert result["belief"]["calibrated"] is False


def test_future_occurrence_does_not_enter_current_learner_belief(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    task_id = next(item["taskRef"]["id"] for item in source["reviewedTasks"] if item["direction"] == "reading")
    rows = authored_response(owner.headers["X-Nabu-Account"], task_id)
    for row in rows:
        row["at"] += 3600000
        for support in row["cycle"]["supportSnapshot"]:
            for key in ("availableAt", "openedAt", "usedAt"):
                if support[key] is not None:
                    support[key] += 3600000
    assert send(owner, rows).status_code == 200
    result = snapshot(owner, contentId=source["contentId"])
    assert result["evidenceSummary"]["responses"] == 0
    assert result["belief"]["directJointObservations"] == 0
    assert result["ladder"]["reading"]["demonstratedContexts"] == 0


def test_fresh_independent_evidence_changes_late_payload_without_changing_early_receipt(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    context = {"goalMode": "practice", "boundary": True, "busy": False, "requested": True, "requestedAction": "recognition"}
    first = prepared(owner, contentId=source["contentId"], context=context)
    early_result = first["decision"]["result"]
    task_id = early_result["selected"]["taskRef"]["id"]
    rows = authored_response(owner.headers["X-Nabu-Account"], task_id)
    assert send(owner, rows).status_code == 200
    later = successful(command(owner, first, "evaluate", context=context))
    late_result = later["decision"]["result"]
    assert late_result["selected"]["taskRef"]["id"] != task_id
    assert late_result["selected"]["candidateId"] in {item["id"] for item in early_result["candidates"]}
    assert late_result["ladder"]["reading"]["demonstratedContexts"] == 1
    assert late_result["ladder"]["listening"]["demonstratedContexts"] == 0
    assert late_result["ladder"]["reading"]["retention"]["delayedIndependentCorrect"] == 0
    receipt = successful(owner.get('/api/circuit/decisions/' + first["decision"]["id"]))
    assert receipt["result"] == early_result
    replay = successful(owner.post('/api/circuit/decisions/' + first["decision"]["id"] + '/replay', json={}))
    assert replay["matched"] is True


def test_live_delivery_is_once_only_and_session_budget_is_enforced(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    set_preferences(owner, unsolicitedEnabled=True, goalMode="practice", minGapMs=0, maxPerSession=1)
    successful(owner.post("/api/circuit/keep", json={"requestId": str(uuid.uuid4()), "contentId": source["contentId"], "mode": "practice"}))
    session_id = str(uuid.uuid4())
    context = {"goalMode": "practice", "boundary": True, "busy": False, "requested": False}
    first = prepared(owner, mode="live", contentId=source["contentId"], sessionId=session_id, context=context)
    body = {"requestId": str(uuid.uuid4()), "expectedRevision": first["intervention"]["revision"], "context": context}
    url = f'/api/circuit/interventions/{first["intervention"]["id"]}/deliver'
    delivered = successful(owner.post(url, json=body))
    assert delivered["intervention"]["status"] == "delivered"
    assert successful(owner.post(url, json=body)) == delivered
    assert owner.post(url, json={**body, "requestId": str(uuid.uuid4())}).status_code == 409
    second = prepared(owner, mode="live", contentId=source["contentId"], sessionId=session_id, context=context)
    declined = successful(command(owner, second, "deliver", context=context))
    assert declined["intervention"]["status"] != "delivered"
    assert "interruption-count-limit" in declined["decision"]["result"]["selected"]["reasonCodes"]
    state = snapshot(owner, contentId=source["contentId"], sessionId=session_id, context=context)
    assert state["burden"]["deliveredCount"] == 1
    assert state["evidenceSummary"]["responses"] == 0


def test_concurrent_delivery_commands_charge_only_once(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    set_preferences(owner, unsolicitedEnabled=True, goalMode="practice", minGapMs=0)
    successful(owner.post("/api/circuit/keep", json={"requestId": str(uuid.uuid4()), "contentId": source["contentId"], "mode": "practice"}))
    context = {"goalMode": "practice", "boundary": True, "busy": False, "requested": False}
    session_id = str(uuid.uuid4())
    record = prepared(owner, mode="live", contentId=source["contentId"], sessionId=session_id, context=context)
    barrier = threading.Barrier(2)
    def deliver(_):
        body = {"requestId": str(uuid.uuid4()), "expectedRevision": record["intervention"]["revision"], "context": context}
        barrier.wait(timeout=10)
        return owner.post(f'/api/circuit/interventions/{record["intervention"]["id"]}/deliver', json=body)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(deliver, range(2)))
    assert sorted(response.status_code for response in responses) == [200, 409]
    delivered = next(response.json() for response in responses if response.status_code == 200)
    assert delivered["intervention"]["status"] == "delivered"
    state = snapshot(owner, contentId=source["contentId"], sessionId=session_id, context=context)
    assert state["burden"]["deliveredCount"] == 1
    assert state["burden"]["estimatedSeconds"] == delivered["intervention"]["estimatedSeconds"]
    assert state["evidenceSummary"]["responses"] == 0


def test_team_membership_revocation_blocks_existing_prepared_intervention(env):
    app, new, _ = env
    owner, member, outsider = new("circuit_owner"), new("circuit_member"), new("circuit_outsider")
    team(owner, "circuit-team", member)
    assert outsider.get("/api/circuit/preferences", params={"tenantId": "circuit-team"}).status_code == 403
    record = prepared(member, tenantId="circuit-team")
    with sqlite3.connect(app.state.db_path) as connection:
        connection.execute("DELETE FROM decision_memberships WHERE tenant_id=? AND user_id=?", ("circuit-team", member.headers["X-Nabu-Account"]))
    assert command(member, record, "evaluate").status_code == 403
    assert command(member, record, "deliver").status_code == 403


def test_new_sources_preserve_selection_and_remain_owner_private(env):
    _, new, _ = env
    owner, other = new("circuit_owner"), new("circuit_other")
    text = "🚆 Llegué tarde."
    # JS offsets: the train occupies two UTF-16 code units.
    body = {"requestId": str(uuid.uuid4()), "language": "es", "text": text,
            "title": "Private source", "origin": "highlight", "selectionStart": 3, "selectionEnd": 9}
    first = successful(owner.post("/api/circuit/intake", json=body))
    assert successful(owner.post("/api/circuit/intake", json=body)) == first
    assert first["source"]["text"] == text
    assert first["contentId"]
    assert other.post("/api/circuit/snapshot", json=request(contentId=first["contentId"])).status_code in (403, 404)
    assert owner.get("/api/content-progress").json()["events"] == []
    exported = successful(other.get("/api/circuit/export"))
    assert "Private source" not in json.dumps(exported, ensure_ascii=False)


@pytest.mark.parametrize("changes", [
    {"text": "😀" * 10001},
    {"title": "😀" * 51},
    {"text": "😀x", "selectionStart": 1, "selectionEnd": 2},
    {"text": "😀x", "selectionStart": 0, "selectionEnd": 1},
], ids=["text-utf16-limit", "title-utf16-limit", "start-inside-surrogate", "end-inside-surrogate"])
def test_intake_rejects_overlong_utf16_and_split_surrogate_ranges_without_saving(env, changes):
    app, new, _ = env
    owner = new("circuit_owner")
    body = {
        "requestId": str(uuid.uuid4()), "language": "es", "text": "Texto válido.",
        "title": "My source", "origin": "highlight", **changes,
    }
    response = owner.post("/api/circuit/intake", json=body)
    assert response.status_code == 422, response.text
    with sqlite3.connect(app.state.db_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM circuit_inputs WHERE owner_user_id=?", (
            owner.headers["X-Nabu-Account"],
        )).fetchone()[0] == 0
    assert owner.get("/api/content-progress").json()["events"] == []


def test_intake_accepts_valid_source_and_title_at_documented_utf16_limits(env):
    _, new, _ = env
    owner = new("circuit_owner")
    text, title = "Texto " + "😀" * 9997, "🚆" * 50
    assert len(text.encode("utf-16-le")) // 2 == 20000
    assert len(title.encode("utf-16-le")) // 2 == 100
    body = json.dumps({
        "requestId": str(uuid.uuid4()), "language": "es", "text": text,
        "title": title, "origin": "pasted",
    }, ensure_ascii=True)
    assert 16384 < len(body.encode("utf-8")) < 128 * 1024
    created = successful(owner.post("/api/circuit/intake", content=body, headers={"Content-Type": "application/json"}))
    assert created["source"]["text"] == text
    assert created["source"]["title"] == title
    assert owner.get("/api/content-progress").json()["events"] == []


def test_keep_uses_existing_moment_history_and_does_not_claim_success(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = intake(owner)
    body = {"requestId": str(uuid.uuid4()), "contentId": source["contentId"], "mode": "reference"}
    first = successful(owner.post("/api/circuit/keep", json=body))
    assert successful(owner.post("/api/circuit/keep", json=body)) == first
    rows = owner.get("/api/content-progress").json()["events"]
    assert len(rows) == 1
    assert rows[0]["kind"] == "moment"
    assert rows[0]["moment"]["action"] == "keep"
    assert rows[0]["moment"]["mode"] == "reference"
    assert "scoring" not in rows[0] and "mastery" not in rows[0]
    assert owner.get("/api/library").json()["cards"] == []


def test_repeated_keep_with_new_request_id_preserves_existing_due_time(env, monkeypatch):
    import circuit_backend
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    clock = circuit_backend.now_ms()
    monkeypatch.setattr(circuit_backend, "now_ms", lambda: clock)
    def keep(mode):
        return successful(owner.post("/api/circuit/keep", json={
            "requestId": str(uuid.uuid4()), "contentId": source["contentId"], "mode": mode,
        }))
    first = keep("practice")
    clock += 5000
    repeated = keep("practice")
    assert repeated["dueAt"] == first["dueAt"], "A duplicate Keep must not postpone the existing Moments schedule."
    result = snapshot(owner, contentId=source["contentId"])
    assert next(candidate for candidate in result["candidates"] if candidate["action"] == "defer")["dueAt"] == first["dueAt"]
    clock += 5000
    reference = keep("reference")
    assert reference["dueAt"] is None
    clock += 5000
    reenrolled = keep("practice")
    assert reenrolled["dueAt"] == clock + 86400000


def test_read_and_shadow_operations_leave_legacy_schedules_and_evidence_intact(env):
    _, new, _ = env
    owner = new("circuit_owner")
    put(owner, card(note="Keep this note", learningMode="reference"))
    rows = support_fixture(owner.headers["X-Nabu-Account"], correction=True)
    assert send(owner, rows).status_code == 200
    library = owner.get("/api/library").json()
    events = owner.get("/api/content-progress").json()
    old_decision = owner.get("/api/decisions").json()
    snapshot(owner, language="fr")
    record = prepared(owner, language="fr")
    successful(command(owner, record, "evaluate"))
    assert owner.get("/api/library").json() == library
    assert owner.get("/api/content-progress").json() == events
    assert owner.get("/api/decisions").json() == old_decision


def test_fractional_legacy_exposure_does_not_break_snapshot_keep_or_replay(env):
    _, new, _ = env
    owner = new("circuit_owner")
    source = scene(owner)
    legacy = event()
    legacy["at"] -= 1000.25
    assert send(owner, [legacy]).status_code == 200
    state = snapshot(owner, contentId=source["contentId"])
    assert state["evidenceSummary"]["responses"] == 0
    assert all(row["demonstratedContexts"] == 0 for row in state["ladder"].values())
    record = prepared(owner, contentId=source["contentId"])
    recorded_input = next(row for row in record["decision"]["inputManifest"] if row["eventId"] == legacy["id"])
    assert recorded_input["occurredAt"] == legacy["at"]
    successful(owner.post("/api/circuit/keep", json={
        "requestId": str(uuid.uuid4()), "contentId": source["contentId"], "mode": "practice",
    }))
    events = owner.get("/api/content-progress").json()["events"]
    assert next(row for row in events if row["id"] == legacy["id"]) == legacy
    result = snapshot(owner, contentId=source["contentId"])
    assert result["card"]["practiceEnrolled"] is True
    assert all(row["demonstratedContexts"] == 0 for row in result["ladder"].values())
    replay = successful(owner.post(f'/api/circuit/decisions/{record["decision"]["id"]}/replay', json={}))
    assert replay["matched"] is True


def test_circuit_history_deletion_preserves_original_evidence_and_other_accounts(env):
    _, new, _ = env
    owner, other = new("circuit_owner"), new("circuit_other")
    assert send(owner, [event()]).status_code == 200
    original_events = owner.get("/api/content-progress").json()
    a, b = prepared(owner), prepared(other)
    assert owner.request("DELETE", "/api/circuit/history", json={"confirm": "wrong"}).status_code == 422
    successful(owner.request("DELETE", "/api/circuit/history", json={"confirm": "delete-circuit-history"}))
    assert owner.get('/api/circuit/decisions/' + a["decision"]["id"]).status_code == 404
    assert other.get('/api/circuit/decisions/' + b["decision"]["id"]).status_code == 200
    assert owner.get("/api/content-progress").json() == original_events


def test_export_contains_own_replay_records_without_authentication_secrets(env):
    _, new, _ = env
    owner, other = new("circuit_owner"), new("circuit_other")
    record = prepared(owner)
    intake(other, title="OTHER_LEARNER_PRIVATE_SOURCE", text="Unrelated private material.")
    exported = successful(owner.get("/api/circuit/export"))
    text = json.dumps(exported, ensure_ascii=False)
    assert record["decision"]["id"] in text
    assert "OTHER_LEARNER_PRIVATE_SOURCE" not in text
    assert owner.headers["X-CSRF-Token"] not in text
    assert owner.cookies.get("nabu_session") not in text
    assert "password_hash" not in text


def test_account_deletion_cascades_all_new_private_circuit_data(env):
    app, new, _ = env
    owner = new("circuit_owner")
    uid = owner.headers["X-Nabu-Account"]
    set_preferences(owner, directions=["reading"])
    intake(owner, text="PRIVATE_CIRCUIT_ACCOUNT_TEXT")
    prepared(owner)
    successful(owner.request("DELETE", "/api/account", json={"password": PASSWORD}))
    with sqlite3.connect(app.state.db_path) as connection:
        dump = "\n".join(connection.iterdump())
    assert "PRIVATE_CIRCUIT_ACCOUNT_TEXT" not in dump
    # The shared rate limiter can retain a hashed/opaque subject until expiry;
    # inspect only circuit-owned rows when checking the account foreign keys.
    with sqlite3.connect(app.state.db_path) as connection:
        tables = [row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%circuit%'")]
        assert tables
        for name in tables:
            rows = connection.execute('SELECT * FROM "' + name.replace('"', '""') + '"').fetchall()
            assert not any(uid in str(row) for row in rows), (name, rows)


def test_language_registry_is_covered_by_intake_snapshot_keep_and_return(env):
    _, new, _ = env
    owner = new("circuit_owner")
    languages = json.loads(subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import {LANGUAGES} from './public/nabu-core.js'; console.log(JSON.stringify(LANGUAGES.map(x=>x[0])))",
    ], cwd=ROOT, text=True))
    samples = {
        "en": "The train had already left.", "ar": "كان القطار قد غادر.",
        "zh-CN": "火车已经开走了。", "fr": "Le train était déjà parti.",
        "ru": "Поезд уже ушёл.", "es": "El tren ya había salido.",
        "de": "Der Zug war schon abgefahren.", "it": "Il treno era già partito.",
        "ja": "電車はもう出発していた。", "ko": "기차는 이미 떠났다.",
        "pt": "O trem já tinha partido.", "tr": "Tren çoktan gitmişti.",
    }
    assert set(samples) == set(languages), "A newly registered language needs an explicit end-to-end fixture."
    for language in languages:
        source = intake(owner, language=language, text=samples[language])
        assert source["source"]["language"] == language
        assert source["source"]["text"] == samples[language]
        successful(owner.post("/api/circuit/keep", json={
            "requestId": str(uuid.uuid4()), "contentId": source["contentId"], "mode": "practice",
        }))
        result = snapshot(owner, language=language, contentId=source["contentId"])
        assert result["card"]["source"]["language"] == language
        assert result["card"]["practiceEnrolled"] is True
        assert result["card"]["practice"]["available"] is False
        assert all(row["demonstratedContexts"] == 0 for row in result["ladder"].values())
        assert not any(candidate.get("taskRef") for candidate in result["candidates"])
        # A custom unreviewed passage must be retained even if it has no scored
        # task; it must never silently open a different-language demo exercise.
        serialized = json.dumps(result, ensure_ascii=False)
        assert source["contentId"] in serialized
    rows = owner.get("/api/content-progress").json()["events"]
    assert len(rows) == len(languages)
    assert all(row["kind"] == "moment" and row["moment"]["action"] == "keep" for row in rows)


def test_every_registered_language_has_its_own_reviewed_help_and_practice_path(env):
    _, new, _ = env
    owner = new("circuit_owner")
    data = catalogue(owner)
    codes = {language["code"] for language in data["languages"]}
    registry = set(json.loads(subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import {LANGUAGES} from './public/nabu-core.js'; console.log(JSON.stringify(LANGUAGES.map(x=>x[0])))",
    ], cwd=ROOT, text=True)))
    assert codes == registry
    for language in sorted(codes):
        source = next(row for row in data["scenes"] if row["language"] == language and row["reviewedTasks"])
        help_result = snapshot(owner, language=language, contentId=source["contentId"], context={
            "goalMode": "understand", "requested": True, "requestedAction": "explain", "boundary": False, "busy": False,
        })
        assert help_result["card"]["source"]["language"] == language
        assert help_result["selected"]["action"] == "explain"
        practice = snapshot(owner, language=language, contentId=source["contentId"], context={
            "goalMode": "practice", "requested": True, "requestedAction": "recognition", "boundary": True, "busy": False,
        })
        assert practice["selected"]["action"] == "recognition"
        eligible_ids = {item["taskRef"]["id"] for item in source["reviewedTasks"]}
        assert practice["selected"]["taskRef"]["id"] in eligible_ids
        assert practice["card"]["source"]["language"] == language
        assert all(practice["ladder"][direction]["demonstratedContexts"] == 0 for direction in ("reading", "listening", "writing", "speaking"))
