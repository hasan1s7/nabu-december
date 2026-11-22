# UX Circuit decision backend

## Purpose and scope

This feature makes the existing Nabu evidence and support model available through an authenticated backend, adds a shared source/card/ladder read model, and records a two-stage intervention lifecycle. Preparing a proposal and choosing its final content are distinct operations. The delivery check uses current permissions, goal and available evidence while retaining the prepared candidate menu.

The decision policy is versioned. The original conservative ladder rule remains the explicit comparator and fallback. Day One adds `conditional-task-choice-v1` for learner-requested practice: it minimizes posterior expected squared distance of conditional full-credit probability from an authored target of 0.65 among eligible, source-matched task conditions. The score is `variance + (mean - 0.65)^2`, in squared-probability units. It is an uncalibrated task-selection heuristic, not causal learning utility or a claim that 65% maximizes learning. It only activates with direct independent evidence, at least two eligible conditions, and a task selected by the original rule; explicit help requests, permissions, directions and source restrictions remain authoritative. Preparing, evaluating, delivering a proposal, viewing a source or keeping it does not fabricate a correct response or mastery event.

The [Day One contracts](release-2026-11-23/CONTRACTS.md) document the additive workspace/goal API, actual selected-intent invalidation and retry behavior. The [current release evidence](release-2026-11-23/EVIDENCE.md) supersedes the historical verification counts below; those older counts must not be added to the new suite totals.

The internal inspector is at **`/circuit-lab.html`**. It is an additional page; the existing reader, default routes and Chrome extension UI are not replaced. It calls the actual account APIs. There is no mocked learner history or browser-only copy of the new backend state.

## Source basis

The implementation requirements combine:

- The accessible UX screenshot headed **“Decisions made so far”**, with D1–D9: common intake, common card, ladder first, independent same-day and later-return tempos, no mandatory level questionnaire, and no single universal score.
- The accessible system/first-use/input/card workshop screenshot.
- The prior **Nabu UX Circuit Implementation Plan**, dated 18 November 2026. That document is a proposal and its inventory of working components needed current-code verification.
- **Nabu Language Graph Workspace**, draft 0.2 dated 13 November 2026: separate language graph, learner profile and goal profile; named weights; event-based provenance; provisional route choices.
- The 2026 delayed-choice research review and its explicit limits.

**Access limitation:** the full `01-Nabu-UX-Circuit.pptx` draft 0.5 was not resolved during this audit. Slide 21 was not directly available. The screenshots' printed slide labels differ from their viewer positions. This feature does not claim to implement every detail of an inspected complete deck.

Two older proposals are deliberately constrained by the current research requirements: an untapped term is not demonstrated recognition, and evidence is not automatically copied to graph neighbors. The graph's impact formula was a discussion sketch, not a validated score; Steiner routing was a proposal to compare, not an established optimal curriculum.

## Existing components reused

`public/nabu-circuit-core.js` imports the existing language registry, support-cycle evidence/scoring logic, conditional support model, authored task catalogue and Moments source projection. `tools/circuit_worker.mjs` exposes that shared JavaScript logic to the Python backend through bounded JSON input/output. The Python service does not maintain a second implementation of the learner model.

The backend reuses existing account authentication, CSRF checks, account headers, SQLite connection management, content-event history, intent context and Moments records. New circuit tables hold preferences, private source intake, idempotent commands, preparations and decision receipts. Existing evidence and saved-item semantics remain the owners of their respective data.

Task coverage is explicit. Catalogue entries expose compatible, versioned authored rubrics with `independentReviewVerified: false`; this is not a claim of independent linguistic review. Pasted text can be normalized and kept without inventing a meaning, answer key or exercise. A source without an eligible versioned task returns an unavailable practice state. A language selector does not establish scored speech or audio capability.

## Run locally

Use Python **3.11 or newer** and the exact Node compatibility range declared in `package.json`: **`^22.22.2 || ^24.15.0 || >=26.0.0`**. The circuit evaluator needs Node on the server, even though the HTTP application is Python. `NABU_NODE_BIN` can select its executable. A missing evaluator returns an explicit capability failure instead of a fabricated decision.

```bash
python3 start_local.py --no-browser
```

