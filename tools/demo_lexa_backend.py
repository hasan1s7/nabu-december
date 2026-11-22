#!/usr/bin/env python3
"""Exercise the connected Lexa journey over real loopback HTTP.

All sources and accounts are disposable synthetic fixtures. The default disables
generation. --fixture-provider injects a deterministic HTTPX transport only into
this disposable demo app; it performs no provider network calls and supplies no
linguistic truth or human-learning evidence. Existing output files are refused.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import time
import uuid

import httpx

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from lexa_contracts import language_registry, utf16_length
from tools.release_verify import source_manifest


SAMPLES = {
    "en": "I read and I write.", "ar": "كاتب", "zh-CN": "我读书，也写字。",
    "fr": "Je comprends et j'aime", "ru": "Я читаю и пишу.", "es": "Leo y escribo.",
    "de": "Ich lese und schreibe.", "it": "Leggo e scrivo.",
    "ja": "私は本を読み、字を書きます。", "ko": "나는 책을 읽고 글을 쓴다.",
    "pt": "Eu leio e escrevo.", "tr": "Okurum ve yazarım.",
}


def key():
    return str(uuid.uuid4())


class FixtureProvider:
    """Server-only deterministic fixture; never install into the production app."""

    def __init__(self):
        import lexa_provider
        self.module = lexa_provider
        self.config = lexa_provider.ProviderConfig(
            provider="anthropic", api_key="synthetic-no-real-credential",
            model="claude-synthetic-lexa-fixture",
            allowed_models=("claude-synthetic-lexa-fixture",),
        )

    def provider_capabilities(self):
        return {
            **self.module.provider_capabilities(self.config),
            "provider": "synthetic-fixture-transport", "synthetic": True,
            "liveProviderVerified": False,
        }

    def generate(self, **arguments):
        def reply(request):
            body = json.loads(request.content)
            data = json.loads(body["messages"][0]["content"])
            items = []
            for item in reversed(data["items"]):
                marker = "Synthetic support fixture; not a verified translation."
                if data["task"] == "term-cards":
                    content = {"card": {
                        "v": 10, "r": "", "m": marker, "l": item["text"], "pos": "",
                        "d": [], "root": "", "rm": "", "f": "", "c": marker,
                        "n": "Application test only.", "h": "", "p": [],
                    }}
                elif data["task"] == "context-analysis":
                    content = {"analysis": {"v": 10, "m": marker, "s": marker, "i": ""}}
                elif data["task"] == "line-translations":
                    content = {"translation": marker}
                else:
                    content = {"answer": marker}
                items.append({"id": item["id"], **content})
            return httpx.Response(200, headers={"request-id": "synthetic-demo-request"}, json={
                "type": "message", "role": "assistant", "model": self.config.model,
                "stop_reason": "end_turn",
                "content": [{"type": "text", "text": json.dumps({"items": items}, ensure_ascii=False)}],
                "usage": {"input_tokens": 0, "output_tokens": 0},
            })

        result = self.module.generate(
            **arguments, config=self.config, transport=httpx.MockTransport(reply)
        )
        result["provenance"].update({
            "provider": "synthetic-fixture-transport", "transport": "httpx.MockTransport",
            "synthetic": True, "liveProviderVerified": False,
        })
        return result


def _first_surface_span(text):
    # A deterministic Unicode surface selection, not a morphological analysis.
    match = re.search(r"[^\W\d_]+", text, re.UNICODE)
    assert match is not None
    return {"start": utf16_length(text[:match.start()]),
            "end": utf16_length(text[:match.end()])}


def run(client, *, fixture_provider=False):
    operations = []

    def call(method, path, body=None, *, expected=(200, 201)):
        response = client.request(method, path, json=body) if body is not None else client.request(method, path)
        operations.append({"method": method, "path": path, "status": response.status_code})
        if response.status_code not in expected:
            raise RuntimeError(f"Demo operation failed: {method} {path}, HTTP {response.status_code}.")
        return response.json()

    identity = call("POST", "/api/register", {
        "handle": "synthetic_lexa_demo", "password": "Synthetic Lexa fixture account 71!",
    })
    client.headers.update({"X-CSRF-Token": identity["csrf"], "X-Nabu-Account": identity["user"]["id"]})
    capability = call("GET", "/api/lexa/capabilities")
    registry = capability["languages"]
    assert {row["code"] for row in registry} == set(SAMPLES)
    assert capability["provider"]["available"] is fixture_provider
    assert capability["productMode"] is None and capability["humanValidation"] is False
    result_languages = []
    source_before_correction = None
    analysis_before_correction = None

    for row in registry:
        language = row["code"]
        current = call("GET", "/api/lexa/state")
        state = deepcopy(current["state"])
        entry = {
            "id": key(), "title": "Synthetic " + row["name"] + " source",
            "language": row["name"],
            "lang": "ar" if language == "ar" else "zh" if language == "zh-CN" else "latin",
            "text": SAMPLES[language], "gloss": {}, "status": {},
            "lines": {}, "notes": {}, "tags": ["synthetic-fixture"], "audio": "",
        }
        state["texts"].append(entry)
        saved = call("POST", "/api/lexa/state", {
            "requestId": key(), "expectedRevision": current["revision"], "state": state,
        })
        entry = next(item for item in saved["state"]["texts"] if item["id"] == entry["id"])
        metadata = entry["_nabu"]
        analysis = call("POST", "/api/research/sources/analyze", {
            "requestId": key(), "sourceRef": metadata["sourceRef"], "assessmentMode": "unscored",
        })["analysis"]
        span = _first_surface_span(entry["text"])
        resolved = call("POST", "/api/research/occurrences/resolve", {
            "analysisId": analysis["id"], "span": span,
        })
        assert resolved["automaticEvidenceTransfer"] is False
        assert resolved["occurrence"]["span"] == span

        prior = call("POST", "/api/research/posterior/snapshot", {
            "requestId": key(), "analysisId": analysis["id"],
        })["receipt"]

        generation_request = {
            "requestId": key(), "documentId": metadata["documentId"],
            "expectedRevision": metadata["revision"], "task": "term-cards",
            "outputLanguage": "en", "items": [{"id": "selected-surface", **span}],
        }
        if fixture_provider:
            job = call("POST", "/api/lexa/jobs", generation_request)["job"]
            assert job["status"] == "queued"
            dispatched = call("POST", "/api/lexa/jobs/" + job["id"] + "/run", {
                "requestId": key(), "expectedRevision": job["revision"],
            })["job"]
            assert dispatched["status"] == "completed"
            assert dispatched["reviewStatus"] == "unreviewed" and not dispatched["displayObserved"]
            assert dispatched["result"]["items"][0]["id"] == "selected-surface"
            replay = call("GET", "/api/lexa/jobs/" + job["id"])["job"]
            assert replay["historicalResultVerified"] is True
            assert replay["result"] == dispatched["result"]
            entry["gloss"]["fixture-selected-surface"] = dispatched["result"]["items"][0]["card"]
            support_status = "synthetic-fixture-completed"
        else:
            unavailable = call("POST", "/api/lexa/jobs", generation_request, expected=(503,))
            assert unavailable["detail"]["code"] == "provider-unavailable"
            support_status = "provider-unavailable-truthfully-reported"

        entry["status"] = {"fixture-selected-surface": 2}
        state = deepcopy(saved["state"])
        state["texts"][-1] = entry
        saved = call("POST", "/api/lexa/state", {
            "requestId": key(), "expectedRevision": saved["revision"], "state": state,
        })
        entry = saved["state"]["texts"][-1]
        metadata = entry["_nabu"]
        after_mark = call("POST", "/api/research/posterior/snapshot", {
            "requestId": key(), "analysisId": analysis["id"],
        })["receipt"]
        before_means = [(m["nodeId"], m["modality"], m["mean"]) for m in prior["result"]["marginals"]]
        after_means = [(m["nodeId"], m["modality"], m["mean"]) for m in after_mark["result"]["marginals"]]
        assert before_means == after_means
        assert after_mark["result"]["trace"]["admittedObservationIds"] == []
        exposure = None
        if fixture_provider:
            exposure = call("POST", "/api/lexa/exposures", {
                "requestId": key(), "documentId": metadata["documentId"],
                "expectedRevision": metadata["revision"], "kind": "support-viewed", **span,
            })
            assert exposure["learningEvidenceCreated"] is False

        proposal = call("POST", "/api/research/exercises/propose", {
            "analysisId": analysis["id"], "timeBudgetSeconds": 60,
        })["proposal"]
        assert proposal["selected"]
        assert all(not candidate["scoreAllowed"] and candidate["item"]["language"] == language
                   for candidate in proposal["selected"])
        keep = call("POST", "/api/circuit/keep", {
            "requestId": key(), "contentId": metadata["sourceRef"]["contentId"], "mode": "reference",
        })
        workspace = call("GET", "/api/circuit/workspace")
        position = {"selectionStart": span["start"], "selectionEnd": span["end"],
                    "seconds": None, "scrollFraction": 0.25}
        value = {**workspace["workspace"], "space": "read",
                 "sourceRef": metadata["sourceRef"], "position": position}
        call("PUT", "/api/circuit/workspace", {
            "requestId": key(), "expectedRevision": workspace["revision"], "workspace": value,
        })
        returned = call("GET", "/api/circuit/workspace")
        reloaded = call("GET", "/api/lexa/state")
        assert returned["workspace"]["sourceRef"] == metadata["sourceRef"]
        assert returned["workspace"]["position"] == position
        assert next(t for t in reloaded["state"]["texts"] if t["id"] == entry["id"]) == entry

        result_languages.append({
            "language": language, "sourceRef": metadata["sourceRef"],
            "sourceTextPreserved": analysis["graph"]["source"]["text"] == SAMPLES[language],
            "selection": resolved, "support": support_status, "exposure": exposure,
            "manualKnownChangedPosterior": False, "assessmentMode": analysis["assessmentMode"],
            "practiceProposalUnscored": True, "saved": keep, "returnedPosition": position,
        })
        if language == "fr":
            source_before_correction = deepcopy(entry)
            analysis_before_correction = deepcopy(analysis)

    assert source_before_correction and analysis_before_correction
    current = call("GET", "/api/lexa/state")
    changed = deepcopy(current["state"])
    entry = next(t for t in changed["texts"] if t["id"] == source_before_correction["id"])
    entry["text"] += ".\r\nUne nouvelle ligne. 😀"
    corrected = call("POST", "/api/lexa/state", {
        "requestId": key(), "expectedRevision": current["revision"], "state": changed,
    })
    entry = next(t for t in corrected["state"]["texts"] if t["id"] == source_before_correction["id"])
    assert entry["_nabu"]["sourceRef"] != source_before_correction["_nabu"]["sourceRef"]
    assert entry["gloss"] == entry["status"] == {}
    historical = call("GET", "/api/research/analyses/" + analysis_before_correction["id"])["analysis"]
    assert historical == analysis_before_correction
    history = call("GET", "/api/lexa/documents/" + entry["_nabu"]["documentId"] + "/history")
    assert any(item["reason"] == "source-corrected" for item in history["history"])
    exported = call("GET", "/api/lexa/export")
    assert len(exported["state"]["texts"]) == len(registry)

    # Switch cookies and account headers through the actual account flow.
    call("POST", "/api/logout", {})
    second = call("POST", "/api/register", {
        "handle": "synthetic_lexa_other", "password": "Synthetic separate account 72!",
    })
    client.headers.update({"X-CSRF-Token": second["csrf"], "X-Nabu-Account": second["user"]["id"]})
    assert call("GET", "/api/lexa/state")["state"]["texts"] == []
    denied = client.get("/api/lexa/documents/" + entry["_nabu"]["documentId"] + "/history")
    assert denied.status_code == 404
    operations.append({"method": "GET", "path": "/api/lexa/documents/other-account/history", "status": 404})

    return {
        "schemaVersion": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
        "transport": "real-loopback-HTTP", "synthetic": True, "humanParticipants": 0,
        "providerMode": "httpx.MockTransport-fixture" if fixture_provider else "disabled",
        "providerNetworkCalls": 0, "liveProviderVerified": False,
        "nativeClientInstalled": False, "linguisticValidation": False,
        "humanLearningOutcome": None, "operations": operations,
        "languages": result_languages,
        "correction": {
            "oldSourceRef": source_before_correction["_nabu"]["sourceRef"],
            "newSourceRef": entry["_nabu"]["sourceRef"],
            "historicalAnalysisPreserved": True,
            "annotationAndMarkHistoryPreserved": True, "activeSourceBoundDataReset": True,
        },
        "checks": {
            "allRegistryLanguages": True, "exactSourceAndSelection": True,
            "manualKnownNotAssessment": True, "unscoredPracticeOnly": True,
            "savedSourceAndPositionRecovered": True, "sourceCorrectionHistoryPreserved": True,
            "accountIsolation": True, "generationIsExplicit": True,
            "truthfulProviderCapability": True,
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--fixture-provider", action="store_true")
    parser.add_argument("--serve-demo", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--port", type=int, default=0, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.serve_demo:
        if os.environ.get("NABU_LEXA_DEMO_WORKER") != "1" or not 1 <= args.port <= 65535:
            parser.error("The demo worker is started only by its disposable parent.")
        import uvicorn
        from server import create_app
        app = create_app(Path(os.environ["NABU_DB"]), os.environ["NABU_ORIGIN"], invite="", translation_key="")
        if args.fixture_provider:
            app.state.lexa_provider = FixtureProvider()
        uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")
        return
    if args.output and args.output.exists():
        parser.error("Choose a new output path; earlier evidence is not overwritten.")
    before = source_manifest()
    with tempfile.TemporaryDirectory(prefix="nabu-lexa-http-") as temporary:
        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"
        environment = {
            **os.environ, "NABU_DB": str(Path(temporary) / "synthetic.sqlite3"),
            "NABU_ORIGIN": origin, "NABU_HOST": "127.0.0.1", "PORT": str(port),
            "NABU_INVITE_CODE": "", "NABU_BACKUP_ENABLED": "false",
            "NABU_LEXA_PROVIDER": "disabled", "NABU_LEXA_DEMO_WORKER": "1",
        }
        command = [sys.executable, str(Path(__file__).resolve()), "--serve-demo", "--port", str(port)]
        if args.fixture_provider:
            command.append("--fixture-provider")
        with (Path(temporary) / "server.log").open("wb") as log:
            process = subprocess.Popen(command, cwd=ROOT, env=environment, stdout=log, stderr=subprocess.STDOUT)
            try:
                with httpx.Client(base_url=origin, headers={"Origin": origin},
                                  timeout=45, trust_env=False) as client:
                    deadline = time.monotonic() + 20
                    while True:
                        try:
                            if client.get("/api/health").status_code == 200:
                                break
                        except httpx.HTTPError:
                            pass
                        if time.monotonic() > deadline or process.poll() is not None:
                            raise RuntimeError("The disposable Lexa server did not become ready.")
                        time.sleep(0.1)
                    result = run(client, fixture_provider=args.fixture_provider)
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
    after = source_manifest()
    result.update({
        "sourceHeadAtRun": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "sourceManifestSha256": before["sha256"],
        "sourceUnchangedDuringRun": before == after,
    })
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "transport": result["transport"], "providerMode": result["providerMode"],
        "operations": len(result["operations"]), "languages": len(result["languages"]),
        "checks": result["checks"], "sourceUnchangedDuringRun": result["sourceUnchangedDuringRun"],
        "output": str(args.output) if args.output else None,
    }))


if __name__ == "__main__":
    main()

