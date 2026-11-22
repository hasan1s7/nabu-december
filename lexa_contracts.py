"""Bounded, lossless contracts for the supplied Lexa v3 browser state.

This module does no authentication, persistence, provider work or learning
inference. Imported cards remain unreviewed annotations and status values remain
manual marks. A caller must archive the returned original snapshot, bind imports
to an account/scope, and supply authoritative server metadata independently.
"""
from __future__ import annotations

import ast
from copy import deepcopy
from functools import lru_cache
import hashlib
import json
import math
from pathlib import Path
import re
import uuid

STATE_VERSION = 3
CONTRACT_VERSION = 1
MAX_STATE_BYTES = 4 * 1024 * 1024
MAX_TEXTS = 100
MAX_SOURCE_UTF16 = 20000
MAX_UPLOAD_BYTES = 100000
MAX_SOURCE_CUES = 80
MAX_STRING_UTF16 = 20000
MAX_KEY_UTF16 = 1024
MAX_DEPTH = 24
MAX_NODES = 200000
MAX_COLLECTION_ITEMS = 20000
MAX_SAFE_INTEGER = 9007199254740991
FORBIDDEN_KEYS = frozenset({"__proto__", "prototype", "constructor"})
CACHE_FIELDS = ("gloss", "lines", "lt", "qa", "gl", "ll", "tl")
IMPORT_NAMESPACE = uuid.UUID("c4691f62-3018-57f0-a2f4-c6dcb9098823")
_REGISTRY_PATH = Path(__file__).resolve().parent / "public" / "nabu-core.js"
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


class ContractError(ValueError):
    """Public diagnostics describe the contract, never private rejected values."""

    def __init__(self, code: str, detail: str):
        self.code = code
        self.detail = detail
        super().__init__(detail)


def _fail(code, detail):
    raise ContractError(code, detail)


def utf16_length(text: str) -> int:
    if type(text) is not str:
        _fail("invalid-text", "Source text must be a string.")
    try:
        return len(text.encode("utf-16-le")) // 2
    except UnicodeEncodeError:
        _fail("invalid-unicode", "Text must contain valid Unicode without lone surrogates.")


def utf16_slice(text: str, start: int, end: int) -> str:
    """Select exact original units; never normalize, trim or split a surrogate."""
    if type(start) is not int or type(end) is not int:
        _fail("invalid-span", "Selection offsets must be integers.")
    length = utf16_length(text)
    if start < 0 or end <= start or end > length:
        _fail("invalid-span", "Select a nonempty range inside the original source.")
    try:
        return text.encode("utf-16-le")[start * 2:end * 2].decode("utf-16-le")
    except UnicodeDecodeError:
        _fail("invalid-span", "Selection offsets must not split a Unicode character.")


