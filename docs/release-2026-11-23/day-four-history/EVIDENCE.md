# Nabu — final Day Four verification

Executed 19 November 2026, America/New_York. Host logs use UTC and may show
20 November. This record concerns software executed on synthetic fixtures.
No actual participant, installed device, remote deployment or elapsed human
learning result is inferred.

## Exact candidate

- Product implementation commit: `89766c84d5b427e91251ece3a1a1efd3dc75c7d4`.
- Final verifier source head: `4d6fbc5c9b31167bc33261042357367d6aa0659e`.
- Continued Days Two/Three delivery: `df23376be3a4b41ea467397912e6b9e3fe22f370`.
- Branch: `release/2026-11-23-day-one`.
- Whole non-documentation source fingerprint: `894be2544f7db29979bd130c31ef4fe7c7c2453faa250a2ccc2bdbeda1235cd3`.
- Shared decision implementation hash: `16610ed12c14eaa4542ee62d89b43e4a9922d543b5b5d6ddd96748435b730ced`.
- Policy: `ux-circuit-decision-v4`; support analysis: `bounded-support-decision-v3`.

The final handoff commit only records documentation/evidence. It does not change
verified source bytes. `BUILD_MANIFEST.json` records source/generated artifacts;
`day4-verification/results.json` records commands, exit codes, elapsed wall time,
log hashes, environment and the full source manifest. Earlier Days Two/Three
canonical files remain in `days-two-three-history/`.

## Final integrated gates

```sh
.venv/bin/python tools/release_verify.py --output docs/release-2026-11-23/day4-verification
```

| Gate | Final observed result | Gate wall time |
| --- | --- | ---: |
| `javascript` | 1039 passed; zero failed/unverified | 20.817s |
| `dom` | 190 passed; zero failed/unverified | 124.284s |
| `python` | 693 passed; zero failed/unverified | 306.332s |
| `extension_assets` | Passed, exit 0 | 0.065s |
| `baseline_http` | Passed, exit 0 | 4.837s |
| `recovery` | Passed, exit 0 | 4.079s |
| `beta_matrix` | Passed, exit 0 | 102.625s |

All **seven** required gates passed. Source bytes were unchanged before/after.
The test suites contained **1,039 JavaScript**, **190 DOM** and
**693 Python** passes. There were no failed, skipped, deselected,
cancelled, TODO, xfail or xpass cases. Python emitted one pre-existing
Starlette/AnyIO deprecation warning. Gate wall time includes process launch and
log handling; raw suite duration is retained in each log.

The verifier rejects missing/empty totals, errors, timeouts, source changes and
unverified coverage. Caller-supplied `PYTEST_ADDOPTS` cannot silently select a
smaller suite. It fingerprints nonexcluded Git inputs including new files,
Dockerfile, shell scripts and fixtures. Documentation/research/result directories
are explicitly excluded to prevent evidence hashing itself. Focused test totals
overlap the full suites and are not added.

An initial complete run is retained in `day4-initial-verification/`. Independent
handoff review then narrowed an overbroad recovery sentence to the exact tested
credential categories; passwords return to snapshot state. The final complete
verifier was rerun with that corrected report generator. No product expectation
was weakened or failed test deleted.

## Repairs and the evidence that matters

### Time allowance

A real initial beta failure selected a 15-second check when only zero or five
seconds were declared. Core eligibility now enforces explicit finite remaining
time before every comparator/adaptive choice. All twelve languages exercise
0/1/5/14/15/29/30-second boundaries. API prepare/delivery/start and replay preserve
and recheck the same value. Missing/null remains unknown; explicit zero does not
become a default. Requested help is separate from the unsolicited-help allowance.
The read-only requested-help route also respects an explicit time ceiling.

Stored pre-field prepare/start receipts were replayed with omitted/null budgets:
identities remain compatible. An explicit zero changes the command and cannot
reuse an incompatible ID. This is authored duration enforcement, not measured
elapsed study time or a claim that the chosen task teaches optimally.

### Feedback and original-source continuity

