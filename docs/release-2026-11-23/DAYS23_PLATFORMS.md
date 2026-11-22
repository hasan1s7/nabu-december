# Days Two and Three: extension and native implementation

Observed 19 November 2026. This records platform work on the continuing release
branch. The final release report owns the integrated source/build hashes and full
regression counts. No native binary, installed extension, production deployment,
store submission or human learning outcome is asserted here.

## What changed

### Chrome: actual shared-workflow routes and exact selection

The extension's restrictive API allowlist previously omitted the Day One
`workspace` and `goal` routes. The shared UI could expose these controls while
the service worker rejected their requests. The allowlist now admits:

- `GET` / `PUT` `circuit/workspace`, including its authorized tenant query.
- `POST` `circuit/goal`.
- `POST` `circuit/sources/analysis`, `revise`, `bridge` and `exposure`.

These remain concrete routes, not an arbitrary URL or method proxy. Existing
bearer-only account headers, omitted cookies, redirect rejection, connection
invalidation, no passive content scripts and no additional capture permissions
remain unchanged. Shared task capabilities and playback receipts use the
existing practice routes; the main implementation supplies those bodies.

Selected occurrences now use the actual DOM Range prefix, preserving the second
or later repeated phrase and UTF-16 offsets. The worker carries an explicit
selection range within its bounded excerpt. Context is bounded to 1,500 UTF-16
units without dropping the selected phrase or splitting surrogate pairs. A
selection longer than that bound retains its full selected text without inventing
surrounding context. Editable fields remain excluded. Whole-body cross-block
selections fall back to the deliberate selection rather than copying a larger
unrelated page body.

A hand-edited context with multiple identical matches and no precise anchor
uses the selected text alone. A stale explicit anchor is rejected. Editing the
selection or context drops the old anchor. The Understand gesture asks for a
language when its page has no supported declaration, even if an earlier capture
used a different language. Existing capture notes are not overwritten.

The extension media CSP now permits explicitly chosen HTTPS media and loopback
backend media, alongside local/blob media. Script permissions did not expand.
This makes the shared player's secure media path feasible; it does not guarantee
that a source has the correct codec, cross-origin policy, authorization or
playable asset. Arbitrary insecure HTTP playback remains outside this CSP.

### iOS: a real Share Extension source and target configurator

`mobile/ios-capture/` now contains:

- `ShareViewController.swift`: an accessible native text/link preview, explicit
  **Prepare in Nabu**, cancel, and confirmation. It accepts one plain-text/link
  item and rejects unsupported/multiple items and oversized text without
  shortening the selection. It performs no upload, OCR, microphone capture or
  background extraction.
- `NabuCaptureStore.swift`: a single app-group state file coordinated between
  the two processes. It uses complete file protection, excludes the directory
  and file from backup, binds the draft to a random key for the current account,
  and expires a share after ten minutes. An expired draft is unavailable and
  removed on the next store access; no background deletion timer is claimed.
  The one-hour account-binding window requires recent app use but is not a claim
  that the server session remains valid. The ordinary authenticated UI remains
  authoritative before intake.
- `NabuCapturePlugin.swift`: the local Capacitor `NabuCapture` bridge for account
  binding, reading and acknowledgement/deletion. No cookies, CSRF values,
  passwords or API tokens enter the shared container. Account changes invalidate
  old captures; an ID-specific acknowledgement preserves a newer share.
- `NabuBridgeViewController.swift`: registers the local plugin through the
  supported Capacitor API.

The share is written only after the learner confirms the native preview. The
learner then opens Nabu manually and chooses **Review shared text**. The existing
shared intake still requires a language and **Open my passage** before upload.
A queued share never silently replaces active practice or an unsent draft.
Changing accounts clears the pending handoff and rebinding waits for that clear.
This is an explicitly confirmed iOS handoff, not a general offline private-text
outbox. Android retains its existing memory-only pending slot.

Apple does not provide a general supported Share Extension route to force-open
its containing app. This implementation does not use responder-chain tricks or
private APIs to fake that transition. It clearly asks the learner to open Nabu.

`tools/configure_ios_capture.py`, invoked by the existing native configurator
when `NABU_IOS_APP_GROUP` is explicitly set, wires the source into an already
generated official Capacitor Xcode project. It creates the `NabuShare` app
extension target, source/resource membership, containing-app dependency and
embedding phase, activation rules, matching app-group entitlements and plugin
registration. Privacy manifests are added to both target resource phases.

The configurator is byte-idempotent on the official pinned template. It refuses
unknown custom bridge controllers, changed app-group identity without a migration,
and independently edited managed source files. It preserves unrelated project
targets/resources and app entitlements. It does not register identifiers with
Apple, assign an unverified team, create credentials or claim to sign anything.

The native entry registers the share bridge only when its actual native plugin
exists. The iOS doctor separately checks a configured app-group identifier and
the managed target/plugin file fingerprints. A successful configurator or doctor
is not a Swift compiler or device result.

