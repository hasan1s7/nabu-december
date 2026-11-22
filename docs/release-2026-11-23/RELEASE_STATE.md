> Historical revision record. For the current consolidated package, instructions, and acceptance status, use [CURRENT_RELEASE.md](../../CURRENT_RELEASE.md). Evidence below applies only to its stated revision.

# Nabu — repaired release candidate

20 November 2026 · America/New_York

**The additional reproduced software defects are repaired, and the frozen
candidate passes all 8 integrated gates. Full external release
acceptance remains open. GitHub is deferred.**

Continue branch `release/2026-11-23-day-one` from Day Four delivery
`67a10c12bd8b728f8caa9ed4b877040b43c77c70`.
Verified candidate: `2b200623b56aa829ba853fad9fe9fc82cc257c1b`.
Source fingerprint: `dffa189ed7e9b74c189568671620b425123239b112778aabbc90cc4c07f4b988`.
The final handoff commit only records documentation/evidence.

## Changes that matter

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


Earlier backup/recovery revocation, feedback receipts, selected-source epochs,
focus return, passed-deadline review and explicit remaining-time enforcement
remain covered. Requested help stays available independently of unsolicited
suggestion opt-in. Read/Saved/Practice are navigation; productMode remains null
until the accepted three global modes can actually be recovered.

## Exact verification

- 1,069 JavaScript tests; 211 DOM tests;
  715 Python tests, with no failed or unverified cases.
- 15,264 primary synthetic council snapshots;
  no failed case and no actual human participant.
- Clean locked JavaScript/Python dependency installs and recorded advisory
  checks; source/generated assets match the integrated run.
- Real authenticated SQLite and loopback HTTP tests, controlled browser/Chrome
  transport fixtures and separate fresh native host diagnostics.

See `EVIDENCE.md`, `BUILD_MANIFEST.json` and `closure-verification/`.
Focused test counts are not added to the full-suite totals.

## Run the recovered source

```sh
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip==26.2
.venv/bin/python -m pip install -r requirements.txt -r requirements-dev.txt -c requirements-lock.txt
npm ci
python3 tools/build_pages.py
python3 tools/build_circuit_extension.py
.venv/bin/python start_local.py --no-browser --port 8000
```

Open http://127.0.0.1:8000/learn and use existing sign-in controls. On a capable
Chrome host, load chrome-extension/ unpacked, connect to that backend, highlight
selectable page text and choose Understand selection in Nabu. No screenshot is
required for selectable text. Native assets remain explicitly offline-only
until the intended controlled HTTPS origin is configured and rebuilt.

```sh
.venv/bin/python tools/release_verify.py --output /tmp/nabu-new-verification
node tools/beta_stress.mjs --mode full --seed 20261123 --output /tmp/nabu-new-beta
.venv/bin/python tools/day_four_recovery.py --output /tmp/nabu-new-recovery.json
```

Use new result paths. Do not overwrite previous evidence. Recovery procedures
are in `DAY4_RECOVERY.md`; explicit trusted offsite references are described in
`BACKEND_CLOSURE.md`. The full-history bundle needs no prerequisite repository.

## What remains external or undefined

| Gate | Status | Exact next requirement |
| --- | --- | --- |
| exact-three-global-modes | blocked | Recover the accepted names, behavior and transitions, then implement and exercise them on applicable clients. Read/Saved/Practice remain navigation; productMode remains null. |
| controlled-https-and-source-support | blocked | Provide the intended controlled API origin and permitted provider or reviewed source-specific help/scoring assets; rebuild native assets and verify actual connected auth, meaning, feedback and media. |
| installed-chrome | blocked | Use a capable Chrome host to install the exact unpacked extension and test selection, denial, worker restart, account isolation/revocation, original playback and return. Capture actual extension evidence. |
| compiled-and-installed-android | blocked | Provide an owner-authorized licensed Android SDK 36/build-tools environment with a Java 21 compiler and the controlled backend. Compile/install and test share/capture, auth, process death, media and RTL. No SDK license was accepted here. |
| compiled-and-installed-ios | blocked | Use an Apple host and Xcode, real signing and provisioned app group; configure/build both targets, install and test share-review/import, accounts and process lifecycle. |
| device-performance-and-accessibility | pending | Measure startup, selection-to-card, save, media interaction and practice on supported devices; observe screen readers, keyboard, touch, zoom, contrast, reduced motion and original-script layout. |
| language-and-item-review | pending | Qualified reviewers must check language variety, meaning, source-specific tasks and rubrics before claiming equivalent linguistic or assessment quality across languages. |
| actual-chosen-chinese-song | blocked | Obtain the permitted actual song/audio/transcript and verified variety; prepare reviewed source-specific support/tasks and preserve each learner's stated target. |
| consented-learners-and-elapsed-outcomes | pending | Recruit only with permission/consent; observe independent own-media use and actual later unaided outcomes. Report missingness, assistance and outside practice; do not replace these with simulated time. |
| independent-offsite-recovery | blocked | Configure the intended authorized encrypted store/key and restore on an independent host. Reconcile trusted later deletions, consent/permission changes and password changes before reconnecting an older snapshot. |
| oci-image-build-and-runtime | pending | Build and run the actual Docker image with its Python 3.13 base, non-root user and persistent volume on a Docker-capable host. The isolated host check does not establish those properties. |

No GitHub operation, deployment, production mutation, store submission, legal
agreement acceptance or person-directed outreach occurred in this pass. The
daily software audit is enabled for November 23–January 17, 56 occurrences at
approximately 8 a.m. America/New_York; no future run is counted as completed.

All named council perspectives are authored fictional review lenses. No named
person participated or endorsed Nabu. The registry has 12 languages; that does
not establish every world language, equal speech/listening/scoring support or
qualified linguistic review. Synthetic evidence profiles are not proficiency
certifications. Actual human participants and measured human learning remain zero.
