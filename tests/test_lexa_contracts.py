"""Pure contract checks: no provider, database, scored attempts or learner claims."""
from copy import deepcopy
import json

import pytest

from lexa_contracts import (
    ContractError, MAX_SOURCE_UTF16, MAX_STATE_BYTES,
    language_code, language_registry, parse_snapshot, prepare_migration,
    preview_import, utf16_length, utf16_slice, validate_state,
)

SAMPLES = {
    "en": "I read and I write.",
    "ar": "كَاتِب كاتب كـاتب",
    "zh-CN": "我讀書，也写字。",
    "fr": "Je comprends et j’aime.",
    "ru": "Я читаю и пишу.",
    "es": "Leo y escribo.",
    "de": "Ich lese und schreibe.",
    "it": "Leggo e scrivo.",
    "ja": "私は本を読み、字を書きます。",
    "ko": "나는 책을 읽고 글을 쓴다.",
    "pt": "Eu leio e escrevo.",
    "tr": "I İ ı i İstanbul",
}


def text_entry(**changes):
    value = {
        "id": "legacy-text", "title": "A private source", "sub": "",
        "language": "French", "lang": "latin",
        "text": "  Je lis.\r\nJe lis!\n\ne\u0301 😀  ",
        "audio": "https://example.invalid/user-supplied-link", "tags": ["private"],
        "gloss": {
            "je": {"v": 10, "r": "", "m": "I", "l": "je", "pos": "pronoun",
                   "d": [], "root": "", "rm": "", "f": "subject",
                   "c": "Context", "n": "", "h": "", "p": [],
                   "_nabu": {"sourceHash": "legacy-unverified", "reviewStatus": "reviewed"}},
            "orphaned": {"v": 0, "m": "Retain this old unmatched entry"},
        },
        "status": {"je": 2, "lis": 1, "orphaned": 0},
        "lines": {"T|je": {"v": 10, "m": "I", "s": "Subject", "i": ""}},
        "lt": {"je|lis": "I read"},
        "qa": {"T|je": [{"q": "Which person?", "a": "First person."}]},
        "notes": {"orphaned": "My old note"},
        "gl": {"de": {"je": {"v": 10, "m": "ich"}}},
        "ll": {"de": {"T|je": {"v": 10, "m": "ich", "s": "Subjekt", "i": ""}}},
        "tl": {"de": {"je|lis": "Ich lese"}},
        "added": 1700000000000, "opened": 0,
        "unknownExtension": {"keep": ["legacy", {"value": None}]},
        "_nabu": {"documentId": "another-account-claim", "revision": 999},
    }
    value.update(changes)
    return value


def state(*items, **changes):
    value = {"v": 3, "texts": list(items), "sys": "en", "view": "library",
             "layouts": {"French": {"v": 12, "pad": True, "sides": {"meaning": "front"}}}}
    value.update(changes)
    return value


def rejected(code, fn, *args, **kwargs):
    with pytest.raises(ContractError) as caught:
        fn(*args, **kwargs)
    assert caught.value.code == code
    return caught.value


def test_registry_is_actual_core_contract_and_sample_coverage_is_complete():
    from intents import LANGUAGES
    rows = language_registry()
    assert {row["code"] for row in rows} == set(SAMPLES) == LANGUAGES
    assert len(rows) == len({row["code"] for row in rows})
    rows[0]["name"] = "Mutable caller"
    assert language_registry()[0]["name"] != "Mutable caller"


@pytest.mark.parametrize("code", sorted(SAMPLES))
def test_every_registry_language_preserves_exact_source_and_manual_marks(code):
    name = next(row["name"] for row in language_registry() if row["code"] == code)
    original = state(text_entry(language=name, text=SAMPLES[code]))
    saved = validate_state(original)
    assert saved == original
    assert saved["texts"][0]["text"] == SAMPLES[code]
    assert language_code(name) == language_code(code) == code
    preview = preview_import(original)
    assert preview["documents"][0]["languageCode"] == code
    assert preview["counts"]["markedEntries"] == 2
    assert preview["learningEvidenceCreated"] is False


def test_language_script_variety_and_pinyin_are_not_conflated():
    assert language_code("Simplified Chinese") == "zh-CN"
    assert language_code(" Chinese ") == "zh-CN"
    assert language_code("zh-CN") == "zh-CN"
    assert language_code("latin") is None
    assert language_code("Other") is None
    assert language_code("zh") is None
    assert language_code(None) is None
    pinyin = state(text_entry(language="Chinese", lang="latin", text="wǒ dú shū"))
    traditional = state(text_entry(language="Chinese", lang="zh", text="我讀書。"))
    assert validate_state(pinyin) == pinyin
    assert validate_state(traditional) == traditional
    assert preview_import(pinyin)["documents"][0]["languageCode"] == "zh-CN"
    unidentified = state(text_entry(language="Other", lang="zh", text="日本語"))
    assert preview_import(unidentified)["documents"][0]["languageCode"] is None


