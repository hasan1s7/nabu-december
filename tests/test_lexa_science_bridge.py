"""Lexa-to-Circuit/research acceptance over actual authenticated services.

All sources, accounts and responses are synthetic fixtures. These tests establish
application/evidence boundaries, not qualified linguistic assessment or learning.
"""
from __future__ import annotations

from copy import deepcopy
import json
import sqlite3

import pytest

from lexa_contracts import language_registry, utf16_length
from test_social import env
from test_research_backend import SAMPLES, analyze, key, ok, snap, start
from test_circuit_day_one import workspace_body


@pytest.fixture(autouse=True)
def stable_science_interpretation(monkeypatch):
    # This suite isolates scientific evidence transport while integration edits
    # occur. Release/authority suites separately exercise actual source pins.
    import circuit_backend
    import research_backend
    monkeypatch.setattr(circuit_backend, "implementation_hash", lambda: "lexa-science-test-v1")
    monkeypatch.setattr(research_backend, "implementation_hash", lambda: "lexa-science-test-v1")


def document(language="fr", text=None, **changes):
    name = next(row["name"] for row in language_registry() if row["code"] == language)
    item = {"id": key(), "title": "Synthetic Lexa source", "language": name,
            "lang": "ar" if language == "ar" else "zh" if language == "zh-CN" else "latin",
            "text": SAMPLES[language] if text is None else text, "gloss": {},
            "status": {}, "lines": {}, "notes": {}, "tags": [], "audio": ""}
    item.update(changes)
    return item


def save(client, item):
    current = ok(client.get("/api/lexa/state"))
    state = deepcopy(current["state"])
    old = next((index for index, value in enumerate(state["texts"]) if value["id"] == item["id"]), None)
    if old is None:
        state["texts"].append(item)
    else:
        state["texts"][old] = item
    saved = ok(client.post("/api/lexa/state", json={
        "requestId": key(), "expectedRevision": current["revision"], "state": state,
    }))
    return next(value for value in saved["state"]["texts"] if value["id"] == item["id"])


def source(client, item, *, synthetic=False):
    return ok(client.post("/api/research/sources/analyze", json={
        "requestId": key(), "sourceRef": item["_nabu"]["sourceRef"],
        "assessmentMode": "synthetic-fixture" if synthetic else "unscored",
    }))["analysis"]


def means(receipt):
    return {(m["nodeId"], m["modality"]): m["mean"] for m in receipt["result"]["marginals"]}


def displayed(client, item, start=0, end=None):
    return ok(client.post("/api/lexa/exposures", json={
        "requestId": key(), "documentId": item["_nabu"]["documentId"],
        "expectedRevision": item["_nabu"]["revision"], "kind": "support-viewed",
        "start": start, "end": utf16_length(item["text"]) if end is None else end,
    }))


def test_science_bridge_samples_match_actual_registry():
    assert set(SAMPLES) == {row["code"] for row in language_registry()}


