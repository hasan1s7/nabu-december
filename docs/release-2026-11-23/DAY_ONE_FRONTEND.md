# Day One: connected learner experience

19 November 2026. Changes extend the shared web/Chrome Circuit experience and are also included in the web payload used by native wrappers. Native builds and installation require separate platform verification.

## Implemented

- A plain-language optional purpose form writes through `/api/circuit/goal` into the **existing versioned intention records**: immediate activity, optional destination/time horizon, language, chosen modality, time budget, and meaning-language preference. It creates no learner evidence. Editing pins the intention revision that the learner opened; a conflicting edit retains the draft and offers an explicit discard/reload action.
- `/api/circuit/workspace` supplies account-scoped source/position resume and UI preferences. Goal, source, and navigation writes share a revision-checked queue and idempotent command IDs, so an older navigation receipt cannot overwrite a newly saved purpose. Failed place persistence leaves the passage open with a retry control. A changed source version is rejected instead of silently replacing the recorded revision. Goal and workspace capabilities are advertised by the server; older clients/servers retain the previous reading flow.
- Intake exposes optional original link and audio/video position in seconds. The card retains the exact selected occurrence and full source. The reader offers a safe HTTP(S) original link and the saved timestamp; it does not promise automatic transcript fetching or playback seeking.
- Arbitrary imported material offers **Practise on my own**: hide the source, write an attempt, reveal the original or request help, and return. The draft is transient and clearly labeled **unscored**. It creates no scored attempt, response event, or mastery estimate. A matching authored task is still required for a scored check.
- Lookup failures preserve context and offer retry/keeping actions. Requested lookup target language is passed to the host; original exercise prompts and support remain their versioned authored content.
- A requested practice task selected by the conditional model can show “Your previous answers help Nabu choose this check.” This is bound to the returned practice-start decision receipt and appears only when the backend confirms that its recommendation was followed. It survives assistance/answer updates without borrowing a later snapshot's reasoning. The backend remains authoritative; no calibrated learning-gain claim is displayed.
- Account changes clear purpose drafts, source URL drafts, rehearsal attempts, private source panels and pending client work. No new private-text localStorage outbox is introduced.
- Native hosts can call `stageCapture({text,title,sourceUrl,language})` after explicit review to fill the existing intake draft without any network request or automatic saving. Unknown languages require a choice; link-only shares ask for text rather than fetching a transcript. Busy loading, active practice, and an existing unsent draft are protected. **Clear this draft** discards only the local intake draft. Host/plugin transport is verified separately.

## Existing product labels preserved

The four-prompts instruction requires the existing THREE product modes to be recovered verbatim, and prohibits assuming they are navigation tabs or actor/destination combinations. No authoritative definition of those three product modes was found in this checkout. This release leaves `productMode` null and does not invent a mapping.

The following actual source labels were verified and retained:

| Existing construct | Exact values or visible labels | Source |
|---|---|---|
| Reading spaces | Read / Saved / Practice | `public/nabu-circuit-ui.js` |
| Current goal choices | Understand this piece / Make room for practice / Just browse | `public/nabu-circuit-ui.js` |
| Keeping choices | Keep for practice / Save as reference / Already familiar | `public/nabu-moment-ui.js` |
| Default explanation depth | At a glance / In depth | `public/nabu-app.js` |

## Verification

`node --test tests/circuit-experience.dom.mjs tests/circuit-client.test.mjs`

35 tests passed after the Day One additions and independent race review. Existing coverage exercises the authored source/help/Keep/check/return flow in every language from `public/nabu-core.js`. New coverage exercises private unscored rehearsal and local capture staging in all twelve registered languages, goal/meaning-language persistence, new client mount resume, safe links, failed-save recovery, goal revision conflicts, serialized goal/navigation responses, queued-goal cancellation on account change, source revision mismatches, old-client capability fallback, dispose-before-reset callbacks, purpose/draft clearing on account change, idempotent PUT retries, and decision-receipt-bound model reasoning. Unknown-language and link-only captures never open or fetch material automatically.

`python3 tools/build_standalone.py`

`node --test tests/circuit-product.dom.mjs`

The three generated-app/actual-ASGI-and-SQLite integration cases passed: (1) authored source/save/assisted response/return; (2) actual cookie-account switch; (3) private original Chinese passage with selected occurrence, URL/42-second locator, two-day purpose, twelve-minute visit, real intention/workspace linkage, Keep, unscored rehearsal, and return. The Chinese case verifies that no scored response or unrelated exercise is created. Existing guest cards remain intact.

The generated-app test uses jsdom and an IndexedDB fixture at browser boundaries. The three-case result above preceded the final source-only race review, receipt binding, and capture-staging additions; regenerate the final browser payload and rerun integration before release. It does not certify layout, installed Chrome operation, native device behavior or learning efficacy. Rebuild the final shared extension and native web assets after integration.

`node --test tests/circuit-day-one-model.dom.mjs`

The additional real-ASGI/SQLite/shared-UI integration case passed with the final practice-start receipt contract. Sixteen explicitly synthetic prior response events produce a writing recommendation where the simple-policy comparator chooses the reading task. The UI renders the real written-response field and the receipt-bound explanation, the recorded start decision replays with a matching hash, and merely opening the task leaves the response-event count at sixteen. This is a software counterexample fixture, not human learning evidence.

## Boundaries

The meaning-language preference configures a real requested lookup, subject to the existing provider configuration and consent. It does not create localized authored exercises. Source links are restored, not fetched. A self-written rehearsal is not scored or persisted. Existing private material does not acquire a human-reviewed rubric automatically. Exact global product-mode names remain an unresolved source requirement.
