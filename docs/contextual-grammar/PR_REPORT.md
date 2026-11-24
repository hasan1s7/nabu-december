# Contextual grammar, listening, and evaluation — implementation report

**Branch:** `feature/contextual-grammar-2026-11-23`
**PR base:** `cbd427ed9f2655838d4f7c41f17d5208ba89ee05`
**Implementation date:** 2026-11-23, America/New_York
**Delivery:** backend services, headless clients, tests, and a runnable isolated demonstration. The PR remains a draft; this is not a merged release, deployed feature, or completed learning study.

## Ownership and scope

Patrick owns the UX. Active reader imports, controls, layout, styles, accessibility behavior, and generated reader assets are unchanged. The new contextual/audio clients have no active reader import. [UX_HANDOFF.md](UX_HANDOFF.md) gives Patrick and Claude readable integration notes without prescribing a design.

This update implements the previously deferred engineering work: exact and discontinuous source selections, bounded construction analysis beyond the fixtures, output-language contracts, ambiguity, an optional provider path, audio-first sessions and replay receipts, server-assigned assistance conditions, fresh immediate/next-day checks, conservative assistance accounting, private persistence, and guarded headless clients.

Daniel's original message was unavailable in the recovered task context. This report describes implemented requirements and executed evidence, rather than claiming a verified quotation-by-quotation match to that message.

## Implemented behavior

### Occurrence analysis and language coverage

The Python and JavaScript engines share **14 bounded construction rules spanning all 12 registered source languages**. They accept unseen lexical content within those constructions. This is finite construction recognition, not a general parser. The existing 15 authored examples remain available for exact occurrences.

Half-open UTF-16 ranges preserve original text, repeated occurrences, discontinuous expressions, astral characters, combining marks, RTL scripts, and Hangul composition. Reversible NFC maps connect matching to original offsets. Connected responses bind document, revision, raw-text hash, immutable source reference, and a separate full-source snapshot digest.

Responses retain alternatives, cues, expression-level meaning alignment, provenance, and uncertainty. Novel matches are conditional hypotheses; cue force is `supports`. Any grammatical requirement remains conditional on the proposed parse. Arabic morphology reuses Lexama without selecting the first ambiguous analysis.

Construction messages have declared locales for all 12 output languages. Exact saved annotations are reused only when source/version/hash, document, occurrence, context, and output language agree. A construction paraphrase has `meaningKind: construction`; it is not mislabeled as lexical translation. The English authored meanings and localized construction prose remain unreviewed.

When the optional broad dictionary is absent, the bundled Arabic pilot remains usable with explicit internal fallback status. Explicitly configured missing or corrupt packs remain strict errors. Existing authored reader response shapes are preserved.

### Optional provider path

The new `contextual-grammar` task uses existing provider configuration, policy, spending reservations, jobs, and durable retries. Existing policies do not automatically permit it. No automatic paid call or new credential surface is introduced.

Typed responses contain proposed meanings, candidate readings, exact cues, explanations, uncertainty, or abstention. Validation checks the schema, UTF-16 source quotes and context window, candidate references, request/output hashes, and provenance. These checks establish source binding, not linguistic truth or output-language quality. Mocked tests cover **144 registered source/output combinations**.

Public job status and exports withhold raw contextual rules. A source-bound projection applies the assistance condition; reading a completed result does not call the provider again. Existing task outputs and historical request fingerprints remain compatible.

### Audio-first sessions

The audio service and headless controller implement durable source/media/transcript/timing identity, hidden captions, explicit reveal, bounded replay, one-use playback tokens, confirmed-start receipts, and recovery after lost responses.

Supplied subtitle timing is `provided-cue`. `reviewed-cue` requires a server-held review bound to source, media, transcript, timing, and media-byte digest. The client loads without credentials and verifies reviewed bytes before acknowledging actual start. Timing and a play request do not prove that audio was heard. Listening grammar help is explicitly transcript-derived.

Pending playback cannot be overwritten or discarded by closing. Unknown/expired outcomes reconcile as `playback-unconfirmed`, without increasing confirmed playback count. Captions, replay, and uncertainty stay marked. Fresh assessments retain their own media binding; `requestBinding` separately carries training-document authority. One session per issued item prevents resetting replay history.

### Evaluation and assistance

The server assigns `gloss-only`, `gloss-highlight`, or `gloss-highlight-rule` per learner/scope/study. Filtering removes nested candidate/rule prose as well as top-level fields, including explanatory cue text in highlight-only responses.

Training completion is frozen. Server-issued immediate and next-day contexts differ from the training source and previously issued material; next-day issuance requires **24 hours by the server clock**. Choice order and public option IDs are randomized, and keys remain private. The default bank has **30 draft reading items across 15 construction identities and all 12 source languages**. Its prompts/support use English; other requested output languages require matching bank material or return unavailable.

Public enrollment defaults to **unscored**. Reviewed operator-supplied items may enable server-key scoring. No reviewed listening assessment corpus is supplied. Synthetic grading is confined to isolated internal fixtures; public clients cannot enroll in synthetic mode.

During open checks, delivered help conservatively counts as assistance, even without a client episode ID. Explicit display telemetry remains separate. Replaying an earlier analysis during a later check also records relevant delivery, once per kind and attempt. Existing source-support displays, captions, replay, and playback uncertainty are retained. Pending related playback blocks response completion until reconciled; later help cannot rewrite frozen answers.