## Verification observed here

The available host is Linux x86_64 with Node and a Java runtime. It has no
`javac`, Android SDK/platform/build tools, `adb`, standalone Gradle, Swift compiler,
Xcode, macOS host or controlled `NABU_API_ORIGIN`. No app-group/signing identity
was supplied. Current target doctors are saved in `DAYS23_PLATFORM_STATUS.json`.

Meaningful executable tests:

```sh
node --test tests/native-capture.test.mjs tests/days23-extension.test.mjs \
  tests/day-one-platforms.test.mjs tests/links-mobile.test.mjs \
  tests/extension.test.mjs tests/circuit-extension.dom.mjs
.venv/bin/python -m pytest -q tests/test_native_config.py tests/test_ios_capture_config.py
```

At the platform checkpoint the combined JS run passed **91 tests**. The final
Python configuration run passed **11 tests**, including the app-group-change
migration regression. A separate targeted run also passed the new unknown-page-
language Understand regression. Tests exercise delayed account-binding/clear
races, no transmission before Review,
repeated phrase offsets in all registry languages, Unicode/context boundaries,
new route restrictions and the actual official Capacitor Xcode template graph.
They do not execute UIKit, Swift, Android Java or a native device.

A separate Circuit-extension run passed its behavior checks and detected stale
generated shared files during parallel frontend implementation. Rebuild once
the shared source has settled, then require the full byte-identity test to pass:

```sh
python3 tools/build_circuit_extension.py
node --test tests/circuit-extension.test.mjs tests/circuit-extension.dom.mjs
```

Fresh actual build/launch attempts:

- `android/gradlew assembleDebug --offline` exited 1 in wrapper bootstrap while
  fetching `gradle-8.14.3-all.zip`: `java.net.SocketException: Network is unreachable`.
  No Java/SDK compilation occurred. The missing SDK/compiler are additional
  concrete prerequisites even after the wrapper distribution is available.
- Normal system-Chromium launch through Playwright aborted before loading a page:
  `process_singleton_posix.cc:297 socket() failed: Operation not permitted`,
  signal `SIGABRT`. No alternate sandbox-bypass launch was attempted. This prevents
  an installed-extension screenshot or browser acceptance claim in this runtime.
- iOS cannot compile on this Linux host. The target configurator was exercised
  in temporary official-template fixtures, not a generated/installed iOS app.

## Connected host handoff

Use the existing controlled backend and intended signing identities. Do not
substitute a static Pages site for the authenticated Nabu API.

Android, with Java 21 compiler, SDK 36/build tools, Gradle distribution and a
device/emulator available:

```sh
# Set NABU_API_ORIGIN to the actual controlled HTTPS backend origin.
npm ci
npm run mobile:release
npx --no-install cap sync android
node tools/configure_native.mjs android
node tools/mobile_doctor.mjs --platform android
cd android
./gradlew assembleDebug
```

iOS, on macOS with the required Xcode and the app's provisioned group available:

```sh
# Set NABU_API_ORIGIN to the actual controlled HTTPS backend origin.
# Set NABU_IOS_APP_GROUP to the registered group for both signed targets.
npm ci
npm run mobile:init -- ios
npm run mobile:release
npx --no-install cap sync ios
node tools/configure_native.mjs ios
node tools/mobile_doctor.mjs --platform ios
npm run mobile:ios
```

In Xcode, set the correct signing team/bundle IDs for App and NabuShare, enable
the matching provisioned app group, compile, and install on a device. The app ID
from the existing Capacitor configuration is still provisional until its owner
and signing association are confirmed.

Required installed-client checks: real selected text/link from another app;
known/unknown language; RTL/combining marks; cold and warm starts; a share while
practice or an intake draft is active; two rapid shares; cancellation and expiry;
sign-out/account switch during native preview and during Review; failed storage;
locked-device protection; offline/session expiry; source/help/Keep/practice/return;
keyboard, safe areas, VoiceOver/TalkBack, audio interruption and restart after a
confirmed save. Verify that neither the native preview nor Review uploads text.

The current iOS route covers plain text and links only. It does not claim native
media-file import, OCR, cross-app overlays or arbitrary Safari page access.
Firefox and standalone Safari extension packages remain separate later targets.

## Primary references checked

- [Capacitor v8 local iOS plugin registration](https://capacitorjs.com/docs/ios/custom-code)
- [Apple app-group data sharing and synchronization](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/ExtensionScenarios.html)
- [Apple Share Extension programming guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html)
- [Apple DTS explanation of unsupported containing-app opening workarounds](https://developer.apple.com/forums/thread/114485)
- [Chrome Side Panel API and explicit user gestures](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)

Installed pinned source/templates and observed commands establish this report's
implementation claims. The reference documentation does not verify a build or
device run.
