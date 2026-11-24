"""Real HTTP evaluation protocol tests; no human learning or review claims."""
from copy import deepcopy
import json
import hashlib
from pathlib import Path
import sqlite3
import uuid

import pytest

import contextual_evaluation as evaluation
from contextual_audio import audio_alignment, audio_source_identity
from lexa_contracts import parse_text_import, utf16_length
from test_contextual_audio import synthetic_media
from test_lexa_backend import env, document, save, ok

ROOT = "/api/lexa/contextual-grammar"
FIXTURES = json.loads((Path(__file__).resolve().parents[1] / "public/contextual-grammar-fixtures.json").read_text())
SOURCE = next(entry for entry in FIXTURES["entries"] if entry["id"] == "ru-net-gen")


def key():
    return str(uuid.uuid4())


def bound(saved):
    meta = saved["_nabu"]
    return {"requestId": key(), "documentId": meta["documentId"], "expectedRevision": meta["revision"],
            "sourceHash": meta["sourceHash"], "sourceRef": meta["sourceRef"]}


def setup_source(client):
    result = save(client, [document(language=SOURCE["language"], text=SOURCE["frame"])])
    return result["state"]["texts"][0], result["revision"]


def episode_body(saved, **changes):
    pos = SOURCE["frame"].index(SOURCE["target"])
    start = utf16_length(SOURCE["frame"][:pos])
    return {**bound(saved), "spans": [{"start": start, "end": start + utf16_length(SOURCE["target"])}],
            "constructionId": SOURCE["constructionId"], "outputLanguage": "en", "modality": "reading",
            "variant": "gloss-highlight-rule", **changes}


def begin(client, saved, **changes):
    return ok(client.post(ROOT + "/episodes", json=episode_body(saved, **changes)))["episode"]


def issue(client, saved, episode, phase="immediate"):
    return ok(client.post(ROOT + "/episodes/" + episode["id"] + "/assessments",
                          json={**bound(saved), "phase": phase}))["attempt"]


def response(client, saved, attempt, **fields):
    return client.post(ROOT + "/assessments/" + attempt["id"] + "/responses", json={**bound(saved), **fields})


def evaluation_receipts(app):
    with sqlite3.connect(app.state.db_path) as conn:
        return [json.loads(row[0]) for row in conn.execute("SELECT payload FROM contextual_eval_receipts ORDER BY recorded_at,id")]


def seed_synthetic_listening(app, client, saved):
    """Seed trusted internal fixture APIs; public synthetic enrollment stays disabled."""
    assert getattr(app.state, "contextual_assessment_mode", "unscored") == "unscored"
    item = deepcopy(next(item for item in evaluation.load_item_bank() if item["constructionId"] == SOURCE["constructionId"]))
    item.update(modality="listening", reviewStatus="synthetic-fixture")
    audio_document = {**parse_text_import("1\n00:00:00,000 --> 00:00:01,000\n" + item["text"] + "\n", "synthetic.srt"),
                      "language": item["language"],
                      "media": {"kind": "audio", "url": "https://example.invalid/synthetic-silence.wav", "mimeType": "audio/wav"}}
    identity = audio_source_identity(audio_document)
    audio_binding = {"documentId": key(), "revision": 1, "sourceHash": identity["sourceHash"],
                     "sourceRef": {"contentId": "synthetic-assessment:" + key(), "version": 1, "language": item["language"]}}
    record = {"schemaVersion": 1, "id": "synthetic-fixture", "reviewerId": "synthetic-protocol-test", "reviewedAt": 1000,
              "reviewStatus": "synthetic-test-fixture", "method": "synthetic-test-fixture",
              "mediaContentHash": hashlib.sha256(synthetic_media()).hexdigest(),
              **{field: identity[field] for field in ("sourceHash", "mediaIdentity", "transcriptIdentity", "timingIdentity")}}
    spans = item["targetSpans"]
    item["audio"] = audio_alignment(audio_document, spans[0]["start"], spans[-1]["end"],
                                     target_spans=spans, binding=audio_binding, alignment_record=record)
    item["audioDocument"], item["alignmentRecord"] = audio_document, record
    uid = client.headers["X-Nabu-Account"]
    with sqlite3.connect(app.state.db_path) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("BEGIN IMMEDIATE")
        episode = evaluation.begin_episode(conn, uid, "", key(), binding=saved["_nabu"], language=saved["language"],
                                             construction_id=SOURCE["constructionId"], modality="listening", source_text=saved["text"],
                                             target_spans=episode_body(saved)["spans"], output_language="en",
                                             assessment_mode="synthetic-fixture")["episode"]
        attempt = evaluation.issue_assessment(conn, uid, "", key(), episode_id=episode["id"], phase="immediate",
                                               current_binding=saved["_nabu"], item_bank=[item])["attempt"]
    return episode, attempt, item, record