Open `http://127.0.0.1:8000/circuit-lab.html`, or use the port selected with `--port`. Sign in with an existing local Nabu account. Registration remains in the ordinary Nabu application. The launcher creates its usual environment and installs pinned Python dependencies on first use.

The inspector requires the full application. Opening the HTML from disk or serving it with a static web server does not provide authentication or the circuit APIs. Nothing in this feature creates a production deployment or a background notification service.

The reproducible backend demonstration uses a temporary local database and synthetic accounts:

```bash
.venv/bin/python tools/demo_circuit_backend.py
```

Its output demonstrates API behavior and invariants, not measured human learning.

## Internal inspector walkthrough

1. **Check the session.** The page uses `GET /api/session`, the existing login route and the active account's CSRF token. Credentials stay in memory and password inputs are cleared after submission.
2. **Choose a source.** The authored catalogue comes from `/api/circuit/catalogue`. Every registered language is offered through the common path. Alternatively, submit a title and text; optionally highlight a selection inside the text box first. The backend preserves the full source and the UTF-16 range, and returns honest task availability.
3. **Inspect the snapshot.** The common card shows source context, keeping status and available capabilities. Reading, listening, writing and speaking have separate ladder rows. Same-day responses and retention requirements stay separate.
4. **Set the context.** A natural boundary, an explicit busy setting, a requested action and the immediate goal affect eligibility. Directions are stored in account preferences; save preferences before relying on a changed direction selection.
5. **Keep deliberately.** “Keep for practice” and “Keep as reference” write explicit intent through the existing Moments route. Keeping currently supports personal scope; tenant/team keeping is not implemented. A private selection must fit the existing 600 UTF-16-unit saved excerpt limit. Longer intake sources remain preserved, and can be captured with a shorter selection. A save is not a knowledge observation.
6. **Prepare in shadow mode.** The prepared menu and recorded inputs can be inspected without charging live interruption burden. Change the context and reconsider the proposal to see the reasoned difference.
7. **Record or cancel.** A shadow delivery is a terminal shadow receipt. A live proposal receipt applies the live gates and burden rules. Neither action administers an exercise in the main reader or establishes learning.
8. **Replay and export.** Replay compares the recorded decision against its recorded implementation and input manifest. Export downloads the current account's circuit records; the resulting file may contain private source text and evidence.

The current proposal stays visible when another source is inspected. Its source reference is labeled, and it must be canceled or reach a terminal state before the inspector starts another. This avoids silently losing track of a pending proposal.

The inspector uses DOM text nodes for source material and JSON views; it does not inject private text through `innerHTML`. It clears private panels and aborts pending requests when the account or session changes. It rechecks the session before rendering a private response or exporting it, and sends the exact current `X-Nabu-Account` header on circuit requests. Focus/visibility checks also detect cross-tab account changes.

## API map

Circuit routes require the existing authenticated session. Send `X-Nabu-Account` with the exact active user ID. Mutations also require `X-CSRF-Token`. Do not accept an owner ID from a client request body as authorization.

| Method and route | Purpose |
| --- | --- |
| `GET /api/circuit/catalogue` | Registered languages, authored source scenes and compatible versioned task coverage with explicit review status. |
| `GET /api/circuit/preferences` | Current scoped preferences and revision. |
| `PUT /api/circuit/preferences` | Revision-checked preference update. |
| `POST /api/circuit/intake` | Idempotent private source intake; no invented scoring rubric. |
| `POST /api/circuit/keep` | Explicit practice or reference keeping through existing saved-source semantics. |
| `POST /api/circuit/snapshot` | Current card, ladder, uncertain estimates, candidate reasons and selected action. |
| `POST /api/circuit/prepare` | Freeze the candidate menu and create a preparation and decision receipt. |
| `POST /api/circuit/interventions/{id}/evaluate` | Reconsider the prepared menu using current eligible inputs. |
| `POST /api/circuit/interventions/{id}/deliver` | Record a gated live proposal or shadow receipt. |
| `POST /api/circuit/interventions/{id}/cancel` | Cancel a pending proposal. |
| `GET /api/circuit/interventions/{id}` | Read an owned proposal and its revision. |
| `GET /api/circuit/decisions/{id}` | Read an owned immutable receipt. |
| `POST /api/circuit/decisions/{id}/replay` | Check the receipt against the recorded input manifest and implementation. |
| `GET /api/circuit/tasks/{id}?version=…` | Read a versioned task without exposing its answer key. |
| `GET /api/circuit/tasks/{id}/supports/{supportId}?version=…` | Explicitly retrieve available task support. Retrieving it is not a submitted response. |
| `GET /api/circuit/export` | Export the current owner's scoped circuit records and available evidence. |
| `DELETE /api/circuit/history` | Explicit circuit-history deletion using the required confirmation contract. Existing learning evidence remains in its original store. |

