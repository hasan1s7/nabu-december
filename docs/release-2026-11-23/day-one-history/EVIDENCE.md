# Day One verification evidence

19 November 2026. Commands below run from the repository root. All test identities,
passages and attempts are synthetic unless explicitly stated otherwise. No human
learning study, real-person account activity, production deployment or installed
native result is implied.

## Baseline and source provenance

Remote/main baseline: `db185981be5d0009be6c62afe12f814586975b45`.
Existing authorized Circuit changes were preserved as `cc9aa47f8bbc5c8a6210f92d5a29abe4e0c5db76`
before the Day One implementation. See `SOURCE_RECONCILIATION.md` for the
independent recovered archive and source fingerprints. Its old test counts are
not used as fresh evidence for this branch.

## Executed focused checks

| Command / check | Observed result | Scope |
|---|---|---|
| `node --test tests/circuit-day-one-model.dom.mjs tests/circuit-model-choice.test.mjs tests/circuit-core.test.mjs` | 31 passed before the subsequent receipt assertions; final rerun recorded below | Conditional model, rule comparator, language/assistance gates, actual UI/backend task selection |
| `node --test tests/circuit-product.dom.mjs tests/circuit-experience.dom.mjs tests/circuit-client.test.mjs` | 29 passed before final race/capture/replay additions; final rerun recorded below | Shared UI/client plus three generated-app/real-ASGI/SQLite cases |
| `.venv/bin/python -m pytest -q tests/test_circuit_day_one.py tests/test_circuit_backend.py tests/test_circuit_frontend_api.py tests/test_circuit_extension_api.py tests/test_intents.py` | 156 passed before practice-start receipt addition; final rerun recorded below | Populated migration, owner/scope, private source, goals/workspace, intents and extension facade |
| `.venv/bin/python tools/day_one_acceptance.py --output docs/release-2026-11-23/DAY_ONE_ACCEPTANCE.json` | Passed | Three isolated synthetic identities, retries, SQLite restart, actual loopback HTTP health and `/learn`; temporary DBs removed |
| Earlier platform/mobile target checks | 51 passed; five Python native-configuration checks passed | Asset hashes, native query/auth handling, target-specific requirements; superseded by final combined run |

## Final release verification

The post-integration full runs completed successfully. These are separate
suites; the focused counts above overlap and must not be added to them.

| Final command | Result |
|---|---|
| `npm test` | **988 passed**, 0 failed, 0 skipped; 15.04 seconds |
| `npm run test:dom` | **178 passed**, 0 failed, 0 skipped; 84.62 seconds |
| `.venv/bin/python -m pytest -q` | **659 passed**; 246.93 seconds; one existing dependency deprecation warning from Starlette/AnyIO |
| `python3 tools/build_pages.py` | Exit 0; standalone generated entry and root entry match; exact CSP hashes rebuilt |
| `npm run mobile:prepare` | Exit 0; complete bundled assets, explicit offline-only native configuration |
| `npx --no-install cap sync android` | Exit 0; official Android project assets/plugins synchronized |
| `node tools/configure_native.mjs android` | Exit 0; source configuration, not a compile or install |
| `python3 tools/build_circuit_extension.py --check` | Exit 0; four shared files, 99,429 bytes exactly matched |
| Post-build `tools/day_one_acceptance.py` | Three isolated cases passed; retry and restart matched; real HTTP health and `/learn` passed |
| Android/iOS target doctors | Both exit 1 / ready false for the documented external toolchain dependencies; all 24 public assets and bundle/origin checks pass |
| `git diff --check` | Passed |

A final metadata-only correction changed the runtime capability label from its
old “shadow model” description to the actual requested-practice policy. The
real UI/backend model/replay test was rerun after that label correction; no
selection, scoring, schema, frontend or bundle logic changed after the full runs.
`BUILD_MANIFEST.json` records the delivered source and generated-file hashes.

Verified implementation commit: `2dab29919d2122ecdc1a1948133d725ceb86be86`.
A subsequent documentation-only commit records the final delivery/access state.

## GitHub publication evidence

- `git push --dry-run origin HEAD:refs/heads/release/2026-11-23-day-one`
  failed because no command-line GitHub username credential was available.
- The connected account was verified as `hasan1s7`; repository metadata showed
  that user's push/admin rights on `hasan1s7/NA`.
- Creating a blob containing the finished `BUILD_MANIFEST.json` through that
  integration returned HTTP 403, `Resource not accessible by integration`.
- No remote branch/ref was created or updated, and no merge/deployment occurred.
  The current integration's write scope is an external blocker. This is not an
  automatic approval-review rejection and was not bypassed.
- The unpublished commits are delivered as a prerequisite-aware Git bundle;
  its restore verification and SHA-256 are in the accompanying handoff artifact.

Reproduction commands:

```sh
python3 tools/build_pages.py
python3 tools/build_circuit_extension.py
npm run mobile:prepare
npx --no-install cap sync android
node tools/configure_native.mjs android
python3 tools/build_circuit_extension.py --check
npm test
npm run test:dom
.venv/bin/python -m pytest -q
.venv/bin/python tools/day_one_acceptance.py --output /tmp/nabu-day-one.json
git diff --check
```

## Build/device failures actually observed

- Chromium 156 exited SIGABRT: `process_singleton_posix.cc` socket creation was
  not permitted. Packaged Playwright engines are absent. No installed-extension
  or browser screenshot was substituted for that failure.
- Android `./gradlew assembleDebug --offline` could not bootstrap its Gradle
  distribution (`java.net.SocketException: Network is unreachable`). The target
  doctor also reports missing Android SDK/build tools and `javac`. Java runtime
  alone cannot compile the app. No APK/AAB exists from this run.
- iOS requires a macOS/Xcode host absent here. The initializer reports that
  dependency; no Xcode build, simulator or IPA result is claimed.
- Native connected packaging has no controlled HTTPS API origin configured in
  this workspace. The prepared offline bundle is not evidence of native login.

## Limits of the evidence

DOM tests exercise generated application behavior with real backend requests
where specified, but do not certify visual layout, screen readers, actual media
playback, mobile keyboard/insets or device lifecycle. A task-selection difference
demonstrates that the model is connected, not that it improves learning. The
authored 0.65 challenge target and decay parameters remain provisional.

No live paid provider request, store submission, fabricated screenshot, real
learner attempt, benchmark superiority or two-day retention result was used to
close a software acceptance check. Outstanding work is in `ACCEPTANCE.md` and
the ordered Friday handoff in `RELEASE_STATE.md`.
