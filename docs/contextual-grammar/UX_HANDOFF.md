# Contextual grammar: handoff for Patrick and Claude

## Ownership and current boundary

Patrick owns the UX. This branch supplies backend capabilities, headless adapters, and readable engineering notes. Placement, appearance, copy, interaction, accessibility behavior, and the eventual reading/listening experience remain Patrick's decisions.

The active reader has no contextual integration. `lexa/src/00-imports.js`, `lexa/src/80-nabu.js`, and `lexa/src/81-nabu.css` retain their original reader behavior; the earlier contextual button, dialog, handlers, and styles were removed. The new helpers render no HTML and are not imported by those reader sources. Do not restore the removed interface as a build side effect.

## Implementation map

| File | Responsibility |
|---|---|
| [contextual_grammar.py](../../contextual_grammar.py), [contextual_analysis.py](../../contextual_analysis.py) | Exact occurrence projection, bounded local hypotheses, Arabic Lexama candidates, available dictionary evidence, and exact bound saved annotations. No remote calls. |
| [public/contextual-constructions.json](../../public/contextual-constructions.json) | Shared rules, source references, and draft localized templates. |
| [public/contextual-grammar.js](../../public/contextual-grammar.js) | Pure local projection and strict `checkContextual` validation. Server-only morphology, dictionary assets, and saved-annotation reuse are not reproduced locally. |
| [public/contextual-client.js](../../public/contextual-client.js) | Connected reading adapter: `analyze`, `recordDisplayed`, `beginEpisode`, `completeEpisode`, `invalidate`, `close`. Uses the existing `LexaClient` and account-bound outbox. |
| [contextual_backend.py](../../contextual_backend.py), [contextual_evaluation.py](../../contextual_evaluation.py) | Authenticated routes, assistance receipts, assignment, fresh assessments, immutable responses, and descriptive reports. |
| [contextual_audio.py](../../contextual_audio.py), [public/contextual-audio.js](../../public/contextual-audio.js) | Bound listening state, conditional alignment, guarded byte playback, and receipt reconciliation. The host supplies playback and authenticated transport. |
| [lexa_provider.py](../../lexa_provider.py) | Optional typed `contextual-grammar` task through existing generation jobs, policy, and budgets. Completed-job projection causes no new provider call. |

## Source and client contract

Connected commands carry a stable `requestId`, `documentId`, `expectedRevision`, `sourceHash`, and the captured `sourceRef`. Selection requests also carry `spans`, `outputLanguage`, `modality`, and `variant`. Reading, listening, and evaluation selections accept one to eight ordered, nonoverlapping spans; completed provider projections can accept up to sixteen, matching the provider job contract. Offsets are half-open **UTF-16 code-unit offsets into the original text**; the source limit is 20,000 units.

Preserve original script, diacritics, whitespace, and revision identity. Responses supply exact `sourceSpans`/`targetSpans` and an NFC-to-original mapping. `sourceHash` hashes raw source bytes; `sourceSnapshotHash` uses the JavaScript-compatible serialized-text digest. They are different fields, not interchangeable checksums.

`checkContextual(view, source, range, {outputLanguage, modality, variant, targetSpans})` checks schema, complete connected binding, full source snapshot, exact spans/cues, normalization, language, and condition parity. It does not establish linguistic truth.

`createContextualClient` guards account, CSRF/session epoch, document/revision, immutable source, selection, output language, and request generation. Provide `getSelection`, or call `invalidate()` when selection changes. `close()` discards late results permanently; it cannot undo an accepted command. Use the unchanged frozen receipt. Call `recordDisplayed` only after its named, nonempty part was actually displayed. Routes beyond the adapter's listed methods still require host integration.

## API flow

The routes below use `/api/lexa/contextual-grammar` as their prefix and existing account, origin, CSRF, and source authorization.

| Operation | Route and behavior |
|---|---|
| Capabilities | `GET /capabilities`: registry, conditional capabilities, review status. |
| Reading help | `POST /analyses`: `presentationId` and bound analysis. `POST /provider-analyses` also needs an eligible completed `providerJobId`. |
| Explicit interaction | `POST /events`: help display requires its presentation and matching occurrence, modality, variant, and construction. Client correctness/freshness claims are rejected. |
| Start episode | `POST /episodes`: selected occurrence and supported `constructionId`. The server returns `assignedVariant`, stable for that learner/scope/study. A fetched analysis is not an assigned study arm. |
| Assigned reading help | `POST /episodes/{episodeId}/help`: episode selection, language, and assigned condition; optional completed provider support remains unreviewed. |
| Complete training | `POST /episodes/{episodeId}/complete`: completion only, with no success/learning inference. |
| Fresh check | `POST /episodes/{episodeId}/assessments`, `phase: immediate` or `next-day`. Issuance freezes training if needed. Next-day eligibility begins 24 hours after server-recorded completion. |
| Response/help | `POST /assessments/{attemptId}/responses`: response or skip. `POST /episodes/{episodeId}/assistance`: available server-held help for an open attempt, receipted before return. |
| Results | `GET /evaluation/due`, `GET /evaluation/report`: descriptive results with missing, skipped, unscored, and scored outcomes separate. |

