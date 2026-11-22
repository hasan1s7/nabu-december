# Nabu — integrated Days Two and Three release state

Executed 19 November 2026 · Target Monday, 23 November 2026 · America/New_York

## Authoritative work

Repository: `https://github.com/hasan1s7/NA`. Continuous branch:
`release/2026-11-23-day-one`. This extends Day One head
`17a0fc516b73782e95ba55116d9417734344ce60`, preserving Circuit commit
`cc9aa47f8bbc5c8a6210f92d5a29abe4e0c5db76` and published-main prerequisite
`db185981be5d0009be6c62afe12f814586975b45`.

Days Two/Three implementation commit: **2c890ec0d00bb10002c1bb9bb87542387280f3f4**. The later
handoff-only commit updates these canonical records and the build manifest;
`git rev-parse HEAD` identifies the exact delivered branch head. Historical
Day One records are preserved under `day-one-history/`. The complete accepted
continuation is `DAYS_TWO_THREE_PROMPT.txt`; these phase names do not imply that
calendar days or human retention intervals have elapsed.

## What a learner can now do

Bring a passage or review a UTF-8 TXT/SRT/VTT import, choose its language, request
available contextual help, deliberately Keep the occurrence, take an eligible
authored check or unscored rehearsal, and return to the original source. The
shared UI supports all twelve existing registry languages without translating
an unsupported input into an unrelated-language exercise.

New work completes the following connected paths:

1. **Executable practice.** Snapshot and start use actual client capabilities.
   The ordinary default no longer offers listening merely because audio is
   permitted. The reviewed French device-voice task requires the matching voice
   and confirmed player events. An unavailable asset has a written/reading route.
2. **Media preparation and return.** Optional source analysis describes sections,
   supplied timing, repeated forms and sequence novelty. A shorter source section
   opens as an actual bridge with a persistent destination/selection/position.
   Original audio/video file URLs use an explicit-open player with seek, speed
   and loop controls; external webpage links remain locators.
3. **Corrections that preserve history.** Transcript/timing corrections create
   immutable successors. Old saves and attempts retain their original source.
   Ambiguous anchors need deliberate repair; concurrent edits retain the draft
   and offer the actual successor reference.
4. **Help changed by evidence.** Recent recorded unaided difficulty can route
   to an actual support for the failed task. A matched support/modality contrast
   has stricter target/source/condition checks. An explicit Try the check action
   avoids trapping the learner in repeated repair. Goals, time and capabilities
   remain constraints; causal learning gain is not invented.
5. **Honest evidence.** Original-media start/stop, lookups and answer reveals
   receive private idempotent receipts. Recent exposure affects answer assistance
   and delayed-return interpretation. Non-clicks, saves, bridges and playback
   do not create scored success. Exposure export/deletion is included.
6. **Goals and client handoff.** Several modalities and an explicitly confirmed
   absolute deadline/timezone extend existing intents. Chrome's route allowlist
   and repeated-phrase selection are repaired. iOS now has Share Extension source
   and a tested target configurator; Android retains its guarded intake.

See `DAYS23_BACKEND.md`, `DAYS_TWO_THREE_FRONTEND.md` and
`DAYS23_PLATFORMS.md` for implemented contracts and limits. Source analysis is a
bounded descriptive fallback, not a reviewed parser or measured difficulty.
Arbitrary imported material still needs reviewed teaching/scoring assets before
it can produce a valid graded result.

## Run and rebuild

Use the existing Python/Node dependency versions and preserve the real database.
First-time dependency installation requires normal registry access. Restart the
backend for additive `circuit_exposures` initialization.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt -r requirements-dev.txt
npm ci
python3 tools/build_pages.py
python3 tools/build_circuit_extension.py
.venv/bin/python start_local.py --no-browser --port 8000
```

Open `http://127.0.0.1:8000/learn` and sign in through existing controls.
Classic and Explore remain available. A static Pages host cannot serve the
account, source, feedback or evidence APIs. The HTTP checks used disposable
local servers; no permanent hosted preview is promised.

Chrome: Load unpacked from `chrome-extension/`, connect to the same full backend,
then highlight selectable text and use **Understand selection in Nabu**. The
shared files are generated from `public/`; do not edit their copies independently.

Native preparation and host commands are in `DAYS23_PLATFORMS.md`. The prepared
native web bundle is explicitly offline-only until a controlled HTTPS
`NABU_API_ORIGIN` is supplied. iOS also requires its real provisioned
`NABU_IOS_APP_GROUP`, signing identities and Apple host. No APK/IPA is claimed.

## Reproduce the recorded checks

```sh
npm test
npm run test:dom
.venv/bin/python -m pytest -q
python3 tools/build_circuit_extension.py --check
.venv/bin/python tools/day_one_acceptance.py --output /tmp/nabu-days23-regression.json
node tools/evaluate_days23.mjs --output docs/days23-evaluation
python3 tools/plot_days23.py
```

Exact final totals, bounded latency observations, implementation hashes and
actual host failures are in `EVIDENCE.md` and `BUILD_MANIFEST.json`. Focused
counts overlap full suites and are not added to them. All engineering identities
and evaluation outcomes are synthetic. Human sessions were not launched.

## Publication and durable recovery

A fresh authorized Git-data write to `hasan1s7/NA` returned **HTTP 403, Resource
not accessible by integration**. Read access and the account's push/admin rights
do not grant the integration contents-write scope. This is not an automatic
approval-review rejection. No remote branch, PR, main merge, deployment or store
submission was created. `DAYS23_PUBLICATION.json` records the actual attempt.

The final handoff includes a full Git bundle of this branch, including the
published ancestors and both implementation phases. Its checksum and verified
restore commands are in the accompanying handoff. With write access restored:

```sh
git push -u origin release/2026-11-23-day-one
```

Do not force-push. The source/configuration implementation is complete for the
verified routes; installed-client acceptance and external configuration are
still separate release gates.

## Ordered Sunday priorities

1. Restore the GitHub integration's contents-write access for this exact repo
   and push the reviewed branch. Preserve the full history and check remote HEAD.
2. Configure the intended HTTPS backend and existing permitted meaning provider
   or reviewed source-specific support. Validate actual account/feedback receipts.
3. Run the installed Chrome workflow and native builds on capable hosts. Test
   real audio, accessibility, account changes, share Review/Discard, interruption
   and confirmed-save restart. Use actual client screenshots if requested.
4. Obtain the exact three global product-mode names/transitions and the actual
   chosen song/transcript/audio/variety. `productMode` remains null; navigation
   spaces are not relabeled to fabricate a mode contract.
5. Begin a consented, low-burden real-media session using separate histories and
   goals. Schedule later outcomes from actual exposure times. Retention beyond
   the handoff remains pending until that time really passes.
6. Review calibrated likelihoods, teaching effects and interruption costs before
   promoting richer experimental planning. The simulation includes losses and
   a null provider result; it does not establish stopping-policy superiority.
