"""Authenticated audio-first HTTP flows using synthetic media metadata only."""
from copy import deepcopy
import hashlib
import json
import sqlite3
import uuid

from contextual_audio import audio_source_identity
from lexa_contracts import parse_text_import
from test_lexa_backend import env, document, save, ok

ROOT = "/api/lexa/contextual-grammar/listening"


def key():
    return str(uuid.uuid4())


def source_document(language="en"):
    subtitle = parse_text_import("1\n00:00:01,000 --> 00:00:03,000\nSecret syllables.\n", "synthetic.srt")
    return document(**subtitle, language=language, title="Secret syllables.",
                    media={"kind": "audio", "url": "https://example.invalid/synthetic.wav", "mimeType": "audio/wav"})


def bounded(meta):
    return {"requestId": key(), "documentId": meta["documentId"], "expectedRevision": meta["revision"],
            "sourceHash": meta["sourceHash"], "sourceRef": meta["sourceRef"]}


def start_body(saved):
    return {**bounded(saved["_nabu"]), "spans": [{"start": 0, "end": 6}],
            "outputLanguage": "en", "modality": "listening", "variant": "gloss-highlight"}


def action_body(view, action, **extra):
    return {**bounded(view["binding"]), "expectedSessionRevision": view["revision"], "action": action, **extra}


def act(client, view, action, **extra):
    return ok(client.post(ROOT + "/" + view["sessionId"] + "/actions", json=action_body(view, action, **extra)))


def events(app):
    with sqlite3.connect(app.state.db_path) as conn:
        return [json.loads(row[0]) for row in conn.execute("SELECT payload FROM lexa_context_events ORDER BY created_at,id")]


def test_audio_first_http_requires_owner_account_and_hides_transcript(env):
    app, new, anonymous = env
    alice, bob = new("audio_alice"), new("audio_bob")
    saved = save(alice, [source_document()])["state"]["texts"][0]
    body = start_body(saved)
    assert anonymous.post(ROOT, json=body).status_code == 401
    assert bob.post(ROOT, json=body).status_code == 404
    view = ok(alice.post(ROOT, json=body))
    assert view["audio"]["status"] == "provided-cue"
    assert view["audio"]["alignmentVerified"] is False
    assert view["captions"] is None and view["phase"] == "audio-first"
    assert "Secret syllables" not in json.dumps(view)
    assert view["learningEvidenceCreated"] is view["masteryUpdated"] is False
    assert bob.get(ROOT + "/" + view["sessionId"]).status_code == 404
    other = save(bob, [source_document()])["state"]["texts"][0]
    cross_owner = {**action_body(view, "show-captions"), **bounded(other["_nabu"])}
    assert bob.post(ROOT + "/" + view["sessionId"] + "/actions", json=cross_owner).status_code == 404
    old_header = alice.headers["X-Nabu-Account"]
    alice.headers["X-Nabu-Account"] = bob.headers["X-Nabu-Account"]
    assert alice.get(ROOT + "/" + view["sessionId"]).status_code == 409
    alice.headers["X-Nabu-Account"] = old_header
    assert ok(alice.get(ROOT + "/" + view["sessionId"])) == view
    assert events(app) == []


def test_start_and_actions_are_idempotent_and_session_revision_is_guarded(env):
    app, new, _ = env
    alice = new("audio_retry")
    saved = save(alice, [source_document()])["state"]["texts"][0]
    body = start_body(saved)
    view = ok(alice.post(ROOT, json=body))
    assert ok(alice.post(ROOT, json=body)) == view
    assert alice.post(ROOT, json={**body, "variant": "gloss-only"}).status_code == 409
    command = action_body(view, "show-captions")
    path = ROOT + "/" + view["sessionId"] + "/actions"
    shown = ok(alice.post(path, json=command))
    assert shown["revision"] == view["revision"] + 1
    assert ok(alice.post(path, json=command)) == shown
    assert alice.post(path, json={**command, "action": "hide-captions"}).status_code == 409
    assert alice.post(path, json={**command, "requestId": key()}).status_code == 409
    assert len(events(app)) == 1


def test_request_failure_and_successful_playback_are_distinct_receipts(env):
    app, new, _ = env
    alice = new("audio_playback")
    saved = save(alice, [source_document()])["state"]["texts"][0]
    view = ok(alice.post(ROOT, json=start_body(saved)))
    requested = act(alice, view, "play")
    assert requested["playbackCount"] == 0 and events(app) == []
    failed = act(alice, requested, "playback-failed", playbackToken=requested["playback"]["token"])
    assert failed["playbackCount"] == 0 and failed["playback"] is None and events(app) == []
    requested = act(alice, failed, "play")
    path = ROOT + "/" + view["sessionId"] + "/actions"
    assert alice.post(path, json=action_body(requested, "playback-started", playbackToken="wrong")).status_code == 422
    command = action_body(requested, "playback-started", playbackToken=requested["playback"]["token"])
    started = ok(alice.post(path, json=command))
    assert ok(alice.post(path, json=command)) == started
    assert started["playbackCount"] == 1 and not started["assistance"]["assistanceUsed"]
    assert [event["kind"] for event in events(app)] == ["audio-started"]
    assert events(app)[0]["observation"] == "client-reported-playback-start"
    assert alice.post(path, json=action_body(started, "playback-started", playbackToken=command["playbackToken"])).status_code == 422
    replay = act(alice, started, "play")
    assert replay["playback"]["kind"] == "replay" and not replay["assistance"]["replayUsed"]
    replayed = act(alice, replay, "playback-started", playbackToken=replay["playback"]["token"])
    assert replayed["assistance"]["replayUsed"] is True
    assert replayed["assistance"]["assistanceUsed"] is True
    assert sorted(event["kind"] for event in events(app)) == ["audio-replay", "audio-started"]
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM research_observations").fetchone()[0] == 0


