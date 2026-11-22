> Historical revision record. For the current consolidated package, instructions, and acceptance status, use [CURRENT_RELEASE.md](../../CURRENT_RELEASE.md). Evidence below applies only to its stated revision.

# Lexa requirement-to-evidence acceptance

## Final software verification

All **eight integrated software gates passed** on the repaired implementation:
**1,187 JavaScript tests, 239 DOM/interface tests and 1,032 Python tests**, with zero failed or unverified test cases.
The [final verification receipt](final-verification/results.json) was generated
at `2026-11-21T04:31:00.028048+00:00` and records `sourceUnchangedDuringRun:true`.

- **Verified implementation commit:** `9b980f32a178c804098d0f85319081d8cd126f91`.
- **Executable source-manifest SHA-256:** `78fbd3cba991fd8fd6762c5f12f5beff3ffbbfc3d70c03ec7a49cc9c5f8142d8`.
- **Scope:** executed software checks on disposable fixtures; external release,
  installed-client and human-evidence gates remain open.

| Gate | Recorded result | Log |
|---|---|---|
| JavaScript regression | 1,187 passed; zero failed or unverified | [javascript.log](final-verification/javascript.log) |
| DOM/interface regression | 239 passed; zero failed or unverified | [dom.log](final-verification/dom.log) |
| Python/backend regression | 1,032 passed; zero failed or unverified | [python.log](final-verification/python.log) |
| Generated extension assets | Passed | [extension_assets.log](final-verification/extension_assets.log) |
| Staged packaged runtime | Passed | [packaged_runtime.log](final-verification/packaged_runtime.log) |
| Existing HTTP acceptance | Passed | [baseline_http.log](final-verification/baseline_http.log) |
| Software backup and restore | Passed | [recovery.log](final-verification/recovery.log) |
| Authored synthetic council matrix | Passed | [beta_matrix.log](final-verification/beta_matrix.log) |

The supplemental receipts below identify the same repaired commit and source
fingerprint, and each records unchanged source during its run.

| Supplemental journey | Actual HTTP operations | Registry languages | Checks | Receipt |
|---|---:|---:|---:|---|
| Provider disabled | 179 | 12 | 9 passed | [demo-disabled.json](demo-disabled.json) |
| Synthetic provider transport | 215 | 12 | 9 passed | [demo-fixture.json](demo-fixture.json) |
| Actual built reader with JSDOM and real HTTP | 310 | 12 | 13 passed | [http-dom-acceptance.json](http-dom-acceptance.json) |

The [declared-limit performance receipt](performance.json) also matches that
source. HTTPX responses are deterministic provider fixtures; the JSDOM journey
is DOM-only, with no real-browser layout, CSP or device acceptance claim.

Historical passes remain in
[baseline-verification/results.json](baseline-verification/results.json) and
[candidate-9fb7e5a/final-verification/results.json](candidate-9fb7e5a/final-verification/results.json).
Their results do not substitute for the repaired-source run. Fresh recovery of
the delivered ZIP and full-history bundle is a separate delivery receipt; the
software recovery gate alone does not verify those final archive bytes.

## Final boundary repair

The first integrated candidate, `9fb7e5a`, passed all eight gates. A subsequent
focused review reproduced an uncovered size-boundary error: adding server-owned
source metadata could push a valid input beyond the canonical state limit and
make its next read/sync invalid. The repaired implementation revalidates the
completed canonical snapshot before commit. State-save and import regressions
verify that rejection rolls back all sources, documents, history and receipts.

The prior run is preserved under `candidate-9fb7e5a/`. The reproduction is in
[review-findings.json](review-findings.json). Only the final receipts for the
repaired source are used for the delivery's completion claim.

## Evidence classes

- Unit/DOM fixtures exercise deterministic application behavior.
- HTTP fixtures exercise actual FastAPI, accounts, SQLite and maintained models.
- The real-HTTP DOM journey executes the actual built reader through JSDOM and
  a disposable server. It does not exercise browser layout, accessibility APIs,
  CSP enforcement or physical-device behavior.
- Provider responses are explicitly synthetic through `httpx.MockTransport`.
  No fixture is evidence of linguistic correctness or live-provider acceptance.
- Research and council runs are synthetic, authored experiments. No human
  participant or human learning outcome is introduced.

## The 21 requested steps

