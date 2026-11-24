"""Synthetic audio/metadata contract tests; no claim about speech or learning."""
from copy import deepcopy
import hashlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import wave

import pytest

from contextual_audio import (audio_alignment, audio_source_identity,
                              create_listening_session, listening_view,
                              apply_listening_action)
from lexa_contracts import ContractError, language_registry, parse_text_import, utf16_length


def source(language="en"):
    value = parse_text_import("1\n00:00:02,000 --> 00:00:04,000\nFirst sentence.\n\n"
                              "2\n00:00:05,000 --> 00:00:07,000\nSecond sentence.\n", "source.srt")
    return {**value, "language": language,
            "media": {"kind": "audio", "url": "https://example.invalid/source.wav", "mimeType": "audio/wav"}}


def bound(doc, revision=1):
    return {"documentId": "11111111-1111-4111-8111-111111111111", "revision": revision,
            "sourceHash": hashlib.sha256(doc["text"].encode()).hexdigest(),
            "sourceRef": {"contentId": "moment:own:synthetic", "version": 1, "language": doc["language"]}}


def synthetic_media():
    output = io.BytesIO()
    with wave.open(output, "wb") as stream:
        stream.setnchannels(1)
        stream.setsampwidth(2)
        stream.setframerate(8000)
        stream.writeframes(b"\0\0" * 8000)
    return output.getvalue()


def review(doc):
    identity = audio_source_identity(doc)
    return {"schemaVersion": 1, "id": "synthetic-record", "reviewerId": "test-fixture",
            "reviewedAt": 1000, "reviewStatus": "synthetic-test-fixture", "method": "synthetic-test-fixture",
            **{key: identity[key] for key in ("sourceHash", "mediaIdentity", "transcriptIdentity", "timingIdentity")},
            "mediaContentHash": hashlib.sha256(synthetic_media()).hexdigest()}


def test_provided_timing_is_not_claimed_as_independent_verification():
    doc = source()
    result = audio_alignment(doc, 0, 5, binding=bound(doc))
    assert result["status"] == "provided-cue"
    assert result["alignmentVerified"] is False
    assert result["startSeconds"] == 2
    assert result["endSeconds"] == 4
    assert result["granularity"] == "subtitle-cue"
    assert result["binding"] == bound(doc)
    assert result["mediaContentHash"] is None
    assert result["learningEvidenceCreated"] is result["masteryUpdated"] is False


@pytest.mark.parametrize("language", [row["code"] for row in language_registry()])
def test_audio_first_contract_has_no_language_gate_or_transcript_leak(language):
    doc = source(language)
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    public = listening_view(state, doc, bound(doc))
    assert public["phase"] == "audio-first"
    assert public["captions"] is None
    assert public["playback"] is None
    assert public["assistance"] == {"captionsUsed": False, "replayUsed": False,
                                     "playbackUnconfirmed": False, "assistanceUsed": False}
    assert "First sentence" not in json.dumps(state)
    assert "First sentence" not in json.dumps(public)
    assert not {"text", "title", "selection", "meaning", "targetSpans", "answer"}.intersection(public)


def test_multispan_selection_replays_the_exact_enclosing_cues():
    doc = source()
    second = doc["segments"][1]
    spans = [{"start": 0, "end": 5}, {"start": second["start"], "end": second["start"] + 6}]
    result = audio_alignment(doc, 0, spans[-1]["end"], target_spans=spans)
    assert result["status"] == "provided-cue"
    assert result["cueIds"] == ["cue-1", "cue-2"]
    assert result["granularity"] == "subtitle-cues"
    assert (result["startSeconds"], result["endSeconds"]) == (2, 7)
    assert result["targetSpans"] == spans


def test_phrase_crossing_newline_uses_source_cues_without_invented_word_times():
    doc = source()
    result = audio_alignment(doc, 6, doc["segments"][1]["start"] + 6)
    assert result["cueIds"] == ["cue-1", "cue-2"]
    assert result["granularity"] == "subtitle-cues"
    assert "wordTimes" not in result