def parse_text_import(raw: str, file_name: str) -> dict:
    """Retain the upload and map exact cue payloads into the reader's UTF-16 text."""
    if type(raw) is not str:
        _fail("invalid-source-import", "The retained upload must be Unicode text.")
    utf16_length(raw)
    if _CONTROL.search(raw) or len(raw.encode("utf-8")) > MAX_UPLOAD_BYTES:
        _fail("invalid-source-import", "Use valid UTF-8 text of at most 100 KB.")
    if type(file_name) is not str or not file_name or utf16_length(file_name) > 255 or _CONTROL.search(file_name):
        _fail("invalid-source-import", "Use a file name of at most 255 UTF-16 units.")
    extension = re.search(r"\.(txt|srt|vtt)$", file_name, re.IGNORECASE)
    if not extension:
        _fail("invalid-source-import", "Only TXT, SRT and VTT files are supported.")
    kind = extension.group(1).lower()
    provenance = {"schemaVersion": 1, "format": kind, "fileName": file_name,
                  "rawText": raw, "textStatus": "original", "cues": []}

    def nonempty(text):
        # Match the browser's String.trim whitespace, including a lone UTF-8 BOM.
        return bool(text.strip(" \t\n\r\v\f\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"))

    def bounded(text):
        if not nonempty(text) or utf16_length(text) > MAX_SOURCE_UTF16:
            _fail("invalid-source-import", "Use a nonempty passage of at most 20000 UTF-16 units; nothing was truncated.")
        return text

    if kind == "txt":
        return {"text": bounded(raw), "segments": None, "sourceImport": provenance}
    rows, start = [], 0
    for ending in re.finditer(r"\r\n|\r|\n", raw):
        rows.append((raw[start:ending.start()], start, ending.start()))
        start = ending.end()
    rows.append((raw[start:], start, len(raw)))
    blocks, block = [], []
    for row in rows:
        if re.fullmatch(r"[ \t]*", row[0]):
            if block:
                blocks.append(block)
                block = []
        else:
            block.append(row)
    if block:
        blocks.append(block)
    text, segments, header = "", [], False

    def seconds(value):
        found = re.fullmatch(r"(?:(\d{1,3}):)?(\d{2}):(\d{2})[.,](\d{3})", value)
        if not found or int(found[2]) >= 60 or int(found[3]) >= 60:
            _fail("invalid-source-import", "Subtitle timestamps need valid hours, minutes and seconds.")
        return int(found[1] or 0) * 3600 + int(found[2]) * 60 + int(found[3]) + int(found[4]) / 1000

    for lines in blocks:
        first = lines[0][0].removeprefix("\ufeff")
        if kind == "vtt" and not header:
            if not re.fullmatch(r"WEBVTT(?:[ \t].*)?", first):
                _fail("invalid-source-import", "A VTT file must begin with its WEBVTT header.")
            if any("-->" in row[0] for row in lines):
                _fail("invalid-source-import", "Separate the WEBVTT header and its first cue with a blank line.")
            header = True
            continue
        if kind == "vtt" and re.match(r"^(NOTE|STYLE|REGION)(?:[ \t]|$)", first):
            continue
        timing = next((i for i, row in enumerate(lines) if "-->" in row[0]), -1)
        if timing < 0 or timing > 1 or timing == len(lines) - 1:
            _fail("invalid-source-import", "A subtitle cue needs its timing line and text.")
        timing_text = lines[timing][0].removeprefix("\ufeff") if lines[timing][1] == 0 else lines[timing][0]
        match = re.fullmatch(r"[ \t]*((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{3})[ \t]+-->[ \t]+((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{3})(?:[ \t].*)?", timing_text)
        if not match:
            _fail("invalid-source-import", "The subtitle timing could not be read.")
        start_seconds, end_seconds = seconds(match[1]), seconds(match[2])
        if end_seconds <= start_seconds or end_seconds > 86400:
            _fail("invalid-source-import", "Subtitle timing needs a later end within 24 hours.")
        original_start, original_end = lines[timing + 1][1], lines[-1][2]
        payload = raw[original_start:original_end]
        if not nonempty(payload) or len(segments) >= MAX_SOURCE_CUES:
            _fail("invalid-source-import", "Use at most 80 nonempty subtitle cues; nothing was truncated.")
        if segments:
            text += "\n"
        start = utf16_length(text)
        text += payload
        end, identifier = utf16_length(text), "cue-" + str(len(segments) + 1)
        provenance["cues"].append({"id": identifier, "sourceStart": utf16_length(raw[:original_start]),
                                   "sourceEnd": utf16_length(raw[:original_end]), "start": start, "end": end})
        segments.append({"id": identifier, "start": start, "end": end,
                         "startSeconds": start_seconds, "endSeconds": end_seconds, "timingStatus": "provided"})
    if not segments:
        _fail("invalid-source-import", "No subtitle cues were found.")
    return {"text": bounded(text), "segments": segments, "sourceImport": provenance}


