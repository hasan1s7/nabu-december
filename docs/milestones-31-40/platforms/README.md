# Platform milestones 33, 37 and 38

**Status on 2026-11-21: independent repairs and software verification are complete for this work session. Installed Chrome, Android and iOS acceptance remain open.** No APK, AAB, IPA, installed extension, native device session, or accepted desktop release was produced by these checks. This record is subordinate to the candidate identity and acceptance decision in the authoritative release record; it does not promote the application to 1.18.1 Desktop Alpha.

The work began at full-history delivery commit `83865a5f0f67ac2ba8d9aaf312e70e9df850cc40` on `work/milestones-31-40`. The preceding desktop executable-source commit was `b99de210fb320d507f6c4d9331818811afb3cd3c`, fingerprint `34931119dcc48d38481fb87652e65e040046359d822595f1011f4e54a382394b`. These are baseline references, not certification of the changed files. `PLATFORM_STATUS.json` records exact maintained source hashes for the checks below. The parent candidate record and recovered-package comparison bind the final commit, generated bundles, and delivered bytes.

## Observed environment and evidence

The environment was Linux 6.18.57, x86_64, glibc 2.41; Node 24.22.3; OpenJDK 21.0.13; pinned Capacitor 8.6.2. Android SDK, `adb`, emulator, SDK manager, signing tools, Xcode, `xcrun`, Swift and Apple code signing were unavailable. A Java compiler executable was absent, but the installed JDK compiler module successfully compiled the production Java inbox. [Environment evidence](evidence/platform-environment.json) records the inventory.

| Verification | Observed result | Evidence and limits |
|---|---:|---|
| Actual extension handlers and shared native review, with explicit Chrome API/JSDOM fixtures | 76 passed, zero failed or skipped | [Final log](evidence/platform-regression-final.log). Includes six new extension regression cases and two new native review cases. No installed browser or native OS proof. |
| Native project configurators against the pinned official Capacitor Xcode template and Android fixture | 12 passed | [Final log](evidence/native-config-final.log). Checks project graph, entitlements, shared target membership, labels and safe/idempotent configuration; no Swift or Android SDK compilation. |
| Production Java inbox, all 12 registered language fixtures and independent JVM restart | 10 passed | [Exact inputs and commands](evidence/android-inbox-final/results.json), [compiler/runtime log](evidence/android-inbox-final/commands.log). Real Java compilation; the storage-failure adapter is synthetic, not Android `AtomicFile`. |
| Standard Android debug build | Blocked, exit 1 | [Build log](evidence/android-build.log). Gradle wrapper 8.14.3 was not cached; its distribution download failed with `Network is unreachable`. The Android SDK was also absent. No APK was compiled. |
| Standard iOS initialization | Blocked, exit 1 | [Initialization log](evidence/ios-initialize.log). The project tool correctly refused Linux and requested macOS with Xcode. No Xcode build or IPA exists. |
| Disposable native Chromium availability probe | Unavailable, exit -6 | [Environment evidence](evidence/platform-environment.json). Chromium 156.0.8078.79 failed to create its process-singleton socket: `Operation not permitted`. No permission bypass or installed-extension acceptance was attempted. |

The original six failing extension regression results are preserved in [chrome-baseline.log](evidence/chrome-baseline.log); their first successful repair run is [chrome-repaired.log](evidence/chrome-repaired.log). The earlier 74-check run, first Java verification, and native configuration run are retained. Later results supersede those earlier checks only for their declared scope. A maintained Python browser fixture was updated for the repaired connection behavior, but was not executed as a browser test in this environment.

## 33 — Actual Chrome selection capture

### What changed

The previous Connection handler cleared all `chrome.storage.session` content on every successful connection. That discarded unrelated account drafts, unbound legacy drafts, and uncertain save command identifiers. Connection and same-account token rotation now preserve those drafts separately. Only transient capture errors and selection handoffs are cleared. Explicit Disconnect removes the selected connection and its own scoped draft after the existing confirmation; it preserves other account scopes. Account changes select the appropriate existing draft without importing or merging another account's material.

The worker now checks actual host permission before dispatch and after a server response, rechecks connection identity across asynchronous boundaries, and invalidates in-flight results on permission removal. The transport invalidates its cached actor, and the panel invalidates stale views when authority changes. A late response cannot be shown as current private data after revocation. Revoking permission cannot undo a request already committed by the server: its original uncertain command ID remains available for reconciliation after a permitted reconnection.

Tests execute the maintained handlers with explicit fixtures for Chrome APIs. They reproduce account changes, token rotation, permission revocation before/during a request, and worker reconstruction from retained storage. Existing selection tests also cover repeated text and account/source binding. This proves specific software behavior; it does not exercise Chrome's installed selection injection, permission prompt, worker suspension or extension layout.

### Declared limitations

