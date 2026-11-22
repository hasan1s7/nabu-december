#!/usr/bin/env python3
"""Real Chromium acceptance of Lexa over loopback HTTP and disposable accounts.

Only synthetic sources are used. --fixture-provider enables the existing
deterministic HTTPX transport in the disposable server, never a paid call.
Evidence is not overwritten. Physical devices and real-provider acceptance are
outside this script. Screenshots contain synthetic data only.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import socket
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit

import httpx
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from lexa_contracts import language_registry
from tools.demo_lexa_backend import SAMPLES
from tools.release_verify import source_manifest


def flush(page):
    page.evaluate("() => NabuLexa.flush()")


def source(page):
    return page.evaluate("() => NabuLexa.source()")


def ready(page):
    page.wait_for_function("() => window.NabuLexa")
    page.evaluate("() => NabuLexa.ready")


def run(page, context, origin, output, fixture_provider):
    checks, languages, screenshots, errors = {}, [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(origin + "/lexa", wait_until="networkidle")
    ready(page)
    expect(page.locator('[data-nabu="account"]')).to_be_visible()
    page.locator('[data-nabu="account"]').click()
    page.locator('#nabu-auth [name="handle"]').fill("synthetic_browser_lexa")
    page.locator('#nabu-auth [name="password"]').fill("Synthetic browser fixture account 83!")
    page.locator('[data-nabu="register"]').click()
    page.wait_for_function("() => window.NabuLexa.client.session.user && document.querySelector('#nabu-bar').textContent.includes('Saved to this account')")
    assert page.evaluate("() => NabuLexa.snapshot().texts.length") == 0
    checks["signInDoesNotUploadGuestContent"] = True
    snapshot = {"v": 3, "texts": [], "view": "library", "sys": "en"}
    for language in language_registry():
        raw = SAMPLES[language["code"]]
        if language["code"] == "fr":
            raw = "Je lis.\r\nJe lis. 😀 e\u0301\n" + "La lecture continue. " * 42
        if language["code"] == "ar":
            raw = "كَاتِبٌ يَقْرَأُ.\r\nكَاتِبٌ 123 — English 😀"
        snapshot["texts"].append({
            "id": "browser-" + language["code"], "title": "Synthetic browser · " + language["name"],
            "language": language["name"], "lang": "ar" if language["code"] == "ar" else "latin",
            "text": raw, "sub": "Application acceptance fixture", "tags": ["synthetic"],
            "audio": "", "gloss": {}, "status": {}, "lines": {}, "notes": {},
            "added": 0, "opened": 0,
        })
    page.locator('[data-nabu="account"]').click()
    page.locator('#nabu-import-file').set_input_files({
        "name": "synthetic-lexa.json", "mimeType": "application/json",
        "buffer": json.dumps(snapshot, ensure_ascii=False).encode(),
    })
    expect(page.locator('#nabu-confirm-import')).to_be_visible()
    assert page.evaluate("() => NabuLexa.snapshot().texts.length") == 0
    page.locator('#nabu-confirm-import').click()
    page.wait_for_function("() => NabuLexa.snapshot().texts.length === 12")
    flush(page)
    checks["explicitImportPreviewAndReceipt"] = True
    imported = page.evaluate("() => NabuLexa.snapshot().texts")
    ids = {t["language"]: t["id"] for t in imported}
    for language in language_registry():
        began = time.monotonic()
        page.locator('[data-open="' + ids[language["name"]] + '"]').click()
        page.locator('.t').first.click()
        flush(page)
        entry = source(page)
        expected = next(t for t in snapshot["texts"] if t["language"] == language["name"])
        assert entry["text"] == expected["text"]
        assert entry["_nabu"]["sourceRef"]["language"] == language["code"]
        assert entry["added"] == 0
        selected = page.evaluate("() => NabuLexa.selection()")
        assert selected and selected["end"] > selected["start"]
        page.locator('[data-nabu="keep"]').click()
        expect(page.locator('#nabu-bar')).to_contain_text("Saved in Nabu as a reference", timeout=15000)
        languages.append({"code": language["code"], "sourceRef": entry["_nabu"]["sourceRef"],
                          "selection": selected, "rawTextPreserved": True, "saved": True,
                          "openSelectSaveMilliseconds": round((time.monotonic() - began) * 1000, 1)})
        page.locator('[data-act="library"]').click()
        flush(page)
    checks["allRegistryLanguagesRenderedSelectedAndSaved"] = True

    # The French source exceeds the saved-excerpt limit; the selected term still saves.
    french_id = ids["French"]
    page.locator('[data-open="' + french_id + '"]').click()
    page.locator('.t').nth(2).click()
    flush(page)
    initial = source(page)
    selected_before = page.evaluate("() => NabuLexa.selection()")
    page.locator('[data-act="status"][data-v="2"]').first.click()
    flush(page)
    assert 2 in source(page)["status"].values()
    checks["manualKnownOrganization"] = True

    if fixture_provider:
        page.locator('[data-nabu="term"]').click()
        page.wait_for_function("() => Object.values(NabuLexa.source().gloss).some(x => x._nabu && x._nabu.outputLanguage === 'en')")
        flush(page)
        expect(page.locator('#card')).to_contain_text("Synthetic support fixture")
        expect(page.locator('#card')).to_contain_text("Unreviewed")
        page.locator('#nabu-output').select_option("de")
        flush(page)
        expect(page.locator('[data-nabu="term"]')).to_be_visible()
        assert "Synthetic support fixture" not in page.locator('#card').inner_text()
        page.locator('[data-nabu="term"]').click()
        page.wait_for_function("() => Object.values(NabuLexa.source().gloss).some(x => x._nabu && x._nabu.outputLanguage === 'de')")
        flush(page)
        page.locator('#nabu-output').select_option("en")
        flush(page)
        expect(page.locator('#card')).to_contain_text("Synthetic support fixture")
        checks["requestedFixtureHelpAndExplanationLanguageIsolation"] = True
    else:
        expect(page.locator('[data-nabu="term"]')).to_be_disabled()
        expect(page.locator('#nabu-source')).to_contain_text("Provider unavailable")
        checks["providerUnavailableTruthfullyReported"] = True

    flush(page)
    page.reload(wait_until="networkidle")
    ready(page)
    assert source(page)["id"] == french_id
    assert page.evaluate("() => NabuLexa.selection()") == selected_before
    assert 2 in source(page)["status"].values()
    if fixture_provider:
        expect(page.locator('#card')).to_contain_text("Synthetic support fixture")
        expect(page.locator('[data-nabu="job"]')).to_be_visible()
    checks["reloadRestoresSourceSelectionMarksAndReceipts"] = True

    def shot(name):
        path = output / name
        page.screenshot(path=str(path), full_page=True)
        screenshots.append({"file": name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})

    shot("lexa-french-desktop.png")
    page.locator('#gear').click()
    page.locator('[data-act="edit-text"]').click()
    corrected_raw = initial["text"].replace("\r\n", "\n") + "\nCorrection explicite."
    # textarea normalizes CRLF on edit. The untouched prior source remains in history.
    page.locator('#edit-text').fill(corrected_raw)
    page.locator('[data-act="edit-save"]').click()
    page.wait_for_function("() => !document.querySelector('#edit-text')")
    flush(page)
    corrected = source(page)
    assert corrected["text"] == corrected_raw
    assert corrected["_nabu"]["sourceRef"] != initial["_nabu"]["sourceRef"]
    assert corrected["gloss"] == corrected["status"] == {}
    page.locator('[data-nabu="history"]').click()
    expect(page.locator('#nabu-dialog')).to_contain_text("source-corrected")
    page.keyboard.press("Escape")
    expect(page.locator('#nabu-dialog')).to_be_hidden()
    assert page.evaluate("() => document.activeElement.dataset.nabu") == "history"
    checks["sourceCorrectionArchivesOldAnnotationsAndClearsActiveData"] = True
    checks["dialogEscapeRestoresKeyboardFocus"] = True

    page.locator('[data-act="library"]').click()
    page.locator('[data-open="' + ids["Arabic"] + '"]').click()
    page.locator('.t').first.click()
    flush(page)
    assert page.locator('.t').first.evaluate("e => getComputedStyle(e).direction") == "rtl"
    shot("lexa-arabic-desktop.png")
    page.set_viewport_size({"width": 390, "height": 844})
    expect(page.locator('[data-nabu="account"]')).to_be_visible()
    assert page.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1")
    page.locator('.t').first.click()
    flush(page)
    shot("lexa-arabic-mobile.png")
    checks["arabicRtlAnd390PixelLayout"] = True
    page.set_viewport_size({"width": 1440, "height": 1000})
    page.locator('[data-nabu="practice"]').click()
    page.wait_for_url("**/learn")
    assert page.locator('body').inner_text().strip()
    checks["optionalPracticeUsesExistingLearnRoute"] = True
    page.goto(origin + "/lexa", wait_until="networkidle")
    ready(page)
    assert source(page)["language"] == "Arabic"

    # A second page changes the real session. The first must discard a private
    # history dialog when it next verifies the account, without reusing its body.
    page.locator('[data-nabu="history"]').click()
    expect(page.locator('#nabu-dialog')).to_be_visible()
    other = context.new_page()
    other.goto(origin + "/lexa", wait_until="networkidle")
    ready(other)
    other.locator('[data-nabu="account"]').click()
    other.locator('[data-nabu="logout"]').click()
    other.wait_for_function("() => !NabuLexa.client.session.user")
    other.locator('[data-nabu="account"]').click()
    other.locator('#nabu-auth [name="handle"]').fill("synthetic_browser_second")
    other.locator('#nabu-auth [name="password"]').fill("Synthetic separate browser account 84!")
    other.locator('[data-nabu="register"]').click()
    other.wait_for_function("() => NabuLexa.client.session.user && NabuLexa.snapshot().texts.length === 0")
    page.evaluate("() => NabuLexa.client.refreshSession()")
    expect(page.locator('#nabu-dialog')).to_be_hidden()
    assert page.locator('#nabu-dialog').inner_text() == ""
    assert page.evaluate("() => NabuLexa.snapshot().texts.length") == 0
    checks["realLogoutAndAccountSwitchClearPrivateDialogAndState"] = True
    other.close()
    assert not errors, errors
    checks["noUncaughtBrowserErrors"] = True
    return {"checks": checks, "languages": languages, "screenshots": screenshots,
            "browserErrors": errors, "sourceCorrection": {
                "oldSourceRef": initial["_nabu"]["sourceRef"], "newSourceRef": corrected["_nabu"]["sourceRef"],
                "textareaLineEndingNormalizationDeclared": True,
            }}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--fixture-provider", action="store_true")
    parser.add_argument("--chromium", default="/usr/bin/chromium")
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Choose a new output directory; previous evidence is retained.")
    args.output.mkdir(parents=True)
    before = source_manifest()
    result = {"schemaVersion": 1, "status": "failed", "generatedAt": datetime.now(timezone.utc).isoformat(),
              "transport": "real-loopback-HTTP-and-Chromium", "synthetic": True, "humanParticipants": 0,
              "providerMode": "httpx.MockTransport-fixture" if args.fixture_provider else "disabled",
              "providerNetworkCalls": 0, "liveProviderVerified": False, "nativeClientInstalled": False,
              "physicalDeviceVerified": False, "humanLearningOutcome": None,
              "python": platform.python_version(), "thirdPartyAssetsBlocked": True,
              "sourceHeadAtRun": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
              "sourceManifestSha256": before["sha256"]}
    failed = None
    with tempfile.TemporaryDirectory(prefix="nabu-lexa-browser-") as temporary:
        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"
        environment = {**os.environ, "NABU_DB": str(Path(temporary) / "synthetic.sqlite3"),
                       "NABU_ORIGIN": origin, "NABU_INVITE_CODE": "", "NABU_BACKUP_ENABLED": "false",
                       "NABU_LEXA_PROVIDER": "disabled", "NABU_LEXA_DEMO_WORKER": "1"}
        command = [sys.executable, str(ROOT / "tools/demo_lexa_backend.py"), "--serve-demo", "--port", str(port)]
        if args.fixture_provider:
            command.append("--fixture-provider")
        with (args.output / "server.log").open("wb") as log:
            process = subprocess.Popen(command, cwd=ROOT, env=environment, stdout=log, stderr=subprocess.STDOUT)
            try:
                with httpx.Client(base_url=origin, timeout=2, trust_env=False) as client:
                    deadline = time.monotonic() + 20
                    while True:
                        try:
                            if client.get("/api/health").status_code == 200:
                                break
                        except httpx.HTTPError:
                            pass
                        if time.monotonic() > deadline or process.poll() is not None:
                            raise RuntimeError("Disposable browser server did not start.")
                        time.sleep(0.1)
                with sync_playwright() as play:
                    browser = play.chromium.launch(executable_path=args.chromium, headless=True, args=["--no-sandbox"])
                    result["chromium"] = browser.version
                    context = browser.new_context(viewport={"width": 1440, "height": 1000}, reduced_motion="reduce")
                    context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == urlsplit(origin).netloc else route.abort())
                    page = context.new_page()
                    page.set_default_timeout(15000)
                    try:
                        result.update(run(page, context, origin, args.output, args.fixture_provider))
                        result["status"] = "passed"
                    except Exception as error:
                        page.screenshot(path=str(args.output / "failure.png"), full_page=True)
                        result["failure"] = str(error)
                        result["visibleTextAtFailure"] = page.locator('body').inner_text()[:15000]
                        failed = error
                    finally:
                        browser.close()
            except Exception as error:
                result["failure"] = str(error)
                result["failureStage"] = "browser-or-server-bootstrap"
                failed = error
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
    result["sourceUnchangedDuringRun"] = before == source_manifest()
    (args.output / "results.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": result["status"], "checks": result.get("checks"), "output": str(args.output)}))
    if failed:
        raise failed


if __name__ == "__main__":
    main()