def item_action(client, saved, view, action, **fields):
    return client.post(ROOT + "/listening/" + view["sessionId"] + "/actions",
                       json={**bound(saved), "expectedSessionRevision": view["revision"], "action": action, **fields})


def test_http_enrollment_is_server_assigned_and_stable_per_learner(env, monkeypatch):
    _, new, _ = env
    original_choice = evaluation.secrets.choice
    monkeypatch.setattr(evaluation.secrets, "choice", lambda values: "gloss-only" if values is evaluation.VARIANTS else original_choice(values))
    alice = new("eval_assignment")
    saved, _ = setup_source(alice)
    body = episode_body(saved, variant="gloss-highlight-rule")
    first = ok(alice.post(ROOT + "/episodes", json=body))
    assert first["episode"]["assignedVariant"] == "gloss-only"
    assert ok(alice.post(ROOT + "/episodes", json=body)) == first
    another = begin(alice, saved, variant="gloss-highlight")
    assert another["assignedVariant"] == "gloss-only"
    assert first["episode"]["assessmentMode"] == "unscored"
    assert first["learningEvidenceCreated"] is first["masteryUpdated"] is first["humanLearningValidated"] is False


def test_http_evaluation_records_are_owner_and_account_scoped(env):
    _, new, anonymous = env
    alice, bob = new("eval_owner"), new("eval_stranger")
    saved, _ = setup_source(alice)
    other, _ = setup_source(bob)
    episode = begin(alice, saved)
    attempt = issue(alice, saved, episode)
    path = ROOT + "/episodes/" + episode["id"] + "/assessments"
    assert anonymous.get(ROOT + "/evaluation/report").status_code == 401
    assert bob.post(path, json={**bound(saved), "phase": "next-day"}).status_code == 404
    assert bob.post(path, json={**bound(other), "phase": "next-day"}).status_code == 404
    assert response(bob, other, attempt, response=attempt["options"][0]["id"]).status_code == 404
    assert ok(bob.get(ROOT + "/evaluation/report"))["totalIssued"] == 0
    alice.headers["X-Nabu-Account"] = bob.headers["X-Nabu-Account"]
    assert alice.get(ROOT + "/evaluation/report").status_code == 409


def test_http_answers_are_server_issued_and_drafts_are_unscored(env):
    app, new, _ = env
    alice = new("eval_unscored")
    saved, _ = setup_source(alice)
    episode = begin(alice, saved)
    path = ROOT + "/episodes/" + episode["id"] + "/assessments"
    command = {**bound(saved), "phase": "immediate"}
    issued = ok(alice.post(path, json=command))
    assert ok(alice.post(path, json=command)) == issued
    attempt = issued["attempt"]
    assert "answerKey" not in json.dumps(issued)
    assert attempt["sourceText"] != saved["text"]
    assert attempt["reviewStatus"] == "draft-unreviewed" and attempt["scoreAllowed"] is False
    assert all(option["id"] not in ("a", "b") for option in attempt["options"])
    for forged in ({"correct": True}, {"responseCorrect": True}, {"isFreshItem": True}, {"assistanceUsed": False}):
        assert response(alice, saved, attempt, response=attempt["options"][0]["id"], **forged).status_code == 422
    assert response(alice, saved, attempt, response="a").status_code == 422
    result = ok(response(alice, saved, attempt, response=attempt["options"][0]["id"]))
    assert result["result"]["outcome"] == "unscored"
    assert result["result"]["correct"] is None and result["result"]["scorer"] == "none"
    assert result["result"]["assistance"]["assistanceCondition"] == "no-recorded-assistance"
    assert result["result"]["assistance"]["outsideAppAssistanceUnknown"] is True
    assert result["learningEvidenceCreated"] is result["masteryUpdated"] is result["humanLearningValidated"] is False
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM research_observations").fetchone()[0] == 0


