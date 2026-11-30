"""Playwright acceptance on the real loopback page. Pass an installed Chromium executable."""

import argparse
import json
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from packs import compile_pack, examples, select_pack
from run import serve


def verify_pack(browser, database, pack):
    """Use the same card controls for each authored direction, including RTL and no-space scripts."""
    with serve(database, 0, pack) as server:
        th = threading.Thread(target=server.serve_forever, daemon=True)
        th.start()
        context = browser.new_context(viewport={"width": 420, "height": 840})
        try:
            page = context.new_page()
            errors, outside = [], []
            page.on("pageerror", lambda error: errors.append(str(error)))
            origin = "http://" + server.authority

            def local_only(route):
                if route.request.url.startswith(origin + "/"):
                    return route.continue_()
                outside.append(route.request.url)
                route.abort()

            context.route("**/*", local_only)
            page.goto(origin)
            picker = page.locator("#bridge-case")
            expect(picker).to_have_value("teacher")
            for scenario, reason in [("both", "Both indexed senses"), ("neither", "Neither indexed term")]:
                picker.select_option(scenario)
                expect(page.locator(".bridge-card")).to_contain_text(reason)
                expect(page.locator("#bridge-target")).to_have_count(0)
            picker.select_option("teacher")
            gloss = pack["targets"][pack["target"]]["meaning"]
            page.get_by_role("button", name="Open contextual help").click()
            expect(page.locator(".bridge-card bdi").last).to_have_text(gloss)
            page.reload()
            page.get_by_role("button", name="Return to " + pack["bridge"]).click()
            mark = page.locator("#bridge-target")
            (span,) = pack["occurrences"][pack["bridge"] + "|" + pack["target"]]["ranges"]
            expect(mark).to_be_focused()
            expect(mark).to_have_text(span["text"])
            expect(mark.locator("..")).to_have_text(pack["sources"][pack["bridge"]]["text"])
            page.get_by_role("button", name="Try a fresh reading check").click()
            dialog = page.get_by_role("dialog")
            expect(dialog).to_be_visible()
            page.reload()
            expect(dialog.locator(".c-form")).to_have_text(pack["sources"][pack["fresh"]]["text"])
            expect(page.locator("#screen")).to_be_hidden()
            if pack.get("prompt"):
                expect(dialog.get_by_text(pack["prompt"], exact=True)).to_have_attribute("lang", pack["targets"][pack["target"]]["outputLanguage"])
            dialog.get_by_role("button", name=gloss, exact=True).click()
            expect(page.locator(".bridge-card")).to_contain_text("Check recorded")
            state = page.evaluate("fetch('/api/state').then(r=>r.json())")
            assert state["result"]["outcome"] == "correct"
            assert len(state["result"]["practiceHelp"]) == 2 and not state["result"]["checkHelp"]["receiptIds"]
            assert (
                state["decision"]["unknown"]["production"]
                == state["decision"]["unknown"]["recall"]
                == "not assessed"
            )
            assert not outside, outside
            assert not errors, errors
        finally:
            context.close()
            server.shutdown()
            th.join()


