"""Compile authored, explicitly marked occurrences without segmenting or normalizing the source."""

import hashlib
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TAGS = re.compile(r"[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*", re.ASCII)
MARK = re.compile(r"\[\[(a|b)\|([^\[\]]+)\]\]")


def language_tag(value):
    return isinstance(value, str) and len(value) <= 100 and TAGS.fullmatch(value) is not None


def digest(value):
    encoded = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()


def valid_text(value):
    return all(unicodedata.category(ch) not in {"Cc", "Cs"} for ch in value)


def label(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 200 or not valid_text(value):
        raise ValueError("Expected a nonempty, printable pack label of at most 200 characters.")
    return value


def compile_pack(data):
    """Roles a and b identify the two authored senses, even when their spellings coincide."""
    language, output = data["sourceLanguage"], data["helpLanguage"]
    if not all(map(language_tag, (language, output))) or language.lower() == output.lower():
        raise ValueError("Provide distinct source and help language tags.")
    namespace = digest(["sentence-bridge-pack-v1", data])
    targets, sources, occurrences, choices = {}, {}, {}, {}
    for role in ("a", "b"):
        spec = data["terms"][role]
        answers = spec["choices"]
        if (
            not isinstance(answers, list)
            or len(answers) != 3
            or len({unicodedata.normalize("NFC", label(v)).casefold().strip() for v in answers}) != 3
        ):
            raise ValueError("Provide three distinct, authored choices per sense.")
        sense = label(spec["sense"])
        targets[role] = {
            "nodeId": "term:" + digest([namespace, role, sense]),
            "senseId": sense,
            "kind": "term",
            "form": label(spec["form"]),
            "meaning": answers[0],
            "language": language,
            "outputLanguage": output,
        }
        choices[role] = answers[1:]
    if targets["a"]["senseId"] == targets["b"]["senseId"]:
        raise ValueError("The two roles must identify different senses.")
    for source_id, required in [
        ("bridge", {"a", "b"}),
        ("seed-anchor", {"a"}),
        ("seed-target", {"b"}),
        ("fresh", {"b"}),
    ]:
        marked = data["sentences"][source_id]
        if not isinstance(marked, str) or not marked or len(marked) > 2048:
            raise ValueError("Expected a marked sentence of at most 2048 characters.")
        spans, parts, end, units = {}, [], 0, 0
        for match in MARK.finditer(marked):
            role, surface = match.groups()
            if not surface.strip():
                raise ValueError("Marked spans must contain source text.")
            if role in spans:
                raise ValueError("Choose one exact occurrence for each sentence role.")
            prefix = marked[end : match.start()]
            parts.extend([prefix, surface])
            units += len(prefix.encode("utf-16-le")) // 2
            length = len(surface.encode("utf-16-le")) // 2
            spans[role] = {"start": units, "end": units + length, "text": surface}
            end, units = match.end(), units + length
        text = "".join(parts) + marked[end:]
        if set(spans) != required or "[[" in text or "]]" in text or not valid_text(text):
            raise ValueError("Sentence roles or source text are invalid.")
        revision = digest([namespace, source_id, language, text])
        sources[source_id] = {
            "sourceId": source_id,
            "revisionId": revision,
            "text": text,
            "language": language,
            "sourceHash": hashlib.sha256(text.encode()).hexdigest(),
            "provenance": "Local authored fixture · " + label(data["id"]),
        }
        for role, span in spans.items():
            occurrences[source_id + "|" + role] = {
                "schemaVersion": 1,
                "sourceId": source_id,
                "revisionId": revision,
                "occurrenceId": digest([namespace, source_id, revision, role, span]),
                "language": language,
                "offsetUnit": "utf16",
                "ranges": [span],
                "target": targets[role],
            }
    from backend.contextual_evaluation import _normalized

    texts = [_normalized(s["text"]) for s in sources.values()]
    if len(set(texts)) != len(texts) or any(t in texts[0] or texts[0] in t for t in texts[1:]):
        raise ValueError("Each check needs fresh content distinct from the bridge and other checks.")
    return {
        "pack": namespace,
        "bridge": "bridge",
        "targets": targets,
        "sources": sources,
        "occurrences": occurrences,
        "indexedTerms": ["b", "a"],
        "anchor": "a",
        "target": "b",
        "seeds": {"a": "seed-anchor", "b": "seed-target"},
        "fresh": "fresh",
        "choices": choices,
        "translation": label(data["translation"]),
        "prompt": label(data["prompt"]) if "prompt" in data else None,
        "pilot": False,
    }


def chinese_pilot():
    fixture = json.loads((ROOT / "fixture.json").read_text(encoding="utf8"))
    fixture.update(
        anchor="老师",
        target="谢谢",
        seeds={"老师": "seed-teacher", "谢谢": "seed-thanks"},
        fresh="new-help",
        translation="Thank you, teacher.",
        pilot=True,
        choices={
            "谢谢": ["excuse me", "goodbye"],
            "老师": ["student", "friend"],
            "面·noodle": ["face", "strip"],
            "面·face": ["noodle", "strip"],
        },
    )
    return fixture


def examples():
    return json.loads((ROOT / "examples.json").read_text(encoding="utf8"))


def select_pack(tag="zh-CN", path=None):
    if path is not None:
        with Path(path).open("rb") as stream:
            raw = stream.read(65537)
        if len(raw) > 65536:
            raise ValueError("Pack exceeds 64 KiB.")
        return compile_pack(json.loads(raw))
    if tag.lower() == "zh-cn":
        return chinese_pilot()
    for pack in examples():
        if pack["sourceLanguage"].lower() == tag.lower():
            return compile_pack(pack)
    raise ValueError("No authored pack for this language. Supply a local JSON pack with --pack.")