def test_http_help_is_receipted_before_response_and_cannot_rewrite_frozen_result(env):
    _, new, _ = env
    alice = new("eval_assisted")
    saved, _ = setup_source(alice)
    episode = begin(alice, saved)
    attempt = issue(alice, saved, episode)
    support_path = ROOT + "/episodes/" + episode["id"] + "/assistance"
    support_body = {**bound(saved), "kind": "hint", "attemptId": attempt["id"]}
    support = ok(alice.post(support_path, json=support_body))
    assert support["support"]["text"] and support["support"]["kind"] == "hint"
    assert ok(alice.post(support_path, json=support_body)) == support
    answer_path = ROOT + "/assessments/" + attempt["id"] + "/responses"
    answer_body = {**bound(saved), "response": attempt["options"][0]["id"]}
    answered = ok(alice.post(answer_path, json=answer_body))
    assert answered["result"]["assistance"]["assistanceCondition"] == "assisted"
    assert support["receipt"]["id"] in answered["result"]["assistance"]["receiptIds"]
    assert ok(alice.post(answer_path, json=answer_body)) == answered
    assert alice.post(answer_path, json={**answer_body, "response": attempt["options"][1]["id"]}).status_code == 409
    assert alice.post(support_path, json={**bound(saved), "kind": "answer-reveal", "attemptId": attempt["id"]}).status_code == 409
    assert ok(alice.post(answer_path, json=answer_body)) == answered


def test_http_24_hour_boundary_uses_server_time_and_a_different_fresh_item(env, monkeypatch):
    _, new, _ = env
    clock = [1800000000000]
    monkeypatch.setattr(evaluation, "now_ms", lambda: clock[0])
    alice = new("eval_next_day")
    saved, _ = setup_source(alice)
    episode = begin(alice, saved)
    clock[0] += 1000
    complete = ok(alice.post(ROOT + "/episodes/" + episode["id"] + "/complete", json=bound(saved)))["episode"]
    completed_at = complete["trainingCompletedAt"]
    first = issue(alice, saved, episode)
    assert first["freshness"]["serverSelected"] is True
    path = ROOT + "/episodes/" + episode["id"] + "/assessments"
    assert alice.post(path, json={**bound(saved), "phase": "immediate"}).status_code == 409
    clock[0] = completed_at + evaluation.DAY_MS - 1
    assert alice.post(path, json={**bound(saved), "phase": "next-day"}).status_code == 409
    assert ok(alice.get(ROOT + "/evaluation/due"))["episodes"] == []
    clock[0] += 1
    due = ok(alice.get(ROOT + "/evaluation/due"))["episodes"]
    assert [value["id"] for value in due] == [episode["id"]]
    second = issue(alice, saved, episode, "next-day")
    assert second["sourceText"] != first["sourceText"]
    assert second["issuedAt"] - completed_at == evaluation.DAY_MS
    assert second["dueAt"] == completed_at + evaluation.DAY_MS
    assert ok(alice.get(ROOT + "/evaluation/due"))["episodes"] == []
    result = ok(response(alice, saved, second, response=second["options"][0]["id"]))
    assert result["result"]["retentionDelayMs"] == evaluation.DAY_MS
    assert result["result"]["correct"] is None
    assert result["humanLearningValidated"] is False