The old shared UI failed four new regressions: stale selection after same-language
source switch, editing during uncertain feedback delivery, missing practice/return
focus, and passed-deadline review. Source epochs now prevent late help on another
passage. Pending feedback holds the exact note/category/context/ID; a retry returns
the original receipt. Account changes discard private pending state.

Across all twelve languages, the generated shared UI called the actual ASGI/SQLite
backend; the test deliberately lost acknowledgement after commit, navigated and
retried. Exactly one report remained, with the same context/receipt, no automatic
passage text, and no learning response. A receipt establishes server acceptance,
not human reading. Retry memory is live-tab state, not a durable offline outbox.

Keyboard practice/return focus is registry-wide. Deadline projection adds
`none/upcoming/passed`; optional purpose review preserves the original goal/date
and never forces a retest. Actual assistive technology and visual layout remain
separate unexecuted gates.

### Local recovery and a distinct long-return test

The final populated authenticated API/SQLite drill compared **42 noncredential
tables**, **19 populated**, preserving source revisions, notes/schedules, bridges,
goals, preferences, feedback, task/scorer versions, assistance and relationships.
It rejected tested old browser sessions, extension bearer tokens, recovery codes
and public word links. Fresh sign-in can read retained records. The original
database stayed unchanged; temporary accounts/databases were removed.

Backup/restore use private validated staging, no-overwrite atomic publication,
fsync, optional trusted SHA-256, explicit connection closure and live-WAL/journal
rejection. Bad checksum, validation failure, concurrent destination and committed
WAL cases are covered. Mode 0600 is not encryption. Password hashes and account
state return to snapshot time: later password changes, account deletions,
permission changes and consent withdrawals require trusted later reconciliation.

A separately populated actual supported **v3 schema migrates to v4**, preserving
its private card/note/schedule without invented events. Owner export and distinct
Circuit-history/full-account deletion were tested; another account remains intact.

A separate controlled clock moved **2026-11-19 15:00 America/New_York →
2028-11-19 15:00**, two calendar years and **731 days**. The leap-day convention
is explicit. Historical observations/observed-time estimates stayed identical;
current provisional prediction changed, the deadline passed and a pending offer
expired. Continue required no test. A changed implementation refuses exact old
replay with 409 while retaining readable historical evidence for current inference.
This does not evaluate a new mathematical model or reconstruct an unavailable scorer.

The drill is same-host/new-directory recovery, not independent offsite disaster
recovery, human forgetting, or two years of unattended-service reliability.
Details: `DAY4_RECOVERY.md`, final `day4-verification/recovery.json`.

## Council stress: exact coverage, not invented people

Final runner: `node tools/beta_stress.mjs --mode full`, seed **20261123**.
It calls production policy, evidence/model/diagnostic modules and the actual
client adapter. `day4-verification/beta/RESULTS.json`, `PROGRAM.json` and
`cases.jsonl.gz` preserve exact outputs, provenance, hashes and limitations.

- **26** accessible authored review lenses spanning **14** risk families.
- **12** registry languages: `en ar zh-CN fr ru es de it ja ko pt tr`.
- **6** synthetic evidence profiles: unknown, beginner, developing, advanced,
  returning and heritage. They are not validated CEFR/proficiency classifications.
- **1,872** matrix histories at six checkpoints = **11,232** snapshots.
- **72** daily continuity histories across 56 dates = **4,032** snapshots.
- **15,264 primary production-core snapshots**; **zero failed cases**.
- Twelve language-specific client fault cases each exercise five transport
  contracts: stable ID, original answer, acknowledgement cleanup, account abort
  and stale private-response rejection.

The ordinary matrix routes recognition 7,808 times and explanation 3,424 times;
these are action counts, not correct answers or learning gains. Lens variants
add constraint checks. A missed response adds no success/failure. Assistance,
correlation, conflicting/duplicate identities, unsupported audio, source boundaries,
goal changes, burden, time and immutable history all have explicit assertions.

Named people did not participate or endorse Nabu. Repeated lenses are not
independent expert opinions. The accessible roster does not establish every
character in inaccessible chats, all world languages, universal linguistic quality,
actual novice-to-expert coverage, native installation or human efficacy.