| Step | Delivered implementation or record | Acceptance evidence / remaining dependency |
|---|---|---|
| 1. Mission and authority | Additive `integration/lexa-reader`, `/lexa`; existing `/learn` retained | Local implementation only; no publication/deployment/merge |
| 2. Authoritative baseline | Input hashes, recovered c20dad head and source fingerprint | `BASELINE_AND_SCOPE.md`; fresh eight-gate baseline |
| 3. Faithful source recovery | Unchanged six-file reference and seven reconstructed modules | `lexa/RECOVERY.json`; byte-identical reference rebuild |
| 4. Product contract | Dictionary/Text/Scribe, manual queues, notes/layout/tutorial retained | Behavior inventory, actual-bundle DOM and HTTP journey |
| 5. Lexa data contract | Separate v3 state, v10 cards, schemaVersion1 service | Contract tests and generated `API_SCHEMAS.json` |
| 6. Existing architecture | FastAPI/SQLite, current auth, Circuit and research reuse | Packaged runtime, all-registry HTTP and research bridge |
| 7. Exact immutable source | Raw Unicode, UTF-16 spans, explicit variety/link identity, correction history | Core/backend/provider tests and correction receipts |
| 8. Migration and sync | Preview, explicit atomic import, stable maps, original archives, UUID retries | Contract/backend/client tests, import/export/reload HTTP |
| 9. Async authority | Account fences and final transaction checks | Revocation, tenant, cross-account and stale-callback tests |
| 10. Provider service | Fixed official adapter, allowlist, bounded explicit tasks | Deterministic provider tests; live credentials/acceptance unverified |
| 11. Output validation | Strict schema and identity binding, language/context caches | Reordered/missing/foreign/hostile output tests |
| 12. Jobs and cost | Durable lifecycle, quotas, leases, cancel/retry/uncertainty | Concurrent/race/storage/admission/restart checks |
| 13. Evidence distinction | Manual marks/annotations separate from actual observations | Known/posterior invariance; cached-help assistance/cancel checks |
| 14. Graph/inference/planning | Existing typed graph, joint model, ladder and constrained policy reused | Science bridge and existing research gates; ordinary sources unscored |
| 15. Languages and media | All 12 registry languages, exact scripts, explicit source links | All-registry HTTP+DOM journey; no invented media/alignment/review |
| 16. Security | Pre-body auth, origin/CSRF, output escaping, resource and spend limits | `SECURITY.md`; anonymous/authority/provider/interface tests |
| 17. Recovery and accessibility | Account export, backup integration, credential revocation, keyboard hooks | Software recovery/DOM checks; real-browser/device acceptance blocked |
| 18. Research provenance | Existing evaluations and unfavorable findings preserved | `RESEARCH_BOUNDARIES.md`; separate falsifiable geometry proposal |
| 19. Acceptance matrix | Requirement-based tests and source-bound receipts | Detailed mapping below; unsupported streaming/fetch features absent |
| 20. Controlled phases | Input recovery → contracts → integration → review → frozen verification | Git history and evidence; independent agent ownership |
| 21. Reviewable delivery | Source ZIP, full-history bundle, contracts, recovery and readable handoff | Archive hashes and fresh recovery receipt at delivery |

## Detailed software checks

| Requirement | Executable evidence |
|---|---|
| Reference rebuild, generated asset freshness | `tools/build_lexa.py --reference-check` and `--check`; core tests |
| Existing Nabu supported flows and evidence | Eight integrated release gates and existing suite |
| Provider disabled / backend unavailable | Backend/provider/interface tests, disabled HTTP demo |
| Reordered, missing, duplicate, foreign, excessive output | `tests/test_lexa_provider.py` |
| Target beyond old context cutoff; Unicode splits | Provider context and core source-span tests |
| Correction/navigation/account change during request | Authority, client and actual-bundle DOM tests |
| Reset/extension revocation/tenant membership race | `tests/test_lexa_authority.py` |
| Another learner's IDs, including a shared tenant | Authority tests and real-HTTP journey |
| Response loss and identical retry; changed payload conflict | Backend/client/DOM command recovery tests |
| Completion/cancel race; restart with uncertain call | Authority/backend/provider fixtures |
| Parallel limits and worker-independent cancellation | Authority/backend quotas, leases and cancel tests |
| Hostile text/HTML/object keys; unsafe links | Contract/provider/core/interface tests |
| Anonymous reads, writes, jobs and large uploads | Authority route matrix and pre-body receive-spy checks |
| Slow or oversized authenticated body | Upload deadline/byte-limit tests |
| Explicit portable migration, duplicate IDs and orphaned banks | Contract/backend and real-HTTP DOM journey |
| Future/corrupt schema and unavailable storage | Contract/client/interface recovery checks |
| Offline account A command after B sign-in | Client/DOM account epoch and pending-command checks |
| Removed source and stale writes/job completion | Backend tombstones and authority races |
| Manual Known/undo does not certify assessment | Interface organization and science-bridge invariants |
| Cached support during assessed attempt; cancellation | `tests/test_lexa_science_bridge.py` |
| Compound evidence, delayed checks, zero time, stale goals | Existing joint-inference/planner/ladder suites in final gate |
| All twelve languages; Arabic/repeated/case/Unicode ambiguity | Registry-driven core, science, HTTP and actual-bundle DOM checks |
| Help-language and same-text source-context changes | Provider/client/interface/backend cache-binding checks |
| Backup/restore and restored credentials | Backend backup tests and integrated recovery gate |

Streaming and arbitrary backend media fetching were not added; reconnect/proxy
tests for those nonexistent features are not claimed. The UI does not turn
synthetic fixture scoring on for ordinary imported text. All human, installed
client, qualified linguistic and live-provider gates remain separate.

## Declared-limit measurements

[performance.json](performance.json) records five parsing measurements for each
of the twelve languages at the 20,000 UTF-16-unit source limit, plus initial
actual-bundle JSDOM rendering and twenty selections each for Arabic, Simplified
Chinese and French. The source fingerprint remained unchanged. On this run,
median parsing times ranged from 7.3 to 47.2 ms. The three initial DOM render
measurements ranged from 117.0 to 621.4 ms; median synchronous selection times
ranged from 36.6 to 162.3 ms. Other regression work was running concurrently.

These measurements do not include real layout, painting, mobile hardware,
assistive technology or provider/network latency. No comparison, improvement
claim or service-level performance threshold is asserted. Reproduce with a new
output path using `node docs/lexa-integration/measure-performance.mjs <new.json>`.
The receipt includes the measurement script hash and exact environment.

## Browser availability

[browser-availability.json](browser-availability.json) records the failed local
Chromium bootstrap and cloud-loopback access. A runnable Playwright acceptance
script is included as `tools/lexa_browser_acceptance.py` for a permitted browser
environment. Its full scenario was not executed here. The successful HTTP/DOM
journey must not be relabeled a real-browser or mobile visual pass.

