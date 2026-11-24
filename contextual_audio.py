"""Source-bound audio contracts and a headless, audio-first session reducer.

This module never fetches media, authenticates users, persists events, or infers
learning. A caller must authorize the owner and load authoritative document and
session state before every call. ``alignment_record`` is a separate server-held
review record, never a field accepted from a learner's document/request.

Supplied subtitle timing is useful metadata, not proof that the transcript
matches the audio. Reviewed records also require the played bytes to match their
recorded digest. Playback confirmations remain client telemetry, not proof that
the learner heard or understood anything.
"""
from __future__ import annotations

from copy import deepcopy
import hashlib
import hmac
import json
import re
import secrets
import time
from urllib.parse import urlsplit
import uuid

from lexa_contracts import (ContractError, language_code, utf16_length, utf16_slice,
                            validate_source_import, validate_source_segments)

SCHEMA_VERSION = 1
VARIANTS = ("gloss-only", "gloss-highlight", "gloss-highlight-rule")
SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000
PLAYBACK_TOKEN_LIFETIME_MS = 120000
_HASH = re.compile(r"^[0-9a-f]{64}$")
_ID = re.compile(r"^[A-Za-z0-9_.:-]{1,120}$")


def _fail(code, detail):
    raise ContractError(code, detail)


def _digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                    separators=(",", ":"), allow_nan=False).encode()).hexdigest()


def _text_hash(text):
    utf16_length(text)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _now(value):
    value = int(time.time() * 1000) if value is None else value
    if type(value) is not int or not 0 <= value <= 9007199254740991:
        _fail("invalid-listening-clock", "Use the server's integer event time.")
    return value


def _ranges(document, start, end, target_spans=None):
    text = document.get("text")
    utf16_slice(text, start, end)
    values = target_spans if target_spans is not None else [{"start": start, "end": end}]
    if type(values) is not list or not 1 <= len(values) <= 32:
        _fail("invalid-span", "Use one to 32 ordered target spans.")
    result, previous = [], -1
    for value in values:
        if type(value) is not dict:
            _fail("invalid-span", "A target span needs exact integer offsets.")
        a, b = value.get("start"), value.get("end")
        selected = utf16_slice(text, a, b)
        if a < previous or a < start or b > end or not selected.strip():
            _fail("invalid-span", "Target spans must be nonempty, ordered, disjoint, and inside the selection.")
        if "text" in value and value["text"] != selected:
            _fail("invalid-span", "The target no longer matches the source.")
        result.append({"start": a, "end": b})
        previous = b
    if result[0]["start"] != start or result[-1]["end"] != end:
        _fail("invalid-span", "The enclosing selection must match the target span bounds.")
    return result


def _source_binding(document, binding=None, *, complete=False):
    actual = _text_hash(document.get("text"))
    value = binding if binding is not None else document.get("_nabu")
    if value is None:
        if complete:
            _fail("unbound-listening-source", "Listening sessions need a current server-bound source.")
        return {"sourceHash": actual}
    if type(value) is not dict or value.get("sourceHash") != actual:
        _fail("source-changed", "The source revision changed.")
    identifier, revision, ref = value.get("documentId"), value.get("revision"), value.get("sourceRef")
    if (type(identifier) is not str or not identifier or len(identifier) > 200 or
            type(revision) is not int or not 1 <= revision <= 1000000000):
        _fail("invalid-source-binding", "Use the server's document identity and revision.")
    if complete or ref is not None:
        if (type(ref) is not dict or type(ref.get("contentId")) is not str or not ref["contentId"] or
                len(ref["contentId"]) > 300 or type(ref.get("version")) is not int or ref["version"] < 1 or
                ref.get("language") != language_code(document.get("language"))):
            _fail("invalid-source-binding", "Use the current immutable source reference.")
    return {"documentId": identifier, "revision": revision, "sourceHash": actual,
            "sourceRef": {key: ref[key] for key in ("contentId", "version", "language")} if ref else None}