@pytest.mark.parametrize("language", sorted(SAMPLES))
def test_registry_lexa_source_selection_marks_unscored_practice_save_and_return(env, language):
    app, new, _ = env
    owner = new("lexa_bridge_" + language.replace("-", "_"))
    item = save(owner, document(language))
    reference = item["_nabu"]["sourceRef"]
    analysis = source(owner, item)
    assert reference["language"] == language
    assert analysis["graph"]["source"]["text"] == item["text"]
    assert analysis["assessmentMode"] == "unscored"
    assert analysis["graph"]["productMode"] is None

    length = utf16_length(item["text"])
    resolved = ok(owner.post("/api/research/occurrences/resolve", json={
        "analysisId": analysis["id"], "span": {"start": 0, "end": length},
    }))
    assert resolved["occurrence"]["text"] == item["text"]
    assert resolved["occurrence"]["span"] == {"start": 0, "end": length}
    assert resolved["automaticEvidenceTransfer"] is False
    prior = snap(owner, analysis)
    item["status"] = {"manual-term": 2}
    marked = save(owner, item)
    after_mark = snap(owner, analysis)
    assert marked["_nabu"]["sourceRef"] == reference
    assert marked["_nabu"]["manualMarksAreAssessment"] is False
    assert means(after_mark) == means(prior)
    assert after_mark["result"]["trace"]["admittedObservationIds"] == []

    proposal = ok(owner.post("/api/research/exercises/propose", json={
        "analysisId": analysis["id"], "timeBudgetSeconds": 60,
    }))["proposal"]
    assert proposal["selected"]
    assert all(candidate["item"]["language"] == language and not candidate["scoreAllowed"]
               for candidate in proposal["selected"])
    assert not any(candidate["item"]["family"] == "delayed-check" for candidate in proposal["selected"])

    kept = ok(owner.post("/api/circuit/keep", json={
        "requestId": key(), "contentId": reference["contentId"], "mode": "reference",
    }))
    assert kept["knowledgeClaim"] is None
    position = {"selectionStart": 0, "selectionEnd": length, "seconds": None, "scrollFraction": 0.25}
    expected = ok(owner.put("/api/circuit/workspace", json=workspace_body(
        owner, reference, space="read", position=position,
    )))
    recovered = ok(owner.get("/api/circuit/workspace"))
    assert recovered == expected
    assert recovered["workspace"]["sourceRef"] == reference
    assert recovered["workspace"]["position"] == position
    reopened = ok(owner.get("/api/lexa/state"))["state"]["texts"][0]
    assert reopened["text"] == item["text"] and reopened["status"] == {"manual-term": 2}
    with sqlite3.connect(app.state.db_path) as db:
        assert db.execute("SELECT COUNT(*) FROM research_observations").fetchone()[0] == 0
        events = [json.loads(row[0]) for row in db.execute("SELECT payload FROM content_events")]
    assert all(event["kind"] == "moment" and event["moment"]["action"] == "keep" for event in events)


def test_known_then_undo_changes_neither_assessed_belief_nor_retention_eligibility(env):
    _, new, _ = env
    owner = new("lexa_manual_undo")
    item = save(owner, document())
    analysis = source(owner, item)
    prior = snap(owner, analysis)
    item["status"] = {"je": 2, "comprends": 2, "et": 2, "aime": 2}
    marked = save(owner, item)
    assert means(snap(owner, analysis)) == means(prior)
    marked["status"] = {}
    undone = save(owner, marked)
    assert undone["status"] == {}
    result = snap(owner, analysis)
    assert means(result) == means(prior)
    assert result["result"]["trace"]["admittedObservationIds"] == []
    proposal = ok(owner.post("/api/research/exercises/propose", json={
        "analysisId": analysis["id"], "timeBudgetSeconds": 60,
    }))["proposal"]
    assert not any(candidate["item"]["family"] == "delayed-check" for candidate in proposal["selected"])


def test_cached_lexa_help_after_attempt_start_is_assistance_not_independent_success(env):
    app, new, _ = env
    owner = new("lexa_cached_assistance")
    # This exact authored fixture opts into synthetic scoring through the
    # research test API only. Lexa state/import/job contracts cannot grant it.
    item = save(owner, document(gloss={"je": {"v": 10, "m": "I"}}))
    analysis = source(owner, item, synthetic=True)
    attempt = start(owner, analysis)
    assert attempt["assistance"]["strength"] == 0
    exposure = displayed(owner, item, 0, 2)
    assert exposure["learningEvidenceCreated"] is False
    assert exposure["knowledgeClaim"] is None
    answer = ok(owner.post("/api/research/attempts/" + attempt["id"] + "/answer", json={
        "requestId": key(), "expectedRevision": attempt["revision"], "response": "a",
    }))
    assert answer["result"]["assistance"]["strength"] == 1
    assert all(m["evidence"]["unassistedResponses"] == 0
               and not m["evidence"]["independentCertification"]
               for m in answer["posteriorReceipt"]["result"]["marginals"])
    following = start(owner, analysis)
    assert following["assistance"]["strength"] == 1
    ok(owner.post("/api/research/attempts/" + following["id"] + "/cancel", json={
        "requestId": key(), "expectedRevision": following["revision"],
    }))
    assert start(owner, analysis)["assistance"]["strength"] == 1
    with sqlite3.connect(app.state.db_path) as db:
        assert db.execute("SELECT COUNT(*) FROM content_events").fetchone()[0] == 0
        exposure_payload = json.loads(db.execute("SELECT payload FROM circuit_exposures").fetchone()[0])
    assert exposure_payload["origin"] == "lexa"
    assert exposure_payload["attentionClaim"] is None
    assert exposure_payload["span"] == {"start": 0, "end": 2}


