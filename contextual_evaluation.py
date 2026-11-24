"""Owner-scoped contextual-grammar evaluation, without learner-model updates.

Routes authenticate and authorize the current source before calling this module.
Call mutations inside the caller's BEGIN IMMEDIATE transaction and commit only
after the enclosing operation succeeds. Item banks and audio delivery receipts
are server inputs, never accepted as client-authored answer keys or timestamps.
"""
from __future__ import annotations

from copy import deepcopy
from contextvars import ContextVar
import hashlib
import json
from pathlib import Path
import re
import secrets
import time
import unicodedata
import uuid

from lexa_contracts import language_registry, utf16_length, utf16_slice

POLICY_VERSION = "contextual-evaluation-v1"
STUDY_ID = "contextual-grammar-v1"
VARIANTS = ("gloss-only", "gloss-highlight", "gloss-highlight-rule")
MODALITIES = ("reading", "listening")
PHASES = ("immediate", "next-day")
DAY_MS = 24 * 60 * 60 * 1000
MAX_EPISODES = 2000
MAX_ATTEMPTS = 5000
MAX_RECEIPTS = 20000
MAX_COMMANDS = 30000
BANK_PATH = Path(__file__).parent / "data/contextual-evaluation-items.json"
ASSISTANCE_KINDS = frozenset({"gloss", "cue-highlight", "explanation", "hint",
                             "caption-opened", "audio-replay", "playback-started", "playback-unconfirmed",
                             "source-support", "answer-reveal"})
TABLES = ("commands", "responses", "receipts", "attempts", "episodes", "enrollments")
_DEMO_CLOCK = ContextVar("contextual_evaluation_synthetic_clock", default=None)

SCHEMA = """
CREATE TABLE IF NOT EXISTS contextual_eval_enrollments (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, study_id TEXT NOT NULL, variant TEXT NOT NULL,
 assigned_at INTEGER NOT NULL, policy_version TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,scope,study_id));
CREATE TABLE IF NOT EXISTS contextual_eval_episodes (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, id TEXT NOT NULL, study_id TEXT NOT NULL,
 language TEXT NOT NULL, construction_id TEXT NOT NULL, modality TEXT NOT NULL,
 started_at INTEGER NOT NULL, completed_at INTEGER, payload TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,id));
CREATE INDEX IF NOT EXISTS contextual_eval_episode_owner
 ON contextual_eval_episodes(owner_user_id,scope,completed_at);
CREATE TABLE IF NOT EXISTS contextual_eval_attempts (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, id TEXT NOT NULL, episode_id TEXT NOT NULL,
 phase TEXT NOT NULL, item_key TEXT NOT NULL, content_fingerprint TEXT NOT NULL,
 issued_at INTEGER NOT NULL, due_at INTEGER NOT NULL, status TEXT NOT NULL,
 payload TEXT NOT NULL, answer_key TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,id),
 UNIQUE(owner_user_id,scope,item_key),
 UNIQUE(owner_user_id,scope,content_fingerprint),
 UNIQUE(owner_user_id,episode_id,phase));
CREATE INDEX IF NOT EXISTS contextual_eval_attempt_owner
 ON contextual_eval_attempts(owner_user_id,scope,episode_id,issued_at);
CREATE TABLE IF NOT EXISTS contextual_eval_receipts (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, id TEXT NOT NULL, episode_id TEXT NOT NULL,
 attempt_id TEXT, kind TEXT NOT NULL, recorded_at INTEGER NOT NULL,
 payload TEXT NOT NULL, PRIMARY KEY(owner_user_id,id));
CREATE INDEX IF NOT EXISTS contextual_eval_receipt_attempt
 ON contextual_eval_receipts(owner_user_id,scope,attempt_id,recorded_at);
CREATE TABLE IF NOT EXISTS contextual_eval_responses (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, id TEXT NOT NULL, attempt_id TEXT NOT NULL,
 received_at INTEGER NOT NULL, payload TEXT NOT NULL,
 PRIMARY KEY(owner_user_id,id), UNIQUE(owner_user_id,attempt_id));
CREATE TABLE IF NOT EXISTS contextual_eval_commands (
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 scope TEXT NOT NULL, request_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
 result TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY(owner_user_id,request_id));
"""


class EvaluationError(ValueError):
    def __init__(self, code, detail, status=422):
        self.code, self.detail, self.status = code, detail, status
        super().__init__(detail)


def _fail(code, detail, status=422):
    raise EvaluationError(code, detail, status)


def now_ms():
    synthetic = _DEMO_CLOCK.get()
    return synthetic if synthetic is not None else int(time.time() * 1000)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def _text(value, name, maximum=160, *, empty=False):
    if not isinstance(value, str) or len(value) > maximum or (not empty and not value.strip()):
        _fail("invalid-evaluation-input", "Invalid " + name + ".")
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]", value):
        _fail("invalid-evaluation-input", "Invalid Unicode in " + name + ".")
    return value


def _identity(uid, scope):
    _text(uid, "account identity")
    _text(scope, "scope", empty=True)


def _binding(value):
    if not isinstance(value, dict):
        _fail("invalid-evaluation-binding", "An authoritative source binding is required.")
    keys = ("documentId", "revision", "sourceHash", "sourceRef")
    if any(k not in value for k in keys):
        _fail("invalid-evaluation-binding", "The complete source identity is required.")
    _text(value["documentId"], "document identity")
    if type(value["revision"]) is not int or not 1 <= value["revision"] <= 1_000_000_000:
        _fail("invalid-evaluation-binding", "Invalid source revision.")
    if not isinstance(value["sourceHash"], str) or not re.fullmatch(r"[0-9a-f]{64}", value["sourceHash"]):
        _fail("invalid-evaluation-binding", "Invalid source hash.")
    ref = value["sourceRef"]
    if (not isinstance(ref, dict) or not isinstance(ref.get("contentId"), str) or not ref["contentId"]
            or type(ref.get("version")) is not int or ref["version"] < 1
            or ref.get("language") not in {r["code"] for r in language_registry()}
            or len(canonical(ref)) > 2000):
        _fail("invalid-evaluation-binding", "An immutable source reference is required.")
    return deepcopy({k: value[k] for k in keys})


