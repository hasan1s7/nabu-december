# Day One platform handoff

Observed on 19 November 2026 in the Linux implementation workspace. This records
source, packaging and test evidence separately from an installed-device result.
The parent release handoff supplies the end-to-end browser/API acceptance results.

## Changes completed

- Generated the official Android project with the installed, pinned Capacitor
  CLI 8.0.0 and `@capacitor/android` 8.0.0. The generated target uses min SDK 24,
  compile SDK 36 and target SDK 36. `tools/configure_native.mjs android` applied
  Nabu icons, disabled Android backup and cleartext traffic, and retained the
  launcher. There is no signed APK/AAB or completed SDK compile.
- Fixed native packaging: the earlier bundle omitted two `moment-media` images
  and five clipart SVGs. `tools/mobile_assets.mjs` now copies all public media
  resources, including media introduced for another language, plus the explicit
  secondary-page assets. It writes a SHA-256 asset manifest. All 24 current assets
  were copied and compared with the public source tree.
- Made the mobile doctor target-specific. Android readiness no longer requires
  Xcode; iOS readiness no longer requires Android tooling. It checks the actual
  native packages, prepared assets, requested backend configuration, generated
  projects, Android compile platform/build tools, Java compiler and Xcode version.
  `--offline` is an explicit packaging choice, not evidence of working accounts.
- Preserved safe query strings in the native API bridge. The existing account
  header, CSRF header, HTTPS-origin restriction, cancellation and redirect checks
  remain in place. Invalid escaping, control characters, duplicate query keys,
  path traversal and fragments are rejected.
- Web/native and Chrome lookup hosts accept the learner's explicit explanation
  language. A request for an unavailable same-language explanation reports that
  limitation instead of silently switching languages. Private responses remain
  bound to the current account.
- Added Android `ACTION_SEND` and `ACTION_PROCESS_TEXT` handlers restricted to
  `text/plain`, using a local Capacitor plugin. A bounded selection stays in
  memory and reaches the shared intake draft only after **Review shared text**.
  Source code and executable JavaScript/DOM tests are complete; the Java target
  has not been compiled or installed in this environment.

## Observed platform matrix

| Surface | Source/build evidence | Installed acceptance |
|---|---|---|
| Web application | Shared modules and standalone build path exist; API/DOM acceptance is recorded by the parent release report | System Chromium launch is blocked by the workspace's socket restriction; no visual browser result is claimed here |
| Chrome MV3 extension | Existing local side-panel package, explicit selection intake, revocable account transport, shared Circuit client/UI; module/DOM tests exercised | A real installed extension was not exercised because Chromium could not launch |
| Android | Official Gradle project generated/configured; bounded share/selection receiver and shared-draft bridge added; packaged assets/native transport and JS handoff checked | Gradle bootstrap could not download its distribution; SDK, build tools and Java compiler are also absent. The Java capture source is uncompiled. No APK, emulator or device result |
| iOS | Bundled-web/native adapters and configuration tooling retained; Xcode host commands below | This Linux host has no macOS/Xcode; no Xcode project, IPA, simulator or device validation |
| Firefox | Standard web application is a target; this checkout has no Firefox extension adapter | Browser engine unavailable. Chrome `sidePanel` is not Firefox `sidebarAction`; no extension compatibility claim |
| Safari / iOS Safari | Standard web application is a target; Safari packaging would require a separate extension target and compatibility work | Browser engine unavailable; no Safari extension build or installed acceptance |

Native inbound sharing is distinct from exporting a card through the native
share sheet. The current Capacitor Share adapter supports outbound sharing.
Android inbound plain-text source is now present, but an installed receiver is
not verified. This checkout still has no iOS Share Extension or Safari extension
target. There is no cross-app overlay, OCR, protected-content reader, background
clipboard capture or native media-file import. The Chrome selection route
remains explicit.

## Android capture contract

`android/app/src/main/java/app/nabu/learn/NabuCapturePlugin.java` accepts only
the documented share/selection actions and MIME type. It handles cold start and
new intents through Capacitor's existing lifecycle. It accepts up to 20,000
UTF-16 units without truncating a passage, validates surrogate pairs and control
characters, and clears consumed text extras from Nabu's copy of the intent.
There is one pending slot with an opaque UUID; it becomes unavailable after ten
minutes or process destruction. A new share replaces the pending slot, never an
already opened passage or unsent intake draft. No sender-app identity or full
surrounding context is inferred: Android supplies the selected/shared text only.