def test_source_correction_preserves_old_graph_saved_event_and_annotation_history(env):
    app, new, _ = env
    owner = new("lexa_corrected_source")
    item = save(owner, document(
        text="  Bonjour.\r\nBonjour! 😀 e\u0301  ",
        gloss={"bonjour": {"v": 10, "m": "Hello"}},
        status={"bonjour": 2}, notes={"bonjour": "Old private note"},
        gl={"de": {"bonjour": {"v": 10, "m": "Guten Tag"}}},
        qa={"line": [{"q": "Old question", "a": "Old explanation"}]},
    ))
    original_ref = deepcopy(item["_nabu"]["sourceRef"])
    original_analysis = source(owner, item)
    kept = ok(owner.post("/api/circuit/keep", json={
        "requestId": key(), "contentId": original_ref["contentId"], "mode": "reference",
    }))
    before_events = ok(owner.get("/api/content-progress"))["events"]
    item["text"] = "  Bonsoir.\r\nBonjour! 😀 e\u0301  "
    corrected = save(owner, item)
    assert corrected["_nabu"]["sourceRef"] != original_ref
    assert corrected["_nabu"]["correction"]["historicalDataPreserved"] is True
    assert corrected["_nabu"]["correction"]["mappingStatus"] == "unresolved-until-exact-occurrences-are-resolved"
    assert corrected["gloss"] == corrected["status"] == corrected["notes"] == corrected["gl"] == corrected["qa"] == {}
    revised_analysis = source(owner, corrected)
    assert revised_analysis["graph"]["source"]["id"] == original_analysis["graph"]["source"]["id"]
    assert revised_analysis["graph"]["source"]["revision"] == "2"
    assert ok(owner.get("/api/research/analyses/" + original_analysis["id"]))["analysis"] == original_analysis
    assert ok(owner.get("/api/content-progress"))["events"] == before_events
    assert kept["contentId"] == original_ref["contentId"]

    history = ok(owner.get("/api/lexa/documents/" + item["_nabu"]["documentId"] + "/history"))
    previous = next(entry for entry in history["history"] if entry["reason"] == "source-corrected")
    archived = json.loads(previous["payload"])
    assert archived["document"]["notes"]["bonjour"] == "Old private note"
    assert archived["document"]["gl"]["de"]["bonjour"]["m"] == "Guten Tag"
    assert archived["invalidatedIncomingSourceData"]["qa"] == item["qa"]
    with sqlite3.connect(app.state.db_path) as db:
        saved_original = json.loads(db.execute("SELECT payload FROM circuit_inputs WHERE content_id=?",
                                               (original_ref["contentId"],)).fetchone()[0])
        assert db.execute("SELECT COUNT(*) FROM research_observations").fetchone()[0] == 0
    assert saved_original["text"] == original_analysis["graph"]["source"]["text"]
    # An explicitly saved historical source remains a valid return destination.
    returned = ok(owner.put("/api/circuit/workspace", json=workspace_body(owner, original_ref, space="read")))
    assert returned["workspace"]["sourceRef"] == original_ref