The older `GET /api/lexa/documents/{documentId}/contextual-grammar` is a read-only reading projection without a presentation. It is blocked during a related open check so support delivery uses a command receipt. Generic reading analysis routes reject listening requests.

## Conditions and semantic coverage

| Variant | Returned assistance |
|---|---|
| `gloss-only` | Available `meaning`; cues, candidate explanations, separate rule/explanation fields, detailed morphology, and dictionary entries are withheld. Hypotheses retain identifiers/review metadata only. |
| `gloss-highlight` | Available meaning and exact cue spans; no `explanation` or `cues[].supports` prose. Candidate labels/meanings/reasons and detailed lexical/morphological evidence are withheld. |
| `gloss-highlight-rule` | Available meaning, cues, explanatory hypotheses, and supported evidence details, with uncertainty/provenance. |

These are API/experiment labels, not approved controls or product copy. Do not reconstruct withheld content from the catalog for a restricted condition.

There are **14 bounded local construction rules across all 12 registry languages**: Arabic, Chinese, English, French, Russian, German, Spanish, Italian, Portuguese, Japanese, Korean, and Turkish. They analyze suitable unseen contexts as well as authored examples. Coverage is incomplete: novel cues express conditional support, alternatives stay unresolved, and unknown contexts abstain. Arabic morphology preserves multiple analyses. Missing optional dictionary shards report a pilot fallback, not broad dictionary coverage.

Local templates cover registered output languages. Python's omitted output defaults to the document's declared explanation/output language, then source language; connected selection requests specify output explicitly. `meaningKind: construction` is a structural paraphrase, not a translated lexical gloss. Keep `meaningKind`, `lexicalMeaningStatus`, `outputStatus`, and evaluation `helpBasis` distinct when interpreting comparisons. Saved meanings require exact source, occurrence, context, and output language; authorship/semantics remain unreviewed.

The optional provider contract covers **12 × 12 = 144 source/output combinations**. Deterministic checks establish typed requests, original-span validation, and projection filtering, not a live model's grammar, translation quality, or actual output language. Provider results retain `linguisticTruthVerified: false` and `outputLanguageVerified: false`; local rules, fixtures, and templates are `draft-unreviewed`.

## Listening and fresh audio identity

Start source playback with `POST /listening`, optionally bound to an episode. Read `GET /listening/{sessionId}` and send session-revision-bound actions to `POST /listening/{sessionId}/actions`. Explicit transcript analysis uses `POST /listening/{sessionId}/help`, revealing captions and recording assistance. Grammar is transcript-derived (`evidenceMode: transcript`), not inferred from hearing.

Fresh assessment playback starts at `POST /assessments/{attemptId}/listening`. It has **two bindings**:

- `binding`: the fresh item's transcript/media. Validate audio, hashes, and playback against it.
- `requestBinding`: the original training document authorizing the episode. Use it for command preconditions; never substitute the training clip for the fresh item.

Pass these as `expectedBinding` and `expectedRequestBinding` to `createListeningController`; validate against captured authority. Hidden views omit transcript, selected text, cue labels, and answers until explicit reveal. Supplied timing is `provided-cue`; a separate trusted review bound to transcript, timing, and media bytes is needed for `reviewed-cue`. Neither establishes word-level alignment or attention. Synthetic cues have a separate status.

The controller takes `sendAction` and `playBytes`. Preserve command IDs across transport retries. A play request is not playback evidence; acknowledge only actual media start. If playback started but acknowledgment failed, retry that acknowledgment. After reload, reconcile unresolved tokens as `playback-unconfirmed`; never convert uncertainty to failure or unaided performance. Pending receipts block completion/response. Hiding captions does not erase exposure; closing a session does not prove reading resumed.

## Measurement, storage, and remaining acceptance

Server-delivered support during an open check is conservatively recorded without requiring a display callback, including cached redelivery. Explicit display events remain separately labeled client reports. Existing source-support exposure and training-source replay can mark a related check assisted; they cannot satisfy the fresh item's initial playback requirement. Frozen responses cannot acquire retroactive assistance or correctness changes. External assistance and attention remain unknown. Help, clicks, and exercise results never update mastery; learning flags remain false.

Records are owner/scope bound. Export/clear cover contextual records; clear retains existing immutable Circuit source/assessment history and source tombstones. Evaluation exports withhold fresh answer keys and unopened listening transcripts. Ordinary job views and exports withhold raw contextual provider results; access uses a condition-specific projection. Older job history remains intact.

The shipped [assessment bank](../../data/contextual-evaluation-items.json) has **draft reading items with English output** for all registered source languages and is unscored by default. A missing language/output, construction, fresh item, or required review returns unavailable, without substitution. No reviewed listening assessment bank is supplied. Trusted configured banks are supported; synthetic audio exercises the protocol without claiming reviewed production audio.

Automated Python/HTTP and headless JavaScript checks exercise contracts and regressions; see [PR_REPORT.md](PR_REPORT.md) for the consolidated run record. This work does not establish qualified linguistic review, live-provider acceptance, native/browser playback acceptance, Patrick's UX acceptance, or improved human comprehension/retention. Those remain separate acceptance work before presenting the feature as complete.
