"""Bound scheduling metadata is not assessment evidence or historical state."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import time
import uuid

import pytest

from test_social import card, env, put
from vocabulary_map import MAX_TIMESTAMP, VocabularyProjectionError, project_snapshot


OWNER = "node-profile-owner"
AS_OF = 1_800_000_000_000


def schedule(**changes):
    return {
        "algorithm": "nabu-srs-v1", "state": "review", "step": 0,
        "due": AS_OF + 86_400_000, "interval": 7, "ease": 2.5,
        "reps": 4, "lapses": 1, "lastReview": AS_OF - 86_400_000,
        **changes,
    }


def saved(number=1, **changes):
    return card(**{"id": str(uuid.UUID(int=number)), "createdAt": AS_OF - 1_000_000,
                  "updatedAt": AS_OF - 1000, "conceptId": "", "learningMode": "learning",
                  "schedule": schedule(), **changes})


def project(cards, **options):
    return project_snapshot({"cards": cards}, profile_id=OWNER,
                            snapshot_at=AS_OF, **options)


def node_profile(result, card_id):
    return result["metadata"]["learnerProfiles"]["nodes"][card_id]


def test_explicit_snapshot_time_required_and_scheduling_is_a_separate_extension():
    original = saved()
    old = project_snapshot({"cards": [original]}, profile_id=OWNER)
    assert "learnerProfiles" not in old["metadata"]
    result = project([original])
    # Vocabulary geometry and growth are unchanged by the optional extension.
    assert result["nodes"] == old["nodes"]
    assert result["events"] == old["events"]
    envelope = result["metadata"]["learnerProfiles"]
    assert envelope == {
        "schemaVersion": 1, "profileId": OWNER, "asOf": AS_OF,
        "source": "canonical-card-scheduling", "assessmentEvidence": False,
        "snapshotOnly": True,
        "nodes": {original["id"]: {
            "binding": {"profileId": OWNER, "nodeId": original["id"],
                        "language": "en", "glossLanguage": "es",
                        "context": "A glass of water", "conceptId": None},
            "learningMode": "learning", "archived": False,
            "schedule": schedule(), "skills": {}, "scheduleStatus": "available",
            "snapshotOnly": True,
        }},
    }
    assert set(result["events"][0]) == set(old["events"][0])
    assert result["masteryUpdated"] is result["automaticEvidenceTransfer"] is False


def test_exact_account_card_direction_and_sense_are_bound_without_word_merging():
    one = saved(1, front="bank", back="banco", context="A financial institution",
                conceptId="work.bank")
    two = saved(2, front="bank", back="orilla", context="The edge of a river",
                conceptId="nature.bank")
    reverse = saved(3, front="banco", back="bank", sourceLang="es", targetLang="en")
    one["learnerProfiles"] = {"profileId": "another-account", "mastery": 1}
    one["posterior"] = {"foreign_private_node": "must not copy"}
    one["schedule"]["reps"] = 9
    before = deepcopy([one, two, reverse])
    result = project([one, two, reverse])
    rows = result["metadata"]["learnerProfiles"]["nodes"]
    assert set(rows) == {one["id"], two["id"], reverse["id"]}
    assert rows[one["id"]]["binding"]["conceptId"] == "work.bank"
    assert rows[two["id"]]["binding"]["conceptId"] == "nature.bank"
    assert rows[reverse["id"]]["binding"]["language"] == "es"
    assert rows[reverse["id"]]["binding"]["glossLanguage"] == "en"
    assert all(row["binding"]["profileId"] == OWNER for row in rows.values())
    assert rows[one["id"]]["schedule"]["reps"] == 9
    assert rows[two["id"]]["schedule"]["reps"] == 4
    serialized = json.dumps(result)
    assert "another-account" not in serialized and "foreign_private_node" not in serialized
    assert "mastery" not in json.dumps(rows) and "posterior" not in json.dumps(rows)
    assert [one, two, reverse] == before


@pytest.mark.parametrize("key,value", [
    ("state", "mastered"), ("state", {}), ("algorithm", "fsrs"),
    ("step", True), ("step", 11), ("step", -1),
    ("due", 2.5), ("due", -1), ("due", MAX_TIMESTAMP + 1),
    ("interval", float("nan")), ("interval", float("inf")),
    ("interval", 36501), ("interval", True),
    ("ease", 1.29), ("ease", 3.51), ("ease", "2.5"),
    ("reps", -1), ("reps", 10_000_001), ("reps", 4.0),
    ("lapses", True), ("lapses", 10_000_001),
    ("lastReview", AS_OF + 1), ("lastReview", 0.25),
])
def test_invalid_or_future_schedule_is_unavailable_without_losing_vocabulary(key, value):
    original = saved()
    original["schedule"][key] = value
    result = project([original])
    row = node_profile(result, original["id"])
    assert row["schedule"] is None and row["scheduleStatus"] == "unavailable"
    assert row["skills"] == {}
    assert row["learningMode"] == "learning"
    assert result["nodes"][0]["label"] == "water"
    assert result["events"][0]["type"] == "saved"
    # Invalid values do not escape through the optional metadata.
    json.dumps(result, allow_nan=False)


def test_missing_and_unknown_fields_are_not_repaired_into_new_schedules():
    originals = [saved(i + 1) for i in range(4)]
    del originals[0]["schedule"]
    del originals[1]["schedule"]["lastReview"]
    originals[2]["schedule"]["mastery"] = 0.99
    originals[3]["schedule"] = None
    result = project(originals)
    assert all(row["schedule"] is None and row["scheduleStatus"] == "unavailable"
               for row in result["metadata"]["learnerProfiles"]["nodes"].values())
    assert len(result["nodes"]) == 4 and len(result["events"]) == 4


def test_skill_schedules_are_individually_preserved_without_claiming_outcomes():
    original = saved()
    original["skills"] = {
        "recognition": schedule(), "production": schedule(reps=3),
        "listening": schedule(reps=8), "cloze": schedule(reps=2),
        "speaking": {"private": "ignored"},
    }
    result = project([original])
    row = node_profile(result, original["id"])
    assert set(row["skills"]) == {"recognition", "production", "listening", "cloze"}
    assert row["skills"]["production"] == schedule(reps=3)
    assert row["scheduleStatus"] == "partial"
    assert "correct" not in json.dumps(row) and "probability" not in json.dumps(row)
    assert "ignored" not in json.dumps(result)
    original["skills"]["production"]["reps"] = 100
    assert row["skills"]["production"]["reps"] == 3


def test_one_invalid_skill_does_not_discard_other_modes_or_create_missing_modes():
    original = saved()
    original["skills"] = {"production": schedule(lastReview=AS_OF + 1000),
                          "listening": schedule(reps=1)}
    result = project([original])
    row = node_profile(result, original["id"])
    assert set(row["skills"]) == {"listening"}
    assert row["scheduleStatus"] == "partial"
    assert row["schedule"] == schedule()


@pytest.mark.parametrize("mode", [None, "mastered", {}, True])
def test_unknown_learning_mode_stays_unknown(mode):
    original = saved()
    original["learningMode"] = mode
    row = node_profile(project([original]), original["id"])
    assert row["learningMode"] is None


def test_reference_and_archived_flags_are_retained_without_erasing_schedule():
    original = saved(archived=True)
    original["learningMode"] = "reference"
    row = node_profile(project([original]), original["id"])
    assert row["learningMode"] == "reference" and row["archived"] is True
    assert row["schedule"] == schedule()
    assert row["snapshotOnly"] is True


@pytest.mark.parametrize("timestamp", [True, -1, 0.5, float("nan"), MAX_TIMESTAMP + 1])
def test_capture_time_must_be_an_exact_bounded_millisecond_timestamp(timestamp):
    with pytest.raises(VocabularyProjectionError):
        project_snapshot({"cards": [saved()]}, profile_id=OWNER, snapshot_at=timestamp)


def test_epoch_capture_and_review_zero_are_retained_without_truthiness_fallback():
    original = saved()
    original["schedule"] = schedule(due=0, lastReview=0)
    result = project_snapshot({"cards": [original]}, profile_id=OWNER, snapshot_at=0)
    assert result["metadata"]["learnerProfiles"]["asOf"] == 0
    assert node_profile(result, original["id"])["schedule"]["lastReview"] == 0


def test_all_registered_languages_have_bound_schedule_profiles_in_both_directions():
    root = Path(__file__).resolve().parents[1]
    codes = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import {LANGUAGES} from './public/nabu-core.js'; console.log(JSON.stringify(LANGUAGES.map(([code])=>code)));"],
        cwd=root, text=True))
    assert len(codes) == 12
    originals = [saved(i + 1, sourceLang=code, targetLang="es" if code == "en" else "en")
                 for i, code in enumerate(codes)]
    result = project(originals)
    rows = result["metadata"]["learnerProfiles"]["nodes"]
    assert {row["binding"]["language"] for row in rows.values()} == set(codes)
    for original in originals:
        row = rows[original["id"]]
        assert row["binding"]["glossLanguage"] == original["targetLang"]
        assert row["scheduleStatus"] == "available"
        assert row["schedule"] == original["schedule"]


def test_live_endpoint_captures_current_account_schedule_without_writes_or_model_inference(env):
    app, new, _ = env
    owner, other = new("profile_api_owner"), new("profile_api_other")
    original = put(owner, card())
    reviewed = owner.post(f"/api/library/cards/{original['id']}/review", json={
        "revision": original["revision"], "practiceMode": "production", "rating": 3, "durationMs": 400,
    })
    assert reviewed.status_code == 200, reviewed.text
    before = owner.get("/api/library").json()
    before_time = time.time_ns() // 1_000_000
    response = owner.get("/api/vocabulary-map")
    after_time = time.time_ns() // 1_000_000
    assert response.status_code == 200, response.text
    result = response.json()
    envelope = result["metadata"]["learnerProfiles"]
    assert before_time <= envelope["asOf"] <= after_time
    assert envelope["profileId"] == owner.headers["X-Nabu-Account"]
    row = envelope["nodes"][original["id"]]
    assert row["schedule"] == before["cards"][0]["schedule"]
    assert row["skills"]["production"] == before["cards"][0]["skills"]["production"]
    assert envelope["assessmentEvidence"] is False
    assert "PRIVATE NOTE" not in response.text
    assert owner.get("/api/library").json() == before
    assert other.get("/api/vocabulary-map").json()["metadata"]["learnerProfiles"]["nodes"] == {}
    assert response.headers["cache-control"] == "no-store"