Institution/tenant scope is supported only where the existing membership and intent authorization permit it. The first inspector operates on the signed-in person's individual scope; it does not expose an institution management interface.

### Private source intake

Intake stores the full passage and an optional selected range. Offsets are UTF-16 code units, matching JavaScript text-selection APIs; ranges that split a surrogate pair are rejected. The API limits the full passage to 20,000 Unicode code points and title to 100 characters. This inspector's HTML text limit is conservatively 20,000 UTF-16 units. A selected excerpt for personal Keep is limited to 600 UTF-16 units by the existing saved-item model. The canonical private source still retains the passage around that excerpt. Team-scoped Keep returns an explicit unsupported-capability error.

### Snapshot request

```json
{
  "language": "es",
  "contentId": "moment:dream",
  "sessionId": "a-new-unique-session-id",
  "context": {
    "goalMode": "understand",
    "boundary": true,
    "busy": false,
    "requested": false
  }
}
```

Use an actual `contentId` from the catalogue or intake response; the example is not a request to create synthetic learner data. `goalMode` is `understand`, `practice` or `browse`. `requestedAction`, when present, must accompany `requested: true`. Directions belong to preferences rather than this context object.

The snapshot exposes:

- `card.source`, source identity/version and explicit help/practice availability.
- `ladder` by direction, with `sameDay` and `retention` tracked separately.
- `belief.estimates`, which separate observation-time uncertainty from provisional current predictions and retain evidence IDs and assistance conditions.
- `candidates`, including eligibility, named-rule priority, estimated seconds, reasons and optional task/media references.
- `selected`, with the chosen candidate and reasons. Continuing remains available.
- Evidence summary, policy/model versions, current context, burden and warnings.

### Preferences

`GET` returns `{ "preferences": {…}, "revision": n }`. `PUT` takes `expectedRevision` and the complete preference object. Fields include `unsolicitedEnabled`, `maxPerSession`, `maxSecondsPerSession`, `minGapMs`, `allowAudio`, `directions`, and `goalMode`. A revision conflict requires a fresh read rather than overwriting another client's choice.

`maxPerSession` and `maxSecondsPerSession` apply to the caller's declared `sessionId`. They are not a server-verified measure of a person's uninterrupted session; the global minimum gap still applies across those session IDs. The seconds budget accumulates versioned scheduling estimates, not measured screen time, attention, cognitive load or annoyance. A shadow receipt charges neither count nor seconds to live interruption burden.

### Preparations and transitions

A preparation includes the snapshot fields, a unique `requestId`, and `mode: "shadow"` by default. Its response contains `intervention` and `decision`; the latter contains a compact snapshot result and replay metadata.

Transitions include a unique `requestId`, `expectedRevision` and current `context`. A proactive preparation must not be relabeled as requested help to bypass the interruption budget. Cancel and create a new requested preparation when the interaction type changes.

States are `prepared`, `delivered`, `cancelled`, `expired` and `shadowed`. Recording a delivery does not create learning evidence. A completed request ID with the same payload returns the recorded result; reusing the same ID for a different payload is a conflict. The inspector retains request IDs for retries after an unknown outcome.

`deliveredAt` records when a delivery command was committed. It does not verify that a surface rendered, that the learner saw it, or that they spent the estimated seconds on it. A live proposal receipt is not background-intervention integration with the existing reader. Cancellation and expiry of an existing pending proposal remain available without the evaluator runtime/files and bypass ordinary creation capacity/rate caps; authentication and ownership checks still apply.

## Evidence and replay boundaries

