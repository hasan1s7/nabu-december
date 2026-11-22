# Nabu — release repair verification

Executed 20 November 2026, America/New_York. Continues the delivered Day Four
head `67a10c12bd8b728f8caa9ed4b877040b43c77c70`. GitHub is deferred by the owner;
there was no publication attempt, deployment or production database change.

## Exact candidate

- Branch: `release/2026-11-23-day-one`.
- Frozen source candidate: `2b200623b56aa829ba853fad9fe9fc82cc257c1b`.
- Whole non-documentation source fingerprint: `dffa189ed7e9b74c189568671620b425123239b112778aabbc90cc4c07f4b988`.
- Decision implementation hash: `81e7c6d39f566899c00e8342bed43d866874fcb4060942265d9c8df4f33a03b3`.
- Policy: `ux-circuit-decision-v4`.
- Support analysis: `bounded-support-decision-v3`.
- Authored scorer: `support-authored-score-v2`.

The final documentation/evidence commit preserves these source bytes.
`closure-verification/results.json` records every command, exit code, wall time,
suite total, log hash, environment and source input. Prior records and raw runs
are retained under `day-four-history/`, `day4-verification/`,
`day4-initial-verification/` and `days-two-three-history/`.

## Integrated run

```sh
.venv/bin/python tools/release_verify.py --output docs/release-2026-11-23/closure-verification
```

| Gate | Actual result | Wall time |
| --- | --- | ---: |
| `javascript` | 1069 passed; zero failed/unverified | 21.446s |
| `dom` | 211 passed; zero failed/unverified | 150.785s |
| `python` | 715 passed; zero failed/unverified | 331.036s |
| `extension_assets` | Passed, exit 0 | 0.065s |
| `packaged_runtime` | Passed, exit 0 | 2.694s |
| `baseline_http` | Passed, exit 0 | 5.285s |
| `recovery` | Passed, exit 0 | 4.089s |
| `beta_matrix` | Passed, exit 0 | 100.275s |

All **8** required software gates passed. The complete suites
contained **1,069 JavaScript**, **211 DOM** and
**715 Python** passes. Source bytes were unchanged. There were
no failed, skipped, deselected, cancelled, todo, xfailed or xpassed cases.
Focused runs overlap these suites and are not added to the totals. Raw logs
retain warnings and durations; an advisory check is separate from test counts.

The verifier rejects empty totals, missing coverage, errors, timeout and source
changes. It removes caller-supplied PYTEST_ADDOPTS filtering. Documentation and
result directories do not hash themselves; source/generated code, locks, tests,
fixtures, Dockerfile and new source files remain in the source manifest.

## Repairs and reproductions

| Failure reproduced | Implemented repair | Principal evidence |
| --- | --- | --- |
| Recovery raced with old-password login or account deletion | Recheck the verified password hash inside the SQLite write transaction; keep expensive derivation outside the write lock | `tests/test_account_recovery_races.py`; original paths failed |
| Leaving Practice left a scored attempt available after seeing the source | Immediately retire the exact attempt; reconcile closure before starting another; keep reading and requested help usable | Registry-wide navigation plus real SQLite lost-acknowledgement cases |
| An uncertain answer became editable while the retry retained the old response | Lock the original response and retry identity; display only an actual receipt | Actual API commit followed by injected acknowledgement loss in every language |
| A late saved-card action started practice against a new source | Require the original account/source-open/practice operation before continuing | Old Spanish-to-Arabic continuation failed the regression |
| Invalid recognition choices or mismatched response modalities entered the model | Authored scorer v2 abstains; valid offered wrong answers remain evidence | `tests/support-response-contract.test.mjs`, all 12 languages |
| Accepted HTTPS media was blocked by generated CSP | Permit HTTPS and narrow desktop loopback HTTP; show native/IPv6 HTTP unavailability without altering the source | Generated document/header checks and 12-language platform cases |
| Extension capture, storage or audio completion crossed account changes | Generation guards, full expected connection binding, account/origin draft slots and original recording identity | Real extension scripts with controlled Chrome/DOM/message timing |
| An unbound older extension draft could be adopted by another account | Preserve the raw draft; connected accounts refuse unverifiable ownership and show a note | Legacy-draft and late-write regressions; no automatic migration into a new account |
| Packaged server omitted a required media module | Include `circuit_media.py`; execute copied final-stage inputs in an isolated directory | Auth, SQLite, catalogue, 12 decisions and five operator CLIs |
| Packaging check could ignore context exclusions, stage symlinked external inputs or overwrite a report | Honor supported ignore rules; reject unsupported syntax/stage copies/symlinks; publish without overwrite | Eight focused packaged-runtime tests |
| npm installation lacked a complete lock and pinned vulnerable native packages | Commit complete platform lock; update framework core/CLI/Android/iOS together to 8.6.2 | Fresh npm ci, imports/native transform, clean peer graph and recorded audit |
| Python stack/bootstrap had known advisories and unfrozen transitive dependencies | FastAPI 0.165.0, Starlette 1.6.0, cryptography 50.0.0, pip 26.2; exact constraints | Separate clean environment, pip check, crypto, audit and actual API tests |
| Offsite verification depended on the failed host's local status | Permit explicit separately trusted remote key + ciphertext checksum | Controlled storage with actual encrypted SQLite, malformed/checksum/size cases |
| Native readiness trusted origin metadata while assets were stale | Record and recheck maintained inputs, lockfile and generated-document fingerprints | Stale/modified/source-added/origin-relabelled cases; real doctor remains blocked for absent hosts |