def test_caption_exposure_is_sticky_and_close_is_not_a_resume_event(env):
    app, new, _ = env
    alice = new("audio_caption")
    saved = save(alice, [source_document()])["state"]["texts"][0]
    view = ok(alice.post(ROOT, json=start_body(saved)))
    shown = act(alice, view, "show-captions")
    assert shown["captions"][0]["text"] == "Secret syllables."
    hidden = act(alice, shown, "hide-captions")
    assert hidden["captions"] is None and hidden["assistance"]["captionsUsed"]
    closed = act(alice, hidden, "close")
    assert closed["phase"] == "closed" and "Secret syllables" not in json.dumps(closed)
    assert [event["kind"] for event in events(app)] == ["caption-opened"]
    assert alice.post(ROOT + "/" + view["sessionId"] + "/actions", json=action_body(closed, "play")).status_code == 409


def test_source_or_media_changes_invalidate_old_sessions_and_retry_receipts(env):
    _, new, _ = env
    alice = new("audio_source")
    saved_state = save(alice, [source_document()])
    saved = saved_state["state"]["texts"][0]
    body = start_body(saved)
    view = ok(alice.post(ROOT, json=body))
    changed = deepcopy(saved)
    changed["media"]["url"] = "https://example.invalid/replaced.wav"
    updated = save(alice, [changed], revision=saved_state["revision"])["state"]["texts"][0]
    assert updated["_nabu"]["sourceHash"] == saved["_nabu"]["sourceHash"]
    assert updated["_nabu"]["revision"] > saved["_nabu"]["revision"]
    assert alice.get(ROOT + "/" + view["sessionId"]).status_code == 409
    assert alice.post(ROOT, json=body).status_code == 409
    path = ROOT + "/" + view["sessionId"] + "/actions"
    assert alice.post(path, json=action_body(view, "play")).status_code == 409
    assert alice.post(path, json={**action_body(view, "play"), **bounded(updated["_nabu"])}).status_code == 409


def test_private_audio_records_export_and_clear_with_the_owner(env):
    app, new, _ = env
    alice, bob = new("audio_export"), new("audio_other")
    saved_state = save(alice, [source_document()])
    saved = saved_state["state"]["texts"][0]
    view = ok(alice.post(ROOT, json=start_body(saved)))
    act(alice, view, "show-captions")
    archive = ok(alice.get("/api/lexa/export"))["archive"]
    assert len(archive["context_listening"]) == 1
    assert len(archive["context_events"]) == 1
    assert archive["assessmentEvidenceIncluded"] is False
    assert ok(bob.get("/api/lexa/export"))["archive"]["context_listening"] == []
    ok(alice.request("DELETE", "/api/lexa/history", json={"requestId": key(),
                    "expectedRevision": saved_state["revision"], "confirmation": "DELETE_MY_LEXA_DATA"}))
    cleared = ok(alice.get("/api/lexa/export"))["archive"]
    assert cleared["context_listening"] == cleared["context_events"] == cleared["context_commands"] == []
    assert alice.get(ROOT + "/" + view["sessionId"]).status_code == 404
    assert events(app) == []


def test_clients_cannot_register_reviewed_alignment_or_forge_listening_receipts(env):
    _, new, _ = env
    alice = new("audio_forged")
    source = source_document()
    source["alignmentVerified"] = True
    source["alignmentRecord"] = {"reviewStatus": "reviewed"}
    saved = save(alice, [source])["state"]["texts"][0]
    body = start_body(saved)
    assert alice.post(ROOT, json={**body, "alignmentRecord": {"reviewStatus": "reviewed"}}).status_code == 422
    view = ok(alice.post(ROOT, json=body))
    assert view["audio"]["status"] == "provided-cue" and view["audio"]["alignmentVerified"] is False
    assert alice.post(ROOT + "/" + view["sessionId"] + "/actions",
                      json={**action_body(view, "show-captions"), "captionsUsed": False}).status_code == 422
    fake = {**bounded(saved["_nabu"]), "start": 0, "end": 6, "modality": "listening",
            "variant": "gloss-highlight", "kind": "audio-replay"}
    assert alice.post("/api/lexa/contextual-grammar/events", json=fake).status_code == 422


