# Day Four — shared frontend reliability and beta feedback

Executed 19 November 2026 (America/New_York). Continues source head
`df23376be3a4b41ea467397912e6b9e3fe22f370`. Test learners, text and network
faults below are software fixtures, not real participants or elapsed learning.

## Concrete failures reproduced and repaired

Four new targeted regression tests failed on the previous shared UI before the
repairs. They now pass:

| Reproduced defect | Implemented behavior | Evidence |
| --- | --- | --- |
| Feedback remained editable while a send was pending, then acknowledgement cleared the entire field; the retry's optional context could change after navigation | Keep an explicit request ID and exact note/category/optional context in memory until acknowledgement. The pending note is read-only, context/category locked, and the same report can be retried after closing feedback and continuing reading. Definite validation/auth/conflict rejection unlocks correction; uncertain delivery retains the original request. | A controlled response loss after a committed write; exact request identity/context survives navigation; real server returns the original receipt. |
| A selected-phrase intake resolving after another passage opened in the same language could automatically open help on that newer passage | Check both account epoch and the exact source-operation epoch before opening requested help or restoring scroll. A stale selection cannot trigger a new source's read-only attempt or support. | Deferred selected-phrase intake, newer same-language source, then stale completion. No new lookup/attempt/help is opened. |
| Starting a check hid the focused reading control and left keyboard focus on the document body; leaving could keep focus in hidden practice | Focus the newly visible practice/rehearsal heading, then the original visible phrase/title on explicit return. Use `preventScroll` so focus restoration does not override the preserved reading position. | Registry-driven check/return test for all twelve languages; no response event created by navigation. |
| An old explicit goal deadline appeared as an ordinary current deadline without a review cue | Display the backend's additive `deadlineStatus: passed` with an optional **Change my purpose** invitation. Reading continues normally; activity/history remain unchanged and no test starts. | Passed-deadline projection fixture, unchanged activity, normal reading, explicit editor focus, zero goal mutation or practice-start calls. |

Feedback now also restores focus to its trigger on explicit close, shows the
actual receipt reference only after a valid server acknowledgement, and provides
a local live status for pending/error states. It sends no passage, answer or
automatic diagnostic attachment. Optional context remains only the current
space and language from the original submission. An account reset clears the
pending report, its input lock, text, status and checkbox; late old-account
responses cannot restore them.

The report receipt remains an ordinary server identifier, not evidence of a
human reading the report. An unconfirmed note is kept **only in the live tab**;
closing the process can discard that retry state. Closing the feedback section
continues reading without claiming to cancel a request that may have arrived.

## Verification performed

Command:

```sh
node --test --test-concurrency=1 tests/circuit-experience.dom.mjs tests/circuit-days23.dom.mjs tests/circuit-client.test.mjs
```

Observed: **47 passed, 0 failed, 0 skipped**, 32.03 seconds. The focused group
overlaps the final JavaScript/DOM suites and must not be added to their totals.

The new feedback integration check mounts the real shared UI/client against
the authenticated ASGI handlers and SQLite database. It iterates the registry
`en`, `ar`, `zh-CN`, `fr`, `ru`, `es`, `de`, `it`, `ja`, `ko`, `pt`, `tr`, drops
the first acknowledgement **after** the server has committed each report, changes
the active reading space, and retries through the interface. All twelve produce
exactly one stored report each, the same request ID and receipt on both sends,
the original optional language/space, no private-source marker in the feedback
listing, and no learning-response events.

The same focused run retains the existing full-registry authored help/check and
private intake/preparation/bridge/restart/rehearsal/correction flows, failed help
reveal, assistance ordering, account reset, stale proposal cancellation, actual
backend deadline persistence, explicit support-based repair, audio callback
gating and source-exposure checks. Media callbacks remain controlled fixtures.

## Files changed

- `public/nabu-circuit-ui.js`
- `tests/circuit-experience.dom.mjs`
- `tests/circuit-days23.dom.mjs`

The shared source must be regenerated into web/extension/native assets by the
release integration. No generated copy was independently edited in this slice.

## Verification boundaries

The common layout already contains logical-direction spacing, original-script
`lang`/`dir` attributes, labeled form controls, visible focus styling and reduced
motion CSS. Source inspection and DOM focus tests do not certify actual layout,
contrast, zoom, touch selection or screen-reader announcements. Native audio,
VoiceOver/TalkBack, installed Chrome service-worker lifecycle, mobile background
or process termination and actual device distribution remain separate gates.

This work does not invent the unresolved three-mode taxonomy, add a translation
provider, grade arbitrary imported media, infer mastery from silence or saving,
or claim real people beta tested the app.