`mobile/inbound-capture.mjs` validates the native payload again and exposes it
through the in-memory bridge. Availability events carry no source text. A
link-only share becomes an original-link field with an empty passage; Nabu asks
for its text/transcript and does not fetch it. Credentials in the URL authority
are rejected. Private text is never encoded into an app/deep-link URL.

`public/nabu-native-capture.js` provides a persistent **Review shared text** /
**Discard** notice. Before staging it checks the current account/session, the
same capture ID and expiry, and waits for any previous-account clear to finish.
Out-of-order native reads cannot replace a newer notice. Native input, review,
and draft staging perform no source upload, Keep, grading, or evidence write.
The learner must choose the text language and explicitly press the existing
**Open my passage** control before the normal authenticated intake request.
Active practice and existing drafts prevent silent replacement.

Account changes clear the pending slot, draft and notice. A share received
without an authenticated account is discarded with instructions to sign in and
share again; retaining anonymous shares across account selection is not yet
implemented. Source text has no new localStorage/Preferences/disk queue. These
are application behavior guarantees covered by JS tests, not an assertion that
Android or the sending app retains no copy of its own original intent.

## Commands and results

Commands run from the repository root:

```sh
node --test tests/native-capture.test.mjs tests/day-one-platforms.test.mjs tests/links-mobile.test.mjs \
  tests/circuit-extension.test.mjs tests/circuit-extension.dom.mjs \
  tests/extension.test.mjs
.venv/bin/python -m pytest -q tests/test_native_config.py
npx --no-install cap add android
node tools/configure_native.mjs android
node tools/mobile_doctor.mjs --platform android --offline --json
node tools/mobile_doctor.mjs --platform ios --offline --json
```

The platform checks cover asset round trips and stale/missing media, preservation
of native query/account context, rejection of malformed requests, platform-specific
tool requirements, transport cancellation and redirects, native configuration
idempotency, extension account/connection changes and explicit capture behavior.
They use test accounts/fixtures where indicated by the tests, not learner data.

At the platform handoff, the 51 platform/mobile checks and five native
configuration checks passed. The combined 82-check platform/extension run passed
81 checks; its remaining check detected that shared UI/client/CSS files were
being edited and the generated extension copy needed rebuilding. That was an
intermediate packaging failure, not the final release state: the parent's final
rebuild and extension byte-identity check subsequently passed. Complete final
regression outcomes belong in `EVIDENCE.md`. This is not an installed-extension
acceptance result.

After adding native inbound source, a fresh run of
`tests/native-capture.test.mjs`, `tests/day-one-platforms.test.mjs` and
`tests/links-mobile.test.mjs` passed **63 tests**; the five native configuration
checks passed again. These 63 include 12 capture tests: bounded Unicode/link
input, explicit review, no silent draft replacement, account clearing, slow
native read rejection, an asynchronous clear barrier, arrival during a review,
and manifest/plugin registration. JavaScript syntax checks passed. Java and
Android SDK execution are still blocked.

Actual Android build attempt:

```sh
cd android
./gradlew assembleDebug --offline
```

The wrapper attempted to obtain `gradle-8.14.3-all.zip` and exited with
`java.net.SocketException: Network is unreachable`. Gradle's `--offline` flag
does not eliminate the wrapper's need for an initial installed distribution.
The doctor separately found no SDK, SDK platform/build tools, or `javac`.

Actual Chromium 156 launch through Playwright exited with SIGABRT:

```text
FATAL:chrome/browser/process_singleton_posix.cc:297
socket() failed: Operation not permitted (1)
```

The packaged Playwright Chromium, Firefox and WebKit executables are absent.
No additional sandbox bypass was attempted. Responsive DOM tests are not
screenshots or installed-browser acceptance.

## Final build after shared frontend changes

Run this after the parent has finished the shared UI/client edits, so the native
and extension generated assets contain the same final source. The commands may
rebuild the generated web entry and extension package.

The final parent build has now completed `build_pages.py`, `mobile:prepare`,
`cap sync android` and `configure_native.mjs android` with exit 0. The extension
`--check` passed. Fresh target doctors were run against that final package and
saved in `platform-status.json`: both exit 1 / `ready: false` because the native
host/SDK/compiler requirements below remain unavailable. Both report that the
local bundle, all 24 media assets and offline-origin configuration are current.

```sh
npm run mobile:prepare
npx --no-install cap sync android
node tools/configure_native.mjs android
python3 tools/build_circuit_extension.py --check
node tools/mobile_doctor.mjs --platform android --offline
```

