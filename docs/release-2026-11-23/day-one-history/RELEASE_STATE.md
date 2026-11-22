# Nabu — Day One release state

19 November 2026 · Target: Monday, 23 November 2026, America/New_York

## Authoritative work

- Repository: `https://github.com/hasan1s7/NA`
- Release branch: `release/2026-11-23-day-one`
- Remote-main baseline: `db185981be5d0009be6c62afe12f814586975b45`
- Preserved pre-existing Circuit integration: `cc9aa47f8bbc5c8a6210f92d5a29abe4e0c5db76`
- Verified implementation commit: `2dab29919d2122ecdc1a1948133d725ceb86be86`.
  The following handoff-only commit records publication/access status; use
  `git log -3 --oneline` and `git rev-parse HEAD` for the final branch head.
- No production deployment, main merge, store submission or change of audience.

This is the first of four coordinated workdays. Friday continues this checkout
and these documents. The original instruction is `DAY_ONE_PROMPT.txt`.

## Implemented today

1. A versioned account/scope workspace stores the current source revision, exact
   selection, media locator, navigation space and selected intent revision.
   Old-data migration is additive; source snapshots and evidence are retained.
2. An optional purpose form records immediate activity, destination, time
   horizon, selected minutes, modality and explanation language using the
   existing intent system. A broad destination is not required.
3. The common reader/card/Keep/return path now resumes across connected clients.
   Imported text without an authored task offers source-hidden, unscored
   rehearsal. Its transient draft is not saved or treated as a correct answer.
4. Requested practice can choose an eligible task using conditional response
   forecasts. It keeps the original rule as an explicit comparator/fallback,
   preserves direct-evidence/assistance distinctions, and records a replayable
   practice-start receipt. The target is provisional, not measured learning value.
5. Prepared interventions recheck the actual selected intent and revision at
   final evaluation/delivery. Changed goals cancel stale offers. Permission,
   source, menu, expiry and burden gates remain active.
6. The generated Android target, target-specific doctor, complete native media
   assets and query-preserving native transport establish platform build work.
   Android Share/selected-text source stages a memory-only draft after explicit
   review, with account-change clearing and an explicit language choice when
   unknown. See `PLATFORMS.md` for the still-unverified compile/install status.
7. Three explicitly synthetic Hasan/Patrick/beginner journeys exercise the
   common authenticated backend, retry-safe saving and restart. The Mandarin
   fixture is original test text, not a supplied commercial song or human result.

## Mode contract

See `MODE_CONTRACT.md`. Read/Saved/Practice remain navigation spaces. The actual
three global product-mode names could not be established from accessible sources;
`productMode` stays null. Classic explanation depth, keeping intent and the
individual/organization/destination dimensions remain separate and intact.

## Run the connected web app

Requirements: Python 3.11+, a supported Node runtime from `package.json`, and the
existing pinned Python dependencies. First-time dependency installation needs
network access. Keep the same origin and existing private data when upgrading.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt -r requirements-dev.txt
npm ci
python3 tools/build_standalone.py
python3 tools/build_circuit_extension.py
.venv/bin/python start_local.py --no-browser --port 8000
```

Open `http://127.0.0.1:8000/learn`, sign in using the existing account controls,
and choose a scene or bring your text. Set a purpose if useful, select an
expression, request available help, Keep it, and return. `/explain` is not a new
route; the existing contextual card and meaning services are reused. `/explore`
and Classic remain available. Static GitHub Pages cannot run these account APIs.

Start/health and `/learn` were exercised over actual loopback HTTP in a
disposable subprocess. That process was stopped after the check; this document
does not promise a persistent hosted preview.

## Chrome and native installation

Chrome: open `chrome://extensions`, enable Developer mode, choose Load unpacked,
and select the repository's `chrome-extension/` directory. Follow its README to
connect the extension to the same full Nabu backend/account. Highlight selectable
webpage text and use **Understand selection in Nabu**. The unpacked package was
rebuilt; installed Chrome acceptance remains blocked in this environment.