def _media(document):
    value = document.get("media")
    if type(value) is not dict or value.get("kind") not in ("audio", "video"):
        _fail("no-source-media", "No linked source media is available.")
    url = value.get("url")
    if type(url) is not str or not url or len(url) > 2000 or re.search(r"[\s\x00-\x1f\x7f]", url):
        _fail("invalid-source-media", "The source media reference is invalid.")
    try:
        parts = urlsplit(url)
        allowed = (parts.scheme == "https" or parts.scheme == "http" and
                   parts.hostname in ("localhost", "127.0.0.1", "::1"))
        allowed = allowed and bool(parts.hostname) and not parts.username and not parts.password
        _ = parts.port
    except ValueError:
        allowed = False
    if not allowed:
        _fail("invalid-source-media", "Use HTTPS source media without embedded credentials, or HTTP loopback media.")
    result = {"kind": value["kind"], "url": url}
    mime = value.get("mimeType")
    if mime is not None:
        if type(mime) is not str or len(mime) > 100 or re.search(r"[\x00-\x1f\x7f]", mime):
            _fail("invalid-source-media", "The media type is invalid.")
        result["mimeType"] = mime
    return result


def audio_source_identity(document):
    """Compute exact metadata identities; this does not review audio alignment."""
    text = document.get("text")
    source_hash = _text_hash(text)
    media = _media(document)
    segments = document.get("segments")
    if not segments:
        _fail("no-source-timing", "No timed source transcript is available.")
    provenance = document.get("sourceImport")
    if type(provenance) is dict and (provenance.get("textStatus") == "edited" or
                                    provenance.get("timingStatus") == "edited"):
        _fail("edited-source-timing", "Edited transcript or timing needs a new alignment review.")
    validate_source_segments(text, segments)
    validate_source_import(text, provenance, segments)
    timing = [{key: segment.get(key) for key in
               ("id", "start", "end", "startSeconds", "endSeconds", "timingStatus")}
              for segment in segments]
    return {"sourceHash": source_hash, "mediaIdentity": _digest(media),
            "transcriptIdentity": _digest({"text": text, "segments": timing, "sourceImport": provenance}),
            "timingIdentity": _digest(timing), "media": media}


def _review(record, identity):
    if record is None:
        return None
    if type(record) is not dict or record.get("schemaVersion") != 1:
        _fail("invalid-alignment-record", "The server alignment record is invalid.")
    for field in ("sourceHash", "mediaIdentity", "transcriptIdentity", "timingIdentity"):
        if record.get(field) != identity[field]:
            _fail("alignment-record-stale", "The alignment review belongs to different source media or timing.")
    if (type(record.get("id")) is not str or not _ID.fullmatch(record["id"]) or
            type(record.get("mediaContentHash")) is not str or not _HASH.fullmatch(record["mediaContentHash"]) or
            type(record.get("reviewerId")) is not str or not _ID.fullmatch(record["reviewerId"]) or
            type(record.get("reviewedAt")) is not int or record["reviewedAt"] < 0):
        _fail("invalid-alignment-record", "The review needs an identity, media digest, reviewer, and server time.")
    pair = (record.get("reviewStatus"), record.get("method"))
    if pair not in (("reviewed", "human-alignment-review"),
                    ("synthetic-test-fixture", "synthetic-test-fixture")):
        _fail("unreviewed-alignment-record", "The alignment record has no qualifying review.")
    return {"recordId": record["id"], "reviewStatus": record["reviewStatus"],
            "method": record["method"], "mediaContentHash": record["mediaContentHash"],
            "recordIdentity": _digest(record)}