Reports preserve assignment, deviations, help/meaning basis, assistance, latency, missing/skipped/unscored outcomes, and denominators. `no-recorded-assistance` is not certification of unaided work: attention and outside-app assistance are unknown. Contextual operations do not update authoritative mastery or claim learning gains.

### Persistence and integration

Connected routes use existing account, CSRF, scope, and current-source authority. Migration preserves legacy event bytes/identities while making IDs owner-scoped. Export includes private history while withholding unopened keys and raw contextual rules. Clear removes new private histories without changing immutable source or existing assessment evidence.

Runtime packaging includes every new module and the assessment bank under `data/`, with exact public-file inclusion and existing private-file exclusions. The earlier four-task provider milestone keeps its original scope; adding the contextual task does not silently increase its acceptance requests or spending.

The headless client uses the existing `LexaClient` account epoch and durable outbox. It rejects stale responses after source, revision, selection, output-language, account, or close changes. Only validated server presentations can produce display receipts. The host supplies `getSelection` or calls `invalidate()` on selection changes. Nothing adds these modules to Patrick's active reader.

## Executed verification

Runtime: Python 3.12.14, Node 24.22.3. No live provider call occurred. Installed anyio/Starlette deprecation warnings are separate from test failures.

| Check | Observed result |
|---|---|
| Contextual Python/HTTP plus dictionary availability and existing Lexa backend/provider/policy/structure/Lexama preservation suites | **654 passed** |
| Focused headless JavaScript suites | **111 passed** |
| Full JavaScript unit suite | **1,350 passed** |
| Reader reference/generated-asset check | `python tools/build_lexa.py --check` passed |
| Existing council reader DOM after preserving response parity | **17 passed** |
| Isolated authenticated HTTP demonstration | All 12 source languages; 24 unscored responses; 12 distinct next-day contexts; early rejection; explicit audio uncertainty and caption help |

Counts describe actual executed runs; later targeted checks are not silently added to the full-suite totals.

### Broad-suite findings and follow-up

The initial full Python run finished with **1,755 passed, 29 failed, and 12 setup errors**. The full DOM run finished with **383 passed, 14 failed, and 1 skipped**. Neither broad run is claimed green.

The resulting implementation/compatibility fixes were verified with targeted follow-ups:

- All **34 Lexa authority tests** pass, including every new route under both web and extension prefixes, hostile origins, cache/privacy headers, and no unauthorized mutations.
- All **15 service milestone tests** pass. The legacy four-task live probe retains its original bounded scope when the contextual task exists.
- The package inventory/private-exclusion check passes, and the staged runtime starts and evaluates every registered language. Five restored packaging/launcher/desktop checks pass.
- All **12 native configuration fixture tests** pass after the tracked fixture assets were materialized. These are configuration fixtures, not installed-device acceptance.
- The old council reader's exact server/offline parity is preserved; its **17 DOM tests** pass.
- After the assessment bank moved into packaged runtime data, its **54 evaluation tests** and the package inventory check pass together. The isolated HTTP demonstration was rerun successfully.
- The final contextual provider/audio/evaluation HTTP rerun passes **55 tests**.

Remaining broad-suite prerequisites are concrete and external to the new feature tests:

1. **Optional dictionary pack:** 17 `.lexdb` assets totaling 3,441,119,232 bytes are absent from this checkout and are not Git-tracked. The initial run's 18 dictionary Python failures and 13 dictionary DOM failures require that pack. Pilot fallback is separately tested and does not claim broad dictionary content.
2. **Capture video fixture:** `public/capture-reels-demo.mp4` was unavailable in the materialized checkout. Its existing HTTP range/capture test returned 404. The repository connector returned no binary content for this large file; the capture implementation was not altered.
3. **Historical recovery fixture:** the prior-delivery test archives Git commit `83865a5f0f67ac2ba8d9aaf312e70e9df850cc40`, which is absent from the local materialized Git history. It was not replaced with a fabricated historical tree.

The full Python/DOM suites were not rerun after these targeted fixes. Historical release-acceptance records and the release manifest were left unchanged.

### Reproduce

```sh
python -m pytest -q tests/test_contextual_*.py tests/test_lexama_dictionary_availability.py tests/test_lexa_backend.py tests/test_lexa_provider.py tests/test_provider_operating_policy.py tests/test_lexa_structure.py tests/test_lexama.py
node --test tests/contextual-*.test.mjs
python tools/build_lexa.py --check
python tools/demo_contextual.py
python -m contextual_evaluation --synthetic-demo
```

The HTTP demonstration creates and deletes an isolated temporary database/account, advances a test clock, and performs no provider call or media fetch. [verification-demo.json](verification-demo.json) contains its result. The separate synthetic grading demonstration deliberately accesses test keys; its outputs are programmed protocol exercises, not measured learning.

## Remaining acceptance

Patrick's visible integration and interaction acceptance remain his work. Qualified linguistic review, reviewed audio/item-bank resources, a live configured-provider check, native installer acceptance, and a real delayed human study have not been performed. Passing software tests does not replace them. This draft is reviewable backend/headless implementation and does not assert release acceptance or request deployment.
