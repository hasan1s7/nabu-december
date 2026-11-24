# Nabu December contextual grammar — draft PR report

**Base:** `main` at `cbd427ed9f2655838d4f7c41f17d5208ba89ee05`  
**Branch:** `feature/contextual-grammar-2026-11-23`  
**Status:** partial contracts for review; not an accepted release, deployed feature, or learning study.

## Scope and ownership

Patrick owns the UX. Following Hasan's instruction, the contextual card button, dialog, cue styling, reader event emitter, and supporting handlers/import were removed. The three modified files under `lexa/src/` were restored to their exact base blobs. The HTML renderer was removed from `public/contextual-grammar.js`.

This draft now contains backend contracts, authored fixtures, a headless JavaScript helper, regression tests, and documentation. There is no active contextual grammar integration in the reader. See [UX_HANDOFF.md](UX_HANDOFF.md) for Patrick and Claude: available contracts, limitations, backend follow-up, and integration requirements without prescribed presentation.

## Contracts retained

`contextual_grammar.py` provides registry coverage checks and a UTF-16 occurrence projection over exact authored examples. The GET route in `lexa_backend.py` checks document ownership, revision, and source hash. Responses separate selected spans, evidence cues, candidate readings, meaning, optional explanation, and provenance. Cue `force` distinguishes evidence that requires a construction from evidence that supports a reading.

`public/contextual-grammar.js` retains `contextualProjection` and `checkContextual`. It does not render HTML or run from the active reader.

The separate `lexa_context_events` ledger and event POST route remain draft backend infrastructure. No new contextual receipts are emitted by the reader. An interaction receipt does not create learning evidence or update mastery.

## Coverage and limitations

The 15 fixtures cover the 12 registered codes: `en`, `ar`, `zh-CN`, `fr`, `ru`, `es`, `de`, `it`, `ja`, `ko`, `pt`, and `tr`. Coverage is checked against `public/nabu-core.js`.

For each registered language, the draft capability matrix reports reading meaning/grammar as `curated-only`, listening meaning as `fallback`, listening grammar as `unavailable`, audio alignment as `unavailable` by default, and evaluation as `fallback`. This is fixture coverage, not general grammar support or qualified linguistic review. All fixtures are `draft-unreviewed`.

The three Russian examples distinguish genitive singular after negation, nominative plural, and accusative plural in their authored occurrences. Other examples address language-specific cues. No learner gains are established.

Known contract gaps are recorded in the handoff: English-only help; one continuous target; incomplete binding and matching-boundary checks; client/server differences; unverified audio provenance; event deletion/retention and account-scoped identity issues; and client-asserted assessment flags. These require backend work before integration.

`audio_alignment` can return a single supplied subtitle-cue interval. Its current `verified-cue` label does not prove transcript/media correspondence or word-level alignment. There is no implemented audio-first session, verified replay interaction, overnight follow-up, evaluation dashboard, or learner-level randomization.

## Verification evidence

On 2026-11-23 (America/New_York), using Node v24.22.3:

```text
node --test tests/contextual-grammar.test.mjs
Baseline:             21 passed, 0 failed
After renderer removal: 21 passed, 0 failed
```

The focused suite was run against the retrieved JavaScript sources and their direct prerequisites. It checks registry coverage, fixture offsets, variants, repeated Russian forms, unknown-source fallback, Unicode/RTL spans, stale revision bindings, and tampered cues. Renderer-specific assertions were removed with the renderer.

This is not a full repository test run. `tests/test_contextual_grammar.py`, the Python/HTTP suites, full JavaScript/DOM suites, builds, browser/native/offline/Pages acceptance, and human-learning evaluation have not been executed in this update.

The restoration uses the original Git blob identities for `lexa/src/00-imports.js`, `lexa/src/80-nabu.js`, and `lexa/src/81-nabu.css`. Existing generated reader assets are unchanged from the base. No source-card data, product-mode definitions, Arabic implementation, authentication implementation, or release manifest was changed by the UX removal.

## Remaining acceptance

Complete the backend follow-up documented in the handoff, then run the normal Python, JavaScript, and DOM suites against an installed checkout. Verify auth/source isolation, saved cards, event retention, Unicode, and provider boundaries.

Patrick controls whether and how UI integration proceeds. Any future integration needs its own build and interaction acceptance, including separate full-runtime and static/offline checks. Qualified linguistic review and valid audio/evaluation resources are required before stronger grammar, replay, or learning claims.

The PR remains a draft. It has not been merged or deployed.