@pytest.mark.parametrize("mutation,reason", [
    (lambda d: d.pop("media"), "no-source-media"),
    (lambda d: d["media"].update(url="file:///etc/passwd"), "invalid-source-media"),
    (lambda d: d["media"].update(url="https://name:secret@example.invalid/audio"), "invalid-source-media"),
    (lambda d: d["media"].update(url="http://example.invalid/audio"), "invalid-source-media"),
    (lambda d: d["sourceImport"].update(textStatus="edited"), "edited-source-timing"),
    (lambda d: d["sourceImport"].update(timingStatus="edited"), "edited-source-timing"),
    (lambda d: d["segments"][0].update(endSeconds=8), "invalid-source-import"),
])
def test_invalid_media_or_changed_import_abstains(mutation, reason):
    doc = source()
    mutation(doc)
    value = audio_alignment(doc, 0, 5)
    assert value["status"] == "unavailable"
    assert value["reasonCode"] == reason
    assert "url" not in value


def test_unavailable_estimates_reversed_times_ambiguous_overlaps_and_unmapped_text():
    doc = source()
    del doc["sourceImport"]
    doc["segments"][0]["timingStatus"] = "estimated"
    assert audio_alignment(doc, 0, 5)["reasonCode"] == "unverified-source-timing"
    doc["segments"][0]["timingStatus"] = "provided"
    doc["segments"][1].update(startSeconds=3, endSeconds=7)
    assert audio_alignment(doc, 0, 5)["reasonCode"] == "ambiguous-source-timing"
    doc["segments"][1].update(startSeconds=0, endSeconds=1)
    assert audio_alignment(doc, 0, len(doc["text"]))["reasonCode"] == "ambiguous-source-timing"
    doc["segments"][1].update(startSeconds=5, endSeconds=7)
    doc["segments"][0]["end"] = 5
    assert audio_alignment(doc, 0, 9)["reasonCode"] == "unmapped-audio-target"


def test_invalid_spans_surrogates_and_unsorted_discontinuities_abstain():
    doc = {"text": "😀 hello", "language": "en", "media": source()["media"],
           "segments": [{"id": "cue", "start": 0, "end": 8, "startSeconds": 0, "endSeconds": 2,
                         "timingStatus": "provided"}]}
    assert audio_alignment(doc, 0, 2)["status"] == "provided-cue"
    for a, b in [(1, 2), (0, 99), (-1, 2), (0, True)]:
        assert audio_alignment(doc, a, b)["status"] == "unavailable"
    assert audio_alignment(doc, 0, 8, target_spans=[{"start": 3, "end": 8}, {"start": 0, "end": 2}])["status"] == "unavailable"


def test_metadata_claims_cannot_self_attest_and_review_identity_is_exact():
    doc = source()
    doc["alignmentVerified"] = True
    doc["alignmentRecord"] = review(doc)
    assert audio_alignment(doc, 0, 5)["status"] == "provided-cue"
    record = review(doc)
    value = audio_alignment(doc, 0, 5, alignment_record=record)
    assert value["status"] == "synthetic-test-cue"
    assert value["alignmentVerified"] is False
    assert value["requiresMediaIntegrity"] is True
    for key in ("sourceHash", "mediaIdentity", "transcriptIdentity", "timingIdentity"):
        bad = {**record, key: "0" * 64}
        assert audio_alignment(doc, 0, 5, alignment_record=bad)["reasonCode"] == "alignment-record-stale"
    # Exercise the qualified-record branch with synthetic unit-test metadata.
    # This test does not constitute a real linguistic/audio review.
    qualified = {**record, "reviewStatus": "reviewed", "method": "human-alignment-review"}
    assert audio_alignment(doc, 0, 5, alignment_record=qualified)["status"] == "reviewed-cue"
    changed = deepcopy(doc)
    changed["media"]["url"] = "https://example.invalid/different.wav"
    assert audio_alignment(changed, 0, 5, alignment_record=record)["status"] == "unavailable"


def test_sessions_require_complete_binding_and_reject_changed_media_or_revision():
    doc = source()
    with pytest.raises(ContractError, match="bound"):
        create_listening_session(doc, None, 0, 5)
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    with pytest.raises(ContractError, match="changed"):
        listening_view(state, doc, bound(doc, 2))
    changed = deepcopy(doc)
    changed["media"]["url"] = "https://example.invalid/changed.wav"
    with pytest.raises(ContractError, match="changed"):
        apply_listening_action(state, changed, bound(changed), "play", now_ms=1001)
    bad = {**bound(doc), "sourceHash": "0" * 64}
    assert audio_alignment(doc, 0, 5, binding=bad)["status"] == "unavailable"