def validate_source_segments(text, segments):
    if segments is None:
        return None
    if type(segments) is not list or len(segments) > MAX_SOURCE_CUES:
        _fail("invalid-source-segments", "Use at most 80 source segments.")
    seen, last_end = set(), 0
    allowed = {"id", "start", "end", "startSeconds", "endSeconds", "timingStatus"}
    for value in segments:
        if type(value) is not dict or set(value) - allowed:
            _fail("invalid-source-segments", "A source segment has unsupported fields.")
        identifier = value.get("id")
        if type(identifier) is not str or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", identifier) or identifier in seen:
            _fail("invalid-source-segments", "Source segments need distinct bounded identifiers.")
        start, end = value.get("start"), value.get("end")
        utf16_slice(text, start, end)
        if start < last_end:
            _fail("invalid-source-segments", "Source ranges must be ordered and nonoverlapping.")
        first, last, status = value.get("startSeconds"), value.get("endSeconds"), value.get("timingStatus", "none")
        if status not in ("provided", "estimated", "none") or ((first is None) != (last is None)):
            _fail("invalid-source-segments", "Source timings need a status and paired bounds.")
        if first is not None and (type(first) not in (int, float) or type(last) not in (int, float)
                                 or not math.isfinite(first) or not math.isfinite(last)
                                 or not 0 <= first < last <= 86400):
            _fail("invalid-source-segments", "Source timings must be finite and within 24 hours.")
        if (first is None) != (status == "none"):
            _fail("invalid-source-segments", "Label supplied or estimated timing; untimed segments use none.")
        seen.add(identifier)
        last_end = end
    return segments


def validate_source_import(text, provenance, segments=None):
    """Re-derive an original upload's mapping; imported metadata grants no authority."""
    validate_source_segments(text, segments)
    if provenance is None:
        return None
    fields = {"schemaVersion", "format", "fileName", "rawText", "textStatus", "cues"}
    if (type(provenance) is not dict or not fields <= set(provenance) or set(provenance) - fields - {"timingStatus"}
            or type(provenance.get("schemaVersion")) is not int or provenance["schemaVersion"] != 1
            or provenance.get("textStatus") not in ("original", "edited")
            or "timingStatus" in provenance and provenance["timingStatus"] != "edited"):
        _fail("invalid-source-import", "The original-file provenance has an unsupported shape.")
    parsed = parse_text_import(provenance["rawText"], provenance["fileName"])
    if provenance.get("timingStatus") == "edited" and parsed["segments"] is None:
        _fail("invalid-source-import", "A timing correction needs an original subtitle file.")
    if (type(provenance["cues"]) is not list or len(provenance["cues"]) > MAX_SOURCE_CUES
            or any(type(cue) is not dict or set(cue) != {"id", "sourceStart", "sourceEnd", "start", "end"}
                   or type(cue["id"]) is not str
                   or any(type(cue[key]) is not int for key in ("sourceStart", "sourceEnd", "start", "end"))
                   for cue in provenance["cues"])):
        _fail("invalid-source-import", "The original cue mapping needs exact integer offsets.")
    if provenance["format"] != parsed["sourceImport"]["format"] or provenance["cues"] != parsed["sourceImport"]["cues"]:
        _fail("invalid-source-import", "The original cue mapping does not match the retained file.")
    if provenance["textStatus"] == "original":
        if text != parsed["text"]:
            _fail("invalid-source-import", "The passage differs from the retained original; mark it as edited before saving.")
        if parsed["segments"] is not None:
            def ranges(values):
                return [{key: value[key] for key in ("id", "start", "end")} for value in values] if type(values) is list else None
            matches = ranges(segments) == ranges(parsed["segments"]) if provenance.get("timingStatus") == "edited" else segments == parsed["segments"]
            if not matches:
                _fail("invalid-source-import", "Explicit timing corrections must preserve the original exact cue text ranges.")
    elif segments:
        _fail("invalid-source-import", "An edited transcript cannot inherit original active cue timings.")
    return provenance


