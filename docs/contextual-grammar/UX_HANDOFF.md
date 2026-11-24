# Contextual grammar: handoff for Patrick and Claude

## Ownership

```yaml
handoff_version: 1
ux_owner: Patrick
audience: [Patrick, Claude]
status: draft_contracts_only
active_reader_integration: false
presentation_decisions: Patrick
```

Hasan's instruction: Patrick owns the UX. This branch supplies data contracts and engineering notes. It does not prescribe placement, layout, copy, highlighting, controls, or a listening flow. Do not automatically restore the removed interface during a build or subsequent implementation.

The product objective remains occurrence-specific understanding, with the smallest useful evidence and an easy return to the source. Patrick decides how that fits the existing experience.

## What was removed

The contextual import, card button, dialog content, cue styles, click handlers, close behavior, and reader event emitter were removed. These files are restored to the exact PR base (`cbd427ed9f2655838d4f7c41f17d5208ba89ee05`):

- `lexa/src/00-imports.js`
- `lexa/src/80-nabu.js`
- `lexa/src/81-nabu.css`

`public/contextual-grammar.js` is now a headless projection/validation helper; its HTML renderer was removed. Existing generated reader assets were not changed. No new contextual events are emitted by the reader.

## Available draft contracts

| Surface | Current contract |
|---|---|
| `GET /api/lexa/contextual-grammar/capabilities` | Registry-derived capabilities and draft review status. |
| `GET /api/lexa/documents/{documentId}/contextual-grammar` | Required query: `start`, `end`, `revision`, `sourceHash`. Optional: `modality` and `variant`. Uses existing account authorization and rejects stale revision/hash. |
| `POST /api/lexa/contextual-grammar/events` | Private interaction receipt. Required fields: `requestId`, `documentId`, `expectedRevision`, `sourceHash`, `start`, `end`, `kind`, `modality`, `variant`. See `ContextEvent` in `lexa_backend.py` for optional assistance/response fields. |
| `contextualProjection(source, range, variant, modality)` | Pure JavaScript fixture projection for potential guest/offline use. It is not imported by the active reader. |
| `checkContextual(view, source, range)` | Partial client validation of selection, optional revision binding, and cue spans. It is not a complete integration guard. |

Offsets are half-open UTF-16 code-unit ranges into the original text. Do not normalize, transliterate, retokenize, or convert them to Python character indices before matching the source.

Responses include `selection`, `targetSpans`, `meaning`, `candidates`, `cues`, `translationAlignment`, `explanation`, `provenance`, `capabilities`, and `audio`. Cue `force` distinguishes `requires` from `supports`; unresolved alternatives must remain distinguishable. Translation alignment is expression-level, not a word-for-word gloss.

Variants are `gloss-only`, `gloss-highlight`, and `gloss-highlight-rule`; modality is `reading` or `listening`. These are data/experiment labels, not approved UI controls or copy.

## Limits to keep visible in engineering decisions

- The 15 authored fixtures cover all 12 registry languages, but are `draft-unreviewed`. They are exact example matches, not general grammar inference. Unknown occurrences fall back without inventing an analysis.
- Help text is currently English and there is no output-language parameter. The contract accepts one continuous selected range; `targetSpans` currently contains only that range. Discontinuous target selection is not implemented.
- Listening grammar is unavailable. A returned audio status of `verified-cue` currently means a single supplied subtitle timing passed the draft checks. It does not establish media/transcript correspondence or word-level alignment. Guest JavaScript projection always reports audio unavailable.
- Help and interaction receipts return `learningEvidenceCreated: false` and `masteryUpdated: false`. Client claims of correctness, freshness, or lack of assistance are not validated learning evidence.

## Backend follow-up before UI integration

These are backend responsibilities; do not hide them with presentation workarounds.

1. Strengthen matching boundaries, language/output contracts, multi-span targets, and client/server parity. Require complete connected-response binding, not only the optional checks in the current helper.
2. Define and test event privacy/retention: `clear_lexa` currently does not delete `context_events`. Event `id` is globally primary-keyed even though lookups use the owner. Resolve the ownership/idempotency contract before collecting real sessions.
3. Validate audio provenance and rename or strengthen `verified-cue` before presenting it as verified replay.
4. Validate assessment freshness and assistance from authoritative records before any learning inference. The draft event validator does not establish these facts.

## Integration requirements when Patrick takes this on

Discard late responses after account, document, revision, source text, selection, modality, or output-language changes. Closing help must cancel its pending presentation. Bind requests and receipts to the same account/source occurrence.

Record only assistance actually shown or audio actually played. A dialog close is not proof that reading resumed. Preserve distinctions between gloss, cue, explanation, captions, replay, and independent responses; do not silently treat exposure as mastery.

The `cues[].supports` field itself contains explanatory prose. If comparing highlight-only against highlight-plus-rule, decide explicitly which content each condition exposes; otherwise the conditions are confounded.

Keep saved cards, Arabic morphology, authentication, exact product modes (including `productMode: null`), and desktop/offline/static behavior intact. Use `public/nabu-core.js` as the language authority. Presentation, accessibility behavior, and the eventual listening flow remain Patrick's decisions.

## Verification

On 2026-11-23 (America/New_York), the focused JavaScript suite passed before and after removing the renderer: `node --test tests/contextual-grammar.test.mjs`, 21 tests passed under Node v24.22.3. This verifies the isolated fixture/data helper tests only. Python/HTTP suites, full builds, browser flows, linguistic review, and learning outcomes remain unverified. See [PR_REPORT.md](PR_REPORT.md).
