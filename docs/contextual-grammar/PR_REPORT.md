# Nabu December contextual grammar — draft PR report

**Base:** `main` at `cbd427ed9f2655838d4f7c41f17d5208ba89ee05`  
**Head:** `feature/contextual-grammar-2026-11-23`  
**Status:** review-only; **not an accepted release**, deployed build, or human-learning study.

## Source paths examined

- Reader and existing help UI: `lexa/src/30-views.js`, `lexa/src/80-nabu.js`, `public/lexa-structure-view.js`, `public/lexa-core.js`.
- Owner-bound source revisions, exposed-help receipt and account state: `lexa_backend.py`, `lexa_contracts.py`, `server.py`.
- Lexama morphology and dictionary: `lexama/engine.py`, `lexama/open_dictionary.py`, `lexa_structure.py`.
- Language authority: `public/nabu-core.js` (all 12 language entries).
- Listening infrastructure: `media_services.py`, original subtitle `segments`, and device speech in `lexa/src/30-views.js`.
- Existing assessment boundaries: `circuit_exposures`, `research_observations`, current Lexa help receipts.

## Paired change 1 — implemented in source, awaiting build and runtime acceptance

Backend: `contextual_grammar.py` provides registry-driven coverage checks and an exact-UTF-16 occurrence projection. The owner-authorized `/api/lexa/documents/{id}/contextual-grammar` route enforces current document revision and source hash. Cues carry exact source offsets, evidence type, whether the evidence *requires* a construction or only *supports* a reading, and explicit explanatory provenance. Unresolved candidate readings remain visible. Unsupported occurrences abstain; no automatic morphological or syntactic evidence is fabricated.

Frontend: `public/contextual-grammar.js` and `lexa/src/80-nabu.js` add **Meaning here** inside the existing Lexa card/dialog, with target-plus-cue emphasis, optional explicit explanation, strict source checks and the existing conservative help-display receipt. Patrick's layout is not redesigned. Reader cards, authentication and product-mode definitions are not changed in this branch.

The authored source/fixtures are **draft-unreviewed**. No vetted grammar models or live source-context inference are claimed. Full `public/lexa.js`, `public/lexa.css`, offline standalone and Pages bundles have **not** been rebuilt in this environment; runtime integration therefore remains **unverified**.

## Coverage matrix

The matrix is generated from `language_registry()` and fails when any registered language lacks an authored fixture.

| Registry language | Reading meaning | Reading grammar | Listening meaning | Listening grammar | Source-audio alignment |
|---|---|---|---|---|---|
| English (en) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Arabic (ar) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Chinese (zh-CN) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| French (fr) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Russian (ru) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Spanish (es) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| German (de) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Italian (it) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Japanese (ja) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Korean (ko) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Portuguese (pt) | curated-only | curated-only | fallback | unavailable | unavailable by default |
| Turkish (tr) | curated-only | curated-only | fallback | unavailable | unavailable by default |

This is **fixture coverage**, not generalized language-grammar coverage or qualified linguistic verification. Reviewed provenance remains an acceptance gate. The three Russian contrasts have distinct occurrence-specific candidate analyses. Other authored examples target the grammatical cue applicable to the particular language.

## Paired change 2 — partial contract/instrumentation, listening frontend blocked

- `audio_alignment` returns whole **original subtitle-cue** timings only when there is exactly one provided-timing cue covering the selected span and linked source media. Estimated, edited, untimed, absent and incompatible cues abstain. It does not infer word-level timestamps.
- `lexa_context_events` is a separate bounded private interaction ledger with idempotent event IDs and exact owner/document/source-revision checks. Types include encounter, gloss, cue-highlight, explanation, assisted answer, unaided fresh-item response, caption access, replay and resume. Assistance/caption flags and response IDs are explicit.
- The existing reader emits gloss, cue highlight, explanation and time-to-resume events. Assistance does **not** update mastery, practice schedules or the authoritative learning-evidence ledger.
- No audio-first, captions-hidden listening session, reliably aligned replay control, overnight follow-up scheduler, evaluation report dashboard or learner-level randomized assignment is present. These are **not shipped** and require the audio-first flow, reliable per-span audio, and separate evaluation coordination. A short clip import feature is not a dependency.

## Verification evidence

Repository instructions and relevant test implementations were inspected. New **unexecuted** regressions were added:
- `tests/test_contextual_grammar.py` — language coverage, three Russian contrasts, source-exact cue offsets, stale-account/revision guards, Unicode, conservative subtitle timing, event idempotency and non-mastery behavior.
- `tests/contextual-grammar.test.mjs` — all-registry fixture contract, repeated forms, variants, HTML escaping, mixed scripts, UTF-16 spans and stale bindings.

**No numerical test-pass claims.** The connected GitHub tool can modify the private repository, but the container cannot resolve the private GitHub host to clone the source. No on-host Python, Node, HTTP integration, native browser, desktop/offline, Pages or human-learning acceptance has been executed here.

## Required independent acceptance

1. Run `python -m pytest -q tests/test_contextual_grammar.py tests/test_lexa_backend.py tests/test_lexa_structure.py tests/test_lexama.py` and `node --test tests/contextual-grammar.test.mjs tests/lexa-core.test.mjs tests/lexa-structure.dom.mjs` against an installed checkout.
2. Run `npm ci`, `python tools/build_lexa.py`, `python tools/build_standalone.py`, and `python tools/build_pages.py`; check generated asset identities. Execute the normal full Python, JS, and DOM test suites plus Lexa help/save and audio regression suites.
3. Use a disposable local account to verify the authenticated reader, cards, source revisions, exact cue highlighting, RTL/normalization, private event persistence and guest/offline fallback. Verify **full Python runtime separately** from the Pages static demo; no production DB or credentials.
4. Obtain qualified linguistic review for each fixture and any automatic candidates before promoting them from curated-only; test real aligned audio, captions-hidden listening and overnight fresh-item outcomes only when the necessary resources and learner protocol exist.
5. Review licensing, privacy/retention of new private logs and accessibility, and regenerate the authoritative build and release manifest only after software acceptance. Do not imply Desktop Alpha, deploy, merge or claim learner gains.

**Important:** A source branch and an open PR are not a working installed application. The current prebuilt assets are historical until explicitly rebuilt and verified.