def audio_alignment(document, start, end, *, target_spans=None, binding=None, alignment_record=None):
    """Describe exact cue replay, abstaining on unsafe or unbound metadata.

    An absent binding permits metadata inspection only; session creation requires
    a complete server binding. Multi-span targets may share a cue or cover an
    ordered run of cues. Replay includes the whole enclosing cue interval, never
    invented word-level timings.
    """
    try:
        ranges = _ranges(document, start, end, target_spans)
        source = _source_binding(document, binding)
        identity = audio_source_identity(document)
        segments = document["segments"]
        selected_indices = set()
        for span in ranges:
            indices = [i for i, cue in enumerate(segments)
                       if cue["start"] < span["end"] and cue["end"] > span["start"]]
            if not indices:
                _fail("unmapped-audio-target", "A target span has no source cue.")
            cursor = span["start"]
            for i in indices:
                cue = segments[i]
                if cue["start"] > cursor and utf16_slice(document["text"], cursor, min(cue["start"], span["end"])).strip():
                    _fail("unmapped-audio-target", "Part of the selected expression has no source cue.")
                cursor = max(cursor, min(cue["end"], span["end"]))
            if cursor < span["end"] and utf16_slice(document["text"], cursor, span["end"]).strip():
                _fail("unmapped-audio-target", "Part of the selected expression has no source cue.")
            selected_indices.update(indices)
        first, last = min(selected_indices), max(selected_indices)
        cues = segments[first:last + 1]
        previous_end = None
        for cue in cues:
            if cue.get("timingStatus") != "provided" or cue.get("startSeconds") is None:
                _fail("unverified-source-timing", "Every replay cue needs supplied source timing.")
            if previous_end is not None and cue["startSeconds"] < previous_end:
                _fail("ambiguous-source-timing", "Overlapping or reversed cue times cannot define this replay.")
            previous_end = cue["endSeconds"]
        # Also reject an outside cue that overlaps this replay interval: selecting
        # one of two competing simultaneous captions must not hide ambiguity.
        clip_start, clip_end = cues[0]["startSeconds"], cues[-1]["endSeconds"]
        for i, cue in enumerate(segments):
            if first <= i <= last or cue.get("startSeconds") is None:
                continue
            if cue["startSeconds"] < clip_end and cue["endSeconds"] > clip_start:
                _fail("ambiguous-source-timing", "Another source cue overlaps this replay interval.")
        review = _review(alignment_record, identity)
        status = "provided-cue" if review is None else ("reviewed-cue" if review["reviewStatus"] == "reviewed"
                                                       else "synthetic-test-cue")
        result = {"schemaVersion": 1, "status": status,
                  "granularity": "subtitle-cue" if len(cues) == 1 else "subtitle-cues",
                  "startSeconds": clip_start, "endSeconds": clip_end,
                  "cueId": cues[0]["id"] if len(cues) == 1 else None,
                  "cueIds": [cue["id"] for cue in cues], "targetSpans": ranges,
                  "binding": source, "media": identity["media"],
                  "mediaIdentity": identity["mediaIdentity"],
                  "transcriptIdentity": identity["transcriptIdentity"],
                  "timingIdentity": identity["timingIdentity"],
                  "alignmentVerified": status == "reviewed-cue",
                  "mediaContentHash": review["mediaContentHash"] if review else None,
                  "requiresMediaIntegrity": review is not None,
                  "review": review, "availability": "client-must-load",
                  "note": "Replay covers complete subtitle cues; word-level alignment is not inferred.",
                  "verificationNote": ("Supplied timing is not proof of transcript/audio correspondence." if review is None else
                                       "The reviewed media digest must match the bytes loaded for playback."),
                  "learningEvidenceCreated": False, "masteryUpdated": False}
        result["clipIdentity"] = _digest({key: result[key] for key in
                                          ("binding", "mediaIdentity", "transcriptIdentity", "timingIdentity",
                                           "cueIds", "startSeconds", "endSeconds", "review")})
        return result
    except (ContractError, KeyError, TypeError, ValueError) as error:
        code = error.code if isinstance(error, ContractError) else "invalid-audio-source"
        reason = str(error) if isinstance(error, ContractError) else "The audio source metadata is invalid."
        return {"schemaVersion": 1, "status": "unavailable", "reasonCode": code,
                "reason": reason, "alignmentVerified": False,
                "learningEvidenceCreated": False, "masteryUpdated": False}


def _validated_audio(document, binding, start, end, spans, record):
    source = _source_binding(document, binding, complete=True)
    result = audio_alignment(document, start, end, target_spans=spans, binding=source,
                             alignment_record=record)
    if result["status"] == "unavailable":
        _fail(result["reasonCode"], result["reason"])
    return source, result