For Android/iOS commands, exact toolchain requirements and extension/browser
coverage, use `PLATFORMS.md` and `CAPABILITIES.md`. No APK, IPA or installed-device
result is being delivered as if it were tested here.

## Reproduce acceptance

```sh
.venv/bin/python tools/day_one_acceptance.py --output /tmp/nabu-day-one.json
node --test tests/circuit-day-one-model.dom.mjs
.venv/bin/python -m pytest -q tests/test_circuit_day_one.py
```

The broader release commands and exact final totals are in `EVIDENCE.md`.

## Publication and recoverable Git handoff

Publication was attempted after implementation and verification. Command-line
Git could read the public repository but could not authenticate for a push
(`could not read Username for https://github.com`). The connected GitHub account
resolved to `hasan1s7` and repository metadata reported user push/admin rights,
but the integration's actual blob-write request returned **403: Resource not
accessible by integration**. User repository rights and integration write scope
are different. No branch, commit, PR, merge or deployment was created remotely.
This was a GitHub access rejection, not an automatic approval-review rejection.
No alternative write path was attempted to bypass it.

`Nabu-Day-One.bundle` contains the unpublished preserved-Circuit and Day One
commits relative to main baseline `db185981be5d0009be6c62afe12f814586975b45`.
It restores the exact Git history without duplicating the already-published
repository. Starting from a normal clone of `hasan1s7/NA`:

```sh
git bundle verify /absolute/path/Nabu-Day-One.bundle
git fetch /absolute/path/Nabu-Day-One.bundle release/2026-11-23-day-one:refs/heads/release/2026-11-23-day-one
git switch release/2026-11-23-day-one
```

Use a clean checkout or preserve local changes before switching. With a GitHub
credential authorized to write this repository, publish the exact branch using:

```sh
git push -u origin release/2026-11-23-day-one
```

Do not force-push or merge main as part of this handoff. The accompanying handoff
file records the bundle's final commit, prerequisite and checksum.

## Concrete open dependencies

- Authoritative names/definitions/routes for the three global product modes.
- GitHub integration/credential with repository write access; the current
  integration rejects Git-data writes with 403 despite the account's own rights.
- The chosen Chinese song and permitted text/audio, including language variety;
  independently reviewed teaching material for its actual goals.
- Provider configuration for contextual meaning outside the local reviewed bank;
  arbitrary same-language explanation and conversational council remain unavailable.
- Android SDK/build tools/Java compiler/Gradle distribution and an emulator/device;
  macOS/Xcode/signing for iOS; installed desktop browser acceptance environment.
- A controlled HTTPS backend origin for connected native packages and actual
  app identifiers/signing/team association. No credential is embedded in source.
- Real Hasan/Patrick/beginner attempts and real elapsed later attempts; synthetic
  fixtures cannot establish two-day learning or readiness for all independent users.

## Ordered Friday handoff

1. Check out this release branch; read `EVIDENCE.md`, `ACCEPTANCE.md` and the
   original Friday prompt. Preserve the current working product and evidence.
2. Install the connected Chrome build on an available desktop and exercise
   selection→card→help→Keep→practice→return, account switching and reconnect.
   Use actual extension screenshots if providing evidence.
3. On available native hosts, complete compile/install and inbound capture
   acceptance. Do not treat packaged web assets as a native build. Resolve any
   toolchain/API-origin/signing failures using `PLATFORMS.md`.
4. Recover the actual mode definitions and selected Chinese song. Keep a
   monolingual beginner's immediate understanding path available without a goal.
5. Configure an authorized meaning source or author reviewed song support;
   begin consenting real learner sessions early enough for genuine later attempts.
6. Expand/scientifically validate adaptation under the Friday–Sunday plan:
   reviewed task coverage, calibrated predictions, equal-candidate comparator,
   delayed unaided outcomes and burden. Do not promote the provisional target or
   simulated results to evidence of causal benefit.