@lru_cache(maxsize=1)
def _registry_entries():
    source = _REGISTRY_PATH.read_text(encoding="utf-8")
    found = re.search(
        r"export\s+const\s+LANGUAGES\s*=\s*Object\.freeze\(\s*(\[[\s\S]*?\])\s*\);",
        source,
    )
    if not found:
        raise RuntimeError("The authoritative language registry could not be read.")
    try:
        rows = ast.literal_eval(found.group(1))
    except (SyntaxError, ValueError):
        raise RuntimeError("The authoritative language registry has an unsupported format.") from None
    if (
        type(rows) is not list
        or not rows
        or any(type(row) is not list or len(row) != 3
               or any(type(value) is not str or not value for value in row)
               for row in rows)
        or len({row[0] for row in rows}) != len(rows)
        or len({row[1].casefold() for row in rows}) != len(rows)
    ):
        raise RuntimeError("The authoritative language registry is invalid.")
    return tuple(tuple(row) for row in rows)


def language_registry() -> list[dict]:
    """Read code/name/short labels from nabu-core; callers receive fresh values."""
    return [{"code": code, "name": name, "short": short}
            for code, name, short in _registry_entries()]


def language_code(value) -> str | None:
    """Resolve a declared registry language; never infer one from a script."""
    if type(value) is not str:
        return None
    candidate = value.strip().casefold()
    for code, name, _ in _registry_entries():
        if candidate in (code.casefold(), name.casefold()):
            return code
    # The registry label is Chinese; the release documentation says Simplified
    # Chinese. This alias maps declared metadata and never transforms source text.
    if candidate == "simplified chinese" and any(row[0] == "zh-CN" for row in _registry_entries()):
        return "zh-CN"
    return None


def _checked_json(value):
    """Validate work/size bounds before cloning or canonical serialization."""
    count = 0
    lower_bound_bytes = 0
    ancestors = set()

    def string(item, *, key=False, original_upload=False):
        nonlocal lower_bound_bytes
        length = utf16_length(item)
        if length > (MAX_KEY_UTF16 if key else MAX_UPLOAD_BYTES if original_upload else MAX_STRING_UTF16):
            _fail("input-too-large", "A JSON string exceeds its explicit length bound.")
        if _CONTROL.search(item):
            _fail("invalid-text", "Unsupported control characters are not accepted.")
        lower_bound_bytes += len(item.encode("utf-8"))
        if lower_bound_bytes > MAX_STATE_BYTES:
            _fail("input-too-large", "State exceeds the four MiB import/synchronization bound.")

    def visit(item, depth, path=()):
        nonlocal count
        count += 1
        if count > MAX_NODES or depth > MAX_DEPTH:
            _fail("input-too-large", "JSON structure exceeds its depth or element bound.")
        kind = type(item)
        if item is None or kind is bool:
            return
        if kind is str:
            string(item, original_upload=(len(path) == 4 and path[0] == "texts"
                                          and type(path[1]) is int and path[2:] == ("sourceImport", "rawText")))
            return
        if kind is int:
            if abs(item) > MAX_SAFE_INTEGER:
                _fail("invalid-number", "Integer values must be exactly representable in the browser.")
            return
        if kind is float:
            if not math.isfinite(item) or abs(item) > MAX_SAFE_INTEGER:
                _fail("invalid-number", "Numeric values must be finite and browser-safe.")
            return
        if kind not in (dict, list):
            _fail("invalid-json", "State must contain only JSON objects, arrays and scalar values.")
        if len(item) > MAX_COLLECTION_ITEMS:
            _fail("input-too-large", "A JSON collection exceeds its explicit item bound.")
        marker = id(item)
        if marker in ancestors:
            _fail("invalid-json", "Cyclic objects are not JSON data.")
        ancestors.add(marker)
        if kind is dict:
            for key, child in item.items():
                if type(key) is not str:
                    _fail("invalid-json", "JSON object keys must be strings.")
                if key in FORBIDDEN_KEYS:
                    _fail("unsafe-key", "This import contains an unsupported object key.")
                string(key, key=True)
                visit(child, depth + 1, (*path, key))
        else:
            for index, child in enumerate(item):
                visit(child, depth + 1, (*path, index))
        ancestors.remove(marker)

    visit(value, 0)
    encoded = json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
    ).encode("utf-8")
    if len(encoded) > MAX_STATE_BYTES:
        _fail("input-too-large", "State exceeds the four MiB import/synchronization bound.")
    return encoded