def test_http_missing_and_skip_remain_in_report_denominators(env):
    _, new, _ = env
    alice = new("eval_missing")
    saved, _ = setup_source(alice)
    first = issue(alice, saved, begin(alice, saved))
    second = issue(alice, saved, begin(alice, saved))
    assert first["sourceText"] != second["sourceText"]
    skipped = ok(response(alice, saved, first, outcome="skip"))
    assert skipped["result"]["outcome"] == "skipped"
    assert response(alice, saved, second, outcome="missing").status_code == 422
    report = ok(alice.get(ROOT + "/evaluation/report"))
    assert report["totalIssued"] == 2
    assert sum(group["issued"] for group in report["groups"]) == 2
    assert sum(group["missing"] for group in report["groups"]) == 1
    assert sum(group["skipped"] for group in report["groups"]) == 1
    assert all(group["scored"] == 0 and group["proportionCorrect"] is None for group in report["groups"])
    assert report["inference"].startswith("descriptive-only")
    third = begin(alice, saved)
    assert alice.post(ROOT + "/episodes/" + third["id"] + "/assessments",
                      json={**bound(saved), "phase": "immediate"}).status_code == 409


def test_http_duplicate_text_with_a_new_item_id_is_not_fresh(env):
    app, new, _ = env
    alice = new("eval_freshness")
    saved, _ = setup_source(alice)
    original = next(item for item in evaluation.load_item_bank() if item["constructionId"] == SOURCE["constructionId"])
    duplicate = {**deepcopy(original), "id": original["id"] + "-different-id"}
    app.state.contextual_item_bank = [original, duplicate]
    issue(alice, saved, begin(alice, saved))
    another = begin(alice, saved)
    result = alice.post(ROOT + "/episodes/" + another["id"] + "/assessments",
                        json={**bound(saved), "phase": "immediate"})
    assert result.status_code == 409
    assert result.json()["detail"]["code"] == "evaluation-item-unavailable"


def test_http_source_correction_invalidates_pending_work_and_old_command_retries(env):
    _, new, _ = env
    alice = new("eval_revision")
    saved, state_revision = setup_source(alice)
    body = episode_body(saved)
    episode = ok(alice.post(ROOT + "/episodes", json=body))["episode"]
    attempt = issue(alice, saved, episode)
    edited = deepcopy(saved)
    edited["text"] = "Нет тетради."
    updated = save(alice, [edited], revision=state_revision)["state"]["texts"][0]
    assert alice.post(ROOT + "/episodes", json=body).status_code == 409
    assert response(alice, saved, attempt, response=attempt["options"][0]["id"]).status_code == 409
    assert response(alice, updated, attempt, response=attempt["options"][0]["id"]).status_code == 409


def test_http_evaluation_export_hides_keys_and_clear_removes_private_records(env):
    _, new, _ = env
    alice, bob = new("eval_archive"), new("eval_empty")
    saved, state_revision = setup_source(alice)
    episode = begin(alice, saved)
    issue(alice, saved, episode)
    archive = ok(alice.get("/api/lexa/export"))["archive"]["contextualEvaluation"]
    assert len(archive["episodes"]) == len(archive["attempts"]) == 1
    assert "answerKey" not in json.dumps(archive)
    assert "answer_key" not in json.dumps(archive)
    assert ok(bob.get("/api/lexa/export"))["archive"]["contextualEvaluation"]["attempts"] == []
    ok(alice.request("DELETE", "/api/lexa/history", json={"requestId": key(),
                    "expectedRevision": state_revision, "confirmation": "DELETE_MY_LEXA_DATA"}))
    cleared = ok(alice.get("/api/lexa/export"))["archive"]["contextualEvaluation"]
    for name in evaluation.TABLES:
        assert cleared[name] == []
    assert ok(alice.get(ROOT + "/evaluation/report"))["totalIssued"] == 0