def verify(executable):
    checks = []

    def passed(msg):
        checks.append(msg)
        print("PASS", msg, flush=True)

    with (
        tempfile.TemporaryDirectory() as td,
        serve(Path(td) / "browser.sqlite", 0) as server,
        sync_playwright() as pw,
    ):
        th = threading.Thread(target=server.serve_forever, daemon=True)
        th.start()
        browser = pw.chromium.launch(
            executable_path=executable, args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
        )
        try:
            context = browser.new_context(viewport={"width": 1200, "height": 800})
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            origin = "http://" + server.authority
            context.route(
                "**/*",
                lambda route: (
                    route.continue_() if route.request.url.startswith(origin + "/") else route.abort()
                ),
            )
            page.goto(origin)
            q = page.locator("#bridge-case")
            expect(q).to_have_value("teacher")
            expect(page.get_by_text("Why 谢谢 next?", exact=True)).to_be_visible()
            assert page.evaluate('UI.sel.t==="x" && UI.sel.id==="s4" && UI.layers.has("sent")')
            tiers = page.evaluate("JSON.stringify(S.tiers)")
            passed("Pilot 0.8 opens its existing Sentences card at s4 with the teacher bridge")
            for scenario, why in [("neither", "Neither indexed term"), ("both", "Both indexed senses")]:
                q.select_option(scenario)
                expect(page.get_by_text("No suggestion", exact=True)).to_be_visible()
                expect(page.locator(".bridge-card")).to_contain_text(why)
                expect(page.locator("#bridge-target")).to_have_count(0)
                passed(scenario + " replay abstains and explains why")
            q.select_option("teacher")
            page.get_by_role("button", name="Open contextual help").click()
            expect(page.locator(".bridge-card")).to_contain_text("thank you")
            page.reload()
            page.get_by_role("button", name="Return to s4").click()
            target = page.locator("#bridge-target")
            expect(target).to_be_focused()
            expect(target).to_have_text("谢谢")
            expect(target.locator("..")).to_have_text("谢谢老师。")
            passed("Help survives reload and Return focuses the exact two source characters")
            page.get_by_role("button", name="Try a fresh reading check").click()
            check = page.get_by_role("dialog", name="Fresh reading check")
            expect(check).to_be_visible()
            expect(check.locator(".c-form")).to_have_text("谢谢你的帮助。")
            expect(check.locator("mark")).to_have_text("谢谢")
            expect(page.locator("#screen")).to_be_hidden()
            assert sorted(check.get_by_role("button").all_text_contents()) == [
                "excuse me",
                "goodbye",
                "thank you",
            ]
            page.reload()
            expect(check).to_be_visible()
            passed(
                "Fresh check survives reload with three meaning choices, the training translation hidden and no hint control"
            )
            check.get_by_role("button", name="thank you", exact=True).click()
            expect(page.get_by_text("Check recorded", exact=True)).to_be_visible()
            expect(page.locator(".bridge-card")).to_contain_text("Hints in this check: 0")
            expect(page.locator(".bridge-card")).to_contain_text("Recall and production: not assessed")
            result = page.evaluate("fetch('/api/state').then(r=>r.json())")
            assert result["result"]["outcome"] == "correct" and len(result["result"]["practiceHelp"]) == 2
            assert page.evaluate("JSON.stringify(S.tiers)") == tiers
            passed(
                "One contextual recognition result is visible with earlier help retained and pilot tiers intact"
            )
            page.set_viewport_size({"width": 390, "height": 844})
            page.reload()
            expect(page.get_by_text("Check recorded", exact=True)).to_be_visible()
            expect(page.get_by_role("button", name="Replay this starting state")).to_be_in_viewport()
            passed("Final result survives a narrow-screen reload")
            assert not errors, errors
            page.get_by_role("link", name="Sentence packs").click()
            page.get_by_role("link", name="sw → en").click()
            expect(page.locator("#bridge-case")).to_have_value("teacher")
            page.get_by_role("button", name="Open contextual help").click()
            expect(page.locator(".bridge-card bdi").last).to_have_text("tea")
            page.get_by_role("link", name="Sentence packs").click()
            page.get_by_label("Source language tag").fill("ga")
            page.get_by_label("Answer language tag").fill("fr")
            page.get_by_role("button", name="Open sentence").click()
            expect(page.get_by_role("heading", name="No suggestion")).to_be_visible()
            expect(page.get_by_role("button", name="Open contextual help")).to_have_count(0)
            page.goto(origin)
            expect(page.get_by_text("Check recorded", exact=True)).to_be_visible()
            passed("Picker switches direction, abstains for missing content and resumes the original Chinese result")
            context.close()
            for spec in examples():
                verify_pack(browser, Path(td) / (spec["id"] + ".sqlite"), compile_pack(spec))
                passed(
                    spec["sourceLanguage"]
                    + " → "
                    + spec["helpLanguage"]
                    + " · three states, exact return, reload, fresh response"
                )
            custom = {
                "id": "pl-de-reading", "sourceLanguage": "pl", "helpLanguage": "de",
                "translation": "Auf dem Tisch liegen ein Buch und ein Kugelschreiber.",
                "prompt": "Was bedeutet der markierte Teil hier?",
                "terms": {"a": {"sense": "pen", "form": "długopis", "choices": ["Kugelschreiber", "Schlüssel", "Tasche"]},
                          "b": {"sense": "book", "form": "książka", "choices": ["Buch", "Tisch", "Tür"]}},
                "sentences": {"bridge": "Na stole leżą [[b|książka]] i [[a|długopis]].",
                              "seed-anchor": "Ten [[a|długopis]] jest nowy.", "seed-target": "Ta [[b|książka]] jest ciekawa.",
                              "fresh": "Podoba mi się twoja [[b|książka]]."},
            }
            path = Path(td) / "polish.json"
            path.write_text(json.dumps(custom, ensure_ascii=False), encoding="utf-8")
            verify_pack(browser, Path(td) / "polish.sqlite", select_pack(path=path))
            passed("Polish → German from a local pack file, including the authored German question")
            return {"browser": browser.version, "checks": checks, "result": result}
        finally:
            browser.close()
            server.shutdown()
            th.join()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    trace = verify(args.chromium)
    if args.output:
        args.output.write_text(json.dumps(trace, ensure_ascii=False, indent=2) + "\n")