def _spans(text, spans):
    if not isinstance(spans, list) or not 1 <= len(spans) <= 8:
        _fail("invalid-evaluation-span", "Select one to eight source spans.")
    result, previous = [], -1
    for span in spans:
        if not isinstance(span, dict) or not {"start", "end"} <= set(span):
            _fail("invalid-evaluation-span", "A span needs start and end offsets.")
        selected = utf16_slice(text, span["start"], span["end"])
        if span["start"] < previous:
            _fail("invalid-evaluation-span", "Source spans must be ordered and nonoverlapping.")
        if "text" in span and span["text"] != selected:
            _fail("invalid-evaluation-span", "Span text differs from the original source.")
        result.append({"start": span["start"], "end": span["end"], "text": selected})
        previous = span["end"]
    return result


def _normalized(text):
    return " ".join(unicodedata.normalize("NFC", text).casefold().split())


def _bound(conn, table, uid, maximum):
    count = conn.execute("SELECT COUNT(*) FROM contextual_eval_" + table + " WHERE owner_user_id=?", (uid,)).fetchone()[0]
    if count >= maximum:
        _fail("evaluation-capacity", "Private evaluation storage is full.", 409)


def _row(conn, table, uid, scope, identifier):
    row = conn.execute("SELECT * FROM contextual_eval_" + table + " WHERE owner_user_id=? AND scope=? AND id=?",
                       (uid, scope, identifier)).fetchone()
    if row is None:
        _fail("evaluation-not-found", "This evaluation record is unavailable.", 404)
    return row


def _current(episode, binding):
    if json.loads(episode["payload"])["binding"] != _binding(binding):
        _fail("evaluation-source-changed", "The source changed; start from its current revision.", 409)


def _retry(conn, uid, scope, request_id, operation, inputs):
    _identity(uid, scope)
    _text(request_id, "request identity", 100)
    fingerprint = digest({"operation": operation, "scope": scope, "inputs": inputs})
    row = conn.execute("SELECT scope,fingerprint,result FROM contextual_eval_commands WHERE owner_user_id=? AND request_id=?",
                       (uid, request_id)).fetchone()
    if row:
        if row["scope"] != scope or row["fingerprint"] != fingerprint:
            _fail("evaluation-command-conflict", "This request identity already has different content.", 409)
        return json.loads(row["result"]), fingerprint
    _bound(conn, "commands", uid, MAX_COMMANDS)
    return None, fingerprint


def _remember(conn, uid, scope, request_id, fingerprint, result, at):
    conn.execute("INSERT INTO contextual_eval_commands VALUES(?,?,?,?,?,?)",
                 (uid, scope, request_id, fingerprint, canonical(result), at))
    return result


def _enrollment(conn, uid, scope, study_id, at):
    row = conn.execute("SELECT variant FROM contextual_eval_enrollments WHERE owner_user_id=? AND scope=? AND study_id=?",
                       (uid, scope, study_id)).fetchone()
    if row:
        return row["variant"]
    variant = secrets.choice(VARIANTS)
    conn.execute("INSERT INTO contextual_eval_enrollments VALUES(?,?,?,?,?,?)",
                 (uid, scope, study_id, variant, at, POLICY_VERSION))
    return variant


def _envelope(**values):
    return {"schemaVersion": 1, "policyVersion": POLICY_VERSION, **values,
            "learningEvidenceCreated": False, "masteryUpdated": False, "humanLearningValidated": False}


def _episode_output(row):
    data = json.loads(row["payload"])
    completed = row["completed_at"]
    return {"id": row["id"], "studyId": row["study_id"], "language": row["language"],
            "constructionId": row["construction_id"], "modality": row["modality"],
            "assignedVariant": data["assignedVariant"], "assessmentMode": data["assessmentMode"],
            "outputLanguage": data["outputLanguage"], "binding": data["binding"],
            "helpBasis": data.get("helpBasis", "unspecified"),
            "startedAt": row["started_at"], "trainingCompletedAt": completed,
            "nextDayEligibleAt": None if completed is None else completed + DAY_MS}


def begin_episode(conn, uid, scope, request_id, *, binding, language, construction_id,
                  modality, source_text, target_spans, output_language="en",
                  assessment_mode="unscored", study_id=STUDY_ID, help_basis="unspecified"):
    """Enroll once per learner/study; never let the client select the arm."""
    codes = {r["code"] for r in language_registry()}
    if language not in codes or output_language not in codes:
        _fail("unsupported-evaluation-language", "Source and output languages must be registered.")
    if modality not in MODALITIES or assessment_mode not in ("unscored", "reviewed", "synthetic-fixture"):
        _fail("invalid-evaluation-mode", "Invalid modality or assessment mode.")
    _text(construction_id, "construction identity", 160)
    _text(study_id, "study identity", 160)
    if help_basis not in ("unspecified", "unavailable", "authored-lexical", "construction", "saved-annotation", "provider-contextual"):
        _fail("invalid-evaluation-help-basis", "The kind of supplied meaning must be explicit.")
    _text(source_text, "source text", 20000)
    if utf16_length(source_text) > 20000:
        _fail("evaluation-source-too-large", "The source exceeds the evaluation bound.")
    binding = _binding(binding)
    if binding["sourceRef"]["language"] != language:
        _fail("invalid-evaluation-binding", "The source reference has another language.")
    if hashlib.sha256(source_text.encode()).hexdigest() != binding["sourceHash"]:
        _fail("evaluation-source-changed", "The source hash does not match its text.", 409)
    spans = _spans(source_text, target_spans)
    inputs = {"binding": binding, "language": language, "constructionId": construction_id,
              "modality": modality, "sourceText": source_text, "targetSpans": spans,
              "outputLanguage": output_language, "assessmentMode": assessment_mode, "studyId": study_id,
              "helpBasis": help_basis}
    old, fingerprint = _retry(conn, uid, scope, request_id, "begin", inputs)
    if old is not None:
        return old
    _bound(conn, "episodes", uid, MAX_EPISODES)
    at, identifier = now_ms(), str(uuid.uuid4())
    variant = _enrollment(conn, uid, scope, study_id, at)
    data = {**inputs, "assignedVariant": variant}
    conn.execute("INSERT INTO contextual_eval_episodes VALUES(?,?,?,?,?,?,?,?,?,?)",
                 (uid, scope, identifier, study_id, language, construction_id, modality, at, None, canonical(data)))
    result = _envelope(episode=_episode_output(_row(conn, "episodes", uid, scope, identifier)))
    return _remember(conn, uid, scope, request_id, fingerprint, result, at)


