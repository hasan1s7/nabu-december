# Nabu's connected reading experience

## What the feature does

The opt-in Circuit experience brings the existing source, evidence and decision APIs into three learner-facing spaces: **Read**, **Saved** and **Practice**. The same UI module and command adapter serve the website and the Chrome side panel. The new experience is reversible; the classic reader, translator, saved words and review tools remain available through the application shell.

The implementation consists of `public/nabu-circuit-ui.js`, `public/nabu-circuit.css` and the shared `public/nabu-circuit-client.js`. The application shell mounts a stable host at `/learn` when the learner enables the new reading flow. Chrome packages the same modules rather than maintaining a separate learner model or practice UI.

## Patrick's circuit, in the product

**Read.** An authored passage or an explicitly opened private passage stays at the center. A selected phrase opens the common context card. Help and saving update that card without replacing the passage node. The user can keep a reference, deliberately enroll it for practice, or continue reading.

**Saved.** Kept moments retain their source language, phrase, original context, keeping mode and the existing Moments return date. Returning to a saved item opens the same card and full passage. The API paginates saved records; the UI offers “Load more” rather than pretending the first page is the complete library. Classic saved-word cards are not silently migrated into this new list.

**Practice.** A short check is chosen by the backend for the current source. The source reader and its explanation card are hidden during practice, so they do not become unrecorded extra hints. Only the task's permitted source and cues appear. Opening a hidden support waits for the server's successful reveal before showing its content. A response is submitted once with its current attempt revision; its result and assistance conditions come from the server.

The four-direction ladder reports demonstrated contexts separately for reading, listening, writing and speaking. It does not display a universal mastery percentage. Assisted or dependent responses remain distinct from independent evidence. Today's practice and a later retention check are separate. Available authored scene checks currently establish a written-recognition path across all registered languages; the ladder does not pretend that selecting a language also supplies scored listening or speaking exercises.

## Nabu Lens: text selection, not screenshots

The normal path is to highlight a phrase, open it in Nabu, and retain the surrounding text. There is no screenshot requirement, screenshot permission or OCR dependency in this flow.

Inside the reader, selection is measured against the actual passage text with UTF-16 offsets. The user explicitly chooses **Open selected phrase**. The resulting intake keeps the full passage and selected range together. Selection is limited to the existing saved-excerpt bound of 600 UTF-16 units. Opening a passage accepts up to the backend's 20,000-unit source limit, with a shorter phrase selected for keeping or lookup.

The Chrome handoff is also explicit: the existing selection capture supplies text and available context. Optional source locators are forwarded only when the caller includes them. Images, scans and inaccessible document text do not acquire an invented transcript.

Authored Nabu scenes reveal their versioned explanations through the evidence-aware support route. For arbitrary text, the host can provide `onLookup`, which reuses the user's existing configured dictionary or translation service and its permission rules. Machine translations and dictionary candidates are labeled; a dictionary match is not automatic contextual disambiguation. Opening help never fabricates a scoring rubric for unreviewed material.

## Timing and control

Unsolicited help remains disabled by default. Reading preferences let the learner choose a current goal and whether Nabu may offer a small practice suggestion at a stopping point. The current UI asks the learner to identify that point with **A good place to pause**. It does not infer fatigue, attention or comprehension from scrolling, silence or time on screen.

At the pause, the UI prepares a menu and asks the backend to reconsider permission, evidence, goal and burden before committing delivery. A stale proposal for a different source is canceled instead of appearing over the new passage. The learner can take the suggestion, choose **Later**, or inspect a plain-language reason. Leaving or declining does not create a failed answer.

The service's delivery timestamp means a committed delivery command. It is not proof of screen display, attention or learning. Session limits use the client's declared session, and the backend also enforces its scope-wide minimum gap. Estimated seconds are a planning budget, not measured mental effort.

## Privacy and account changes

Unsent passage drafts, selected answers and feedback notes stay in transient UI memory. The command adapter retains ambiguous writes in memory for exact retries; it does not introduce a private-text browser outbox. Account changes abort or invalidate in-flight results and clear private panels, drafts, attempts and feedback notes. The host transport must verify the current account before presenting private responses.

Opening private material is an explicit server action. The intake form says that the text goes to the user's Nabu account; simply enabling the new experience does not upload older local passages. The existing Circuit deletion/export rules also cover command caches that contain private intake responses.

The **Send feedback** form sends a category and the learner's own note to this Nabu server. Passages, answers and credentials are not automatically attached. A separate unchecked option adds only the current space and language. A failure retains the note; account changes clear it. The form reports success only after a receipt with an ID is returned.

## Integration contract

```js
const experience = mountCircuitExperience({
  root,
  client,
  initialLanguage: 'es',
  showNavigation: false, // the web shell already has Read / Saved / Practice
  compact: false,       // true in the Chrome side panel
  onAccountRequest: openExistingAccountControls,
  onClose: returnToClassicNabu,
  onLookup: configuredLookup,
});

await experience.ready;
await experience.setSpace('saved');
```

The returned controller offers `ready`, `openSource(source)`, `setSpace(space)`, `refresh()`, `state()` and `destroy()`. `openSource` accepts an existing `{contentId, language}` or an explicitly supplied raw passage `{text, title, language, selectionStart?, selectionEnd?, origin?, sourceUrl?, seconds?}`. Do not pass an old private draft implicitly on mount.

`onLookup({text, context, language, source})` returns a real `{text, label?, provider?}` result, a `{candidates: [{meaning, sense?}], label?, provider?}` result, or an honest unavailable message. The host owns provider authorization and account checks. The UI does not invent provider output.

The client supplies catalogue, saved, intake, keep, preferences, snapshot, intervention lifecycle, attempt start, support reveal, answer, cancellation and product-feedback commands. The shared UI does not call external providers directly or calculate its own knowledge scores.

## Verification

Run:

```bash
node --test tests/circuit-experience.dom.mjs
node --test tests/circuit-client.test.mjs
python -m pytest -q tests/test_circuit_frontend_api.py
```

The learner UI DOM tests run the actual mounted module and command adapter. The HTTP transport is a test fixture, while authored catalogue data, task display, scoring, assistance and Moments projection use the real shared core. Coverage includes every registered language through source → explanation → Keep → check → saved return; Arabic selection and UTF-16 offsets; inert rendering of private HTML-like text; a long passage remaining readable until a short phrase is selected; failure to reveal help; assistance frozen at response; account-switch clearing; cancellation of a late preparation after a source change; and feedback privacy, retry and reset behavior.

On 19 November 2026, **9 learner UI DOM tests passed**. JavaScript syntax and the diff whitespace check also passed. These results refer to this shared UI, not the separate backend, client and application-shell suites.

DOM verification does not certify browser layout, actual cookies, installed-extension operation, assistive technology or human learning. Browser and HTTP verification performed by the integration owner should be reported separately. The frontend makes the policy testable; it does not establish calibrated knowledge, optimal intervention timing or improved retention.
