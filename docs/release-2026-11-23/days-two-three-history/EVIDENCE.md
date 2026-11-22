# Nabu — final Days Two and Three verification

Executed 19 November 2026. All commands ran from the continued repository root.
All test identities, passages and research outcomes are explicitly synthetic.
No human-learning, installed-device, production or store result is inferred.
Historical Day One evidence remains under `day-one-history/EVIDENCE.md`.

## Verified source

- Feature commit: `aa682e0927c48c2ef8a262d80dcf97dd9be07719`.
- Source/evaluation commit: `2c890ec0d00bb10002c1bb9bb87542387280f3f4`.
- Shared implementation hash: `e3f9a98e19af34006616f29ba46d6629d7f97cf85d67dda9acf5225b1b8f621e`.
- Continuous branch: `release/2026-11-23-day-one`.
- Day One starting head: `17a0fc516b73782e95ba55116d9417734344ce60`.

A following handoff-only commit records these results and build fingerprints.
No production source was changed after the final full runs. `BUILD_MANIFEST.json`
contains the exact source/generated-file hashes. `verification/results.json`
and raw suite logs retain commands, totals and durations.

## Final integrated regression gates

| Command | Final observed result | Time |
|---|---|---:|
| `npm test` | **1,028 passed**, zero failed/skipped |15.77s |
| `npm run test:dom` | **185 passed**, zero failed/skipped |106.15s |
| `.venv/bin/python -m pytest -q` | **676 passed**, zero failed/skipped; one existing Starlette/AnyIO deprecation warning |259.50s |
| `python3 tools/build_pages.py` | Exit 0; root/public entry byte-identical; exact CSP hashes regenerated; 2,637,021 bytes | — |
| `python3 tools/build_circuit_extension.py --check` | Exit 0; 4 shared files, 143,378 bytes exactly match | — |
| `npm run mobile:prepare` | Exit 0; complete assets, explicitly offline-only configuration | — |
| `npx --no-install cap sync android` | Exit 0; official target assets and plugins synchronized | — |
| `node tools/configure_native.mjs android` | Exit 0; source configuration, not compilation | — |
| `.venv/bin/python tools/day_one_acceptance.py --output docs/release-2026-11-23/DAYS23_BASELINE_RECHECK.json` | Three isolated synthetic profiles, retries, SQLite restart and real loopback HTTP health/learn all pass | — |
| Android/iOS doctors after final build | Exit 1/ready false for the recorded external toolchain/origin/signing dependencies; bundled assets current | — |
| `git diff --check` | Passed | — |

Focused runs overlap these suites and are not added. Earlier integration runs
also passed but are superseded by these final totals. The loopback test stopped
its subprocess and removed temporary databases. The separate browser-check
backend was also stopped after access failed.

## New behavior covered by meaningful checks

- Actual capability checks at snapshot, preparation/delivery and practice start;
  ordinary audio-allowed defaults without a renderer remain executable.
- Matching media/version/player start/end/error, replay assistance and no
  click-to-completion shortcut. Original playback pauses before a check.
- All 12 registry languages through private source → Keep → analysis → shorter
  bridge → restart/remount → original return → unscored rehearsal → correction.
- UTF-8 subtitle review, supplied timing, no request before explicit Open player,
  controller seek/speed/loop/position and source-exposure receipts.
- Old source/evidence preservation, ambiguous anchor handling, concurrent 409
  correction and exact successor recovery without losing the unsent edit.
- Multiple goal modalities, explicitly confirmed timezone/deadline persistence,
  and rejection of New York's nonexistent 2027-03-14 02:30 wall time.
- Actual adaptive help → explicit eligible check → response → original source;
  explanation/start readiness; no infinite repair loop.
- Exact matched comparison gates. The actual Camille tasks with different prompts
  are correctly refused as a matched reading/audio pair. Listening repair opens
  that failed task's own extra transcript, not another task's visible cue.
- Exposure ownership, idempotency, replay manifests, recent-support admission,
  retention timing, export/delete and bridge-to-destination relation.
- Existing account/scope/deletion/retry/migration/feedback regressions retained.
- Chrome exact repeated occurrence and route allowlist; iOS capture configuration
  against the pinned official Capacitor template and native handoff race guards.