def get_episode(conn, uid, scope, episode_id):
    return _envelope(episode=_episode_output(_row(conn, "episodes", uid, scope, episode_id)))


def get_episode_material(conn, uid, scope, episode_id):
    """Internal source occurrence for assistance, never a public item bank."""
    data = json.loads(_row(conn, "episodes", uid, scope, episode_id)["payload"])
    return {key: deepcopy(data[key]) for key in ("binding", "targetSpans", "outputLanguage")}


def complete_learning(conn, uid, scope, request_id, *, episode_id, current_binding):
    episode = _row(conn, "episodes", uid, scope, episode_id)
    inputs = {"episodeId": episode_id, "binding": _binding(current_binding)}
    old, fingerprint = _retry(conn, uid, scope, request_id, "complete", inputs)
    if old is not None:
        return old
    _current(episode, current_binding)
    at = now_ms()
    if episode["completed_at"] is None:
        conn.execute("UPDATE contextual_eval_episodes SET completed_at=? WHERE owner_user_id=? AND id=?",
                     (at, uid, episode_id))
    result = _envelope(episode=_episode_output(_row(conn, "episodes", uid, scope, episode_id)))
    return _remember(conn, uid, scope, request_id, fingerprint, result, at)


def load_item_bank(path=None):
    value = json.loads(Path(path or BANK_PATH).read_text(encoding="utf-8"))
    if value.get("schemaVersion") != 1 or not isinstance(value.get("items"), list):
        _fail("invalid-evaluation-bank", "The server assessment bank has an unsupported schema.")
    return value["items"]


def validate_item(item):
    """Validate a trusted server catalogue entry; this is not an import API."""
    if not isinstance(item, dict):
        _fail("invalid-evaluation-item", "An assessment item must be an object.")
    item = deepcopy(item)
    for name in ("id", "constructionId", "language", "outputLanguage", "text", "prompt"):
        _text(item.get(name), "item " + name, 20000 if name == "text" else 4000)
    codes = {r["code"] for r in language_registry()}
    if item["language"] not in codes or item["outputLanguage"] not in codes:
        _fail("invalid-evaluation-item", "Item language is not registered.")
    if type(item.get("version")) is not int or item["version"] < 1:
        _fail("invalid-evaluation-item", "An immutable item version is required.")
    if item.get("modality") not in MODALITIES or item.get("responseType") not in ("choice", "text"):
        _fail("invalid-evaluation-item", "Unsupported item modality or response type.")
    if item.get("reviewStatus") not in ("draft-unreviewed", "reviewed", "synthetic-fixture"):
        _fail("invalid-evaluation-item", "An explicit item review status is required.")
    item["targetSpans"] = _spans(item["text"], item.get("targetSpans"))
    source_hash = hashlib.sha256(item["text"].encode()).hexdigest()
    if item.get("sourceHash", source_hash) != source_hash:
        _fail("invalid-evaluation-item", "Item source hash differs from its original text.")
    item["sourceHash"] = source_hash
    answers = item.get("answerKey")
    if not isinstance(answers, list) or not 1 <= len(answers) <= 20:
        _fail("invalid-evaluation-item", "A server answer key is required.")
    for answer in answers:
        _text(answer, "answer key", 4000)
    if item["responseType"] == "choice":
        options = item.get("options")
        if not isinstance(options, list) or not 2 <= len(options) <= 10:
            _fail("invalid-evaluation-item", "A choice item requires two to ten options.")
        clean = []
        for option in options:
            if not isinstance(option, dict) or set(option) != {"id", "text"}:
                _fail("invalid-evaluation-item", "Options contain only an identity and text.")
            clean.append({"id": _text(option["id"], "option identity", 80),
                          "text": _text(option["text"], "option text", 2000)})
        ids = [o["id"] for o in clean]
        if len(set(ids)) != len(ids) or any(a not in ids for a in answers):
            _fail("invalid-evaluation-item", "The key must refer to distinct available options.")
        item["options"] = clean
    elif item.get("options"):
        _fail("invalid-evaluation-item", "Text items must not contain choice options.")
    if item.get("reviewStatus") == "reviewed":
        review = item.get("review")
        if not isinstance(review, dict) or not review.get("reviewerId") or review.get("itemVersion") != item["version"]:
            _fail("invalid-evaluation-item", "Reviewed items need a version-bound reviewer record.")
    supports = item.get("supports", {})
    if not isinstance(supports, dict) or any(k not in ASSISTANCE_KINDS for k in supports):
        _fail("invalid-evaluation-item", "Unsupported item assistance.")
    for value in supports.values():
        _text(value, "item assistance", 8000)
    item["supports"] = supports
    return item


def _audio_eligible(item, mode):
    if item["modality"] != "listening":
        return True
    audio = item.get("audio") or {}
    status = audio.get("status")
    allowed = status == "reviewed-cue" and audio.get("alignmentVerified") is True
    allowed = allowed or (mode == "synthetic-fixture" and status == "synthetic-test-cue")
    binding = audio.get("binding") or {}
    structural = bool(allowed and binding.get("sourceHash") == item["sourceHash"]
                      and audio.get("mediaIdentity") and audio.get("transcriptIdentity")
                      and isinstance(audio.get("media"), dict))
    if not structural:
        return False
    if mode == "synthetic-fixture" and status == "synthetic-test-cue":
        return True  # Synthetic unit tests may exercise protocol without real audio.
    try:
        _listening_material(item, mode)
    except (EvaluationError, ValueError, TypeError, KeyError):
        return False
    return True


