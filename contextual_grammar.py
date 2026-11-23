"""Occurrence-level contextual help. Curated examples are drafts, not inferred grammar.
Source offsets are UTF-16 and must remain attached to an immutable Lexa revision.
"""
from __future__ import annotations

import json
from pathlib import Path
from lexa_contracts import ContractError, language_code, language_registry, utf16_length, utf16_slice, validate_source_segments

_FIXTURES = json.loads((Path(__file__).parent / "public/contextual-grammar-fixtures.json").read_text(encoding="utf-8"))
FEATURES = ("meaning", "grammar", "audio_alignment", "evaluation")
MODALITIES = ("reading", "listening")


def capability_matrix():
    entries = _FIXTURES["entries"]
    registered = {r["code"] for r in language_registry()}
    unknown = {e["language"] for e in entries} - registered
    missing = registered - {e["language"] for e in entries}
    if unknown or missing:
        raise RuntimeError(f"Contextual coverage does not match registry: missing={sorted(missing)}, unknown={sorted(unknown)}")
    return {code: {
        "reading": {"meaning": "curated-only", "grammar": "curated-only", "audio_alignment": "unavailable", "evaluation": "fallback"},
        "listening": {"meaning": "fallback", "grammar": "unavailable", "audio_alignment": "unavailable", "evaluation": "fallback"},
    } for code in sorted(registered)}


def _find(text, phrase, start=0):
    at = text.find(phrase, start)
    return None if at < 0 else (utf16_length(text[:at]), utf16_length(text[:at+len(phrase)]))


def _frame(text, entry, start, end):
    offset = 0
    while (index := text.find(entry["frame"], offset)) >= 0:
        base = utf16_length(text[:index])
        in_frame = entry["frame"]
        pos = 0
        while (at := in_frame.find(entry["target"], pos)) >= 0:
            a = base + utf16_length(in_frame[:at])
            b = a + utf16_length(entry["target"])
            if a == start and b == end:
                # Boundary checks avoid matching a shorter authored example inside a larger token.
                return base, in_frame
            pos = at + 1
        offset = index + 1
    return None


def _cue(text, frame, base, spec, target):
    needle = spec["text"]
    if spec["type"] in ("morphology", "clitic", "particle"):
        absolute_start, absolute_end = target
        local = utf16_slice(text, absolute_start, absolute_end)
        at = local.find(needle)
        if at >= 0:
            a = absolute_start + utf16_length(local[:at])
            return {"start": a, "end": a+utf16_length(needle), "text": needle}
    at = -1
    for _ in range(spec.get("nth", 0)+1):
        at = frame.find(needle, at+1)
        if at < 0:
            raise RuntimeError(f"Invalid authored cue {needle!r}")
    a = base + utf16_length(frame[:at])
    return {"start": a, "end": a + utf16_length(needle), "text": needle}


def audio_alignment(document, start, end):
    """Only a single provided, source-bound subtitle cue is safely replayable."""
    media = document.get("media")
    if not media or media.get("kind") not in ("audio", "video"):
        return {"status": "unavailable", "reason": "No linked source media."}
    segments = document.get("segments")
    if not segments:
        return {"status": "unavailable", "reason": "No original timed transcript cue."}
    validate_source_segments(document["text"], segments)
    matching = [s for s in segments if s["start"] <= start and s["end"] >= end
                and s.get("timingStatus") == "provided" and s.get("startSeconds") is not None]
    if len(matching) != 1:
        return {"status": "unavailable", "reason": "The selected span has no single provided timed cue."}
    cue = matching[0]
    return {"status": "verified-cue", "granularity": "subtitle-cue", "startSeconds": cue["startSeconds"],
            "endSeconds": cue["endSeconds"], "cueId": cue["id"],
            "note": "Original cue timing, not word-level alignment. Replay covers the full cue."}


def project_occurrence(document, start, end, *, modality="reading", variant="gloss-highlight"):
    text = document["text"]
    selection = utf16_slice(text, start, end)
    code = language_code(document.get("language"))
    if not code:
        raise ContractError("unsupported-language", "Source language must be registered.")
    if modality not in MODALITIES:
        raise ContractError("invalid-modality", "Choose reading or listening.")
    if variant not in ("gloss-only", "gloss-highlight", "gloss-highlight-rule"):
        raise ContractError("invalid-variant", "Unknown assistance comparison condition.")
    match = next(((e, *_frame(text, e, start, end)) for e in _FIXTURES["entries"]
                  if e["language"] == code and _frame(text, e, start, end)), None)
    target = {"start": start, "end": end, "text": selection, "offsetUnit": "utf16"}
    response = {"schemaVersion": 1, "language": code, "modality": modality,
                "variant": variant, "selection": target, "targetSpans": [target],
                "meaning": None, "candidates": [], "cues": [], "explanation": None,
                "translationAlignment": [], "status": "unavailable",
                "capabilities": capability_matrix()[code][modality],
                "provenance": {"kind": "none", "reviewStatus": "unavailable", "id": None},
                "audio": audio_alignment(document, start, end),
                "learningEvidenceCreated": False, "masteryUpdated": False}
    if match and modality == "reading":
        entry, base, frame = match
        response.update(status="curated-only", meaning=entry["meaning"],
            candidates=entry["candidates"], explanation=entry["explanation"],
            provenance={"kind": "authored-fixture", "reviewStatus": "draft-unreviewed",
                        "id": entry["id"], "constructionId": entry["constructionId"]})
        response["cues"] = [{**_cue(text, frame, base, cue, (start, end)),
                             "type": cue["type"], "force": cue["force"], "supports": cue["why"]}
                            for cue in entry["cues"]]
        response["translationAlignment"] = [{"sourceSpans": [target], "meaning": entry["meaning"],
            "kind": "expression-level", "wordByWord": False}]
    elif not match:
        response["status"] = "fallback"
        response["explanation"] = "Occurrence-specific grammar is unavailable; no rule has been inferred."
    else:
        response["status"] = "fallback"
        response["explanation"] = "Listening grammar is unavailable without audio-first verification."
    if variant == "gloss-only":
        response["cues"] = []
        response["explanation"] = None
    elif variant == "gloss-highlight":
        response["explanation"] = None
    return response
