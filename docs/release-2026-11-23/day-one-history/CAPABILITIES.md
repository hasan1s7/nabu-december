# Day One capabilities and observed verification

19 November 2026. A source implementation, passing test, compiled target,
installed client and distributed release are distinct statuses.

| Capability | Implemented behavior | Observed check / limit |
|---|---|---|
| Browser application | Full Python account backend plus shared Circuit `/learn`; original Classic/Explore retained | Actual HTTP startup and generated-app DOM with real ASGI/SQLite exercised. Browser visual/accessibility acceptance remains pending |
| Chrome extension | MV3 side panel, explicit selectable-text context capture, account transport, same Circuit UI/client | Packaging and DOM/API tests; no installed Chromium run in this restricted host |
| Android | Official Capacitor project, native transport/configuration, complete public assets, `ACTION_SEND`/`PROCESS_TEXT` handlers with explicit review into an unsent intake draft | JavaScript capture/ownership tests pass; no completed Java/Gradle compile/APK/device install; SDK/compiler/distribution unavailable |
| iOS | Shared bundle, native adapters and official-target initialization/configuration tooling | macOS/Xcode unavailable; no generated Xcode project/IPA/install on this host |
| Firefox / Safari | Ordinary web access is an intended target | Engines unavailable; Chrome side-panel code is not a Firefox/Safari extension package |
| Mobile browser | Responsive shared application and selection/paste routes | DOM coverage does not prove touch/keyboard/VoiceOver/TalkBack layout or real device persistence |
| Source intake | Explicit pasted text, chosen registry language, selected range, optional title/link/time | Exact version/owner validation; Unicode offsets; no protected-page access or automatic transcript fetching |
| Source persistence | Immutable account-scoped snapshots plus current-place pointer | Real SQLite restart and cross-account checks |
| Goals | Optional activity/destination/time horizon/minutes/modality/meaning language via existing intentions | Real backend, version conflicts, retries, selected-goal invalidation and deletion behavior |
| Contextual help | Existing reviewed supports/local meaning bank; existing provider adapters when configured | Availability and actionable errors explicit. No new credential, paid service or fabricated same-language explanation |
| Keep | Existing Moments reference/practice intent with original occurrence | Repeated request is idempotent; no competence inferred |
| Authored practice | Versioned eligible catalogue task, real support ordering and original scoring | All-language common authored path and account API/DOM tested; catalogue examples do not imply arbitrary-media scoring |
| Imported rehearsal | Hide original, type transient draft, reveal/ask help, return | All-language DOM and private Chinese real-backend case; deliberately unscored and not stored as a learner response |
| Model-driven choice | Conditional model routes requested tasks under provisional squared-probability loss; simple comparator remains | Real UI/backend different-choice case and replay receipt; no calibrated learning-gain, optimality or retention result |
| Unsolicited help | Off by default; existing staged preparation/delivery and permission/burden gates | Goal/permission changes cancel stale offers; no background intervention daemon |
| Feedback | Existing explicit feedback endpoint and client button remain | Existing feedback regressions retained; receipt confirms actual configured-server submission |
| Graph | Existing typed graph interfaces and evidence provenance | Workbook proposals not bulk imported; no automatic mastery transfer or validated optimal graph curriculum |
| Data handling | Existing owner/scope/auth/CSRF checks, additive workspace table, retry IDs, export/delete | Old populated database copy, account changes, revoked membership, deleted goal receipts and restart tests |

## Language coverage

The preserved registry is English (`en`), Arabic (`ar`), Mandarin Chinese
(`zh-CN`), French (`fr`), Russian (`ru`), Spanish (`es`), German (`de`), Italian
(`it`), Japanese (`ja`), Korean (`ko`), Portuguese (`pt`) and Turkish (`tr`).

All twelve retain the common source/card/help-availability/Keep/return path,
goal/workspace validation and unscored rehearsal. Scored tasks require a
versioned authored task for the selected source. Pronunciation, contextual
analysis, translated explanation, audio playback and speech assessment have
separate availability. The English interface is not translated merely because
the learning language changes. No absence of a click is mastery evidence.

## Distribution status

The release branch is the reviewable delivery. Final Git publication evidence is
recorded in `RELEASE_STATE.md`/`EVIDENCE.md`. No main merge, production deployment,
Chrome Web Store/Apple/Google store approval, signed mobile release or verified
cross-browser extension distribution is claimed. Use exact installation/build
commands and blockers in `PLATFORMS.md`.