The earlier matched-time research study and its null/negative findings remain in
`docs/days23-evaluation/`; its old 14,400 cases are not new Day Four outcomes.
Relevant exact regression tests are included in the current JavaScript suite.
No theorem or large synthetic total proves Nabu's policy optimal.

## Builds and platform boundaries

Before final verification, the following commands succeeded:

```sh
python3 tools/build_pages.py
python3 tools/build_circuit_extension.py
npm run mobile:prepare
npx --no-install cap sync android
node tools/configure_native.mjs android
```

Root/public HTML are byte-identical: **2,639,949 bytes** each. The final extension
check confirms four shared assets, **146,306 bytes**, exactly match. Bundled mobile
assets are current and explicitly offline-only. Android sync/configuration is not
Java compilation. Build-file fingerprints are recorded in `BUILD_MANIFEST.json`.

The final baseline launches an actual disposable uvicorn loopback HTTP server:
health and `/learn` pass. Three synthetic profiles keep separate goals, source,
retry receipts and restart/resume state. They deliberately reject unrelated
practice when an imported Mandarin fixture lacks reviewed support. No real song,
audio, participant action or new provider call is claimed.

Fresh Android and iOS doctors exit 1, `ready:false`, in
`DAY4_ANDROID_STATUS.json` / `DAY4_IOS_STATUS.json`. Android lacks controlled origin,
compiler, SDK/platform/build tools; iOS lacks origin, Apple build host/Xcode,
configured real target and provisioned app group. No APK/AAB/IPA, signed installation,
store or distribution evidence exists.

Earlier normal Chromium aborted before loading a page; cloud-browser loopback
failed and the subsequent page observation was policy-denied. No browser bypass
or new installed-Chrome pass occurred in Day Four. No mobile-web screenshot is
presented as extension evidence. Device startup/media/card/save/practice latency,
real audio, screen readers, touch, zoom and visual/RTL acceptance remain pending.
The historical `DAYS23_LATENCY.json` is local ASGI timing, not a fresh Day Four or
device benchmark. No new device performance number is claimed.

## Scheduled future audits and actual human protocol

`DAY4_SCHEDULE.json` records an enabled daily task: **56 scheduled occurrences,
November 23, 2026–January 17, 2027, around 08:00 America/New_York**. At handoff,
**zero scheduled occurrences have executed**. Each must recover/verify source,
run the canonical seed plus the actual-date sensitivity seed when different,
preserve results and report runtime/access failures. Scheduled execution, the
immediate controlled-clock audit and real learner observations are distinct.

`docs/beta-program/README.md` supplies the consent-based staged human protocol,
explicit burden/withdrawal rules, outcome/missingness handling and stop criteria.
No person was contacted/enrolled and no production experiment was activated.
The read-only manual GitHub quality workflow is prepared source, not an executed
Actions run; dispatch/runner availability remains unverified.

## Publication, recovery of this build and open gates

The fresh authorized GitHub blob write to **hasan1s7/NA** returned **HTTP403,
Resource not accessible by integration**. `DAY4_PUBLICATION.json` records it.
This is integration access denial, not automatic approval review. No remote
branch/ref/PR, merge, production deployment or store submission was created.
No alternative write path bypassed the denial.

The complete branch is delivered as `Nabu-Day-Four-Full-History.bundle`, with
exact head/checksum and recovery instructions in `Nabu-Day-Four-Beta-Handoff.html`.
The delivery procedure verifies a fresh standalone clone and object integrity;
that is not a fresh dependency installation or installed-client test. First-time
package installation needs package-registry access.

`DAY4_GATES.json` and `ACCEPTANCE.md` retain the exact blockers: accepted global
modes, controlled HTTPS/source support, installed Chrome/iOS/Android, device
performance/accessibility, qualified language review, the actual chosen song,
consented real outcomes, independent offsite recovery/reconciliation and GitHub
write scope. A fallback or synthetic pass does not close a promised external gate.