def test_public_http_rejects_synthetic_mode_and_reviewed_mode_abstains_on_drafts(env):
    app, new, _ = env
    alice = new("eval_review_gate")
    saved, _ = setup_source(alice)
    app.state.contextual_assessment_mode = "synthetic-fixture"
    result = alice.post(ROOT + "/episodes", json=episode_body(saved))
    assert result.status_code == 503
    assert result.json()["detail"]["code"] == "invalid-evaluation-configuration"
    app.state.contextual_assessment_mode = "reviewed"
    episode = begin(alice, saved)
    assert episode["assessmentMode"] == "reviewed"
    result = alice.post(ROOT + "/episodes/" + episode["id"] + "/assessments",
                        json={**bound(saved), "phase": "immediate"})
    assert result.status_code == 409
    assert result.json()["detail"]["code"] == "evaluation-item-unavailable"


@pytest.mark.parametrize("variant,expected_kinds", [
    ("gloss-only", {"gloss"}),
    ("gloss-highlight", {"gloss", "cue-highlight"}),
    ("gloss-highlight-rule", {"gloss", "cue-highlight", "explanation"}),
])
def test_episode_help_delivers_only_assigned_arm_and_records_available_parts(env, monkeypatch, variant, expected_kinds):
    app, new, anonymous = env
    original_choice = evaluation.secrets.choice
    monkeypatch.setattr(evaluation.secrets, "choice", lambda values: variant if values is evaluation.VARIANTS else original_choice(values))
    alice, bob = new("eval_help"), new("eval_help_other")
    saved, _ = setup_source(alice)
    other, _ = setup_source(bob)
    episode = begin(alice, saved)
    path, body = ROOT + "/episodes/" + episode["id"] + "/help", bound(saved)
    assert anonymous.post(path, json=body).status_code == 401
    assert bob.post(path, json=bound(other)).status_code == 404
    assert alice.post(path, json={**body, "variant": "gloss-highlight-rule"}).status_code == 422
    delivered = ok(alice.post(path, json=body))
    assert delivered["analysis"]["variant"] == episode["assignedVariant"] == variant
    assert delivered["analysis"]["binding"]["sourceHash"] == saved["_nabu"]["sourceHash"]
    actual_kinds = {kind for kind, present in (("gloss", delivered["analysis"]["meaning"]),
                    ("cue-highlight", delivered["analysis"]["cues"]), ("explanation", delivered["analysis"]["explanation"])) if present}
    assert actual_kinds == expected_kinds
    assert {receipt["kind"] for receipt in evaluation_receipts(app)} == expected_kinds
    assert len(delivered["receiptIds"]) == len(expected_kinds)
    assert all(receipt["attentionObserved"] is False for receipt in evaluation_receipts(app))
    assert delivered["learningEvidenceCreated"] is delivered["masteryUpdated"] is False
    assert ok(alice.post(path, json=body)) == delivered
    assert len(evaluation_receipts(app)) == len(expected_kinds)
    issue(alice, saved, episode)
    assert alice.post(path, json=bound(saved)).status_code == 409


