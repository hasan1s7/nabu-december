# Optional practice, source return, and evidence boundaries

This is the scoped engineering record for roadmap step 20 and the practice/return portion of step 22. The authoritative package identity, final verification, acceptance status, and outstanding release gates belong to [CURRENT_RELEASE.md](../../CURRENT_RELEASE.md). This record does not accept the Desktop Alpha.

## Source and verification scope

The inspected baseline was delivery commit `4336ebcb34cfbf503d726c31aee39ef782693ce7`, with application source commit `4f9f4a390c4919aed2b48ca088a18f90441e7508` and source fingerprint `95d95e69d7b813fbc32400e5f28eaf37b512c81ebc5132220aca1fd015e91eef`. The release lead separately established the running baseline before implementation; see [the initial runtime record](evidence/preflight-runtime/results.json).

The repair changes shared Circuit presentation state in `public/nabu-circuit-ui.js`. It adds regression coverage in `tests/circuit-experience.dom.mjs`, `tests/circuit-days23.dom.mjs`, and `tests/test_circuit_frontend_api.py`. The intake implementation also changes disjoint sections of the same UI module; its source preservation checks belong to the intake record. No reviewed task, scoring rule, assessment event schema, product mode, or backend assessment implementation was changed by this repair. `productMode: null` remains explicit in the workspace.

Checks ran on Linux with Node.js `v24.22.3`, Python `3.12.14`, jsdom, the actual ASGI application, disposable SQLite databases, and the existing Node assessment worker. All accounts, passages, notes, marks, and responses in these checks were synthetic. Provider calls were not made. These are development integration checks: the release lead must repeat integrated gates against the frozen source and delivered package. A passing development test is not a certificate for a later package.

## Defects reproduced and repaired

### Exact selected occurrence was lost on a reader handoff

Lexa already sends a source reference and exact UTF-16 selection bounds to Circuit through the account workspace. Circuit previously ignored those selection bounds when restoring the reader. Its rehearsal and contextual lookup used the source's original intake excerpt, and its next place write could replace the handed-off selection with the original intake offsets.

The baseline regression selected `A quiet café.` inside a longer repeated passage. Rehearsal displayed `🙂 A quiet café.\nA quiet café.` instead. This was a product failure, reproduced before changing the implementation.

Circuit now retains a reading place tied to the exact `contentId`, `version`, and `language`. It uses that selection for the reader highlight, context card, unscored comparison, and contextual lookup. Lookups receive the selected occurrence's offsets with the complete original context. It saves the same source reference and selection when moving between reader and practice. Selection restoration does not mutate the source text or create an authored task. Surrogate-pair boundaries remain intact.

### Reader scroll was lost after optional practice

The baseline regression placed the reader at scroll position 700 in a document with 1,400 scrollable pixels. It then simulated a shorter practice view clamping the document's scroll position to zero. Returning to the same passage left the reader at zero.

Circuit now captures the reader position before hiding the reader and restores it after the original reader becomes visible. A practice pane's scroll position cannot overwrite the retained reader position. The same reader paragraph remains mounted when its source and selection are unchanged, and focus returns to visible reader content with `preventScroll`.

The original two focused tests failed on the inspected baseline and pass after the repair. Their recorded failures are in [practice-return-baseline.log](evidence/practice-return-baseline.log).

## Verified evidence boundaries

| Action or state | Observed meaning and result |
| --- | --- |
| Reading, keeping a reference, changing a manual Known/Study mark, or adding a note | Preserves organization and annotation data. Creates no assessed response. |
| Imported source without an authored task and rubric | Its scored practice availability remains false. Passing an unrelated authored task reference to `/api/circuit/practice/start` returns 422. The UI offers an explicitly unscored rehearsal. |
| Unscored rehearsal draft | Remains transient presentation state, is explicitly described as not saved or used to estimate knowledge, and is never sent as a scored response. Ordinary in-app navigation retains the current draft; an explicit end, source/account change, or reload may discard it under the existing stated behavior. |
| Comparing with the original | Records a source assistance exposure when the capability is available. Revealing the original does not record correctness, failure, or learning gain. |
| Opening authored help before answering | The eventual response retains its assistance condition and is not presented as independent evidence. Failure to record a reveal leaves that support hidden. |
| Opening more help after an answer | Does not rewrite the already recorded response or its independence. |
| Explicitly leaving an open check | Closes the exact attempt as cancelled when acknowledged. Its earlier support events remain intact. No response or failed answer is fabricated. |
| Lost cancellation acknowledgement | Reading remains available; the UI provides a retry. Reconciliation reads the exact attempt and accepts its terminal state without creating a second cancellation or answer. |
| Leaving while an answer has committed but its response is delayed | Reconciliation preserves the single answered result and its frozen assistance. The late receipt cannot reopen the retired practice view or change the current source. |
| Abrupt client disposal or service reconstruction before any answer | The persisted attempt remains `open` with `result: null`. No successful cancellation acknowledgement is claimed. It contributes zero assessed responses and zero demonstrated contexts. The UI does not resume it as an answer. |
| Immutable source correction during rehearsal | Return follows the original exact source reference and original selected occurrence. It does not substitute a newer corrected source or apply old offsets to new text. |

