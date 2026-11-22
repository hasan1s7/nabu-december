# Circuit frontend verification — 19 November 2026

## Delivered behavior

The opt-in `/learn` experience connects Read, Saved and Practice to the existing
Circuit backend. The same client and UI are packaged into the Chrome side panel.
The source reader remains mounted while contextual help and saved state change.
Practice hides the reader and explanation, records support before revealing it,
and displays the server's actual response conditions. Product feedback is stored
separately from learner evidence.

The primary extension entry is **highlight selectable text → Understand selection
in Nabu**. It carries the selection and surrounding excerpt into the reader.
There is no screenshot or OCR step. Missing page language leads to an explicit
choice; a page's language declaration is a hint, not a detection claim.

## Source and decision boundaries

The implementation extends the verified code at repository base
`db185981be5d0009be6c62afe12f814586975b45` and the local Circuit backend developed
in this conversation. The accessible UX screenshots and Language Graph draft
informed the common card, ladder, separate practice/retention tempo and source
continuity. The complete UX Circuit deck was not available; this is not a claim
that every slide requirement has been verified.

No encounter, save, screenshot absence, non-click or delivered suggestion creates
mastery. The existing conditional model remains provisional; live candidate
selection follows explicit rules. No causal learning gain, optimized curriculum
or theorem-backed product policy is claimed.

## Verification results

| Check | Result |
| --- | --- |
| Full JavaScript domain suite, `npm test` | 961 passed; no failures or skips. |
| Full DOM suite, `npm run test:dom` | 161 passed; no failures or skips. |
| Python API/database regression | 630 passed in the full run; one obsolete release-label assertion failed. After updating that expected label, its targeted rerun passed: all 631 cases verified across the two runs. |
| Shared learner UI DOM cases | 9 passed, including all 12 registry languages, Arabic selection, long passages, feedback and account changes. |
| Shared client and web transport | 15 passed; includes stale accounts, exact retries, encoded task references and private error handling. |
| Chrome protocol, panel DOM and existing extension cases | 31 passed. |
| Chrome Circuit API plus existing media APIs | 26 passed. |
| Real generated-app DOM → ASGI → SQLite flows | 2 passed against the actual account service and Node evaluator. |
| Shared extension packaging | Byte identity and dependency/hash manifest verified. |
| Disposable backend demonstration | Passed with synthetic data in a temporary database. |

Counts overlap where focused checks also belong to a full suite; do not add them
together as a unique-test total. Python emits one existing Starlette/AnyIO
deprecation warning.

The full Python run took 229.64 seconds. Its only failure was
`tests/test_server.py::test_new_user_route_serves_the_app_shell_without_caching_personal_state`,
which still expected the old `nabu-pages-1.18.0-new-user-r2` build label. The
returned shell already had the intended `nabu-pages-1.18.0-circuit-beta-r1`
label; its route, base URL, new-user control and no-store header checks passed.
Updating that expected release label was the only code/test change after the
full regression run. The targeted rerun passed in 0.95 seconds. The entire
Python suite was not repeated after this test-only correction.

### What the generated-app integration proves

`tests/circuit-product.dom.mjs` executes the generated `public/index.html` under
jsdom. Its fetch boundary talks through `tools/circuit_ui_fixture.py` to a real
FastAPI TestClient, temporary SQLite database and the maintained Node scorer.
Circuit responses are not mocked. The fixture opens no network socket and removes
its synthetic account database on exit.

The verified sequence is: authenticated `/learn` startup → Keep → Saved → return
to the passage → start an authored check → reveal translation → submit an answer
→ receive a correct but assisted result → return to the same passage DOM node.
Existing guest cards and review logs survive. Changing the real TestClient cookie
account causes the old private passage to clear before the next write.

### What remains unverified

Chromium could not start in this execution workspace: its process singleton
socket was denied with `Operation not permitted`. No workaround was attempted.
Consequently, these results do not certify native Chrome tab injection,
installation, real browser layout, screen-reader operation, microphone/tab audio,
or disk-backed browser storage. They are not extension screenshots or evidence
of human learning. Docker is also unavailable for an image-build check.

Chrome's documented `activeTab` grant includes executing an extension context
menu item; `sidePanel.open()` must follow a user action. The implementation keeps
that gesture and does not request broad new page permissions. See the primary
[activeTab documentation](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
and [Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel).
An installed-extension acceptance pass remains necessary.

## Feedback and privacy

The feedback form sends an explicit category and note. An unchecked option adds
only space and language. Source text, answers, tokens and credentials are not
automatically attached. A success message requires a stored receipt ID. Failed
submissions retain the note for retry; account changes clear it.

Feedback is stored on the configured Nabu server, not sent by email or to a
third-party ticketing service. Authenticated owners can retrieve their notes from
`GET /api/circuit/feedback` and explicitly delete them with
`DELETE /api/circuit/feedback` and `{"confirm":"delete-feedback"}`. Account
deletion cascades to feedback. Operators must treat the feedback table as private
user-submitted content when reviewing or backing up the server. Circuit-history
clearing and feedback deletion are separate operations.

## Reproduce and review

```bash
python3 tools/build_pages.py
python3 tools/build_circuit_extension.py --check
npm test
npm run test:dom
python -m pytest -q
python tools/demo_circuit_backend.py
```

Use the repository's Python environment and a Node runtime supported by
`package.json`. The learner route is `/learn`; **Classic view** returns to the
existing UI. The extension's installation and connection steps are in
`chrome-extension/README.md`.

All work is local. A prior automatic approval review rejected uploading the
source changes to `hasan1s7/NA` without explicit destination authorization. That
upload was not retried, and no production deployment or store publication occurred.