Unsaved extension material uses session storage. Worker recreation is a different event from closing Chrome, disabling or reinstalling the extension; users must save before ending the browser session. Capture demo evidence remains separate from installation acceptance. Source locator sanitization deliberately removes query strings and fragments except supported YouTube video identifiers. A locator therefore cannot guarantee the exact state of a query-dependent webpage or reselect an occurrence after that page changes. Backend occurrence identity is within the captured source and revision. Neither OCR nor capture from protected browser pages is promised.

### Remaining installed acceptance

Use the exact final extension directory and record its complete file digest, Chrome version, OS, installed extension ID and connected server build. Follow [the extension installation instructions](../../../chrome-extension/README.md) with a permitted test account and a controlled permitted webpage. Record both the visible selected range and server-recorded occurrence for repeated words/lines, marks, emoji and mixed direction. Complete the following on the actual installed extension:

1. Connect with the installation-specific token and real host permission. Deny and revoke permission; verify actionable state and no later private response display.
2. Exercise Capture selection, Understand selection, explicit review, saving, return and source navigation. Distinguish controls that send explicit source intake from the local draft route.
3. Rotate the token, switch account, disconnect, and reconnect while an uncertain save exists. Confirm drafts and retry IDs remain in the correct scope and no old response attaches to another account.
4. Stop/restart the service worker and repeat capture. Separately test browser closure and explain session-only unsaved data.
5. Inspect actual console/network/CSP results and any advertised media or microphone permissions. Confirm provider-disabled behavior without implying that a fixture or Capture Play/Try accepted the installation.

Required dependency: a permitted functioning Chrome installation, permitted source webpage, the consolidated server build and test accounts. None was accepted here.

## 37 — Android build, intake and process recovery

### What changed

Android's earlier native handoff lived only in process memory and was discarded on plugin destruction. A pending share could disappear when Android recreated the process. The production `NabuCaptureInbox` now stores a bounded, versioned, account-bound handoff through an app-private `AtomicFile` adapter in `getNoBackupFilesDir()`. The adapter flushes the file descriptor and reads back the expected bytes before reporting a successful write. It does not use external storage, clipboard access or a network connection.

The inbox preserves exact plain text up to 20,000 UTF-16 code units, validates malformed Unicode/control data, and bounds encoded storage to 128,000 bytes. It stores an account hash and random binding identifier, not an account credential. The current account binding is refreshed by the containing app and expires after one hour. Pending capture is available for at most ten minutes. Expiry denies review immediately when checked; expired bytes are removed at the next native access, not by a promise of a background deletion task.

Same-account recreation retains the unacknowledged share. Logout or a different account clears it. Stale JavaScript callbacks cannot bypass the account-clear/binding barrier. Successful review acknowledges the exact capture ID, so it cannot delete a newer share. Invalid replacements and simulated interrupted writes preserve the previous usable record; uncertain writes and failed deletion never report success. The UI explains a rejected replacement and offers the prior draft until its original expiry. It explains when sign-in followed by a deliberate new share is required.

The native handoff is local preparation. No content is sent or imported automatically. Explicit Review stages the existing intake form, retaining its further import confirmation and account semantics. `SEND` and `PROCESS_TEXT` accept only declared plain text. External apps do not always supply a webpage URL or occurrence locator, and Nabu does not invent one. This is app-private file storage, not a claim of separately encrypted payload storage.

### Verification boundary and remaining acceptance

The actual pure-Java implementation was compiled and exercised with exact-text fixtures for `en`, `ar`, `zh-CN`, `fr`, `ru`, `es`, `de`, `it`, `ja`, `ko`, `pt` and `tr`, checked against the registry. Tests include BOM/CRLF, combining marks, emoji, bounds, corruption, failed write/clear, account switch, expiry and exact-ID acknowledgement. A second independent JVM reopened a file created by the first and acknowledged the identical pending capture. This is software/state coverage, not linguistic quality and not Android process-death acceptance.

The Android adapter, Capacitor/Activity lifecycle and resulting package have not been SDK-compiled or installed. SDK 36/build tools, Gradle dependencies and an Android device or emulator are required. Use the documented native workflow with an authorized HTTPS backend origin, then perform the standard build and install:

