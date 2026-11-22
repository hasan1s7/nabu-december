# Desktop journey control acceptance

This is a coverage map, not a claim of real-browser acceptance. The executable
revision and observed results belong to `CURRENT_RELEASE.md`, the generated
manifest and this directory's final verification index. Every listed control
still requires actual browser operation, console/network/CSP inspection and the
relevant native Windows acceptance. DOM fixtures do not measure layout, browser
selection painting, device speech, media decoding or assistive technology.

## Entry points and declared states

| Surface | Meaning and useful operation | Retained software coverage | Browser acceptance |
| --- | --- | --- | --- |
| Explore `/explore` | Discovery, existing walkthrough and navigation to reading | Full regression gates; actual served shell and assets checked through HTTP | Unperformed |
| Lexa `/lexa` | Existing reader; library, paste and file intake, exact selection, requested help, notes and manual marks | Registry-bound DOM/API checks and served-bundle HTTP/DOM journey | Unperformed |
| Read `/learn`, Read space | Source intake and passage reading; `/read` remains the classic reader | Existing and new Circuit DOM/actual-ASGI checks; source identity and revision checks | Unperformed |
| Saved `/learn`, Saved space | Kept sources/excerpts and their source revisions; classic vocabulary remains `/library` | Exact-reference keep and return checks; source/history tests | Unperformed |
| Practice `/learn`, Practice space | Optional practice or explicitly unscored rehearsal, followed by return | All-12 actual-account handoff; cancellation, abandoned response, assisted answer and source revision tests | Unperformed |
| Capture demo `/capture-demo.html` | Play, Try, term lookup, Save, Familiar and Undo within a labeled concept demo | Shipping-script DOM timeline, keyboard scene navigation, reduced-motion behavior, inert hidden controls and demo-only labels | Unperformed |
| Main signup / Lexa Sign in or Account & data | Same receiving server, credentials, errors, recovery and explicit guest import | Full account/API/DOM regression; real HTTP cookies and persistent SQLite; no implicit guest merge | Unperformed |
| Build & connection `/nabu-diagnostics.html` | Match served frontend/server identity, connection, provider and backup state; export redacted diagnostics | Build identity, actual HTTP and redaction checks | Unperformed |

These are entry points and existing spaces. No product mode is added or renamed;
`productMode: null` remains unchanged. Capture demo actions are local simulation,
not browser-extension capture or a write to an account.

## Help and assistance

Source language and declared variety describe the material. System language
selects interface copy. Help language selects the requested explanation language.
Changing interface language alone must not cancel a request explicitly made in
another explanation language.

| Existing control | Available state | Unavailable or failed state | Attachment/evidence boundary |
| --- | --- | --- | --- |
| Generate term card / prepare missing cards | Explicit requested batch within the existing size bounds | Sign in/configure the supported provider; keep reading, bundled lookup, notes and marks available | Exact UTF-16 occurrence, source revision and requested explanation language; generated and unreviewed |
| Scribe analysis | Explicit analysis of the selected term, line or passage | Specific request error and retry/inspection; existing valid annotations remain readable | Reject stale or mismatched source/range metadata; imported/manual legacy content is labeled unverified |
| Scribe question | User-supplied question against the current selected context | Retain the question on failure where its originating account/source still applies | Answer is assistance, not assessment; no unrelated-source answer is applied |
| Generate missing line translations | Explicit bounded line batch | Preserve receipt and explain provider/format/request failure | Preserve provenance on each generated translation; validate the full batch before changing the snapshot |
| Inspect / reconcile / run / apply generation | Show the exact queued, running, completed, failed or cancelled receipt; run/apply only when valid | Unknown acknowledgements remain unresolved; inspection does not dispatch a second paid request | Job, account epoch, source revision, range and preferences must agree; late running polls cannot undo acknowledged cancellation |
| Cancel generation | Cancel current request; keep its receipt | Explain uncertain cancellation and allow reconciliation | Cancellation does not create a learner failure or erase provider-cost uncertainty |
| Device speech / source media | Uses an available browser voice or explicitly supported media reference after interaction | Explain missing voice, unavailable media or dependency; preserve reading | Device speech is not aligned source audio or pronunciation assessment; remote media is not automatically transcribed |
| Optional practice / show source | Unreviewed import stays unscored; an actually reviewed task/rubric may use the existing assessment path | Unsupported task is rejected; cancellation and interrupted attempts remain unresolved/open as applicable | Revealed assistance, manual marks, observation and scored outcomes remain distinct |

Enabled-provider software checks use deterministic, explicitly labeled fixtures
through the real backend. They establish request/response/attachment behavior,
not live-provider availability, linguistic accuracy or assessment validity.
Provider-disabled operation is exercised separately. Real-browser control
acceptance must include enabled, unavailable, pending, completed and failed
states, not only the successful fixture path.

## Exact remaining browser procedure

Recover the delivered ZIP into the target Windows environment and record its
manifest, SHA-256, OS, browser/profile, viewport, zoom and origin. Use consenting
synthetic accounts and fixtures. Exercise every row above with keyboard and
pointer; retain console errors, failed requests, CSP reports and screenshots
without credentials or learner material. Include import limits, repeated text,
Arabic marks and mixed direction, emoji, long sources, correction, pending saves,
reload, account change and return. Complete the Windows and performance
protocols before assigning platform acceptance. Record failures and fixes against
new identities; an older pass does not certify modified bytes.