def test_source_delivery_is_linked_without_claiming_display_or_rewriting_finished_attempts(env):
    app, new, _ = env
    alice = new("eval_related_help")
    saved, _ = setup_source(alice)
    attempts = [issue(alice, saved, begin(alice, saved)) for _ in range(2)]
    selection = episode_body(saved)
    selection.pop("constructionId")
    presentation = ok(alice.post(ROOT + "/analyses", json=selection))
    # Delivery during an active check is conservative assistance telemetry;
    # it does not assert that the client rendered it or that a person attended.
    delivered = evaluation_receipts(app)
    assert len(delivered) == 6
    assert {receipt["basis"] for receipt in delivered} == {"server-delivered-related-source-help"}
    assert all(receipt["attentionObserved"] is False for receipt in delivered)
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM lexa_context_events").fetchone()[0] == 0
    value = presentation["analysis"]
    command = {**bound(saved), "start": value["selection"]["start"], "end": value["selection"]["end"],
               "kind": "gloss", "modality": value["modality"], "variant": value["variant"],
               "presentationId": presentation["presentationId"], "assistanceUsed": False}
    recorded = ok(alice.post(ROOT + "/events", json=command))
    assert recorded["recorded"] is True
    assert ok(alice.post(ROOT + "/events", json=command)) == recorded
    assert len(evaluation_receipts(app)) == 8
    with sqlite3.connect(app.state.db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM lexa_context_events").fetchone()[0] == 1
    answered = []
    for attempt in attempts:
        body = {**bound(saved), "response": attempt["options"][0]["id"]}
        path = ROOT + "/assessments/" + attempt["id"] + "/responses"
        result = ok(alice.post(path, json=body))
        assert result["result"]["assistance"]["assistanceCondition"] == "assisted"
        assert result["result"]["assistance"]["relatedSourceHelp"] is True
        assert result["result"]["assistance"]["playbackCount"] == 0
        answered.append((path, body, result))
    ok(alice.post(ROOT + "/events", json={**command, "requestId": key()}))
    assert len(evaluation_receipts(app)) == 8
    for path, body, result in answered:
        assert ok(alice.post(path, json=body)) == result


def test_unlinked_source_playback_must_reconcile_before_a_related_reading_answer(env):
    _, new, _ = env
    alice = new("eval_pending_source")
    timed = parse_text_import("1\n00:00:00,000 --> 00:00:02,000\n" + SOURCE["frame"] + "\n", "source.srt")
    saved = save(alice, [document(**timed, language=SOURCE["language"],
                                 media={"kind": "audio", "url": "https://example.invalid/source.wav"})])["state"]["texts"][0]
    attempt = issue(alice, saved, begin(alice, saved))
    selection = episode_body(saved)
    selection.pop("constructionId")
    selection["modality"] = "listening"
    session = ok(alice.post(ROOT + "/listening", json=selection))
    pending = ok(item_action(alice, saved, session, "play"))
    blocked = response(alice, saved, attempt, response=attempt["options"][0]["id"])
    assert blocked.status_code == 409
    assert blocked.json()["detail"]["code"] == "playback-receipt-pending"
    ok(item_action(alice, saved, pending, "playback-started", playbackToken=pending["playback"]["token"]))
    answered = ok(response(alice, saved, attempt, response=attempt["options"][0]["id"]))
    assert answered["result"]["assistance"]["assistanceCondition"] == "assisted"
    assert answered["result"]["assistance"]["relatedSourceHelp"] is True
    assert answered["result"]["assistance"]["playbackCount"] == 0


def test_episode_listening_accepts_exact_span_offsets_and_uses_assigned_variant(env, monkeypatch):
    _, new, _ = env
    original_choice = evaluation.secrets.choice
    monkeypatch.setattr(evaluation.secrets, "choice", lambda values: "gloss-only" if values is evaluation.VARIANTS else original_choice(values))
    alice = new("eval_episode_audio")
    timed = parse_text_import("1\n00:00:00,000 --> 00:00:02,000\n" + SOURCE["frame"] + "\n", "source.srt")
    saved = save(alice, [document(**timed, language=SOURCE["language"],
                                 media={"kind": "audio", "url": "https://example.invalid/source.wav"})])["state"]["texts"][0]
    episode = begin(alice, saved, modality="listening", variant="gloss-highlight-rule")
    assert episode["assignedVariant"] == "gloss-only"
    body = episode_body(saved, modality="listening", variant="gloss-highlight-rule", episodeId=episode["id"])
    body.pop("constructionId")
    assert all(set(span) == {"start", "end"} for span in body["spans"])
    session = ok(alice.post(ROOT + "/listening", json=body))
    assert ok(alice.post(ROOT + "/listening", json=body)) == session
    assert session["variant"] == episode["assignedVariant"]
    assert session["audio"]["status"] == "provided-cue"
    assert session["captions"] is None and saved["text"] not in json.dumps(session)
    assert alice.post(ROOT + "/listening", json={**body, "requestId": key(), "spans": [{"start": 0, "end": 1}]}).status_code == 409
    assert alice.post(ROOT + "/listening", json={**body, "requestId": key(), "outputLanguage": "fr"}).status_code == 409
    help_view = ok(alice.post(ROOT + "/listening/" + session["sessionId"] + "/help",
                             json={**bound(saved), "expectedSessionRevision": session["revision"]}))
    assert help_view["analysis"]["variant"] == "gloss-only"
    assert help_view["analysis"]["cues"] == [] and help_view["analysis"]["explanation"] is None
    assert help_view["session"]["assistance"]["captionsUsed"] is True


def test_fresh_assessment_audio_keeps_training_authority_and_requires_real_receipt(env):
    app, new, anonymous = env
    alice, bob = new("eval_fresh_audio"), new("eval_fresh_other")
    saved, _ = setup_source(alice)
    other, _ = setup_source(bob)
    episode, attempt, item, record = seed_synthetic_listening(app, alice, saved)
    path, body = ROOT + "/assessments/" + attempt["id"] + "/listening", bound(saved)
    assert anonymous.post(path, json=body).status_code == 401
    assert bob.post(path, json=bound(other)).status_code == 404
    session = ok(alice.post(path, json=body))
    assert ok(alice.post(path, json=body)) == session
    assert ok(alice.post(path, json=bound(saved)))["sessionId"] == session["sessionId"]
    assert session["binding"] == item["audio"]["binding"]
    assert session["requestBinding"]["documentId"] == saved["_nabu"]["documentId"]
    assert session["binding"]["documentId"] != session["requestBinding"]["documentId"]
    assert session["attemptId"] == attempt["id"] and session["episodeId"] == episode["id"]
    assert session["audio"]["status"] == "synthetic-test-cue" and session["audio"]["alignmentVerified"] is False
    assert item["text"] not in json.dumps(session) and "answerKey" not in json.dumps(session)
    assert response(alice, saved, attempt, response=attempt["options"][0]["id"]).status_code == 409
    pending = ok(item_action(alice, saved, session, "play"))
    assert pending["playbackCount"] == 0 and evaluation_receipts(app) == []
    assert ok(alice.post(path, json=bound(saved)))["playback"]["token"] == pending["playback"]["token"]
    assert response(alice, saved, attempt, response=attempt["options"][0]["id"]).status_code == 409
    assert item_action(alice, saved, pending, "playback-started", playbackToken=pending["playback"]["token"],
                       mediaContentHash="0" * 64).status_code == 409
    started = ok(item_action(alice, saved, pending, "playback-started", playbackToken=pending["playback"]["token"],
                              mediaContentHash=record["mediaContentHash"]))
    assert started["playbackCount"] == 1
    assert item_action(alice, saved, started, "playback-started", playbackToken=pending["playback"]["token"],
                       mediaContentHash=record["mediaContentHash"]).status_code == 422
    result = ok(response(alice, saved, attempt, response=attempt["options"][0]["id"]))
    assert result["result"]["assistance"]["playbackCount"] == 1
    assert result["result"]["assistance"]["assistanceCondition"] == "no-recorded-assistance"
    assert result["result"]["synthetic"] is True
    assert result["learningEvidenceCreated"] is result["masteryUpdated"] is result["humanLearningValidated"] is False
    assert evaluation_receipts(app)[0]["basis"] == "consumed-playback-acknowledgment"


def test_pending_replay_cannot_be_hidden_and_uncertainty_is_assisted(env):
    app, new, _ = env
    alice = new("eval_replay_pending")
    saved, _ = setup_source(alice)
    _, attempt, _, record = seed_synthetic_listening(app, alice, saved)
    session = ok(alice.post(ROOT + "/assessments/" + attempt["id"] + "/listening", json=bound(saved)))
    pending = ok(item_action(alice, saved, session, "play"))
    started = ok(item_action(alice, saved, pending, "playback-started", playbackToken=pending["playback"]["token"],
                              mediaContentHash=record["mediaContentHash"]))
    replay = ok(item_action(alice, saved, started, "play"))
    assert replay["playback"]["kind"] == "replay" and replay["assistance"]["replayUsed"] is False
    for action in ("play", "replay", "close"):
        assert item_action(alice, saved, replay, action).status_code == 409
    blocked = response(alice, saved, attempt, response=attempt["options"][0]["id"])
    assert blocked.status_code == 409 and blocked.json()["detail"]["code"] == "playback-receipt-pending"
    uncertain = ok(item_action(alice, saved, replay, "playback-unconfirmed", playbackToken=replay["playback"]["token"]))
    assert uncertain["playbackCount"] == 1
    assert uncertain["assistance"]["playbackUnconfirmed"] is True
    assert uncertain["assistance"]["replayUsed"] is False
    result = ok(response(alice, saved, attempt, response=attempt["options"][0]["id"]))
    assert result["result"]["assistance"]["assistanceCondition"] == "assisted"
    assert result["result"]["assistance"]["playbackCount"] == 1
    assert "playback-unconfirmed" in result["result"]["assistance"]["kinds"]
    assert result["result"]["synthetic"] is True and result["humanLearningValidated"] is False


def test_fresh_item_transcript_help_is_explicit_and_sticky_on_the_correct_attempt(env):
    app, new, _ = env
    alice = new("eval_item_help")
    saved, _ = setup_source(alice)
    episode, attempt, item, _ = seed_synthetic_listening(app, alice, saved)
    session = ok(alice.post(ROOT + "/assessments/" + attempt["id"] + "/listening", json=bound(saved)))
    path = ROOT + "/listening/" + session["sessionId"] + "/help"
    body = {**bound(saved), "expectedSessionRevision": session["revision"]}
    help_view = ok(alice.post(path, json=body))
    assert ok(alice.post(path, json=body)) == help_view
    assert help_view["session"]["captions"][0]["text"] == item["text"]
    assert help_view["session"]["captions"][0]["text"] != saved["text"]
    assert help_view["analysis"]["binding"] == item["audio"]["binding"]
    assert help_view["analysis"]["variant"] == episode["assignedVariant"]
    assert help_view["session"]["requestBinding"]["documentId"] == saved["_nabu"]["documentId"]
    receipts = evaluation_receipts(app)
    assert receipts and {receipt["attemptId"] for receipt in receipts} == {attempt["id"]}
    assert "caption-opened" in {receipt["kind"] for receipt in receipts}
    hidden = ok(item_action(alice, saved, help_view["session"], "hide-captions"))
    assert hidden["captions"] is None and hidden["assistance"]["captionsUsed"] is True
    answered = ok(response(alice, saved, attempt, outcome="skip"))
    assert answered["result"]["assistance"]["captionsUsed"] is True
    assert answered["result"]["assistance"]["assistanceCondition"] == "assisted"
    assert answered["result"]["correct"] is None


def test_original_source_edit_invalidates_fresh_audio_sessions_and_retries(env):
    app, new, _ = env
    alice = new("eval_item_source")
    saved, revision = setup_source(alice)
    _, attempt, _, _ = seed_synthetic_listening(app, alice, saved)
    path, body = ROOT + "/assessments/" + attempt["id"] + "/listening", bound(saved)
    session = ok(alice.post(path, json=body))
    edited = deepcopy(saved)
    edited["text"] = "Нет тетради."
    updated = save(alice, [edited], revision=revision)["state"]["texts"][0]
    assert alice.get(ROOT + "/listening/" + session["sessionId"]).status_code == 409
    assert alice.post(path, json=body).status_code == 409
    assert item_action(alice, updated, session, "play").status_code == 409
    assert response(alice, updated, attempt, response=attempt["options"][0]["id"]).status_code == 409


def test_public_listening_assessment_abstains_when_no_reviewed_material_exists(env):
    _, new, _ = env
    alice = new("eval_no_audio_bank")
    saved, _ = setup_source(alice)
    episode = begin(alice, saved, modality="listening")
    assert alice.post(ROOT + "/episodes/" + episode["id"] + "/help", json=bound(saved)).status_code == 422
    unavailable = alice.post(ROOT + "/episodes/" + episode["id"] + "/assessments",
                             json={**bound(saved), "phase": "immediate"})
    assert unavailable.status_code == 409
    assert unavailable.json()["detail"]["code"] == "evaluation-item-unavailable"