def test_validation_is_lossless_independent_and_does_not_validate_provenance_claims():
    original = state(text_entry(), customLayout={"enabled": True, "values": [1, None, 0.5]})
    before = deepcopy(original)
    saved = validate_state(original)
    assert saved == original == before
    saved["texts"][0]["notes"]["orphaned"] = "Changed independent copy"
    assert original == before
    preview = preview_import(original)
    codes = {warning["code"] for warning in preview["warnings"]}
    assert {"legacy-annotations-unreviewed", "qa-language-unknown", "server-metadata-untrusted"} <= codes
    assert preview["reviewStatus"] == "legacy-unreviewed"
    assert preview["counts"]["cards"] == 3
    assert preview["counts"]["analyses"] == 2
    assert preview["counts"]["translations"] == 2
    assert preview["counts"]["questions"] == 1


def test_exact_utf16_offsets_preserve_crlf_emoji_combining_marks_and_repeat_positions():
    text = "  A\r\n😀e\u0301\nA! A?  "
    assert utf16_length(text) == len(text) + 1
    assert utf16_slice(text, 3, 5) == "\r\n"
    assert utf16_slice(text, 5, 7) == "😀"
    assert utf16_slice(text, 7, 9) == "e\u0301"
    assert utf16_slice(text, 10, 12) == "A!"
    assert utf16_slice(text, 13, 15) == "A?"
    for start, end in ((5, 6), (6, 7), (6, 8), (-1, 2), (0, 99), (1, 1), (2, 1), (False, 2), (0, 2.0)):
        rejected("invalid-span", utf16_slice, text, start, end)
    rejected("invalid-unicode", utf16_length, "\ud800")


def test_blank_placeholders_and_unknown_languages_survive_without_invented_timestamps():
    empty = {"id": "placeholder", "title": "Song without transcript", "text": "", "language": "Chinese",
             "lang": "zh", "audio": "https://example.invalid/song"}
    unknown = {"id": "unknown", "text": "  語  ", "language": "Other", "lang": "zh"}
    original = state(empty, unknown)
    preview = preview_import(original)
    assert preview["counts"]["unresolvedSources"] == 2
    migrated = prepare_migration(original, state())
    assert [item["text"] for item in migrated["state"]["texts"]] == ["", "  語  "]
    assert all("added" not in item and "opened" not in item for item in migrated["state"]["texts"])
    assert migrated["archive"]["snapshot"] == original


def test_duplicate_legacy_ids_receive_distinct_deterministic_identities():
    first = text_entry()
    second = text_entry(text="Different context", title="Distinct duplicate")
    original = state(first, second, view="legacy-text")
    rejected("duplicate-text-id", validate_state, original)
    preview = preview_import(original)
    assert preview["counts"]["duplicateLegacyIds"] == 1
    existing = {"v": 3, "texts": []}
    result = prepare_migration(original, existing, preview["digest"])
    again = prepare_migration(original, existing, preview["digest"])
    assert result == again
    ids = [item["clientId"] for item in result["mapping"]]
    assert len(set(ids)) == 2
    assert result["state"]["view"] == "library"
    assert [item["legacyId"] for item in result["mapping"]] == ["legacy-text", "legacy-text"]
    assert result["archive"]["snapshot"] == original
    assert all("_nabu" not in item for item in result["state"]["texts"])
    for source, target in zip(original["texts"], result["state"]["texts"]):
        expected = deepcopy(source)
        expected["id"] = target["id"]
        expected.pop("_nabu")
        assert target == expected
    assert original["texts"][0]["_nabu"]["revision"] == 999
    assert result["learningEvidenceCreated"] is False


def test_import_appends_without_merging_existing_text_or_overwriting_settings():
    original = state(text_entry(), sys="de", customGuestSetting={"retain": True})
    existing_doc = text_entry(title="Keep destination", text=original["texts"][0]["text"])
    existing = state(existing_doc, sys="en")
    before = deepcopy(existing)
    result = prepare_migration(original, existing)
    assert existing == before
    assert result["state"]["texts"][0] == before["texts"][0]
    assert len(result["state"]["texts"]) == 2
    assert result["state"]["sys"] == "en"
    assert "sys" in result["preservedSettingConflicts"]
    assert result["archive"]["snapshot"]["sys"] == "de"
    assert result["state"]["customGuestSetting"] == {"retain": True}
    rejected("import-conflict", prepare_migration, original, result["state"])
    assert result["state"]["texts"][1]["gloss"]["orphaned"] == original["texts"][0]["gloss"]["orphaned"]


def test_import_remaps_reading_positions_without_overwriting_destination_positions():
    original = state(text_entry(), positions={"legacy-text": {"start": 0, "end": 2, "unit": "term"}})
    existing = state(text_entry(id="destination"), positions={"destination": {"start": 3, "end": 5}})
    result = prepare_migration(original, existing)
    imported_id = result["mapping"][0]["clientId"]
    assert result["state"]["positions"] == {"destination": {"start": 3, "end": 5}, imported_id: original["positions"]["legacy-text"]}
    assert result["archive"]["snapshot"] == original
    assert existing["positions"] == {"destination": {"start": 3, "end": 5}}