def parse_snapshot(encoded: str | bytes) -> dict:
    """Parse a portable export without accepting duplicate JSON keys or NaN."""
    if type(encoded) not in (str, bytes):
        _fail("invalid-json", "Supply a JSON export as text or bytes.")
    try:
        raw = encoded.encode("utf-8") if type(encoded) is str else encoded
    except UnicodeEncodeError:
        _fail("invalid-unicode", "The JSON export contains invalid Unicode.")
    if len(raw) > MAX_STATE_BYTES:
        _fail("input-too-large", "The JSON export exceeds four MiB.")

    def pairs(items):
        value = {}
        for key, item in items:
            if key in value:
                _fail("duplicate-json-key", "The JSON export contains duplicate object keys.")
            value[key] = item
        return value

    def constant(_):
        _fail("invalid-number", "Non-finite JSON numbers are not accepted.")

    try:
        result = json.loads(raw.decode("utf-8"), object_pairs_hook=pairs, parse_constant=constant)
    except ContractError:
        raise
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError, ValueError):
        _fail("invalid-json", "The export is not valid bounded UTF-8 JSON.")
    return validate_state(result, allow_duplicate_ids=True)


def _mapping(item, name):
    value = item.get(name, {})
    if type(value) is not dict:
        _fail("invalid-state", "Annotation and manual-mark collections must be JSON objects.")
    return value


def _strings(item, keys, *, limit=MAX_STRING_UTF16):
    for key in keys:
        if key in item and (type(item[key]) is not str or utf16_length(item[key]) > limit):
            _fail("invalid-state", "A text field has an invalid type or length.")


def _cards(values):
    for card in values.values():
        if type(card) is not dict:
            _fail("invalid-state", "A stored term card must be an object.")
        _strings(card, ("r", "m", "l", "pos", "root", "rm", "f", "c", "n", "h"))
        if "v" in card and (type(card["v"]) is not int or not 0 <= card["v"] <= 1000000):
            _fail("invalid-state", "A stored card version must be a nonnegative integer.")
        for name, fields in (("d", ("k", "v")), ("p", ("m", "s"))):
            if name in card:
                if type(card[name]) is not list or len(card[name]) > 128:
                    _fail("invalid-state", "Stored forms and pieces must be bounded arrays.")
                for pair in card[name]:
                    if type(pair) is not dict:
                        _fail("invalid-state", "A stored form or piece must be an object.")
                    _strings(pair, fields)


def _analyses(values):
    for analysis in values.values():
        if type(analysis) is not dict:
            _fail("invalid-state", "A stored Scribe analysis must be an object.")
        _strings(analysis, ("m", "s", "i"))
        if "v" in analysis and (type(analysis["v"]) is not int or not 0 <= analysis["v"] <= 1000000):
            _fail("invalid-state", "A stored analysis version must be a nonnegative integer.")


def _translations(values):
    for value in values.values():
        if type(value) is str:
            continue
        if (type(value) is not dict or set(value) != {"text", "_nabu"}
                or type(value["text"]) is not str or type(value["_nabu"]) is not dict):
            _fail("invalid-state", "Stored line translations need legacy text or bounded generated text with provenance.")