With no `NABU_API_ORIGIN`, preparation creates an offline-only bundle; connected
Circuit work requires the full account backend. Do not present that offline
build as evidence of native login or account synchronization.

## Connected Android handoff

Use Android Studio 2025.2.1 or newer with the required SDK 36/build tools and a
Java 21 compiler. Set `NABU_API_ORIGIN` to the HTTPS origin of the actual full
Nabu backend in the build environment; no placeholder backend is embedded here.
The app ID `app.nabu.learn` remains provisional until ownership and signing are
resolved. Preserve existing accounts and do not include signing keys in Git.

```sh
npm install
npm run mobile:release
npx --no-install cap sync android
node tools/configure_native.mjs android
node tools/mobile_doctor.mjs --platform android
cd android
./gradlew assembleDebug
```

Install that debug build on a device/emulator and verify account isolation,
sign-in/expiry, source intake, help, Keep, practice, original source return,
cold restart, offline retry, Arabic/RTL, long Chinese selections, keyboard and
screen insets, TalkBack, and permission revocation. Those are outstanding device
acceptance checks, not assertions based on a desktop DOM fixture.

Also exercise both Android Sharesheet **Nabu** and selection-menu **Understand
selection in Nabu**, cold and warm launches, two rapid shares, unknown-language
confirmation, an unsent draft, an active practice attempt, sign-out during
review, link-only input, and return to the originating app. The receiving source
does not claim access to surrounding text the sender did not provide.

## Generated Android tree review

The official target's source/resources and Gradle wrapper are release inputs.
Generated web assets, Capacitor configuration, Gradle build/cache directories
and SDK-local properties are ignored. The inspected candidate files contained no
keystore, signing password, private key, token, SDK-local path file or temporary
log. Signing-material ignore rules were enabled. The template's instrumented
test expected `com.getcapacitor.app`; its assertion now matches the configured
`app.nabu.learn` application ID. That test still requires an actual Android
instrumentation run. The application ID remains provisional as stated above.

## Connected iOS handoff

On macOS with Xcode 26.0 or newer and command-line tools, use the same controlled
HTTPS backend origin. Capacitor 8 creates a Swift Package Manager project by
default. The existing initializer generates and configures the official target
on that host; it intentionally refuses local iOS generation on Linux.

```sh
npm install
npm run mobile:init -- ios
npm run mobile:release
npx --no-install cap sync ios
node tools/configure_native.mjs ios
node tools/mobile_doctor.mjs --platform ios
npm run mobile:ios
```

In Xcode, set the controlled bundle ID/signing team and verify privacy-manifest
target membership and associated domains. Exercise the same source/evidence
flow, restart and separate-account checks using VoiceOver and a real keyboard
layout. The backend's Apple team ID and Android certificate fingerprints must
match the actual signed applications before verified links can be claimed.

## Primary platform references

These were checked on 19 November 2026. Installed package versions and generated
project files remain the evidence for this build; current documentation is not
proof that a specific device run succeeded.

- [Capacitor environment setup](https://capacitorjs.com/docs/getting-started/environment-setup)
- [Capacitor 8 update requirements and SPM default](https://capacitorjs.com/docs/updating/8-0)
- [Capacitor Android target](https://capacitorjs.com/docs/android)
- [Capacitor iOS target](https://capacitorjs.com/docs/ios)
- [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- [Firefox sidebarAction and Chrome incompatibility](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/sidebarAction)
- [Apple Safari extension packaging](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)
- [Apple Share Extension guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html)
- [Android receiving shared data](https://developer.android.com/develop/ui/compose/sharing/receive)
- [Android ACTION_PROCESS_TEXT and EXTRA_PROCESS_TEXT](https://developer.android.com/reference/android/content/Intent#ACTION_PROCESS_TEXT)
- [Capacitor local Android plugin registration](https://capacitorjs.com/docs/android/custom-code)


## Days Two and Three extension

The earlier Day One record above is historical. `DAYS23_PLATFORMS.md` and
`DAYS23_PLATFORM_STATUS.json` contain the current Chrome route/selection repair,
real iOS Share Extension source/configurator, exact host attempts and complete
platform commands. Final shared/native assets are rebuilt from the current
source. Compilation and installed-client rows remain open for the recorded
host/API-origin/signing dependencies. No native binary is inferred from asset
preparation or a template configuration test.