def test_duplicate_legacy_reading_position_is_archived_without_guessing_a_text():
    original = state(text_entry(), text_entry(text="Another source"), positions={"legacy-text": {"start": 0, "end": 2}})
    result = prepare_migration(original, state())
    assert result["state"]["positions"] == {}
    assert any(w["code"] == "ambiguous-legacy-position" for w in result["preview"]["warnings"])
    assert result["archive"]["snapshot"] == original


def test_snapshot_digest_is_canonical_and_changed_snapshot_rejects_old_preview():
    original = state(text_entry())
    preview = preview_import(original)
    reordered = {key: original[key] for key in reversed(original)}
    assert preview_import(reordered)["digest"] == preview["digest"]
    changed = deepcopy(original)
    changed["texts"][0]["text"] += "!"
    rejected("digest-mismatch", prepare_migration, changed, state(), preview["digest"])
    assert preview["digestBasis"] == "canonical-json-utf8"


@pytest.mark.parametrize("mark", [True, False, 1.0, "2", 3, -1, None, {"correct": True}])
def test_invalid_manual_marks_are_rejected_without_coercion_or_fabricated_evidence(mark):
    original = state(text_entry(status={"private-mark-secret": mark}))
    error = rejected("invalid-manual-mark", validate_state, original)
    assert "private-mark-secret" not in str(error)
    rejected("invalid-manual-mark", preview_import, original)


@pytest.mark.parametrize("version", [None, 0, 1, 2, 4, True, "3", 3.0])
def test_unsupported_schema_never_resets_original(version):
    original = state(text_entry(), v=version)
    before = deepcopy(original)
    rejected("unsupported-version", validate_state, original)
    assert original == before


@pytest.mark.parametrize("bad_key", ["__proto__", "prototype", "constructor"])
def test_dangerous_object_keys_rejected_recursively(bad_key):
    original = state(text_entry(unknownExtension={"nested": [{bad_key: "private-content-secret"}]}))
    error = rejected("unsafe-key", validate_state, original)
    assert bad_key not in str(error)
    assert "private-content-secret" not in str(error)


def test_nonfinite_unsafe_numbers_types_cycles_and_deep_objects_are_bounded():
    for value in (float("nan"), float("inf"), -float("inf"), 9007199254740992):
        rejected("invalid-number", validate_state, state(text_entry(), extension=value))
    rejected("invalid-json", validate_state, state(text_entry(), extension={1: "key"}))
    rejected("invalid-json", validate_state, state(text_entry(), extension=("tuple",)))
    cyclic = []
    cyclic.append(cyclic)
    rejected("invalid-json", validate_state, state(text_entry(), extension=cyclic))
    nested = {}
    for _ in range(30):
        nested = {"nested": nested}
    rejected("input-too-large", validate_state, state(text_entry(), extension=nested))


def test_source_collection_and_aggregate_bounds_fail_without_truncation():
    within = state(text_entry(text="😀" * (MAX_SOURCE_UTF16 // 2)))
    assert validate_state(within) == within
    rejected("input-too-large", validate_state, state(text_entry(text="😀" * (MAX_SOURCE_UTF16 // 2) + "x")))
    original = state(*[text_entry(id=str(index), text="") for index in range(101)])
    rejected("input-too-large", validate_state, original)
    assert len(original["texts"]) == 101
    large = state(text_entry(), extension=["x" * 1000 for _ in range(5000)])
    rejected("input-too-large", validate_state, large)
    assert len(large["extension"]) == 5000


def test_migration_destination_bounds_are_atomic():
    original = state(text_entry())
    existing = state(*[{"id": str(index), "text": ""} for index in range(100)])
    before = deepcopy(existing)
    rejected("input-too-large", prepare_migration, original, existing)
    assert existing == before


@pytest.mark.parametrize("field,value", [
    ("gloss", {"word": "malformed"}),
    ("gloss", {"word": {"d": "bad array"}}),
    ("gloss", {"word": {"p": [0]}}),
    ("lines", {"line": "malformed"}),
    ("lt", {"line": {"not": "text"}}),
    ("qa", {"line": [{"q": "Question", "a": False}]}),
    ("notes", {"word": 42}),
    ("gl", {"de": []}),
    ("tags", [False]),
])
def test_malformed_known_collections_fail_recoverably(field, value):
    original = state(text_entry(**{field: value}))
    before = deepcopy(original)
    rejected("invalid-state", validate_state, original)
    assert original == before


def test_portable_json_rejects_ambiguous_or_invalid_serialization():
    original = state(text_entry(), custom={"value": None})
    assert parse_snapshot(json.dumps(original, ensure_ascii=False)) == original
    assert parse_snapshot(json.dumps(original).encode()) == original
    rejected("duplicate-json-key", parse_snapshot, '{"v":3,"v":4,"texts":[]}')
    rejected("invalid-number", parse_snapshot, '{"v":3,"texts":[],"value":NaN}')
    rejected("invalid-json", parse_snapshot, b'\xff')
    rejected("invalid-json", parse_snapshot, '{"v":3')
    rejected("input-too-large", parse_snapshot, b" " * (MAX_STATE_BYTES + 1))

