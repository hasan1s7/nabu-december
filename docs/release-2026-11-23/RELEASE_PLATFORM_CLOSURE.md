# Platform repairs after Day Four

Observed 20 November 2026. This record covers source and packaging repairs on the
continuing release branch. The canonical release report owns the delivered
commit, regenerated-asset fingerprints and full integrated result. No installed
Chrome, Android, iOS or human outcome is inferred from these tests.

## Repairs

### Original media no longer conflicts with the web document policy

The shared player admitted explicit HTTPS source audio/video, but the generated
web document allowed only same-origin and blob media. The native document starts
from that web document, so it inherited the same contradiction. The maintained
builder now allows:

```text
media-src 'self' blob: https: http://127.0.0.1:* http://localhost:*
```

The extension already had this narrow policy. The web middleware derives its
actual response CSP from the generated document and adds `frame-ancestors
'none'`, so a separate conflicting server policy does not remain. A regression
checks the actual `/learn` response header and its HTML meta policy. Another
checks the generated standalone, web and native documents. Script origins,
inline-script hashes, connection destinations and extension capture permissions
were not broadened.

This policy permits requests; it cannot establish codec support, provider
authorization, CORS behavior, successful audio playback or device audibility.
Explicit HTTP `localhost` and `127.0.0.1` may use a different local development
port. Arbitrary remote HTTP remains outside the policy.

Literal HTTP IPv6 loopback cannot be expressed as an equivalent interoperable
CSP host-source. The shared UI therefore preserves the reference, exact text and
saved position and explains that this playback is unavailable. Native shells
likewise explain unavailable HTTP playback instead of weakening Android mixed
content or iOS transport restrictions. Native detection uses the actual
`window.NabuNative` adapter installed by `Capacitor.isNativePlatform()`, not a
user-agent guess. The frontend closure record owns those UI tests.