def _listening_material(item, mode):
    """Private material for the authenticated audio service, never a JSON view."""
    document, record = item.get("audioDocument"), item.get("alignmentRecord")
    descriptor = item.get("audio") or {}
    binding = descriptor.get("binding")
    if (not isinstance(document, dict) or document.get("text") != item["text"]
            or document.get("language") != item["language"] or not isinstance(record, dict)):
        _fail("evaluation-listening-material-unavailable", "This item has no complete server-held listening material and alignment record.", 409)
    binding = _binding(binding)
    if binding["sourceHash"] != item["sourceHash"]:
        _fail("evaluation-listening-material-unavailable", "Listening material belongs to another source.", 409)
    from contextual_audio import audio_alignment
    spans = item["targetSpans"]
    checked = audio_alignment(document, spans[0]["start"], spans[-1]["end"],
                              target_spans=spans, binding=binding, alignment_record=record)
    expected = {"reviewed-cue"} | ({"synthetic-test-cue"} if mode == "synthetic-fixture" else set())
    if checked.get("status") not in expected or any(checked.get(k) != descriptor.get(k)
            for k in ("mediaIdentity", "transcriptIdentity", "startSeconds", "endSeconds")):
        _fail("evaluation-listening-material-unavailable", "The listening material does not pass source-bound alignment verification.", 409)
    return {"document": deepcopy(document), "binding": binding,
            "alignmentRecord": deepcopy(record), "audio": checked,
            "targetSpans": deepcopy(spans), "start": spans[0]["start"], "end": spans[-1]["end"],
            "synthetic": mode == "synthetic-fixture"}


def _public_attempt(row):
    data = json.loads(row["payload"])
    item = data["item"]
    public = {"id": row["id"], "episodeId": row["episode_id"], "status": row["status"],
              "phase": row["phase"], "issuedAt": row["issued_at"], "dueAt": row["due_at"],
              "language": item["language"], "outputLanguage": item["outputLanguage"],
              "constructionId": item["constructionId"], "modality": item["modality"],
              "assignedVariant": data["assignedVariant"], "prompt": item["prompt"],
              "responseType": item["responseType"], "options": item.get("options", []),
              "reviewStatus": item["reviewStatus"], "assessmentMode": data["assessmentMode"],
              "scoreAllowed": data["scoreAllowed"], "freshness": data["freshness"],
              "captionsHidden": item["modality"] == "listening" and not data.get("captionsOpened", False),
              "captionsOpened": data.get("captionsOpened", False), "result": data.get("result")}
    if item["modality"] == "reading":
        public.update(sourceText=item["text"], targetSpans=item["targetSpans"])
    else:
        # Deliberate allowlist: audio may carry server-private review/transcript data.
        audio = item["audio"]
        public["audio"] = {k: deepcopy(audio[k]) for k in
                           ("status", "media", "mediaIdentity", "transcriptIdentity",
                            "startSeconds", "endSeconds", "granularity", "alignmentVerified", "mediaContentHash")
                           if k in audio}
        public["audio"]["cueCount"] = len(audio.get("cueIds", [])) or int(bool(audio.get("cueId")))
        if data.get("captionsOpened"):
            public["captions"] = {"text": item["text"], "targetSpans": item["targetSpans"]}
    return public