def test_only_server_registered_review_record_requires_loaded_media_digest(env):
    app, new, _ = env
    alice = new("audio_trusted")
    saved = save(alice, [source_document()])["state"]["texts"][0]
    identity = audio_source_identity(saved)
    record = {"schemaVersion": 1, "id": "synthetic-record", "reviewerId": "test-fixture", "reviewedAt": 1000,
              "reviewStatus": "synthetic-test-fixture", "method": "synthetic-test-fixture",
              "mediaContentHash": hashlib.sha256(b"synthetic media").hexdigest(),
              **{field: identity[field] for field in ("sourceHash", "mediaIdentity", "transcriptIdentity", "timingIdentity")}}
    app.state.contextual_alignment_records = {saved["_nabu"]["sourceRef"]["contentId"]: record}
    view = ok(alice.post(ROOT, json=start_body(saved)))
    assert view["audio"]["status"] == "synthetic-test-cue"
    assert view["audio"]["alignmentVerified"] is False
    requested = act(alice, view, "play")
    body = action_body(requested, "playback-started", playbackToken=requested["playback"]["token"])
    path = ROOT + "/" + view["sessionId"] + "/actions"
    assert alice.post(path, json=body).status_code == 409
    started = ok(alice.post(path, json={**body, "mediaContentHash": record["mediaContentHash"]}))
    assert started["playbackCount"] == 1
    assert events(app)[0]["mediaIntegrityChecked"] is True


def test_listening_help_is_explicit_source_bound_and_keeps_caption_exposure(env):
    app, new, anonymous = env
    alice, bob = new("audio_help"), new("audio_help_other")
    source = source_document()
    source.update(parse_text_import("1\n00:00:01,000 --> 00:00:03,000\nThe parcel was opened.\n", "test.srt"))
    saved = save(alice, [source])["state"]["texts"][0]
    selection = [{"start": saved["text"].index("opened"), "end": saved["text"].index("opened") + 6}]
    view = ok(alice.post(ROOT, json={**start_body(saved), "spans": selection, "variant": "gloss-highlight-rule"}))
    assert saved["text"] not in json.dumps(view)
    path = ROOT + "/" + view["sessionId"] + "/help"
    body = {**bounded(saved["_nabu"]), "expectedSessionRevision": view["revision"]}
    assert anonymous.post(path, json=body).status_code == 401
    assert bob.post(path, json=body).status_code == 404
    assert alice.post(path, json={**body, "variant": "gloss-only"}).status_code == 422
    help_view = ok(alice.post(path, json=body))
    assert ok(alice.post(path, json=body)) == help_view
    assert help_view["analysis"]["modality"] == "listening"
    assert help_view["analysis"]["evidenceMode"] == "transcript"
    assert help_view["analysis"]["variant"] == "gloss-highlight-rule"
    assert help_view["analysis"]["audio"]["status"] == "provided-cue"
    assert help_view["session"]["captions"][0]["text"] == saved["text"]
    assert help_view["session"]["assistance"]["captionsUsed"] is True
    assert help_view["session"]["revision"] == view["revision"] + 1
    assert help_view["learningEvidenceCreated"] is help_view["masteryUpdated"] is False
    assert [event["kind"] for event in events(app)] == ["caption-opened"]
    assert alice.post(path, json={**body, "requestId": key()}).status_code == 409
    hidden = act(alice, help_view["session"], "hide-captions")
    assert hidden["captions"] is None and hidden["assistance"]["captionsUsed"] is True
    closed = act(alice, hidden, "close")
    assert alice.post(path, json={**bounded(saved["_nabu"]), "expectedSessionRevision": closed["revision"]}).status_code == 409


def test_pending_playback_requires_exact_reconciliation_before_close_or_new_play(env):
    app, new, _ = env
    alice = new("audio_pending")
    saved = save(alice, [source_document()])["state"]["texts"][0]
    view = ok(alice.post(ROOT, json=start_body(saved)))
    pending = act(alice, view, "play")
    path = ROOT + "/" + view["sessionId"] + "/actions"
    for action in ("play", "replay", "close"):
        rejected = alice.post(path, json=action_body(pending, action))
        assert rejected.status_code == 409
        assert rejected.json()["detail"]["code"] == "playback-receipt-pending"
    assert ok(alice.get(ROOT + "/" + view["sessionId"])) == pending
    assert alice.post(path, json=action_body(pending, "playback-unconfirmed", playbackToken="wrong")).status_code == 422
    body = action_body(pending, "playback-unconfirmed", playbackToken=pending["playback"]["token"])
    uncertain = ok(alice.post(path, json=body))
    assert ok(alice.post(path, json=body)) == uncertain
    assert uncertain["playbackCount"] == 0 and uncertain["playback"] is None
    assert uncertain["assistance"]["playbackUnconfirmed"] is uncertain["assistance"]["assistanceUsed"] is True
    assert [event["kind"] for event in events(app)] == ["playback-unconfirmed"]
    assert events(app)[0]["attentionObserved"] is False
    closed = act(alice, uncertain, "close")
    assert closed["assistance"]["playbackUnconfirmed"] is True