def test_replay_requests_do_not_count_as_playback_and_tokens_are_one_use():
    doc = source()
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    request = apply_listening_action(state, doc, bound(doc), "play", now_ms=1001)
    assert request["event"] is None
    assert request["session"]["playbackCount"] == 0
    token = request["view"]["playback"]["token"]
    with pytest.raises(ContractError, match="playback request"):
        apply_listening_action(request["session"], doc, bound(doc), "playback-started", now_ms=1002,
                               playback_token="wrong")
    started = apply_listening_action(request["session"], doc, bound(doc), "playback-started", now_ms=1002,
                                     playback_token=token)
    assert started["event"]["kind"] == "audio-started"
    assert started["event"]["assistanceUsed"] is False
    assert started["event"]["observation"] == "client-reported-playback-start"
    assert started["event"]["learningEvidenceCreated"] is False
    with pytest.raises(ContractError, match="playback request"):
        apply_listening_action(started["session"], doc, bound(doc), "playback-started", now_ms=1003,
                               playback_token=token)
    # Repeating 'play' cannot avoid the replay classification.
    replay = apply_listening_action(started["session"], doc, bound(doc), "play", now_ms=1003)
    assert replay["view"]["playback"]["kind"] == "replay"
    assert replay["session"]["replayUsed"] is False
    confirmed = apply_listening_action(replay["session"], doc, bound(doc), "playback-started", now_ms=1004,
                                       playback_token=replay["view"]["playback"]["token"])
    assert confirmed["event"]["kind"] == "audio-replay"
    assert confirmed["event"]["replayUsed"] is confirmed["event"]["assistanceUsed"] is True


def test_failed_or_expired_playback_does_not_claim_exposure():
    doc = source()
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    requested = apply_listening_action(state, doc, bound(doc), "play", now_ms=1001)
    token = requested["view"]["playback"]["token"]
    failed = apply_listening_action(requested["session"], doc, bound(doc), "playback-failed", now_ms=1002,
                                    playback_token=token)
    assert failed["event"] is None
    assert failed["session"]["playbackCount"] == 0
    assert failed["session"]["pendingPlayback"] is None
    expired = apply_listening_action(requested["session"], doc, bound(doc), "playback-started", now_ms=121001,
                                      playback_token=token)
    assert expired["event"]["kind"] == "playback-unconfirmed"
    assert expired["session"]["playbackCount"] == 0
    assert expired["session"]["pendingPlayback"] is None
    assert expired["view"]["assistance"]["playbackUnconfirmed"] is True
    assert expired["view"]["assistance"]["assistanceUsed"] is True


@pytest.mark.parametrize("action", ["play", "replay", "close"])
def test_pending_token_cannot_be_replaced_or_discarded(action):
    doc = source()
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    requested = apply_listening_action(state, doc, bound(doc), "play", now_ms=1001)
    original = deepcopy(requested["session"])
    with pytest.raises(ContractError) as error:
        apply_listening_action(requested["session"], doc, bound(doc), action, now_ms=1002)
    assert error.value.code == "playback-receipt-pending"
    assert requested["session"] == original


@pytest.mark.parametrize("action", ["playback-started", "playback-failed", "playback-unconfirmed"])
def test_expired_session_can_reconcile_exact_token_without_certifying_playback(action):
    doc = source()
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    requested = apply_listening_action(state, doc, bound(doc), "play", now_ms=1001)
    token = requested["view"]["playback"]["token"]
    now = requested["session"]["expiresAt"]
    with pytest.raises(ContractError, match="playback request"):
        apply_listening_action(requested["session"], doc, bound(doc), action, now_ms=now, playback_token="wrong")
    reconciled = apply_listening_action(requested["session"], doc, bound(doc), action, now_ms=now, playback_token=token)
    assert reconciled["event"]["kind"] == "playback-unconfirmed"
    assert reconciled["event"]["attentionObserved"] is False
    assert reconciled["session"]["playbackCount"] == 0
    assert reconciled["session"]["pendingPlayback"] is None
    with pytest.raises(ContractError, match="playback request"):
        apply_listening_action(reconciled["session"], doc, bound(doc), action, now_ms=now, playback_token=token)
    closed = apply_listening_action(reconciled["session"], doc, bound(doc), "close", now_ms=now + 1)
    assert closed["view"]["phase"] == "closed"
    assert closed["view"]["assistance"]["playbackUnconfirmed"] is True