- An encounter, save, non-click or delivered suggestion is not a scored success.
- Support displayed before a response conditions that response. Support revealed afterwards must not rewrite its earlier snapshot.
- Same-day practice does not establish delayed retention; return intervals remain provisional scheduling conventions.
- A response measures its actual task, modality and conditions. No result is copied to an untested direction or graph neighbor.
- Missing, ambiguous or unscorable input is not automatically an incorrect response.
- Corrections use the existing versioned evidence logic. Historic decisions and current recomputations are distinct objects.
- Replay records which evidence was available at decision time. A late-arriving event cannot retroactively enter that receipt's inputs.
- If required evidence was deleted, a source changed or the implementation differs, the API reports that replay cannot reconstruct the old computation. It must not silently claim a match using today's data.

Known goal, permission, context and burden remain explicit outside any compressed learner summary. The model has no demonstrated causal learning-gain parameter; `learningGain` remains unclaimed.

## Privacy and deletion

Private sources and receipts are scoped to authenticated ownership and authorized tenant context. Do not log source text, passwords or tokens in ordinary error messages. The JSON export is an explicit user action and can contain private data.

Decision receipts minimize copied private content by keeping references and manifests, but this is not a claim that every table is free of source text. In particular, private intake's idempotent command cache retains its full response, including source text, so retries return the original result. Retention and deletion procedures must cover source rows and command caches as well as receipts.

Circuit-history deletion removes its preparations, receipts, private intake and preferences; it does not silently erase original saved items or learning evidence. Account deletion is the broader existing deletion route. Evidence deletion can invalidate replay, which is reported honestly instead of reconstructing a fabricated history. No model-weight unlearning claim is made.

## Verification and remaining limits

The frontend was checked for JavaScript syntax, unique referenced DOM IDs and external scripts. The inspector's DOM tests exercise its actual module with a test transport and real core projections: sign-in/account headers, text-only rendering of private markup and RTL selections, cross-account abort and late-response rejection, idempotent retries after an unknown outcome, lifecycle revisions/source identity and generic errors. These checks are not a claim of real-browser cookies, layout, accessibility or human-learning verification.

Inspector verification on 19 November 2026: **6 DOM tests passed** and `node --check public/circuit-lab.js` passed. A temporary-database ASGI check served the HTML, module and stylesheet with HTTP 200 and the correct content types; the anonymous session contained no user and the circuit catalogue returned HTTP 401. This verifies route delivery and the anonymous API gate, not an interactive browser session.

Branch verification recorded by the implementation team:

| Check | Result |
| --- | --- |
| Full Python regression suite | 592 passed in 202.80 seconds; one pre-existing Starlette/AnyIO warning. |
| Final focused Circuit API suite, after capacity and legacy compatibility fixes | 56 passed in 33.80 seconds. |
| Final full `npm test` suite | 932 passed in 15.82 seconds. |
| Focused Circuit core, support-cycle and Moments suite | 46 passed. |
| Inspector DOM suite | 6 passed; real module/core projections with a test HTTP transport. |
| Disposable backend demonstration | Passed against real ASGI and SQLite: an explicit synthetic unaided response changed the next authored task, original receipt replay matched, opt-out cancelled delivery without extra evidence or burden, arbitrary text had no fabricated practice, Arabic kept its language, and the inspector page was served. |

Docker was unavailable, so an image build was not verified. No live-browser, installed-extension, production-deployment or human-learning result is claimed by these checks.

Focused verification entry points:

```bash
node --test tests/circuit-core.test.mjs tests/support-cycle.test.mjs tests/moments.test.mjs
node --test tests/circuit-lab.dom.mjs
python3 -m pytest -q tests/test_circuit_backend.py
node --check public/circuit-lab.js
```

Important acceptance cases include account-switch isolation, idempotent retries, revision conflicts, stale permissions, source changes, expiry, requested versus unsolicited controls, unavailable content, same-day versus delayed evidence, replay without late events, honest deletion failures, and every registered language.

The feature does not establish calibrated knowledge, causal teaching effects, measured interruption cost, human retention gains, a compressed sufficient learner state, an optimal curriculum, or the assumptions of an infinite-horizon existence theorem. No BSDE solver or automatic production intervention daemon is needed for the implemented comparison.

Media bridges are limited to compatible authored source/task relationships already available to the model; independent linguistic review is not established. This is not a full arbitrary-media difficulty analyzer or a licensed-content acquisition pipeline. The entire proposed UX release, native app locks, automated notifications, dynamic exercise generation and complete listening/speaking coverage require separate work and evidence.