The `open` state after abrupt abandonment is intentional uncertainty about an unacknowledged exit. There is no invented `abandoned` database status and no negative assessment inferred from silence. A subsequent explicit cancellation can close the persisted attempt without changing its evidence.

The existing authored exercises use versioned task/rubric identities. Their catalogue identifies them as `versioned-authored-rubric`, with `independentReviewVerified: false`. Software routing and replay tests do not establish linguistic quality, pedagogical validity, pronunciation accuracy, learner progress, or independent rubric review.

## Coverage across the actual language registry

The regression loops are bound to `LANGUAGES` in `public/nabu-core.js`. A missing fixture for a new registry language fails the check. The current registry is:

| Code | Script-sensitive fixture exercised |
| --- | --- |
| `en` | Exact accented/decomposed Latin text and repeated occurrence selection |
| `ar` | Arabic combining marks, automatic text direction, and return after a concurrent source correction |
| `zh-CN` | Traditional and Simplified characters kept exactly; explicit learner-declared mixed-script/unknown-spoken-variety text remains unchanged |
| `fr` | Accented characters including `é` and `ë` |
| `ru` | Cyrillic text including `Ё/ё` |
| `es` | Accents, `ñ`, and `ü` |
| `de` | Umlauts and `ß` |
| `it` | Accented letters and punctuation |
| `ja` | Continuous Japanese text, exact selection bounds, and source return |
| `ko` | Hangul with spaces, exact selection bounds, and source return |
| `pt` | Accents and cedilla |
| `tr` | Dotted uppercase `İ`, dotless `ı`, and accents retained without case normalization |

All 12 paths cover complete original text, exact UTF-16 selection of a repeated occurrence, inert rendering, language and direction attributes, an explicitly unavailable provider explanation in the deterministic UI fixture, optional unscored rehearsal, comparison, and return to the original source. The actual account integration also covers manual marks, notes and unreviewed annotations, exact account workspace persistence, refusal to borrow an unrelated rubric, and one source-reveal record per language with zero assessment events. The existing authored practice suite separately exercises authored help, saving, actual scored task submission, and return for all 12 languages.

Japanese and Korean cases check software boundaries and exact text preservation. They do not certify tokenization or linguistic segmentation quality. The Chinese registry code is preserved; mixed-script input is not silently converted, and a spoken variety is not inferred. The displayed direction attribute is verified in the DOM; installed-browser bidi shaping and visual layout still need browser acceptance.

## Commands and results

Run from the repository root with the project's installed dependencies. The explicit Python path below was the verification environment used here; an installed release uses its own documented environment.

```sh
node --test --test-name-pattern='resumed reader selection|reader scroll position' tests/circuit-experience.dom.mjs

NABU_TEST_PYTHON=/workspace/scratch/b017a2e1f0f3/.venv/bin/python \
  node --test --test-concurrency=1 \
  tests/circuit-experience.dom.mjs tests/circuit-days23.dom.mjs

/workspace/scratch/b017a2e1f0f3/.venv/bin/python -m pytest -q \
  tests/test_circuit_frontend_api.py

NABU_TEST_PYTHON=/workspace/scratch/b017a2e1f0f3/.venv/bin/python \
  node --test --test-name-pattern='account manual marks and exact reader handoffs' \
  tests/circuit-days23.dom.mjs
```

| Verification | Result |
| --- | --- |
| Two new return regressions before implementation | 0 passed, 2 failed: wrong selected passage and wrong return scroll |
| Two focused return regressions after implementation | 2 passed |
| Combined shared UI and actual account/service DOM suites | 53 passed, 0 failed; 58.715 seconds |
| Actual practice frontend API suite | 22 passed, 0 failed; 22.89 seconds; two dependency deprecation warnings |
| Account handoff regression after adding concurrent-correction coverage | 1 passed across all 12 languages; 6.279 seconds; [direct command log](evidence/practice-account-integration.log) |

During test authoring, the new API assertions initially used an incorrect projection field name (`jointObservations` instead of `directJointObservations`), and an export assertion initially inspected an envelope rather than its JSON payload. Those harness errors were corrected before the successful runs above. They did not require application changes.

## Remaining acceptance and handoff

The release lead should retain these tests in final source/package gates and verify the exact delivered artifact's build identity. The original imported source and its private annotations must remain recoverable after the package upgrade/restore journey.

Installed-browser execution remains unperformed here. Chromium was blocked by this environment before browser startup; see [browser-environments.json](evidence/browser-environments.json). jsdom and the ASGI bridge provide no claim about browser layout, actual scrolling physics, screen-reader behavior, touch, browser storage persistence, device voices, real playback, or a human learning result. Complete reader-to-practice-to-same-source journeys still need acceptance in each declared supported browser, including real scroll restoration and Arabic direction. Windows native installation and browser acceptance remain separate outstanding gates.

Live provider help, linguistic/assessment quality, and a human usability pilot require their separately declared environments and evidence. No provider outage or unavailable environment was converted into a fabricated success.