DOM uses real shared UI/client and real ASGI/SQLite handlers where specified;
player/speech event sources are controlled fixtures. These checks do not prove
actual audibility, visual layout, VoiceOver/TalkBack or installed OS lifecycle.

## Measured bounded latency

```sh
.venv/bin/python tools/benchmark_circuit_days23.py --samples 20 --history-attempts 24 --output docs/release-2026-11-23/DAYS23_LATENCY.json
```

| History | Endpoint | 20-sample median | p95 | 1 catalogue-cache-cold sample |
|---|---|---:|---:|---:|
| Empty | Snapshot |61.38ms |78.83ms |157.96ms |
| Empty | Source analysis |3.34ms |4.26ms |51.00ms |
| 24 attempts / 130 events | Snapshot |87.34ms |104.69ms |151.57ms |
| 24 attempts / 130 events | Source analysis |3.33ms |4.41ms |55.97ms |

Python 3.12.14, Node v24.22.3, SQLite 3.53.1, Linux x86_64. This is sequential
local ASGI/SQLite/Node time on one 68-unit source, with all raw durations and
machine metadata preserved. It excludes browser/network/provider time. Source
analysis does not process learner history. No maximum-bound/concurrency/SLA
claim is made. Complete event payload/ID/readback and 130-event decision-manifest
checks verified that history was not trimmed.

## Exact and synthetic evaluation

`node tools/evaluate_days23.mjs --output docs/days23-evaluation` and
`python3 tools/plot_days23.py` produced version `days23-matched-time-v2`, seed
20261120, 15 scenarios × 192 learners × 5 policies = 14,400 matched cases. All 10
internal audit checks and 10 evaluator unit tests passed; the latter are already
inside the JavaScript total. Independent review repaired failed-delivery costs,
masked goal/capability stress, irrelevant-prerequisite reward, hidden dependence
information and a tautological missingness assertion.

Finite exact checks agree with independent enumeration to numerical precision.
The root/pattern toy's 0.0625 value uses perfect type information; it is not an
observed production gain. Five factorized same-history cases change predictions
but produce zero tested terminal-action disagreement. The stopping comparator
loses under several misspecified assumptions and is slightly below the
uncertainty heuristic on the reference net objective. Provider failure's paired
interval includes zero. Three generated plots were inspected. Details, costs,
units, limitations and raw trajectory checksum are in `DAYS23_RESEARCH.md` and
`docs/days23-evaluation/`.

## Actual platform and publication blockers

- Normal Chromium launch aborted before any page loaded: socket creation
  returned Operation not permitted, followed by SIGABRT. No installed-extension
  screenshot or mobile-width substitute was produced.
- The cloud browser could not reach `http://127.0.0.1:8766/learn`
  (`ERR_CONNECTION_REFUSED`). Its subsequent page observation was refused by
  browser URL policy. No workaround or alternate browser surface was attempted.
- Android Gradle wrapper bootstrap failed while obtaining its distribution;
  the host also lacks `javac`, Android SDK/platform/build tools and device.
  Asset synchronization is not an APK/AAB.
- Linux lacks macOS/Xcode/Swift/signing. The iOS configurator is tested against
  an official template; no real Xcode target build, simulator or IPA is claimed.
- No controlled native HTTPS backend origin or provisioned Apple app group was
  supplied. Native preparation remains explicitly offline-only.
- A fresh authorized Git blob write to `hasan1s7/NA` returned 403,
  **Resource not accessible by integration**. Read/user repo rights and
  integration write scope differ. No remote branch/ref/PR was created. This is
  not automatic approval review; no alternative write path bypassed the denial.

`DAYS23_PLATFORM_STATUS.json` records both initial failures and final doctors.
`DAYS23_PUBLICATION.json` records the actual write result. The completed local
history is preserved by the full Git bundle in the handoff, with a verified
fresh restore, exact HEAD and checksum. This file does not claim remote hosting.

## Remaining claim limits

The original complete UX Circuit deck/slide 21, the authoritative three global
mode names, the actual chosen song and real participants were not accessible.
The previous source reconciliation is retained. No theorem establishes this
product policy as optimal; authored likelihoods/costs/effects remain assumptions.
No lookup/non-click/Keep is a mastery claim, and no synthetic clock establishes
human 24/48-hour retention. Ordinary requested help remains available whenever
its actual support/provider exists; missing arbitrary-media support is explicit.