def issue_assessment(conn, uid, scope, request_id, *, episode_id, phase, current_binding, item_bank=None):
    episode = _row(conn, "episodes", uid, scope, episode_id)
    if phase not in PHASES:
        _fail("invalid-evaluation-phase", "Choose immediate or next-day assessment.")
    inputs = {"episodeId": episode_id, "phase": phase, "binding": _binding(current_binding)}
    old, fingerprint = _retry(conn, uid, scope, request_id, "issue", inputs)
    if old is not None:
        return old
    _current(episode, current_binding)
    if conn.execute("SELECT 1 FROM contextual_eval_attempts WHERE owner_user_id=? AND episode_id=? AND phase=?",
                    (uid, episode_id, phase)).fetchone():
        _fail("evaluation-phase-already-issued", "This phase already has an immutable item; reuse its original request.", 409)
    at = now_ms()
    completed = episode["completed_at"]
    if phase == "next-day" and (completed is None or at < completed + DAY_MS):
        _fail("evaluation-not-due", "The next-day check is not yet eligible.", 409)
    data = json.loads(episode["payload"])
    mode = data["assessmentMode"]
    bank = load_item_bank() if item_bank is None else item_bank
    if not isinstance(bank, list) or len(bank) > 5000:
        _fail("invalid-evaluation-bank", "The server bank exceeds its bound.")
    used = conn.execute("SELECT item_key,content_fingerprint FROM contextual_eval_attempts WHERE owner_user_id=? AND scope=?",
                        (uid, scope)).fetchall()
    used_keys, used_texts = {r["item_key"] for r in used}, {r["content_fingerprint"] for r in used}
    source = _normalized(data["sourceText"])
    candidates = []
    for raw in bank:
        if not isinstance(raw, dict) or (raw.get("language"), raw.get("constructionId"), raw.get("modality"), raw.get("outputLanguage")) != (
                episode["language"], episode["construction_id"], episode["modality"], data["outputLanguage"]):
            continue
        item = validate_item(raw)
        key = item["id"] + "@" + str(item["version"])
        normalized = _normalized(item["text"])
        content_key = digest([item["language"], normalized])
        if key in used_keys or content_key in used_texts or normalized in source or source in normalized:
            continue
        if mode == "reviewed" and item["reviewStatus"] != "reviewed":
            continue
        if mode == "synthetic-fixture" and item["reviewStatus"] != "synthetic-fixture":
            continue
        if not _audio_eligible(item, mode):
            continue
        candidates.append((item, key, content_key))
    if not candidates:
        _fail("evaluation-item-unavailable", "No fresh, language-matched item with the required review and modality is available.", 409)
    _bound(conn, "attempts", uid, MAX_ATTEMPTS)
    item, key, content_key = secrets.choice(candidates)
    if completed is None:
        completed = at
        conn.execute("UPDATE contextual_eval_episodes SET completed_at=? WHERE owner_user_id=? AND id=?", (at, uid, episode_id))
    allowed = mode == "reviewed" and item["reviewStatus"] == "reviewed" or mode == "synthetic-fixture" and item["reviewStatus"] == "synthetic-fixture"
    identifier = str(uuid.uuid4())
    answer_key = item.pop("answerKey")
    if item["responseType"] == "choice":
        # Neither catalogue IDs nor a fixed correct-option position reveal keys.
        option_ids = {o["id"]: uuid.uuid4().hex for o in item["options"]}
        item["options"] = [{"id": option_ids[o["id"]], "text": o["text"]} for o in item["options"]]
        secrets.SystemRandom().shuffle(item["options"])
        answer_key = [option_ids[key] for key in answer_key]
    value = {"item": item, "assignedVariant": data["assignedVariant"], "assessmentMode": mode,
             "helpBasis": data.get("helpBasis", "unspecified"),
             "scoreAllowed": allowed, "trainingCompletedAt": completed, "binding": data["binding"],
             "freshness": {"serverSelected": True, "previouslyIssuedInScope": False,
                           "differentSourceText": True, "outsideAppExposureUnknown": True}, "result": None}
    due = completed + DAY_MS if phase == "next-day" else completed
    conn.execute("INSERT INTO contextual_eval_attempts VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                 (uid, scope, identifier, episode_id, phase, key, content_key, at, due, "open", canonical(value), canonical(answer_key)))
    result = _envelope(attempt=_public_attempt(_row(conn, "attempts", uid, scope, identifier)))
    return _remember(conn, uid, scope, request_id, fingerprint, result, at)


def get_attempt(conn, uid, scope, attempt_id):
    return _envelope(attempt=_public_attempt(_row(conn, "attempts", uid, scope, attempt_id)))


def get_attempt_material(conn, uid, scope, attempt_id):
    """Internal-only bridge to replay sessions. Do not expose this as a route."""
    row = _row(conn, "attempts", uid, scope, attempt_id)
    data = json.loads(row["payload"])
    if row["status"] != "open" or data["item"]["modality"] != "listening":
        _fail("evaluation-listening-material-unavailable", "An open listening assessment is required.", 409)
    return {**_listening_material(data["item"], data["assessmentMode"]),
            "attemptId": attempt_id, "episodeBinding": deepcopy(data["binding"])}


def _protocol_deviation(variant, kind):
    if kind == "cue-highlight" and variant == "gloss-only":
        return "cue-beyond-assigned-gloss"
    if kind == "explanation" and variant != "gloss-highlight-rule":
        return "rule-beyond-assigned-condition"
    if kind in ("hint", "answer-reveal", "caption-opened", "audio-replay", "playback-unconfirmed", "source-support"):
        return "additional-" + kind
    return None


def record_assistance(conn, uid, scope, request_id, *, episode_id, kind, current_binding,
                      attempt_id=None, verified_audio_delivery=None, delivered_support=None):
    """Persist before returning support; no retrospective assistance rewriting.

    Audio acknowledgments require a server-produced consumed delivery receipt.
    Availability/requests alone are not proof of playback or human attention.
    """
    episode = _row(conn, "episodes", uid, scope, episode_id)
    if kind not in ASSISTANCE_KINDS:
        _fail("invalid-evaluation-assistance", "Unsupported assistance kind.")
    inputs = {"episodeId": episode_id, "attemptId": attempt_id, "kind": kind,
              "binding": _binding(current_binding), "audioDelivery": verified_audio_delivery,
              "deliveredSupport": delivered_support}
    old, fingerprint = _retry(conn, uid, scope, request_id, "assistance", inputs)
    if old is not None:
        return old
    _current(episode, current_binding)
    at = now_ms()
    if kind in ("playback-started", "audio-replay"):
        if not isinstance(verified_audio_delivery, dict) or verified_audio_delivery.get("consumed") is not True or not verified_audio_delivery.get("deliveryId"):
            _fail("evaluation-playback-unverified", "Playback needs a consumed server-issued delivery receipt.", 409)
        if verified_audio_delivery.get("attemptId") != attempt_id:
            _fail("evaluation-playback-unverified", "Playback receipt belongs to another attempt.", 409)
        duplicate = conn.execute("SELECT payload FROM contextual_eval_receipts WHERE owner_user_id=? AND scope=? AND kind IN ('playback-started','audio-replay')",
                                 (uid, scope)).fetchall()
        if any(json.loads(r["payload"]).get("audioDeliveryId") == verified_audio_delivery["deliveryId"] for r in duplicate):
            _fail("evaluation-playback-reused", "This playback receipt was already recorded.", 409)
    support = None
    if delivered_support is not None and (
            not isinstance(delivered_support, dict) or delivered_support.get("kind") != kind
            or not isinstance(delivered_support.get("receiptId"), str)
            or not delivered_support["receiptId"] or len(canonical(delivered_support)) > 4000):
        _fail("invalid-evaluation-assistance", "A server delivery reference is required.")
    if attempt_id is None:
        if episode["completed_at"] is not None:
            _fail("evaluation-training-frozen", "Training has finished; later help needs its own attempt.", 409)
    else:
        row = _row(conn, "attempts", uid, scope, attempt_id)
        if row["episode_id"] != episode_id or row["status"] != "open":
            _fail("evaluation-attempt-closed", "Assistance cannot change this attempt's frozen result.", 409)
        attempt_data = json.loads(row["payload"])
        item = attempt_data["item"]
        if kind == "caption-opened":
            if item["modality"] != "listening":
                _fail("invalid-evaluation-assistance", "Only listening tasks have hidden captions.")
            support = {"kind": kind, "text": item["text"], "targetSpans": item["targetSpans"]}
            attempt_data["captionsOpened"] = True
            conn.execute("UPDATE contextual_eval_attempts SET payload=? WHERE owner_user_id=? AND id=?",
                         (canonical(attempt_data), uid, attempt_id))
        elif kind == "answer-reveal":
            support = {"kind": kind, "answerKey": json.loads(row["answer_key"]), "reviewStatus": item["reviewStatus"]}
        elif kind not in ("playback-started", "audio-replay"):
            text = item.get("supports", {}).get(kind)
            if delivered_support is not None:
                # Only a root-validated server projection may use this bridge.
                if (not isinstance(delivered_support, dict) or delivered_support.get("kind") != kind
                        or not isinstance(delivered_support.get("receiptId"), str)
                        or not delivered_support["receiptId"] or len(canonical(delivered_support)) > 4000):
                    _fail("invalid-evaluation-assistance", "A server delivery reference is required.")
                support = {"kind": kind, "deliveryReference": deepcopy(delivered_support)}
            elif text is None:
                _fail("evaluation-support-unavailable", "This item has no server-authored support of that kind.", 409)
            else:
                support = {"kind": kind, "text": text, "reviewStatus": item["reviewStatus"]}
    _bound(conn, "receipts", uid, MAX_RECEIPTS)
    identifier = str(uuid.uuid4())
    variant = json.loads(episode["payload"])["assignedVariant"]
    payload = {"id": identifier, "episodeId": episode_id, "attemptId": attempt_id,
               "kind": kind, "recordedAt": at,
               "assignedVariant": variant, "protocolStage": "assessment" if attempt_id else "training",
               "protocolDeviation": _protocol_deviation(variant, kind),
               "basis": "consumed-playback-acknowledgment" if kind in ("playback-started", "audio-replay") else
                        "client-reported-display" if delivered_support and delivered_support.get("basis") == "client-reported-display" else
                        "server-delivered-support" if attempt_id or delivered_support else "client-reported-display",
               "attentionObserved": False,
               "itemPlayback": attempt_id is not None and kind in ("playback-started", "audio-replay"),
               "audioDeliveryId": verified_audio_delivery["deliveryId"] if verified_audio_delivery else None,
               "deliveryReference": deepcopy(delivered_support)}
    conn.execute("INSERT INTO contextual_eval_receipts VALUES(?,?,?,?,?,?,?,?)",
                 (uid, scope, identifier, episode_id, attempt_id, kind, at, canonical(payload)))
    result = _envelope(receipt=payload, support=support)
    return _remember(conn, uid, scope, request_id, fingerprint, result, at)


def record_source_assistance(conn, uid, scope, request_id, *, binding, language,
                             construction_ids, kind, delivered_support):
    """Attach known help to active matching attempts even without client linkage.

    The caller supplies its validated delivered projection or immutable exposure
    receipt, never a client assertion that an answer was unaided. Completed
    response snapshots are untouched; ordinary source logs retain later events.
    """
    binding = _binding(binding)
    if kind not in ASSISTANCE_KINDS or not isinstance(delivered_support, dict):
        _fail("invalid-evaluation-assistance", "A server-delivered assistance reference is required.")
    if (delivered_support.get("kind") != kind or not isinstance(delivered_support.get("receiptId"), str)
            or not delivered_support["receiptId"] or len(canonical(delivered_support)) > 4000):
        _fail("invalid-evaluation-assistance", "The server delivery reference does not match the assistance.")
    if construction_ids is not None:
        if not isinstance(construction_ids, list) or len(construction_ids) > 32:
            _fail("invalid-evaluation-assistance", "Invalid construction references.")
        for value in construction_ids:
            _text(value, "construction identity")
    inputs = {"binding": binding, "language": language, "constructionIds": construction_ids,
              "kind": kind, "deliveredSupport": delivered_support}
    old, fingerprint = _retry(conn, uid, scope, request_id, "source-assistance", inputs)
    if old is not None:
        return old
    at, identifiers, frozen = now_ms(), [], 0
    episodes = conn.execute("SELECT * FROM contextual_eval_episodes WHERE owner_user_id=? AND scope=? AND language=?",
                            (uid, scope, language)).fetchall()
    for episode in episodes:
        if json.loads(episode["payload"])["binding"] != binding:
            continue
        if construction_ids is not None and episode["construction_id"] not in construction_ids:
            continue
        attempts = conn.execute("SELECT id,status FROM contextual_eval_attempts WHERE owner_user_id=? AND scope=? AND episode_id=?",
                                (uid, scope, episode["id"])).fetchall()
        for attempt in attempts:
            if attempt["status"] != "open":
                frozen += 1
                continue
            already_linked = conn.execute("SELECT payload FROM contextual_eval_receipts WHERE owner_user_id=? AND scope=? AND attempt_id=? AND kind=?",
                                          (uid, scope, attempt["id"], kind)).fetchall()
            if any(json.loads(receipt["payload"]).get("relatedSource") and
                   json.loads(receipt["payload"]).get("deliveryReference") == delivered_support
                   for receipt in already_linked):
                continue
            _bound(conn, "receipts", uid, MAX_RECEIPTS)
            identifier = str(uuid.uuid4())
            payload = {"id": identifier, "episodeId": episode["id"], "attemptId": attempt["id"],
                       "kind": kind, "recordedAt": at, "basis": "server-delivered-related-source-help",
                       "assignedVariant": json.loads(episode["payload"])["assignedVariant"], "protocolStage": "assessment",
                       "protocolDeviation": _protocol_deviation(json.loads(episode["payload"])["assignedVariant"], kind),
                       "relatedSource": True, "itemPlayback": False, "attentionObserved": False,
                       "audioDeliveryId": None, "deliveryReference": deepcopy(delivered_support)}
            conn.execute("INSERT INTO contextual_eval_receipts VALUES(?,?,?,?,?,?,?,?)",
                         (uid, scope, identifier, episode["id"], attempt["id"], kind, at, canonical(payload)))
            identifiers.append(identifier)
    result = _envelope(linkedReceiptIds=identifiers, linkedAttempts=len(identifiers), frozenAttemptsNotChanged=frozen)
    return _remember(conn, uid, scope, request_id, fingerprint, result, at)


def _assistance_snapshot(conn, uid, scope, row):
    receipts = [json.loads(r["payload"]) for r in conn.execute(
        "SELECT payload FROM contextual_eval_receipts WHERE owner_user_id=? AND scope=? AND attempt_id=? ORDER BY recorded_at,id",
        (uid, scope, row["id"]))]
    item = json.loads(row["payload"])["item"]
    plays = sum(r.get("itemPlayback", False) and r["kind"] in ("playback-started", "audio-replay") for r in receipts)
    kinds = {r["kind"] for r in receipts}
    extra = kinds - {"playback-started"}
    related = any(r.get("relatedSource") for r in receipts)
    assisted = bool(extra or related or plays > 1 or (item["modality"] == "reading" and plays))
    return {"receiptIds": [r["id"] for r in receipts], "kinds": sorted(kinds),
            "captionsUsed": "caption-opened" in kinds, "replayUsed": "audio-replay" in kinds or plays > 1,
            "playbackUnconfirmed": "playback-unconfirmed" in kinds,
            "playbackCount": plays, "assistanceCondition": "assisted" if assisted else "no-recorded-assistance",
            "relatedSourceHelp": related,
            "protocolDeviations": [{"receiptId": r["id"], "kind": r["protocolDeviation"]} for r in receipts if r.get("protocolDeviation")],
            "basis": "server-recorded-in-app-deliveries", "outsideAppAssistanceUnknown": True,
            "independentCertification": False}


def submit_response(conn, uid, scope, request_id, *, attempt_id, current_binding, response=None, outcome="response"):
    row = _row(conn, "attempts", uid, scope, attempt_id)
    episode = _row(conn, "episodes", uid, scope, row["episode_id"])
    if outcome not in ("response", "skip") or (outcome == "skip" and response is not None):
        _fail("invalid-evaluation-response", "Submit one response or skip.")
    if outcome == "response":
        _text(response, "response", 4000)
    inputs = {"attemptId": attempt_id, "binding": _binding(current_binding), "response": response, "outcome": outcome}
    old, fingerprint = _retry(conn, uid, scope, request_id, "answer", inputs)
    if old is not None:
        return old
    _current(episode, current_binding)
    if row["status"] != "open":
        _fail("evaluation-attempt-closed", "This attempt already has an immutable response.", 409)
    data = json.loads(row["payload"])
    item = data["item"]
    assistance = _assistance_snapshot(conn, uid, scope, row)
    if outcome == "response" and item["modality"] == "listening" and not assistance["playbackCount"]:
        _fail("evaluation-playback-required", "Listening responses require a recorded initial playback.", 409)
    if outcome == "response" and item["responseType"] == "choice" and response not in {o["id"] for o in item["options"]}:
        _fail("invalid-evaluation-response", "Choose an option issued with this item.")
    at = now_ms()
    if at < row["issued_at"]:
        _fail("evaluation-clock-invalid", "The server clock predates the issued item.", 409)
    correct = None
    if outcome == "response" and data["scoreAllowed"]:
        answers = json.loads(row["answer_key"])
        if item["responseType"] == "choice":
            correct = response in answers
        else:
            normalize = lambda s: unicodedata.normalize("NFC", s).strip()
            correct = normalize(response) in {normalize(a) for a in answers}
    result = {"outcome": "skipped" if outcome == "skip" else "unscored" if correct is None else "correct" if correct else "incorrect",
              "correct": correct, "assistance": assistance,
              "responseLatencyMs": at - row["issued_at"],
              "retentionDelayMs": row["issued_at"] - data["trainingCompletedAt"],
              "phase": row["phase"], "modality": item["modality"],
              "assignedVariant": data["assignedVariant"], "synthetic": data["assessmentMode"] == "synthetic-fixture",
              "scorer": "server-held-exact-key-v1" if data["scoreAllowed"] else "none",
              "reviewStatus": item["reviewStatus"], "independentCertification": False,
              "learningEvidenceCreated": False, "masteryUpdated": False, "humanLearningValidated": False}
    identifier = str(uuid.uuid4())
    immutable = {"id": identifier, "attemptId": attempt_id, "response": response,
                 "receivedAt": at, "result": result, "sourceBinding": data["binding"],
                 "itemKey": row["item_key"], "itemSourceHash": item["sourceHash"]}
    conn.execute("INSERT INTO contextual_eval_responses VALUES(?,?,?,?,?,?)",
                 (uid, scope, identifier, attempt_id, at, canonical(immutable)))
    data["result"] = result
    conn.execute("UPDATE contextual_eval_attempts SET status=?,payload=? WHERE owner_user_id=? AND id=?",
                 ("skipped" if outcome == "skip" else "answered", canonical(data), uid, attempt_id))
    output = _envelope(attempt=_public_attempt(_row(conn, "attempts", uid, scope, attempt_id)), responseId=identifier, result=result)
    return _remember(conn, uid, scope, request_id, fingerprint, output, at)


def due_assessments(conn, uid, scope):
    at = now_ms()
    rows = conn.execute("""SELECT e.* FROM contextual_eval_episodes e
      WHERE e.owner_user_id=? AND e.scope=? AND e.completed_at IS NOT NULL AND e.completed_at<=?
      AND NOT EXISTS (SELECT 1 FROM contextual_eval_attempts a
       WHERE a.owner_user_id=e.owner_user_id AND a.episode_id=e.id AND a.phase='next-day')
      ORDER BY e.completed_at,e.id LIMIT 200""", (uid, scope, at - DAY_MS)).fetchall()
    return _envelope(asOf=at, episodes=[_episode_output(r) for r in rows],
                     eligibility="server-clock; item availability and current source rechecked on issuance")


def evaluation_report(conn, uid, scope):
    """Descriptive denominators only; never infer gains from treatment exposure."""
    rows = conn.execute("SELECT * FROM contextual_eval_attempts WHERE owner_user_id=? AND scope=? ORDER BY issued_at,id", (uid, scope)).fetchall()
    groups = {}
    delivered_bases = {}
    for receipt in conn.execute("SELECT episode_id,payload FROM contextual_eval_receipts WHERE owner_user_id=? AND scope=? AND attempt_id IS NULL", (uid, scope)):
        basis = (json.loads(receipt["payload"]).get("deliveryReference") or {}).get("helpBasis")
        if basis:
            delivered_bases.setdefault(receipt["episode_id"], set()).add(basis)
    for row in rows:
        value = json.loads(row["payload"])
        item, result = value["item"], value.get("result")
        assistance = result["assistance"] if result else _assistance_snapshot(conn, uid, scope, row)
        labels = {"language": item["language"], "constructionId": item["constructionId"], "modality": item["modality"],
                  "phase": row["phase"], "assignedVariant": value["assignedVariant"],
                  "assessmentMode": value["assessmentMode"], "helpBasis": value.get("helpBasis", "unspecified"),
                  "deliveredHelpBases": sorted(delivered_bases.get(row["episode_id"], set())),
                  "assistanceCondition": assistance["assistanceCondition"]}
        key = canonical(labels)
        group = groups.setdefault(key, {**labels, "issued": 0, "submitted": 0, "missing": 0, "skipped": 0,
                                        "unscored": 0, "scored": 0, "correct": 0, "latencies": []})
        group["issued"] += 1
        if result is None:
            group["missing"] += 1
        elif result["outcome"] == "skipped":
            group["skipped"] += 1
        else:
            group["submitted"] += 1
            group["latencies"].append(result["responseLatencyMs"])
            if result["correct"] is None:
                group["unscored"] += 1
            else:
                group["scored"] += 1
                group["correct"] += int(result["correct"])
    output = []
    for key in sorted(groups):
        group = groups[key]
        latencies = group.pop("latencies")
        group["proportionCorrect"] = group["correct"] / group["scored"] if group["scored"] else None
        group["meanResponseLatencyMs"] = sum(latencies) / len(latencies) if latencies else None
        output.append(group)
    deviation_groups = {}
    for row in conn.execute("SELECT payload FROM contextual_eval_receipts WHERE owner_user_id=? AND scope=?", (uid, scope)):
        receipt = json.loads(row["payload"])
        if not receipt.get("protocolDeviation"):
            continue
        labels = {"assignedVariant": receipt["assignedVariant"], "stage": receipt["protocolStage"],
                  "deviation": receipt["protocolDeviation"]}
        key = canonical(labels)
        value = deviation_groups.setdefault(key, {**labels, "receipts": 0})
        value["receipts"] += 1
    return _envelope(groups=output, totalIssued=len(rows), inference="descriptive-only; no causal or learning-gain estimate",
                     protocolDeviations=[deviation_groups[k] for k in sorted(deviation_groups)],
                     assignmentUnit="learner-within-scope-and-study", nextDayMinimumDelayMs=DAY_MS,
                     assistanceBasis="known in-app deliveries; external assistance and attention are unknown",
                     missingResponsePolicy="reported separately; excluded from scored denominators",
                     scorePolicy="reviewed server keys or explicit synthetic fixtures; drafts remain unscored")


def clear_evaluation(conn, uid, scope):
    for table in TABLES:
        conn.execute("DELETE FROM contextual_eval_" + table + " WHERE owner_user_id=? AND scope=?", (uid, scope))


def export_evaluation(conn, uid, scope):
    # Keys for still-open exercises are not user responses and are never exported.
    result = {}
    for table in TABLES:
        rows = conn.execute("SELECT * FROM contextual_eval_" + table + " WHERE owner_user_id=? AND scope=?", (uid, scope)).fetchall()
        if table == "attempts":
            result[table] = [_public_attempt(r) for r in rows]
        elif table == "commands":
            result[table] = [{"requestId": r["request_id"], "createdAt": r["created_at"]} for r in rows]
        else:
            result[table] = [dict(r) for r in rows]
    return _envelope(**result)


def synthetic_demo():
    """Run an isolated protocol exercise; never receives a production connection."""
    import sqlite3
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("CREATE TABLE users(id TEXT PRIMARY KEY)")
    conn.execute("INSERT INTO users VALUES('synthetic-protocol-actor')")
    conn.executescript(SCHEMA)
    fixtures = json.loads((Path(__file__).parent / "public/contextual-grammar-fixtures.json").read_text())["entries"]
    items = deepcopy(load_item_bank())
    for item in items:
        item["reviewStatus"] = "synthetic-fixture"
    clock = 1_800_000_000_000
    token = _DEMO_CLOCK.set(clock)
    uid, saved = "synthetic-protocol-actor", []
    try:
        for index, language in enumerate(language_registry()):
            code = language["code"]
            fixture = next(f for f in fixtures if f["language"] == code)
            text = fixture["frame"]
            start = utf16_length(text[:text.index(fixture["target"])])
            spans = [{"start": start, "end": start + utf16_length(fixture["target"])}]
            binding = {"documentId": str(uuid.uuid4()), "revision": 1,
                       "sourceHash": hashlib.sha256(text.encode()).hexdigest(),
                       "sourceRef": {"contentId": "synthetic:" + code, "version": 1, "language": code}}
            episode = begin_episode(conn, uid, "", str(uuid.uuid4()), binding=binding, language=code,
                                    construction_id=fixture["constructionId"], modality="reading", source_text=text,
                                    target_spans=spans, assessment_mode="synthetic-fixture")["episode"]
            record_assistance(conn, uid, "", str(uuid.uuid4()), episode_id=episode["id"], kind="gloss", current_binding=binding)
            attempt = issue_assessment(conn, uid, "", str(uuid.uuid4()), episode_id=episode["id"], phase="immediate",
                                       current_binding=binding, item_bank=items)["attempt"]
            if index % 2:
                record_assistance(conn, uid, "", str(uuid.uuid4()), episode_id=episode["id"], attempt_id=attempt["id"],
                                  kind="hint", current_binding=binding)
            key = json.loads(conn.execute("SELECT answer_key FROM contextual_eval_attempts WHERE owner_user_id=? AND id=?", (uid, attempt["id"])).fetchone()[0])[0]
            response = key if index % 3 else next(o["id"] for o in attempt["options"] if o["id"] != key)
            submit_response(conn, uid, "", str(uuid.uuid4()), attempt_id=attempt["id"], current_binding=binding, response=response)
            saved.append((episode, binding))
        _DEMO_CLOCK.set(clock + DAY_MS)
        for episode, binding in saved:
            attempt = issue_assessment(conn, uid, "", str(uuid.uuid4()), episode_id=episode["id"], phase="next-day",
                                       current_binding=binding, item_bank=items)["attempt"]
            key = json.loads(conn.execute("SELECT answer_key FROM contextual_eval_attempts WHERE owner_user_id=? AND id=?", (uid, attempt["id"])).fetchone()[0])[0]
            submit_response(conn, uid, "", str(uuid.uuid4()), attempt_id=attempt["id"], current_binding=binding, response=key)
        conn.commit()
        return {**evaluation_report(conn, uid, ""), "demonstration": "synthetic protocol exercise only",
                "clockAdvancedForTest": True, "persistentUserDataUsed": False, "externalProviderCalls": False,
                "responsePolicy": "programmed answer-key access and deliberate errors; no simulated learning claim",
                "testedLanguages": sorted({e[0]["language"] for e in saved})}
    finally:
        _DEMO_CLOCK.reset(token)
        conn.close()


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Run an isolated contextual-evaluation protocol demonstration.")
    parser.add_argument("--synthetic-demo", action="store_true", help="Exercise immediate and clock-advanced fresh-item checks; no learner claims.")
    args = parser.parse_args()
    if not args.synthetic_demo:
        parser.error("Choose --synthetic-demo; this command never opens a production database.")
    print(json.dumps(synthetic_demo(), ensure_ascii=False, indent=2))