def create_listening_session(document, binding, start, end, *, target_spans=None,
                             session_id=None, variant="gloss-highlight", now_ms=None,
                             alignment_record=None):
    """Create server state only. Use listening_view for the response payload."""
    now = _now(now_ms)
    if variant not in VARIANTS:
        _fail("invalid-variant", "Unknown assistance comparison condition.")
    identifier = str(uuid.uuid4()) if session_id is None else session_id
    if type(identifier) is not str or not _ID.fullmatch(identifier):
        _fail("invalid-listening-session", "Use a bounded server session identity.")
    spans = _ranges(document, start, end, target_spans)
    source, audio = _validated_audio(document, binding, start, end, spans, alignment_record)
    return {"schemaVersion": 1, "sessionId": identifier, "revision": 1, "modality": "listening", "variant": variant,
            "status": "open", "createdAt": now, "updatedAt": now,
            "expiresAt": now + SESSION_LIFETIME_MS, "sourceBinding": source,
            "range": {"start": start, "end": end}, "targetSpans": spans,
            "clipIdentity": audio["clipIdentity"], "captionsVisible": False,
            "captionsUsed": False, "replayUsed": False, "playbackUnconfirmed": False, "playbackCount": 0,
            "pendingPlayback": None, "lastPlayback": None}


def _session_audio(session, document, binding, record):
    if type(session) is not dict or session.get("schemaVersion") != 1 or session.get("modality") != "listening":
        _fail("invalid-listening-session", "The listening session is invalid.")
    source, audio = _validated_audio(document, binding, session["range"]["start"], session["range"]["end"],
                                    session["targetSpans"], record)
    if source != session.get("sourceBinding") or audio["clipIdentity"] != session.get("clipIdentity"):
        _fail("source-changed", "The listening source or its audio binding changed.")
    return audio


def listening_view(session, document, binding, *, alignment_record=None):
    """Return no transcript, title, selected text, gloss, or answer before reveal."""
    original_audio = _session_audio(session, document, binding, alignment_record)
    # Cue and review labels can be user-authored and may themselves contain an
    # answer. The hidden view needs only opaque digests and the replay interval.
    audio = {key: deepcopy(value) for key, value in original_audio.items()
             if key not in ("targetSpans", "cueId", "cueIds", "review")}
    audio["cueCount"] = len(original_audio["cueIds"])
    audio["review"] = ({key: original_audio["review"][key] for key in ("reviewStatus", "method", "recordIdentity")}
                       if original_audio["review"] else None)
    captions = None
    if session["captionsVisible"] and session["status"] == "open":
        captions = [{"id": cue["id"], "text": utf16_slice(document["text"], cue["start"], cue["end"]),
                     "start": cue["start"], "end": cue["end"],
                     "startSeconds": cue["startSeconds"], "endSeconds": cue["endSeconds"]}
                    for cue in document["segments"] if cue["id"] in original_audio["cueIds"]]
    return {"schemaVersion": 1, "sessionId": session["sessionId"], "revision": session["revision"], "modality": "listening",
            "variant": session["variant"], "status": session["status"],
            "binding": deepcopy(session["sourceBinding"]),
            "phase": "closed" if session["status"] == "closed" else "captions-open" if captions is not None else "audio-first",
            "audio": audio, "playback": deepcopy(session["pendingPlayback"]),
            "captions": captions, "playbackCount": session["playbackCount"],
            "assistance": {"captionsUsed": session["captionsUsed"], "replayUsed": session["replayUsed"],
                           "playbackUnconfirmed": session.get("playbackUnconfirmed", False),
                           "assistanceUsed": session["captionsUsed"] or session["replayUsed"] or session.get("playbackUnconfirmed", False)},
            "learningEvidenceCreated": False, "masteryUpdated": False}


