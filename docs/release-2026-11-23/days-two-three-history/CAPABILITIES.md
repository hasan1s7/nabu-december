# Nabu — current capability and verification matrix

19 November 2026. Source implementation, software verification, compilation,
installation, distribution and human observation are separate statuses.
Historical Day One coverage is in `day-one-history/CAPABILITIES.md`.

## Clients

| Client | Implemented in this branch | Actual verification and remaining gate |
|---|---|---|
| Connected web | Shared Circuit with real account API/SQLite; source/card/Keep/check/return; new preparation, player and corrections | Generated-app DOM and real authenticated backend tests; loopback HTTP startup. Cloud browser could not reach the workspace; visual/screen-reader acceptance remains open |
| Chrome MV3 | Same UI; explicit selection/context; exact repeated occurrence; workspace/goal/source routes; explicit secure media | Source, API, DOM and byte-identity checks. Local Chromium aborts before page load; installed extension remains unverified |
| Android | Existing official Capacitor target and guarded ACTION_SEND/PROCESS_TEXT; regenerated web assets | Native-bridge/configuration tests. No completed Gradle/Java compile, APK, emulator or device run; SDK/compiler/distribution missing |
| iOS | Share Extension Swift sources, protected account-bound app-group handoff, explicit preparation/review, deterministic target configurator | Tests against pinned official Capacitor template. No macOS/Xcode/Swift/signing/app-group identity; no generated real target, IPA or device verification |
| Mobile web | Shared responsive UI, paste/file review, player, source return | DOM behavior only. Touch selection, safe areas, keyboard, actual speech/audio and accessibility require devices |
| Firefox/Safari | Ordinary web use remains intended | No engine-specific acceptance here; Chrome side panel is not a Firefox/Safari extension package |

## Media, evidence and delivery

| Capability | Supported route | Boundary |
|---|---|---|
| Selectable webpage text | Explicit Chrome selection with bounded context and exact UTF-16 occurrence | Restricted/editable/protected surfaces are not passively captured; no screenshot required for selectable text |
| Pasted text | Reviewable multilingual source, explicit language, selection and optional locator | At most 20,000 UTF-16 units; invalid/oversized input rejected rather than truncated |
| TXT/SRT/VTT | Local UTF-8 decoding into draft, provided subtitle timing, explicit final import | No automatic transcription; edited extracted text invalidates draft timing |
| Original audio/video file URL | User-supplied HTTPS or loopback URL, explicit Open player, seek/loop/rate, position receipts | Does not extract a webpage's protected streams; playback depends on actual codec/origin/asset availability |
| Authored scored listening | Reviewed French device-voice asset when matching installed voice is declared; actual callbacks and server acknowledgements | Synthetic voice is labeled; no other language/speaker/pronunciation coverage is inferred |
| Other authored checks | Source/task/version-matched written or choice/text response | No automatic scoring of arbitrary imports or unsupported speech |
| Private rehearsal | Hide text, transient draft, reveal/help and source return | Deliberately unscored; unsaved draft does not survive process termination |
| Contextual meaning | Existing reviewed local supports; configured provider adapters where available | No new provider or credential; unavailable coverage is explicit and preserves input |
| Source preparation | Versioned sections, timing provenance, repeated surface units, sequence novelty and missing annotations | Chinese/Japanese fallback counts letters, not words; no measured difficulty or automatic sense/prerequisite inference |
| Bridge | Actual shorter private source section and durable destination/selection/seconds/scroll | Optional authored heuristic, not proven optimal curriculum or guaranteed easier text |
| Transcript/timing correction | Immutable successor, lineage, preserved old evidence, explicit ambiguity/concurrency recovery | No retroactive reassignment of old response, source or assistance |
| Goals | Existing versioned intents, multiple modalities, original wording, confirmed absolute instant/IANA timezone | Deadline storage is not a mastery guarantee; current help ceiling is not measured total study time |
| Adaptation | Recorded difficulty changes an actual eligible support or bridge; precise matched comparisons; explicit check override | Bounded authored router plus conditional forecast comparator; causal gains remain null |
| Exact diagnostics | Finite joint updater and diagnostic action-value engine with inconclusive outcomes | Reproducible research/reference component; no invented latent psychological diagnosis in production |
| Source exposure | Account/scope/idempotent playback, lookup and reveal receipts; export/delete and replay manifest | Observation of use is not attention/comprehension; unknown outside practice remains unknown |
| Retention | Audits relevant recorded support/exposure and elapsed time | 24-hour interval and 30-minute assistance window are authored conventions, not biological independence |
| Feedback | Existing actual submission/receipt/retry flow retained | Requires connected backend; source text is not added automatically |
| Data and resume | Additive SQLite tables, old-data migration, request IDs, version conflicts, account separation, export/delete | Native offline bundle cannot synchronize without configured origin; no new hidden browser outbox |

## Language × modality coverage

The unchanged registry is `en`, `ar`, `zh-CN`, `fr`, `ru`, `es`, `de`, `it`,
`ja`, `ko`, `pt`, `tr`. Registry-driven tests cover all twelve through source
import/rendering, help availability, Keep, preparation, bridge, restart/return,
unscored rehearsal and correction. Existing authored catalogue checks also
remain tested. The common interface is not automatically localized by changing
the learning language. Mandarin's code does not classify all Chinese varieties.

| Coverage dimension | All 12 registry languages | Additional constraint |
|---|---|---|
| Text intake, original ranges, Keep and source return | Yes, software verified | Actual touch/RTL layout still needs installed clients |
| Descriptive preparation, shorter bridge and correction | Yes, software verified | Linguistic annotation status remains explicit |
| Private source-hidden rehearsal | Yes, software verified | No score or competence claim |
| Source-linked authored written checks | Existing eligible catalogue | Only the actual authored item/task, never an unrelated imported source |
| Real original media player | Shared implementation across languages | User-supplied playable asset and actual device behavior required |
| Scored listening | Not generally | Only reviewed French device-voice task currently declared executable |
| Pronunciation/speech scoring | Not supplied by this phase | Valid scorer/consent/media contract required |
| Contextual translation/explanation | Coverage-specific | Local reviewed bank or configured provider; no implied universal coverage |

## Offline and privacy boundaries

Confirmed server saves/goal/source lineage survive backend restart. Pending
source-exposure retries remain in memory and block scored submission until
acknowledged. Android inbound text is memory-only; iOS explicit handoff uses
protected backup-excluded app-group storage. iOS logical expiry is ten minutes,
with physical cleanup on the next store access, not a background timer. No auth
token enters the share container. Account changes clear private pending state.

No client is newly distributed, store-approved, production-deployed or
human-efficacy-validated by this branch. Exact toolchain failures and commands
are in `DAYS23_PLATFORMS.md` and `DAYS23_PLATFORM_STATUS.json`.