```bash
npm ci
npm run mobile:init -- android
cd android
bash gradlew :app:assembleDebug --no-daemon
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Configure `NABU_API_ORIGIN` through the existing mobile preparation workflow when account-backed operation is required; an offline-only bundle does not establish native account acceptance. Record APK SHA-256, application/build labels, target/device API level, WebView version, server identity and whether the package is debug or release signed. Native versionName now derives from the canonical `release.json`/`BUILD_MANIFEST.json` application version, currently `1.18.0`; existing numeric `versionCode` stays `1`. Release signing, package ownership and a monotonic distribution build number are not accepted by this change.

Installed acceptance must verify cold and warm text sharing; process-text selection; deliberate review; first-launch/no-binding guidance; same-account process death before review; kill during writing and acknowledgement; unavailable/full storage; expiry; logout/account switch with pending work; retry after uncertain server results; original source return when a locator exists; media; keyboard/TalkBack, focus, zoom and layout. Confirm the actual no-backup policy and file access on the installed target. Preserve earlier drafts and originals when any part fails. No result from this session substitutes for these device checks.

## 38 — iOS app and Share Extension

### Existing foundation inspected and configuration improved

The maintained Swift sources already define a containing-app plugin, shared `NabuCaptureStore`, bridge controller and Share Extension. The shared app-group file uses coordinated state mutations, an atomic write, complete file protection and backup exclusion. The extension requires preview and explicit confirmation. It binds confirmation to the account observed before preview; a changed account invalidates that action. It does not carry server credentials, silently upload material, or automatically open the containing app. The app separately requires review before the existing intake flow. Source input remains bounded and a missing original locator is not invented.

No equivalent process-memory-only handoff was found in this foundation. The shared JavaScript review/account barrier and truthful local-retention copy now apply consistently to both native platforms. The native configurator now derives `CFBundleShortVersionString` and app/Share Extension `MARKETING_VERSION` from the canonical application version. It preserves `CURRENT_PROJECT_VERSION`, signing and team settings. A mismatch between canonical release and build manifest is rejected before configuration. Platform numeric build assignments and store submission remain separate decisions.

Configurator tests use the installed official Capacitor 8.6.2 Xcode template. They inspect actual target graph, embedded extension, source/resource membership, matching group entitlements, privacy resources, version settings, idempotence and refusal to overwrite unrecognized custom configuration. They do not compile Swift, resolve provisioning, open the native share sheet, or run either process.

### Remaining installed acceptance

Provide macOS/Xcode and its required SDK, an owned application identifier and registered app group, signing/provisioning for both targets, an authorized HTTPS origin and a suitable iPhone/iPad installation. On that environment, run `npm ci`, the configured mobile preparation, and `npm run mobile:init -- ios`; use `npm run mobile:ios` to configure the actual target/team and build/install. Set the existing `NABU_IOS_APP_GROUP` through the configurator to the owned group; the example identifier is not proof of registered entitlement. Record Xcode/SDK/device versions, archive/IPA digest, both target versions, build number, signatures/entitlements and backend identity without storing secrets in evidence.

Exercise the actual Share Extension with supported text and link inputs, cancellation, unsupported input, permission/entitlement failure, account switch during preview, protected-data availability, extension termination, app termination before review, pending import, expiry and exact acknowledgement. Confirm file coordination under concurrent app/extension activity and that unrelated app groups cannot read the handoff. Verify no automatic import, source return where supplied, audio/media behavior, VoiceOver/keyboard/focus/layout and platform lifecycle limitations. Installed iOS and Share Extension acceptance remain false until these results exist.

## Reproduction of independent checks

From the repository root, with pinned dependencies installed and a JDK that includes the compiler module:

```bash
node --test --test-concurrency=1 tests/milestone-platforms.dom.mjs tests/extension.test.mjs tests/circuit-extension.test.mjs tests/days23-extension.test.mjs tests/extension-account-races.dom.mjs tests/circuit-extension.dom.mjs tests/release-platform-closure.test.mjs tests/native-capture.test.mjs
python -m pytest -q tests/test_native_config.py tests/test_ios_capture_config.py
python tools/verify_android_capture_inbox.py --output /new/writable/platform-verification
python tools/configure_native.py android
```

The Java verifier refuses to overwrite its output. Use a new directory and retain both failure and repair evidence. The native configurator is a controlled source mutation; regenerate the candidate identity if it changes any packaged source. After integrating shared bridge changes, regenerate the shared standalone/extension/mobile bundles and re-run the relevant regression/package gates against that final candidate. These focused source results alone do not certify later generated bytes.

## Official platform references

Read on 2026-11-21; these describe platform constraints, not observed Nabu acceptance:

- [Chrome extension service-worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle): worker global state does not persist through worker shutdown.
- [Chrome permissions API](https://developer.chrome.com/docs/extensions/reference/api/permissions): checking current permission and observing removals are separate operations from obtaining an earlier grant.
- [Android saved state](https://developer.android.com/topic/libraries/architecture/saving-states): persistent data and process-memory state have different recovery lifetimes.
- [Android command-line build](https://developer.android.com/studio/build/building-cmdline): SDK/Gradle compilation and device installation are distinct from compiling platform-independent Java.
- [Apple app groups](https://developer.apple.com/documentation/xcode/configuring-app-groups): the containing app and extension need the registered shared entitlement and appropriate provisioning.
- [Apple Share Extension guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html): archived platform guidance for extension presentation, validation and explicit completion; current Xcode/device behavior still requires actual acceptance.

## Additional installed-browser availability observation

The separate Sky desktop launcher opened a blank Chromium window after the command-line probe had failed. Its native controls then failed with an unavailable AT-SPI provider. The cloud browser rejected `chrome://extensions` because only HTTP/HTTPS protocols are permitted, explicitly forbidding workarounds. No further route was attempted after that policy rejection. No candidate Nabu runtime, native browser version, installed extension, selection or account operation was observed through this UI. The exact observations are in [installed-browser-control-attempt.json](../evidence/installed-browser-control-attempt.json); this narrows the unavailable-environment claim without changing installed acceptance.