def test_explicit_uncertainty_is_sticky_without_fabricating_replay_or_initial_play():
    doc = source()
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    requested = apply_listening_action(state, doc, bound(doc), "play", now_ms=1001)
    token = requested["view"]["playback"]["token"]
    uncertain = apply_listening_action(requested["session"], doc, bound(doc), "playback-unconfirmed", now_ms=1002,
                                        playback_token=token)
    assert uncertain["event"]["tokenExpired"] is False
    assert uncertain["view"]["playbackCount"] == 0
    assert uncertain["view"]["assistance"]["replayUsed"] is False
    requested = apply_listening_action(uncertain["session"], doc, bound(doc), "play", now_ms=1003)
    assert requested["view"]["playback"]["kind"] == "initial"
    started = apply_listening_action(requested["session"], doc, bound(doc), "playback-started", now_ms=1004,
                                     playback_token=requested["view"]["playback"]["token"])
    assert started["view"]["playbackCount"] == 1
    assert started["view"]["assistance"]["playbackUnconfirmed"] is True
    assert started["view"]["assistance"]["assistanceUsed"] is True


def test_reviewed_playback_requires_loaded_byte_digest():
    doc = source()
    record = review(doc)
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000, alignment_record=record)
    requested = apply_listening_action(state, doc, bound(doc), "play", now_ms=1001, alignment_record=record)
    token = requested["view"]["playback"]["token"]
    for bad in (None, "0" * 64):
        with pytest.raises(ContractError, match="media bytes"):
            apply_listening_action(requested["session"], doc, bound(doc), "playback-started", now_ms=1002,
                                   playback_token=token, media_content_hash=bad, alignment_record=record)
    started = apply_listening_action(requested["session"], doc, bound(doc), "playback-started", now_ms=1002,
                                     playback_token=token, media_content_hash=record["mediaContentHash"], alignment_record=record)
    assert started["event"]["mediaIntegrityChecked"] is True
    assert started["event"]["learningEvidenceCreated"] is False


def test_caption_exposure_is_explicit_and_sticky_close_does_not_claim_resume():
    doc = source()
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    shown = apply_listening_action(state, doc, bound(doc), "show-captions", now_ms=1001)
    assert [cue["text"] for cue in shown["view"]["captions"]] == ["First sentence."]
    assert shown["event"]["kind"] == "caption-opened"
    assert shown["event"]["captionsUsed"] is True
    hidden = apply_listening_action(shown["session"], doc, bound(doc), "hide-captions", now_ms=1002)
    assert hidden["view"]["captions"] is None
    assert hidden["view"]["assistance"]["captionsUsed"] is True
    closed = apply_listening_action(hidden["session"], doc, bound(doc), "close", now_ms=1003)
    assert closed["event"] is None
    assert closed["view"]["phase"] == "closed"
    assert "First sentence" not in json.dumps(closed["view"])
    with pytest.raises(ContractError, match="closed"):
        apply_listening_action(closed["session"], doc, bound(doc), "play", now_ms=1004)


def test_actions_are_pure_and_do_not_mutate_the_original_session():
    doc = source()
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    original = deepcopy(state)
    apply_listening_action(state, doc, bound(doc), "show-captions", now_ms=1001)
    assert state == original


def test_python_payloads_match_the_real_headless_javascript_contract():
    if not shutil.which("node"):
        pytest.skip("Node is required for the cross-runtime contract check")
    doc = source()
    state = create_listening_session(doc, bound(doc), 0, 5, now_ms=1000)
    values = [listening_view(state, doc, bound(doc))]
    for action in ("play", "show-captions", "hide-captions", "playback-unconfirmed", "close"):
        extra = {"playback_token": state["pendingPlayback"]["token"]} if action == "playback-unconfirmed" else {}
        result = apply_listening_action(state, doc, bound(doc), action, now_ms=state["updatedAt"] + 1, **extra)
        state = result["session"]
        values.append(result["view"])
    script = """import {checkListeningView} from './public/contextual-audio.js';
let input=''; for await(const chunk of process.stdin) input+=chunk;
const {views,binding}=JSON.parse(input);
for(const view of views) checkListeningView(view,binding);
console.log(views.length);
"""
    outcome = subprocess.run(["node", "--input-type=module", "-e", script],
                             input=json.dumps({"views": values, "binding": bound(doc)}),
                             text=True, capture_output=True, cwd=Path(__file__).resolve().parents[1])
    assert outcome.returncode == 0, outcome.stderr
    assert outcome.stdout.strip() == str(len(values))