def apply_listening_action(session, document, binding, action, *, now_ms=None,
                           playback_token=None, media_content_hash=None, alignment_record=None):
    """Apply one authorized action to durable server state; do not infer hearing.

    Parent routes must serialize mutations and make request IDs idempotent. A
    play request creates no assistance receipt. Pending tokens cannot be replaced
    or silently discarded. Late or explicitly uncertain acknowledgments consume
    the token as uncertainty, never as confirmed playback or human attention.
    """
    now = _now(now_ms)
    audio = _session_audio(session, document, binding, alignment_record)
    if session.get("status") != "open":
        _fail("listening-session-closed", "This listening session is closed.")
    if action not in ("play", "replay", "playback-started", "playback-failed", "playback-unconfirmed", "show-captions", "hide-captions", "close"):
        _fail("invalid-listening-action", "Unknown listening action.")
    if now < session["updatedAt"] or (now >= session["expiresAt"] and action not in
                                      ("playback-started", "playback-failed", "playback-unconfirmed", "close")):
        _fail("listening-session-expired", "This listening session has expired or the server clock changed.")
    if session.get("pendingPlayback") and action in ("play", "replay", "close"):
        _fail("playback-receipt-pending", "Reconcile the pending playback token before playing again or closing.")
    result, event = deepcopy(session), None
    if action in ("play", "replay"):
        if action == "replay" and result["playbackCount"] == 0:
            _fail("listening-not-played", "Start the source audio before replaying it.")
        result["pendingPlayback"] = {"token": secrets.token_urlsafe(24),
                                     "expiresAt": min(now + PLAYBACK_TOKEN_LIFETIME_MS, result["expiresAt"]),
                                     "kind": "initial" if result["playbackCount"] == 0 else "replay",
                                     "clipIdentity": audio["clipIdentity"]}
    elif action in ("playback-started", "playback-failed", "playback-unconfirmed"):
        pending = result.get("pendingPlayback")
        if (not pending or type(playback_token) is not str or
                not hmac.compare_digest(playback_token, pending["token"])):
            _fail("invalid-playback-token", "The playback request is missing, mismatched, or already consumed.")
        expired = now >= pending["expiresAt"]
        expected = audio.get("mediaContentHash")
        if action == "playback-started":
            if expected is not None and (type(media_content_hash) is not str or not hmac.compare_digest(expected, media_content_hash)):
                _fail("media-content-changed", "The loaded media bytes do not match the alignment review.")
        if expired or action == "playback-unconfirmed":
            result["playbackUnconfirmed"] = True
            result["lastUnconfirmedPlayback"] = {"tokenHash": hashlib.sha256(playback_token.encode()).hexdigest(),
                                                  "kind": pending["kind"], "reportedAction": action,
                                                  "receivedAt": now, "tokenExpired": expired}
            event = {"kind": "playback-unconfirmed", "observation": "client-reported-unconfirmed-playback",
                     "reportedAction": action, "tokenExpired": expired, "playbackKind": pending["kind"],
                     "mediaIntegrityChecked": action == "playback-started" and expected is not None,
                     "attentionObserved": False}
        elif action == "playback-started":
            result["playbackCount"] += 1
            result["replayUsed"] = result["replayUsed"] or pending["kind"] == "replay"
            result["lastPlayback"] = {"tokenHash": hashlib.sha256(playback_token.encode()).hexdigest(),
                                      "kind": pending["kind"], "startedAt": now,
                                      "mediaContentHash": media_content_hash if expected else None}
            event = {"kind": "audio-started" if pending["kind"] == "initial" else "audio-replay",
                     "observation": "client-reported-playback-start", "mediaIntegrityChecked": expected is not None}
        result["pendingPlayback"] = None
    elif action == "show-captions":
        result["captionsVisible"] = True
        result["captionsUsed"] = True
        event = {"kind": "caption-opened", "observation": "caption-reveal-response"}
    elif action == "hide-captions":
        result["captionsVisible"] = False
    else:
        result["status"] = "closed"
        result["captionsVisible"] = False
        # Closing a surface is not an observation of resumed source consumption.
    result["updatedAt"] = now
    result["revision"] += 1
    if event is not None:
        event.update(sessionId=result["sessionId"], modality="listening", variant=result["variant"],
                     sourceBinding=deepcopy(result["sourceBinding"]), targetSpans=deepcopy(result["targetSpans"]),
                     clipIdentity=audio["clipIdentity"], captionsUsed=result["captionsUsed"], replayUsed=result["replayUsed"],
                     playbackUnconfirmed=result.get("playbackUnconfirmed", False),
                     assistanceUsed=result["captionsUsed"] or result["replayUsed"] or result.get("playbackUnconfirmed", False), receivedAt=now,
                     learningEvidenceCreated=False, masteryUpdated=False)
    return {"session": result, "view": listening_view(result, document, binding, alignment_record=alignment_record),
            "event": event}