Reference: [W3C Content Security Policy Level 3, host-part matching](https://www.w3.org/TR/CSP3/#match-hosts).
The policy deliberately avoids relying on literal IPv6 host matching.

### A slow Chrome selection cannot replace later work

Previously, a delayed page-selection result could overwrite notes edited while
the capture was pending, or replace a newer explicit capture. A connection token
could also change without the old origin/account-only check noticing.

The service worker now records the capture operation, original draft and full
connection identity before reading the selected page. It revalidates them before
writing. A newer capture, edited draft or rotated connection discards the older
result and returns actionable guidance. The operation is reserved before the
active-tab lookup, so delayed tab lookup does not reorder deliberate gestures.
The contextual Understand route keeps its existing separate selection handoff
and does not overwrite capture notes.

These checks prevent the exercised asynchronous races. They are not a claim of
transactional compare-and-swap across all browser storage contexts. The worker
still uses explicit page selection, trusted-context storage and the existing
account-scoped transport.

The classic panel had a separate privacy defect after the worker completed: a
late capture reply, stored-draft read or initial draft load could repopulate text
after an account change had cleared the visible form. A save paused while
persisting locally could also continue with the old private payload under the
new connection. Five new actual-panel DOM regressions reproduced those failures
(including an older status response overwriting the new account label).

Those continuations now check the connection generation. Classic and Circuit API
messages bind the expected full connection, including origin and token, and the
worker rejects a changed connection before dispatch. Older messages remain
compatible with their existing account check. Audio encoding also retains its
original recording, language and connection generation; a switch/discard while
encoding cancels the upload before a request is sent, even if the new account
has already made another recording.

Draft writes use account-and-origin-scoped session slots. A delayed old-account
write cannot replace the new account's slot or expose its text when the panel
reads again. Connected accounts fail closed on unbound legacy drafts: the raw
legacy record stays untouched, new work uses its own slot, and a visible note
explains why the legacy record has not been opened/imported. Only guest use can
read an unbound legacy draft. Options still clears session storage when a
connection is deliberately replaced or removed. These are local session
boundaries, not encryption or atomic multi-context storage claims.

### Native readiness now checks the generated application itself

The native doctor previously checked the configured origin, document existence
and copied media assets. It could accept a stale or modified native document and
bridge while those checks still passed.

`mobile:prepare` now records SHA-256 fingerprints for maintained public sources,
native bridge inputs, builders, package/configuration inputs and the generated
native document. The current dependency lock is included when present; adding,
removing or changing it invalidates the record. `mobile_doctor.mjs` adds the
`bundle-fresh` check and requires a rebuild after an input or document changes.
Changing only the advertised origin cannot relabel an existing bundle built for
another backend. Legacy metadata without the new provenance requires a rebuild.

This is a source/output consistency check, not a signature, compiler result,
native installation or guarantee against someone deliberately replacing both
source and metadata. Existing media-asset and platform-specific checks remain.

## Focused verification

Before the repairs, the new policy/capture test file failed all four cases:
blocked HTTPS media, a lost edited draft, an older capture replacing a newer
one, and a token rotation missed during capture.

The following repaired capture checks passed, including the edited-draft case
over all 12 registered language scripts:

```sh
node --test --test-name-pattern='^pending capture|^a slow earlier capture|^token rotation' \
  tests/release-platform-closure.test.mjs
```

Observed result: **3 passed, 0 failed, 0 skipped**. These are service-worker VM
and controlled transport fixtures, not an installed Chrome run.

```sh
node --test tests/mobile-bundle-freshness.test.mjs \
  tests/day-one-platforms.test.mjs tests/extension.test.mjs \
  tests/days23-extension.test.mjs
```

Observed result: **34 passed, 0 failed, 0 skipped**. The six new freshness cases
cover document modification, maintained-input modification/addition, backend
relabeling and missing/inconsistent provenance. The fixture that reaches
`ready: true` explicitly supplies simulated complete platform tooling; it does
not execute a compiler. The other cases include exact repeated selections in
all registered languages, route restrictions and existing transport contracts.
Focused counts overlap the full suite and must not be added to it.

```sh
node --test tests/extension-account-races.dom.mjs \
  tests/extension.test.mjs tests/days23-extension.test.mjs
```

An initial classic-panel checkpoint passed **27 cases**. Follow-up review then
reproduced four additional failing contract cases: audio encoding across an
account switch, missing complete connection binding in the classic panel and
worker, and silent adoption of unbound legacy data. They were repaired and the
expanded final focused run was:

```sh
node --test tests/extension-account-races.dom.mjs \
  tests/release-platform-closure.test.mjs tests/extension.test.mjs \
  tests/circuit-extension.test.mjs tests/circuit-extension.dom.mjs \
  tests/days23-extension.test.mjs
```

Observed result: **52 passed, 0 failed, 0 skipped**, including generated policy
and byte-identical extension assets. The nine classic-panel cases include all
12 registered languages for late capture replies. The worker contract rejects
both changed origin and changed token for the same account before any backend
request. Controlled Chrome storage/messages and JSDOM execute the maintained
panel script; no installed extension is asserted.

Following the pinned Capacitor 8.6.2 update and native asset regeneration, the
native capture, routing, packaging and freshness JavaScript files passed **73
cases**. `tests/test_native_config.py` and `tests/test_ios_capture_config.py`
passed **11 cases**, including the actual installed CLI's official iOS project
template. The Android/iOS doctors both report `bundle-fresh: true` and still
report `ready: false` for the real inputs listed below. No configuration fixture
is counted as compilation or installation.

After all shared edits settle, regenerate once and require these checks against
the final shipped outputs:

```sh
node --test tests/release-platform-closure.test.mjs \
  tests/mobile-bundle-freshness.test.mjs tests/circuit-extension.test.mjs
.venv/bin/python -m pytest -q tests/test_release_media_policy.py
node tools/mobile_doctor.mjs --platform android --json
node tools/mobile_doctor.mjs --platform ios --json
```

The native doctors must continue reporting missing real platform/backend inputs
even when the new source consistency check passes. The integrated report records
the final regeneration and these results.

## What still requires the intended host or owner input

Fresh target-doctor checks on this Linux host returned `ready: false` for both
platforms. Node and installed Capacitor packages were detected. A Java runtime
and the Android source project exist; a Java compiler, configured Android SDK
36/platform/build tools and the intended controlled API origin were absent.
The host cannot supply macOS/Xcode, a generated iOS project or the owner's
provisioned share app group/signing identities.

A fresh attempt to determine whether Android tooling could be installed locally
confirmed OpenJDK **21.0.13** as a runtime, with no `javac`, SDK directory or
previous SDK-license state. The read-only package-cache query encountered a
permission-denied configuration file and was not retried through an alternate
route. The official JDK archive lookup returned HTTP 403 and was not bypassed.
More decisively, the [official Android Command Line Tools download](https://developer.android.com/studio#command-tools)
requires accepting the Android SDK License Agreement before download/use. No
acceptance on the owner's behalf was supplied. Installation therefore stopped
before downloading or running SDK tools, rather than auto-accepting a new
agreement. A previously licensed SDK/build host, or the owner's explicit
authorization for that agreement on the intended entity's behalf, is needed
before this installation route can proceed. Working npm-registry access does
not establish that missing SDK authorization or an Android compile result.

| Target | Minimum concrete input | Evidence still required |
| --- | --- | --- |
| Connected clients | Intended controlled HTTPS `NABU_API_ORIGIN`, actual authenticated backend and permitted source support | Rebuild against that origin and verify real sign-in, meaning, feedback receipt, media and account isolation |
| Chrome | A permitted desktop Chrome host | Install this exact unpacked package; exercise selection, denial, worker restart, connection rotation, return and original playback; capture real extension evidence |
| Android | Java 21 compiler, Android SDK 36/build tools, available Gradle distribution and device/emulator | Compile, install, and exercise capture/share, auth, process death, media, RTL and accessibility |
| iOS | macOS, supported Xcode, real signing association and provisioned app group shared by both targets | Generate/configure, compile and install both targets; exercise share review/import, account switches, process lifecycle and accessibility |

Earlier normal Chromium/cloud-browser attempts were denied by their host/runtime
before acceptance testing. They were not retried with security-bypassing flags,
alternate control routes or escalated permissions during this repair. No fake
backend, app-group identity or device result fills these external gates.

Use the platform commands in `DAYS23_PLATFORMS.md` on the intended host. A valid
bundle record helps ensure that host tests the current application; it does not
replace the host test.