Detailed records: `BACKEND_CLOSURE.md`, `SCORING_CLOSURE.md`,
`POST_DAY4_FRONTEND_REPAIRS.md`, `RELEASE_PLATFORM_CLOSURE.md` and
`CLOSURE_DEPENDENCIES.md`. The original regression cases failed before their
fixes. Valid existing behavior remains covered in the complete suites.

The scorer preserves raw observations, assistance, request identity and original
historical scoring. Reprojection names the recorded/applied rule and reports
rule, analysis, outcome and reliability changes. A malformed response contributes
no posterior observation. Genuine offered wrong answers still contribute.
Changed implementation hashes refuse exact old receipt replay while keeping
historical records readable for explicit current interpretation.

## Dependency and installation evidence

`CLOSURE_CLEAN_INSTALL.json` records a clean npm ci using the delivered complete
lockfile, native esbuild execution, JSDOM and Capacitor imports and clean npm ls.
All 25 esbuild platform variants are represented in the lock; only the current
host's variant was executed. `CLOSURE_PYTHON_INSTALL.json` records a separate new
Python environment, patched bootstrap, locked runtime/dev install, pip check,
native crypto and isolated packaged API checks.

The BEFORE and AFTER audit JSON files preserve the actual advisory results.
The recorded final npm and Python scans contain zero known advisories and no
skipped Python distributions. They establish the queried databases' findings
at this check, not absence of vulnerabilities or future security certification.
The Python lock was exercised on CPython 3.12/Linux. Browser binaries, OS/SDK
packages, store approvals and the Docker Python 3.13 base were not thereby tested.

## Packaging and platform scope

The packaged-runtime gate exercised the supported Dockerfile COPY inputs with
host Python/Node in a new temporary tree: actual FastAPI/SQLite authentication,
health, learner route, catalogue, all **12**
language decisions and **5** operator CLIs.
It validates current supported ignore rules and refuses unsupported input forms.
It does not execute Docker RUN instructions, build an OCI image, test container
permissions/volumes or provide deployment evidence.

The shared web/extension assets were rebuilt. Native preparation and Android
sync/configuration succeeded using Capacitor 8.6.2. Both fresh native doctors
verify bundle freshness and report ready:false for actual absent configuration
or tools. No APK/AAB/IPA or installed-extension result exists. Original media
decoding, screen readers, actual touch/keyboard/RTL layout and device timings
remain separate acceptance gates. Browser media/speech/message timing in tests
is controlled; loopback HTTP and SQLite executions are real.

## Recovery and long return

The integrated recovery drill compared **42**
noncredential tables, **19** populated,
retained learner/source/goal/history/feedback records and rejected tested old
browser sessions, extension tokens, recovery codes and public links. Supported
v3-to-v4 migration retains a pre-existing scheduled card. Local private staging,
atomic publication, trusted-checksum and committed-WAL cases remain covered.

A separate controlled 2026-11-19 to 2028-11-19 interval is 731 days. It preserves
historical observations while changing provisional present predictions and
deadline/offer status. It requires no compulsory check. This is not observed
human retention or two years of unattended reliability.

Passwords and account records restore to snapshot time. Trusted later deletions,
consent/permission withdrawals and password changes must be reconciled before
reconnecting an older snapshot. The new explicit-key/checksum path removes the
local-status-file dependency; it does not supply missing independent storage,
key custody, trustworthy later records or an actual independent-host drill.

## Council and future programme

Seed **20261123**, **26** authored review lenses,
**14** risk families,
**12** registry languages,
**6** synthetic evidence profiles.
The final matrix contains **1,872** histories at
[5, 7, 14, 28, 42, 60], plus **72**
daily histories and **4,032** daily snapshots:
**15,264 primary snapshots**, zero failed cases.
The exact archive, programme and source fingerprints remain in
`closure-verification/beta/`. Routing counts are not correct answers or gains.

All named council perspectives are authored fictional review lenses. No named
person participated or endorsed Nabu. The registry has 12 languages; that does
not establish every world language, equal speech/listening/scoring support or
qualified linguistic review. Synthetic evidence profiles are not proficiency
certifications. Actual human participants and measured human learning remain zero.

The enabled 56-occurrence daily task runs November 23, 2026–January 17, 2027,
around 8 a.m. America/New_York. No scheduled occurrence has run at this handoff.
The updated task recovers the latest verified durable build and does no GitHub
work. Human recruitment, experiments and later outcomes require real consent,
reviewed materials and elapsed time; no participant was contacted or enrolled.

## Remaining gates

`DAY4_GATES.json` and `ACCEPTANCE.md` give the exact remaining inputs and hosts.
No test count replaces missing mode definitions, controlled backend/provider,
licensed SDK/build hosts, real device observations, actual song permission,
qualified language review, independent recovery or consented learner outcomes.
