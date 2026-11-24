"""Synthetic contract tests, not observations of actual learner performance."""
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import uuid

import pytest

import contextual_evaluation as E
from lexa_contracts import language_registry


def rid():
    return str(uuid.uuid4())


@pytest.fixture
def env(monkeypatch):
    conn = sqlite3.connect(":memory:", isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("CREATE TABLE users(id TEXT PRIMARY KEY)")
    conn.executemany("INSERT INTO users VALUES(?)", [("alice",), ("bob",)])
    conn.executescript(E.SCHEMA)
    clock = [1_800_000_000_000]
    monkeypatch.setattr(E, "now_ms", lambda: clock[0])
    yield conn, clock
    conn.close()


def tx(conn, fn, *args, **kwargs):
    conn.execute("BEGIN IMMEDIATE")
    try:
        result = fn(conn, *args, **kwargs)
    except Exception:
        conn.rollback()
        raise
    conn.commit()
    return result


def source(language="en"):
    text = "A different training passage."
    return {"documentId": rid(), "revision": 1, "sourceHash": hashlib.sha256(text.encode()).hexdigest(),
            "sourceRef": {"contentId": "source-" + rid(), "version": 1, "language": language}}, text


def start(conn, *, uid="alice", scope="", language="en", modality="reading", mode="synthetic-fixture",
          construction="en-passive", request_id=None, binding=None, text=None):
    if binding is None:
        binding, text = source(language)
    result = tx(conn, E.begin_episode, uid, scope, request_id or rid(), binding=binding,
                language=language, construction_id=construction, modality=modality, source_text=text,
                target_spans=[{"start": 0, "end": 1}], assessment_mode=mode)
    return result["episode"], binding


def bank(language="en", construction="en-passive", modality="reading", status="synthetic-fixture"):
    items = [deepcopy(i) for i in E.load_item_bank() if i["language"] == language and i["constructionId"] == construction]
    for i in items:
        i["reviewStatus"] = status
        i["modality"] = modality
        if status == "reviewed":
            i["review"] = {"reviewerId": "synthetic-review-record", "itemVersion": 1}
        if modality == "listening":
            i["audio"] = {"status": "synthetic-test-cue", "alignmentVerified": False,
                          "binding": {"sourceHash": hashlib.sha256(i["text"].encode()).hexdigest()},
                          "mediaIdentity": "a" * 64, "transcriptIdentity": "b" * 64,
                          "media": {"kind": "audio", "url": "https://example.invalid/synthetic-test.wav"},
                          "startSeconds": 0.0, "endSeconds": 2.0, "granularity": "subtitle-cue",
                          "privateTranscript": i["text"]}
    return items


def issue(conn, episode, binding, *, phase="immediate", items=None, uid="alice", scope="", request_id=None):
    return tx(conn, E.issue_assessment, uid, scope, request_id or rid(), episode_id=episode["id"],
              phase=phase, current_binding=binding, item_bank=items or bank(episode["language"], episode["constructionId"], episode["modality"]))["attempt"]


def stored_answer(conn, attempt_id, uid="alice"):
    row = conn.execute("SELECT answer_key FROM contextual_eval_attempts WHERE owner_user_id=? AND id=?", (uid, attempt_id)).fetchone()
    return json.loads(row[0])[0]


def answer(conn, attempt, binding, *, uid="alice", scope="", response=None, request_id=None, outcome="response"):
    if response is None and outcome == "response":
        response = stored_answer(conn, attempt["id"], uid)
    return tx(conn, E.submit_response, uid, scope, request_id or rid(), attempt_id=attempt["id"],
              current_binding=binding, response=response, outcome=outcome)


def aid(conn, episode, attempt, binding, kind="hint", *, delivery=None, request_id=None, uid="alice"):
    return tx(conn, E.record_assistance, uid, "", request_id or rid(), episode_id=episode["id"],
              attempt_id=attempt["id"] if attempt else None, kind=kind, current_binding=binding,
              verified_audio_delivery=delivery)


def test_bank_covers_registry_and_each_construction_with_new_draft_contexts():
    items = E.load_item_bank()
    fixtures = json.loads((Path(E.__file__).parent / "public/contextual-grammar-fixtures.json").read_text())["entries"]
    assert {i["language"] for i in items} == {r["code"] for r in language_registry()}
    assert {i["constructionId"] for i in items} == {f["constructionId"] for f in fixtures}
    for i in items:
        E.validate_item(i)
        assert i["text"] not in {f["frame"] for f in fixtures}
        assert i["reviewStatus"] == "draft-unreviewed"
    for construction in {i["constructionId"] for i in items}:
        assert len({i["text"] for i in items if i["constructionId"] == construction}) >= 2


@pytest.mark.parametrize("language", [r["code"] for r in language_registry()])
def test_every_language_supports_separate_fresh_immediate_and_next_day(env, language):
    conn, clock = env
    construction = next(i["constructionId"] for i in E.load_item_bank() if i["language"] == language)
    episode, binding = start(conn, language=language, construction=construction)
    immediate = issue(conn, episode, binding)
    first = answer(conn, immediate, binding)
    assert first["result"]["correct"] is True
    assert first["result"]["synthetic"] is True
    clock[0] += E.DAY_MS
    delayed = issue(conn, episode, binding, phase="next-day")
    assert delayed["sourceText"] != immediate["sourceText"]
    later = answer(conn, delayed, binding)
    assert later["result"]["retentionDelayMs"] == E.DAY_MS
    assert later["learningEvidenceCreated"] is False
    assert E.due_assessments(conn, "alice", "")["episodes"] == []


def test_assignment_is_server_controlled_stable_per_learner_study(env, monkeypatch):
    conn, _ = env
    monkeypatch.setattr(E.secrets, "choice", lambda values: values[1])
    first, _ = start(conn)
    second, _ = start(conn, modality="listening")
    assert first["assignedVariant"] == second["assignedVariant"] == "gloss-highlight"
    assert conn.execute("SELECT COUNT(*) FROM contextual_eval_enrollments").fetchone()[0] == 1
    with pytest.raises(TypeError):
        E.begin_episode(conn, "alice", "", rid(), assigned_variant="gloss-only")


def test_command_ids_are_owner_scoped_and_retries_are_exact(env):
    conn, _ = env
    req = rid()
    binding, text = source()
    first, _ = start(conn, request_id=req, binding=binding, text=text)
    duplicate, _ = start(conn, request_id=req, binding=binding, text=text)
    assert duplicate == first
    other, _ = start(conn, uid="bob", request_id=req, binding=binding, text=text)
    assert other["id"] != first["id"]
    with pytest.raises(E.EvaluationError, match="different content"):
        start(conn, request_id=req, binding=binding, text=text, modality="listening")


def test_hash_spans_and_current_binding_are_enforced(env):
    conn, _ = env
    binding, text = source()
    bad = {**binding, "sourceHash": "0" * 64}
    with pytest.raises(E.EvaluationError, match="hash"):
        start(conn, binding=bad, text=text)
    episode, _ = start(conn, binding=binding, text=text)
    with pytest.raises(E.EvaluationError, match="source changed"):
        issue(conn, episode, {**binding, "revision": 2})
    with pytest.raises(E.EvaluationError, match="complete source"):
        issue(conn, episode, {k: v for k, v in binding.items() if k != "sourceRef"})
    with pytest.raises(E.EvaluationError, match="unavailable"):
        issue(conn, episode, binding, uid="bob")


def test_next_day_is_24_hours_after_frozen_training_end(env):
    conn, clock = env
    episode, binding = start(conn)
    with pytest.raises(E.EvaluationError, match="not yet eligible"):
        issue(conn, episode, binding, phase="next-day")
    clock[0] += 5000
    complete = tx(conn, E.complete_learning, "alice", "", rid(), episode_id=episode["id"], current_binding=binding)
    anchor = complete["episode"]["trainingCompletedAt"]
    clock[0] = anchor + E.DAY_MS - 1
    with pytest.raises(E.EvaluationError, match="not yet eligible"):
        issue(conn, episode, binding, phase="next-day")
    assert E.due_assessments(conn, "alice", "")["episodes"] == []
    clock[0] += 1
    assert E.due_assessments(conn, "alice", "")["episodes"][0]["id"] == episode["id"]
    issued = issue(conn, episode, binding, phase="next-day")
    assert issued["dueAt"] == clock[0]


def test_issue_hides_keys_remaps_options_and_is_idempotent(env):
    conn, clock = env
    episode, binding = start(conn)
    req = rid()
    attempt = issue(conn, episode, binding, request_id=req)
    clock[0] += 1000
    assert issue(conn, episode, binding, request_id=req) == attempt
    assert "answerKey" not in json.dumps(attempt)
    assert all(len(o["id"]) == 32 for o in attempt["options"])
    with pytest.raises(E.EvaluationError, match="already has an immutable item"):
        issue(conn, episode, binding)
    output = E.export_evaluation(conn, "alice", "")
    assert "answer_key" not in json.dumps(output)
    assert "answerKey" not in json.dumps(output)


def test_repeated_item_or_same_text_cannot_be_reissued_as_fresh(env):
    conn, clock = env
    episode, binding = start(conn)
    items = bank()[:1]
    first = issue(conn, episode, binding, items=items)
    answer(conn, first, binding)
    clock[0] += E.DAY_MS
    copy = deepcopy(items[0]); copy["id"] = "renamed-item"
    with pytest.raises(E.EvaluationError, match="No fresh"):
        issue(conn, episode, binding, phase="next-day", items=[copy])
    later_episode, _ = start(conn, binding=binding, text="A different training passage.")
    with pytest.raises(E.EvaluationError, match="No fresh"):
        issue(conn, later_episode, binding, items=items)


def test_training_passage_excerpt_is_not_a_fresh_item(env):
    conn, _ = env
    item = bank()[0]
    text = "Prefix. " + item["text"] + " Extra context."
    binding, _ = source(); binding["sourceHash"] = hashlib.sha256(text.encode()).hexdigest()
    episode, binding = start(conn, binding=binding, text=text)
    with pytest.raises(E.EvaluationError, match="No fresh"):
        issue(conn, episode, binding, items=[item])


def test_unreviewed_human_sessions_cannot_get_synthetic_scores(env):
    conn, _ = env
    episode, binding = start(conn, mode="unscored")
    items = bank(status="draft-unreviewed")
    attempt = issue(conn, episode, binding, items=items)
    assert attempt["scoreAllowed"] is False
    result = answer(conn, attempt, binding)
    assert result["result"]["correct"] is None
    assert result["result"]["outcome"] == "unscored"
    assert result["result"]["synthetic"] is False
    assert result["humanLearningValidated"] is False


def test_reviewed_scoring_requires_version_bound_review_and_server_keys(env):
    conn, _ = env
    episode, binding = start(conn, mode="reviewed")
    with pytest.raises(E.EvaluationError, match="No fresh"):
        issue(conn, episode, binding, items=bank(status="draft-unreviewed"))
    items = bank(status="reviewed")
    items[0]["review"]["itemVersion"] = 2
    with pytest.raises(E.EvaluationError, match="version-bound"):
        issue(conn, episode, binding, items=items)
    attempt = issue(conn, episode, binding, items=bank(status="reviewed"))
    incorrect = next(o["id"] for o in attempt["options"] if o["id"] != stored_answer(conn, attempt["id"]))
    result = answer(conn, attempt, binding, response=incorrect)
    assert result["result"]["correct"] is False
    assert result["result"]["synthetic"] is False


def test_assistance_is_frozen_in_result_and_cannot_be_retroactive(env):
    conn, clock = env
    episode, binding = start(conn)
    attempt = issue(conn, episode, binding)
    req = rid()
    support = aid(conn, episode, attempt, binding, request_id=req)
    assert aid(conn, episode, attempt, binding, request_id=req) == support
    clock[0] += 1234
    result = answer(conn, attempt, binding)
    snapshot = result["result"]["assistance"]
    assert snapshot["assistanceCondition"] == "assisted"
    assert len(snapshot["receiptIds"]) == 1
    assert result["result"]["responseLatencyMs"] == 1234
    with pytest.raises(E.EvaluationError, match="frozen result"):
        aid(conn, episode, attempt, binding)
    assert E.get_attempt(conn, "alice", "", attempt["id"])["attempt"]["result"] == result["result"]


def test_response_retries_cannot_regrade_or_rewrite_latency(env):
    conn, clock = env
    episode, binding = start(conn)
    attempt = issue(conn, episode, binding)
    req = rid()
    result = answer(conn, attempt, binding, request_id=req)
    clock[0] += 9999
    assert answer(conn, attempt, binding, request_id=req) == result
    with pytest.raises(E.EvaluationError, match="immutable response"):
        answer(conn, attempt, binding)
    with pytest.raises(TypeError):
        E.submit_response(conn, "alice", "", rid(), attempt_id=attempt["id"], current_binding=binding, responseCorrect=True)


def test_client_cannot_claim_freshness_or_send_nonissued_choice(env):
    conn, _ = env
    episode, binding = start(conn)
    attempt = issue(conn, episode, binding)
    with pytest.raises(E.EvaluationError, match="issued with this item"):
        answer(conn, attempt, binding, response="a")
    with pytest.raises(TypeError):
        E.issue_assessment(conn, "alice", "", rid(), episode_id=episode["id"], phase="immediate", current_binding=binding, isFreshItem=True)


@pytest.mark.parametrize("language", [r["code"] for r in language_registry()])
def test_listening_payloads_hide_transcripts_and_require_initial_playback(env, language):
    conn, _ = env
    construction = next(i["constructionId"] for i in E.load_item_bank() if i["language"] == language)
    episode, binding = start(conn, language=language, construction=construction, modality="listening")
    attempt = issue(conn, episode, binding)
    assert attempt["captionsHidden"] is True
    assert "sourceText" not in attempt and "targetSpans" not in attempt and "captions" not in attempt
    assert "privateTranscript" not in json.dumps(attempt)
    with pytest.raises(E.EvaluationError, match="initial playback"):
        answer(conn, attempt, binding)
    with pytest.raises(E.EvaluationError, match="server-issued"):
        aid(conn, episode, attempt, binding, "playback-started")
    delivery = {"consumed": True, "deliveryId": rid(), "attemptId": attempt["id"]}
    aid(conn, episode, attempt, binding, "playback-started", delivery=delivery)
    result = answer(conn, attempt, binding)
    assert result["result"]["assistance"]["assistanceCondition"] == "no-recorded-assistance"
    assert result["result"]["independentCertification"] is False


def test_captions_and_replay_are_sticky_assistance_and_delivery_tokens_are_not_reusable(env):
    conn, _ = env
    episode, binding = start(conn, modality="listening")
    attempt = issue(conn, episode, binding)
    delivery = {"consumed": True, "deliveryId": rid(), "attemptId": attempt["id"]}
    aid(conn, episode, attempt, binding, "playback-started", delivery=delivery)
    with pytest.raises(E.EvaluationError, match="already recorded"):
        aid(conn, episode, attempt, binding, "playback-started", delivery=delivery)
    replay = {"consumed": True, "deliveryId": rid(), "attemptId": attempt["id"]}
    aid(conn, episode, attempt, binding, "audio-replay", delivery=replay)
    captions = aid(conn, episode, attempt, binding, "caption-opened")
    assert captions["support"]["text"]
    opened = E.get_attempt(conn, "alice", "", attempt["id"])["attempt"]
    assert opened["captionsOpened"] is True and opened["captionsHidden"] is False
    assert opened["captions"]["text"] == captions["support"]["text"]
    result = answer(conn, attempt, binding)["result"]
    assert result["assistance"]["captionsUsed"] is True
    assert result["assistance"]["replayUsed"] is True
    assert result["assistance"]["assistanceCondition"] == "assisted"


def test_listening_never_substitutes_reading_or_unverified_audio(env):
    conn, _ = env
    episode, binding = start(conn, modality="listening")
    with pytest.raises(E.EvaluationError, match="No fresh"):
        issue(conn, episode, binding, items=bank())
    unverified = bank(modality="listening")
    for item in unverified:
        item["audio"]["status"] = "provided-cue"
    with pytest.raises(E.EvaluationError, match="No fresh"):
        issue(conn, episode, binding, items=unverified)


def test_report_separates_missing_skipped_unscored_assisted_and_modalities(env):
    conn, clock = env
    episode, binding = start(conn)
    immediate = issue(conn, episode, binding)
    aid(conn, episode, immediate, binding)
    answer(conn, immediate, binding)
    clock[0] += E.DAY_MS
    issue(conn, episode, binding, phase="next-day")
    listen, bind2 = start(conn, modality="listening", construction="en-discourse-reference")
    audio = issue(conn, listen, bind2)
    answer(conn, audio, bind2, outcome="skip")
    report = E.evaluation_report(conn, "alice", "")
    assert report["totalIssued"] == 3
    assert sum(g["missing"] for g in report["groups"]) == 1
    assert sum(g["skipped"] for g in report["groups"]) == 1
    assert sum(g["scored"] for g in report["groups"]) == 1
    assert {g["modality"] for g in report["groups"]} == {"reading", "listening"}
    assert {g["phase"] for g in report["groups"]} == {"immediate", "next-day"}
    assert report["masteryUpdated"] is False and report["humanLearningValidated"] is False
    assert "no causal" in report["inference"]
    assert E.evaluation_report(conn, "bob", "")["groups"] == []


def test_clear_and_account_deletion_cover_private_evaluation_without_cross_account_loss(env):
    conn, _ = env
    episode, binding = start(conn)
    attempt = issue(conn, episode, binding)
    aid(conn, episode, attempt, binding)
    answer(conn, attempt, binding)
    other, _ = start(conn, uid="bob")
    tx(conn, E.clear_evaluation, "alice", "")
    for table in E.TABLES:
        assert conn.execute("SELECT COUNT(*) FROM contextual_eval_" + table + " WHERE owner_user_id='alice'").fetchone()[0] == 0
    assert E.get_episode(conn, "bob", "", other["id"])["episode"]["id"] == other["id"]
    conn.execute("DELETE FROM users WHERE id='bob'")
    assert conn.execute("SELECT COUNT(*) FROM contextual_eval_episodes").fetchone()[0] == 0


def test_source_change_rejects_attempt_help_and_answer(env):
    conn, _ = env
    episode, binding = start(conn)
    attempt = issue(conn, episode, binding)
    revised = {**binding, "sourceRef": {"contentId": "other-source", "version": 2, "language": "en"}}
    with pytest.raises(E.EvaluationError, match="source changed"):
        aid(conn, episode, attempt, revised)
    with pytest.raises(E.EvaluationError, match="source changed"):
        answer(conn, attempt, revised)
    assert E.get_attempt(conn, "alice", "", attempt["id"])["attempt"]["status"] == "open"


def test_default_bank_is_never_synthetic_scored_and_nonenglish_output_abstains(env):
    conn, _ = env
    episode, binding = start(conn)
    with pytest.raises(E.EvaluationError, match="No fresh"):
        tx(conn, E.issue_assessment, "alice", "", rid(), episode_id=episode["id"], phase="immediate", current_binding=binding)
    binding2, text = source()
    entry = tx(conn, E.begin_episode, "alice", "", rid(), binding=binding2, language="en", construction_id="en-passive",
               modality="reading", source_text=text, target_spans=[{"start": 0, "end": 1}], output_language="ar")
    with pytest.raises(E.EvaluationError, match="No fresh"):
        tx(conn, E.issue_assessment, "alice", "", rid(), episode_id=entry["episode"]["id"], phase="immediate", current_binding=binding2)


def test_training_help_freezes_when_immediate_assessment_starts(env):
    conn, _ = env
    episode, binding = start(conn)
    aid(conn, episode, None, binding, "gloss")
    issue(conn, episode, binding)
    with pytest.raises(E.EvaluationError, match="Training has finished"):
        aid(conn, episode, None, binding, "explanation")


def test_descriptor_alone_cannot_create_real_listening_material(env):
    conn, _ = env
    episode, binding = start(conn, modality="listening")
    attempt = issue(conn, episode, binding)
    with pytest.raises(E.EvaluationError, match="complete server-held"):
        E.get_attempt_material(conn, "alice", "", attempt["id"])


def test_trusted_projection_receipts_count_as_assistance(env):
    conn, _ = env
    episode, binding = start(conn)
    attempt = issue(conn, episode, binding)
    delivered = {"kind": "gloss", "receiptId": rid(), "artifactId": "server-projection"}
    tx(conn, E.record_assistance, "alice", "", rid(), episode_id=episode["id"], attempt_id=attempt["id"],
       kind="gloss", current_binding=binding, delivered_support=delivered)
    result = answer(conn, attempt, binding)["result"]
    assert result["assistance"]["assistanceCondition"] == "assisted"
    assert "gloss" in result["assistance"]["kinds"]


def test_help_without_client_attempt_id_is_linked_and_finished_results_stay_frozen(env):
    conn, _ = env
    episode, binding = start(conn)
    attempt = issue(conn, episode, binding)
    kwargs = {"binding": binding, "language": "en", "construction_ids": ["en-passive"],
              "kind": "explanation", "delivered_support": {"kind": "explanation", "receiptId": rid()}}
    req = rid()
    linked = tx(conn, E.record_source_assistance, "alice", "", req, **kwargs)
    assert linked["linkedAttempts"] == 1
    assert tx(conn, E.record_source_assistance, "alice", "", req, **kwargs) == linked
    result = answer(conn, attempt, binding)["result"]
    assert result["assistance"]["assistanceCondition"] == "assisted"
    assert result["assistance"]["relatedSourceHelp"] is True
    later = tx(conn, E.record_source_assistance, "alice", "", rid(), **kwargs)
    assert later["linkedAttempts"] == 0 and later["frozenAttemptsNotChanged"] == 1
    assert E.get_attempt(conn, "alice", "", attempt["id"])["attempt"]["result"] == result


def test_related_source_playback_cannot_substitute_for_actual_assessment_audio(env):
    conn, _ = env
    episode, binding = start(conn, modality="listening")
    attempt = issue(conn, episode, binding)
    tx(conn, E.record_source_assistance, "alice", "", rid(), binding=binding, language="en",
       construction_ids=None, kind="playback-started", delivered_support={"kind": "playback-started", "receiptId": rid()})
    with pytest.raises(E.EvaluationError, match="initial playback"):
        answer(conn, attempt, binding)
    delivery = {"consumed": True, "deliveryId": rid(), "attemptId": attempt["id"]}
    aid(conn, episode, attempt, binding, "playback-started", delivery=delivery)
    result = answer(conn, attempt, binding)["result"]
    assert result["assistance"]["assistanceCondition"] == "assisted"
    assert result["assistance"]["playbackCount"] == 1


def test_source_assistance_never_links_other_accounts_revisions_or_constructions(env):
    conn, _ = env
    episode, binding = start(conn)
    issue(conn, episode, binding)
    kwargs = {"binding": binding, "language": "en", "construction_ids": ["en-passive"],
              "kind": "gloss", "delivered_support": {"kind": "gloss", "receiptId": rid()}}
    assert tx(conn, E.record_source_assistance, "bob", "", rid(), **kwargs)["linkedAttempts"] == 0
    kwargs["binding"] = {**binding, "revision": 2}
    assert tx(conn, E.record_source_assistance, "alice", "", rid(), **kwargs)["linkedAttempts"] == 0
    kwargs["binding"] = binding
    kwargs["construction_ids"] = ["en-discourse-reference"]
    assert tx(conn, E.record_source_assistance, "alice", "", rid(), **kwargs)["linkedAttempts"] == 0


def test_internal_listening_material_bridge_recomputes_full_audio_binding(env):
    from contextual_audio import audio_alignment, audio_source_identity
    from lexa_contracts import parse_text_import
    conn, _ = env
    episode, binding = start(conn, modality="listening")
    item = bank(modality="listening")[0]
    document = {**parse_text_import("1\n00:00:00,000 --> 00:00:02,000\n" + item["text"] + "\n", "test.srt"),
                "language": "en", "media": {"kind": "audio", "url": "https://example.invalid/synthetic.wav"}}
    identity = audio_source_identity(document)
    audio_binding = {"documentId": rid(), "revision": 1, "sourceHash": identity["sourceHash"],
                     "sourceRef": {"contentId": "evaluation:synthetic", "version": 1, "language": "en"}}
    review = {"schemaVersion": 1, "id": "synthetic-review", "reviewerId": "test-fixture", "reviewedAt": 1000,
              "reviewStatus": "synthetic-test-fixture", "method": "synthetic-test-fixture",
              "mediaContentHash": hashlib.sha256(b"synthetic test bytes; not speech").hexdigest(),
              **{k: identity[k] for k in ("sourceHash", "mediaIdentity", "transcriptIdentity", "timingIdentity")}}
    spans = item["targetSpans"]
    item["audio"] = audio_alignment(document, spans[0]["start"], spans[-1]["end"], target_spans=spans,
                                     binding=audio_binding, alignment_record=review)
    assert item["audio"]["status"] == "synthetic-test-cue"
    item["audioDocument"], item["alignmentRecord"] = document, review
    attempt = issue(conn, episode, binding, items=[item])
    material = E.get_attempt_material(conn, "alice", "", attempt["id"])
    assert material["document"]["text"] == item["text"]
    assert material["binding"] == audio_binding
    assert material["episodeBinding"] == binding
    assert material["attemptId"] == attempt["id"]
    assert "answerKey" not in material
    assert item["text"] not in json.dumps(attempt)


def test_listening_cue_identifiers_cannot_leak_transcript_or_answer(env):
    conn, _ = env
    episode, binding = start(conn, modality="listening")
    items = bank(modality="listening")
    for item in items:
        item["audio"].update(cueId="SECRET ANSWER WORDS", cueIds=["SECRET ANSWER WORDS"])
    attempt = issue(conn, episode, binding, items=items)
    assert "SECRET ANSWER WORDS" not in json.dumps(attempt)
    assert attempt["audio"]["cueCount"] == 1


def test_extra_treatment_help_is_a_reported_deviation_not_a_reassignment(env, monkeypatch):
    conn, _ = env
    monkeypatch.setattr(E.secrets, "choice", lambda choices: choices[0])
    episode, binding = start(conn)
    assert episode["assignedVariant"] == "gloss-only"
    receipt = aid(conn, episode, None, binding, "explanation")["receipt"]
    assert receipt["protocolDeviation"] == "rule-beyond-assigned-condition"
    assert receipt["protocolStage"] == "training"
    assert E.get_episode(conn, "alice", "", episode["id"])["episode"]["assignedVariant"] == "gloss-only"
    report = E.evaluation_report(conn, "alice", "")
    assert report["protocolDeviations"] == [{"assignedVariant": "gloss-only", "stage": "training",
                                             "deviation": "rule-beyond-assigned-condition", "receipts": 1}]
    assert report["totalIssued"] == 0


def test_runnable_synthetic_protocol_demo_has_no_human_or_mastery_claims():
    run = subprocess.run([sys.executable, "-m", "contextual_evaluation", "--synthetic-demo"],
                         cwd=Path(E.__file__).parent, check=True, text=True, capture_output=True, timeout=10)
    result = json.loads(run.stdout)
    assert result["totalIssued"] == 2 * len(language_registry())
    assert set(result["testedLanguages"]) == {r["code"] for r in language_registry()}
    assert result["clockAdvancedForTest"] is True
    assert result["persistentUserDataUsed"] is result["externalProviderCalls"] is False
    assert result["humanLearningValidated"] is result["learningEvidenceCreated"] is result["masteryUpdated"] is False
    assert {g["assessmentMode"] for g in result["groups"]} == {"synthetic-fixture"}
    assert {g["phase"] for g in result["groups"]} == {"immediate", "next-day"}


def test_playback_delivery_identity_cannot_be_rebound_to_another_attempt(env):
    conn, _ = env
    first_episode, first_binding = start(conn, modality="listening")
    first = issue(conn, first_episode, first_binding)
    delivery = {"consumed": True, "deliveryId": rid(), "attemptId": first["id"]}
    aid(conn, first_episode, first, first_binding, "playback-started", delivery=delivery)
    second_episode, second_binding = start(conn, modality="listening", construction="en-discourse-reference")
    second = issue(conn, second_episode, second_binding)
    rebound = {**delivery, "attemptId": second["id"]}
    with pytest.raises(E.EvaluationError, match="already recorded"):
        aid(conn, second_episode, second, second_binding, "playback-started", delivery=rebound)