def _questions(values):
    for conversation in values.values():
        if type(conversation) is not list or len(conversation) > 1000:
            _fail("invalid-state", "Stored questions must be bounded conversation arrays.")
        for pair in conversation:
            if type(pair) is not dict or type(pair.get("q")) is not str or type(pair.get("a")) is not str:
                _fail("invalid-state", "A stored question/answer pair must contain two strings.")


def _document(item):
    if type(item) is not dict:
        _fail("invalid-state", "Every text entry must be an object.")
    if type(item.get("id")) is not str or not item["id"] or utf16_length(item["id"]) > 200:
        _fail("invalid-state", "Every text needs a nonempty identifier of at most 200 UTF-16 units.")
    if type(item.get("text")) is not str or utf16_length(item["text"]) > MAX_SOURCE_UTF16:
        _fail("input-too-large", "Every source must be text of at most 20000 UTF-16 units.")
    validate_source_import(item["text"], item.get("sourceImport"), item.get("segments"))
    media = item.get("media")
    if media is not None:
        from urllib.parse import urlsplit
        if (type(media) is not dict or set(media) - {"kind", "url", "mimeType"}
                or media.get("kind") not in ("audio", "video") or type(media.get("url")) is not str
                or len(media["url"]) > 2000 or re.search(r"[\s\x00-\x1f\x7f]", media["url"])
                or media.get("mimeType") is not None and (type(media["mimeType"]) is not str
                                                        or utf16_length(media["mimeType"]) > 100)):
            _fail("invalid-source-media", "Use a bounded audio or video reference with an HTTP(S) URL.")
        try:
            url = urlsplit(media["url"])
            valid_url = (url.scheme == "https" or url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1", "::1")) and bool(url.hostname) and not url.username and not url.password
        except ValueError:
            valid_url = False
        if not valid_url:
            _fail("invalid-source-media", "Use an HTTPS media URL without embedded credentials, or an HTTP loopback URL.")
    _strings(item, ("title", "sub", "audio", "language", "lang"))
    _strings(item, ("language",), limit=80)
    _strings(item, ("lang",), limit=32)
    _strings(item, ("audio",), limit=2000)
    if "tags" in item and (
        type(item["tags"]) is not list
        or len(item["tags"]) > 100
        or any(type(tag) is not str or utf16_length(tag) > 256 for tag in item["tags"])
    ):
        _fail("invalid-state", "Tags must be at most 100 bounded strings.")
    for name in ("added", "opened"):
        if name in item and (type(item[name]) not in (int, float) or item[name] < 0):
            _fail("invalid-state", "Stored activity timestamps must be nonnegative numbers.")
    marks = _mapping(item, "status")
    if any(type(mark) is not int or mark not in (0, 1, 2) for mark in marks.values()):
        _fail("invalid-manual-mark", "Manual marks must be exactly integer 0, 1 or 2.")
    notes = _mapping(item, "notes")
    if any(type(note) is not str for note in notes.values()):
        _fail("invalid-state", "Manual notes must be strings.")
    _cards(_mapping(item, "gloss"))
    _cards(_mapping(item, "lexicalFacts"))
    _analyses(_mapping(item, "lines"))
    _translations(_mapping(item, "lt"))
    _questions(_mapping(item, "qa"))
    for bank, checker in (("gl", _cards), ("ll", _analyses), ("tl", _translations)):
        for collection in _mapping(item, bank).values():
            if type(collection) is not dict:
                _fail("invalid-state", "Alternate-language caches must contain objects.")
            checker(collection)


def validate_state(snapshot, *, allow_duplicate_ids=False) -> dict:
    """Return an independent lossless copy of supported state, or reject it.

    Unknown safe fields survive. _nabu and any imported provenance are data, not
    authenticated authority. Persistence callers must replace server-owned fields.
    Duplicate legacy text IDs are accepted only in an explicit import path.
    """
    encoded = _checked_json(snapshot)
    if type(snapshot) is not dict:
        _fail("invalid-state", "A Lexa snapshot must be a JSON object.")
    if type(snapshot.get("v")) is not int or snapshot["v"] != STATE_VERSION:
        _fail("unsupported-version", "Only Lexa browser-state version 3 is supported; retain the original export.")
    if type(snapshot.get("texts")) is not list:
        _fail("invalid-state", "A Lexa snapshot must contain its texts array.")
    if len(snapshot["texts"]) > MAX_TEXTS:
        _fail("input-too-large", "A snapshot can contain at most 100 texts; nothing was truncated.")
    seen = set()
    for item in snapshot["texts"]:
        _document(item)
        if item["id"] in seen and not allow_duplicate_ids:
            _fail("duplicate-text-id", "Normal synchronization requires unique text identifiers; use the migration path.")
        seen.add(item["id"])
    if "sys" in snapshot:
        _strings(snapshot, ("sys",), limit=16)
    if "view" in snapshot:
        _strings(snapshot, ("view",), limit=200)
    return json.loads(encoded.decode("utf-8"))


def _annotation_counts(item):
    values = {
        "cards": len(item.get("gloss", {})),
        "analyses": len(item.get("lines", {})),
        "translations": len(item.get("lt", {})),
        "questions": sum(len(items) for items in item.get("qa", {}).values()),
    }
    for bank, label in (("gl", "cards"), ("ll", "analyses"), ("tl", "translations")):
        values[label] += sum(len(entries) for entries in item.get(bank, {}).values())
    return values


def preview_import(snapshot) -> dict:
    source = validate_state(snapshot, allow_duplicate_ids=True)
    encoded = _checked_json(source)
    digest = hashlib.sha256(encoded).hexdigest()
    counts = {
        "texts": len(source["texts"]), "sourceUtf16Units": 0,
        "manualMarkEntries": 0, "markedEntries": 0, "notes": 0,
        "cards": 0, "analyses": 0, "translations": 0, "questions": 0,
        "unresolvedSources": 0, "duplicateLegacyIds": 0,
    }
    warnings, documents, seen = [], [], set()

    def warning(code, index, detail):
        warnings.append({"code": code, "textIndex": index, "detail": detail})

    for index, item in enumerate(source["texts"]):
        code = language_code(item.get("language"))
        empty = not item["text"].strip()
        unresolved = code is None or empty
        counts["sourceUtf16Units"] += utf16_length(item["text"])
        counts["manualMarkEntries"] += len(item.get("status", {}))
        counts["markedEntries"] += sum(value != 0 for value in item.get("status", {}).values())
        counts["notes"] += len(item.get("notes", {}))
        annotations = _annotation_counts(item)
        for key, value in annotations.items():
            counts[key] += value
        if item["id"] in seen:
            counts["duplicateLegacyIds"] += 1
            warning("duplicate-legacy-id", index, "This entry receives a distinct import identity; no text is merged.")
        seen.add(item["id"])
        if unresolved:
            counts["unresolvedSources"] += 1
            warning("empty-source" if empty else "unresolved-language", index,
                    "This source is preserved without inventing material or language.")
        if any(annotations.values()):
            warning("legacy-annotations-unreviewed", index,
                    "Cached annotations are preserved as unreviewed legacy data with unknown applicability and provenance.")
        if item.get("qa"):
            warning("qa-language-unknown", index,
                    "Legacy questions/answers do not establish their explanation language.")
        if "_nabu" in item:
            warning("server-metadata-untrusted", index,
                    "Existing server metadata is archived and is not used to claim account or source authority.")
        documents.append({
            "index": index, "legacyId": item["id"], "title": item.get("title", ""),
            "language": item.get("language"), "languageCode": code,
            "sourceStatus": "unresolved" if unresolved else "declared",
            "sourceUtf16Units": utf16_length(item["text"]),
            "annotationCounts": annotations,
            "markProvenance": "legacy-self-report",
            "assessmentEvidenceCreated": False,
        })
    return {
        "schemaVersion": CONTRACT_VERSION, "digest": digest,
        "digestBasis": "canonical-json-utf8", "sizeBytes": len(encoded),
        "counts": counts, "warnings": warnings, "documents": documents,
        "reviewStatus": "legacy-unreviewed", "learningEvidenceCreated": False,
        "originalMustBeRetained": True,
    }


def prepare_migration(snapshot, existing_state, import_digest=None) -> dict:
    """Prepare a deterministic append without touching or merging existing texts.

    The persistence layer owns account-bound digest deduplication. Calling this
    again against a state already containing these IDs raises import-conflict;
    it never trusts client-editable provenance to overwrite an existing record.
    """
    original = validate_state(snapshot, allow_duplicate_ids=True)
    existing = validate_state(existing_state)
    preview = preview_import(original)
    digest = preview["digest"]
    if import_digest is not None and import_digest != digest:
        _fail("digest-mismatch", "The preview digest does not match this exact snapshot.")
    if len(original["texts"]) + len(existing["texts"]) > MAX_TEXTS:
        _fail("input-too-large", "This import would exceed 100 texts; the original and destination remain unchanged.")
    merged = deepcopy(existing)
    preserved_settings = []
    for key, value in original.items():
        if key in ("v", "texts", "_nabu", "positions"):
            continue
        if key not in merged:
            merged[key] = deepcopy(value)
        elif merged[key] != value:
            preserved_settings.append(key)
    used = {item["id"] for item in existing["texts"]}
    mapping = []
    for index, item in enumerate(original["texts"]):
        client_id = str(uuid.uuid5(IMPORT_NAMESPACE, digest + ":" + str(index)))
        if client_id in used:
            _fail("import-conflict", "This import identity already exists; reconcile its saved receipt instead of duplicating it.")
        used.add(client_id)
        target = deepcopy(item)
        target["id"] = client_id
        target.pop("_nabu", None)
        merged["texts"].append(target)
        mapping.append({"index": index, "legacyId": item["id"], "clientId": client_id})
    # Reading positions refer to client IDs, which are deliberately remapped on
    # import. Preserve destination positions and attach only unambiguous imported
    # positions to their new IDs; the exact original always remains archived.
    positions = original.get("positions")
    if type(positions) is dict:
        destination_positions = merged.get("positions", {})
        if type(destination_positions) is dict:
            merged["positions"] = deepcopy(destination_positions)
            for item in mapping:
                legacy_id = item["legacyId"]
                if legacy_id not in positions:
                    continue
                if sum(x["legacyId"] == legacy_id for x in mapping) != 1:
                    preview["warnings"].append({"code": "ambiguous-legacy-position", "textIndex": item["index"],
                                                "detail": "A duplicated legacy ID has an ambiguous reading position; its original is archived without guessing."})
                    continue
                merged["positions"][item["clientId"]] = deepcopy(positions[legacy_id])
        elif positions != destination_positions:
            preserved_settings.append("positions")
    # Remap an imported view only if it supplied a previously absent setting.
    if "view" not in existing and original.get("view") not in ("library", "add", None):
        matches = [item["clientId"] for item in mapping if item["legacyId"] == original["view"]]
        merged["view"] = matches[0] if len(matches) == 1 else "library"
        if len(matches) > 1:
            preview["warnings"].append({
                "code": "ambiguous-legacy-view", "textIndex": None,
                "detail": "The selected legacy ID was duplicated; the library opens without guessing an occurrence.",
            })
    result = validate_state(merged)
    return {
        "state": result, "mapping": mapping,
        "archive": {"digest": digest, "digestBasis": "canonical-json-utf8", "snapshot": original},
        "preview": preview, "preservedSettingConflicts": preserved_settings,
        "learningEvidenceCreated": False,
    }

