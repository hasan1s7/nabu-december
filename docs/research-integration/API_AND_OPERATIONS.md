# Backend research integration: API and operations

This is an additive continuation of the Day Four application. The existing
FastAPI server, account authentication, SQLite stores, source revisions, goals,
Read / Saved / Practice interface, extension connection and backup tools remain
the integration points. Patrick's learner interface has not been redesigned.
The new APIs expose an inspectable graph, bounded joint inference, a multi-node
exercise proposal and a separately prepared and delivered offer.

The executable evidence is synthetic. These interfaces do not establish valid
assessment, identified teaching effects, installed native clients or human
learning improvement. Read the [complete handoff report](HANDOFF.html).
See [baseline provenance](BASELINE_AND_PROVENANCE.md),
[graph and ladder](GRAPH_LADDER.md), [inference](INFERENCE.md),
[planning evaluation](PLANNING_EVALUATION.md), [Arabic study](ARABIC_STUDY.md),
and [the research agenda](RESEARCH_AGENDA.md).

## Run the existing application

Use Python 3.11 or newer and a Node runtime satisfying `package.json`; the
verified clean environment used Python 3.12.14 and Node 24.22.3. The backend does
not need NumPy, SciPy or Matplotlib. Those are offline research dependencies.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip==26.2
.venv/bin/python -m pip install -r requirements.txt -c requirements-lock.txt
NABU_HOST=127.0.0.1 PORT=8000 NABU_ORIGIN=http://127.0.0.1:8000 .venv/bin/python server.py
```

Open `http://127.0.0.1:8000/learn` for the existing connected learner application.
The research service is an API integration, not a newly added learner screen.
Keep the existing database location and backup configuration when upgrading.
For an isolated review, set `NABU_DB` to a new disposable database path before
starting. Existing `Start-Nabu.command`, `Start-Nabu.cmd` and `start_local.py`
remain available. Static hosting cannot serve account or research endpoints.

The Dockerfile now includes `research_backend.py` and the worker's new public
modules. The packaged-runtime gate copies the Dockerfile's declared application
inputs and runs them with the host Python/Node. It is not a Docker image build
or container execution claim.

## Request authority and retries

All research routes require the existing authenticated account and an exact
`X-Nabu-Account` header. Web mutations also use the application's same-origin
and `X-CSRF-Token` requirements. The extension mirrors the routes under
`/api/extension/research`, with its existing bearer token, exact extension
origin and account header. No new credential type is introduced.

Source analysis accepts `tenantId`; later operations derive scope from the
owned immutable analysis. Membership is rechecked, and team membership does
not expose another learner's records. Authentication is rechecked inside the
write transaction, including session reset and extension-token revocation.
Thus an authentication dependency that completed just before revocation does
not authorize a later write.

Persist a fresh UUID `requestId` before sending each command. If its response
is lost, resend the exact command with the same UUID. A successful retry returns
the original result. Reusing that ID for different content returns HTTP 409.
Attempt and plan transitions also require the last `expectedRevision`. Two
competing answers cannot commit two observations. A retry still requires
current account authority; cached success is not a revocation bypass.

`API_SCHEMAS.json` contains generated strict request schemas, including field
limits and forbidden extra properties. Regenerate it with:

```sh
.venv/bin/python tools/export_research_contracts.py --output /tmp/nabu-api-schemas.json
```

## Stable endpoint map

Every path in this table has the `/api/research` prefix. JSON responses are
versioned through their contained domain objects. IDs in braces are server
record IDs, not client-supplied owner identities.

| Method and path | Request or query | Principal response |
| --- | --- | --- |
| `GET /capabilities` | Account headers | Graph/posterior/ladder availability; explicit false human-validation, automatic-delivery and production-Lexa claims; `productMode:null` |
| `POST /sources/analyze` | `requestId`, `sourceRef`, optional `tenantId`, `annotations`, `assessmentMode` | `analysis` containing immutable source reference, graph, correction history, hash and assessment mode |
| `GET /analyses/{id}` | Owned analysis ID | `analysis`, `sourceCurrent` |
| `POST /occurrences/resolve` | `analysisId`, UTF-16 `span`, optional `sourceRevision` | Exact occurrence/analysis alternatives and any explicit correction mapping |
| `GET /analyses/{id}/required-nodes` | Optional paired `start`, `end`; otherwise complete source | Required node set with conjunctions, alternatives and unresolved distinctions |
| `POST /exercises/propose` | `analysisId`, optional `policy`, `maxItems`, `timeBudgetSeconds`, `requestedSupport` | `proposal`, current `posterior`, assessment mode; no delivery |
| `POST /posterior/snapshot` | `requestId`, `analysisId`, optional past/current `asOf` | Immutable `receipt`; future timestamps rejected |
| `POST /attempts/start` | `requestId`, `analysisId`, `itemId`, `sessionId`, optional time budget | Open `attempt` with public response contract, assistance and revision |
| `GET /attempts/{id}` | Owned attempt ID | Current `attempt` |
| `POST /attempts/{id}/support` | `requestId`, `expectedRevision` | Revised assistance record and attempt |
| `POST /attempts/{id}/answer` | `requestId`, `expectedRevision`, `response`; or `outcome:"skip"` without response | Terminal attempt, scoring/abstention result, observation status and posterior receipt |
| `POST /attempts/{id}/cancel` | `requestId`, `expectedRevision` | Cancelled attempt; earlier exposure remains recorded |
| `POST /observations` | `requestId`, `analysisId`, `circuitAttemptId` | Read-only bridge of an actual original submitted score, plus a new interpretation receipt |
| `POST /interventions/prepare` | `requestId`, `analysisId`, `sessionId`, `context`, optional policy/readiness/expiry | Prepared `plan` and immutable candidate/decision `receipt` |
| `POST /interventions/{id}/evaluate` | `requestId`, `expectedRevision`, current `context` | Recomputed receipt and revised plan; no delivery |
| `POST /interventions/{id}/deliver` | Same transition contract | Delivered, cancelled or expired plan and receipt after current checks |
| `POST /interventions/{id}/cancel` | Same transition contract | Local terminal cancellation and receipt, without requiring the inference worker |
| `GET /interventions/{id}` | Owned plan ID | Current `plan` and receipt IDs |
| `GET /receipts/{id}/replay` | Owned receipt ID | Historical result/hash verification, implementation match, optional exact recomputation |
| `POST /receipts/{id}/reinterpret` | `requestId`, supported `targetModelVersion`, `confirmReinterpretation:true` | New posterior receipt with `supersedes`; original observation/receipt unchanged |
| `GET /export` | Optional `tenantId` | Private, scope-limited research tables |
| `DELETE /history` | Optional `tenantId`, `confirmation:"DELETE_MY_RESEARCH_DATA"` | Deletes selected research scope, preserving source and original Circuit evidence |

The observation endpoint does not accept arbitrary correctness, assistance or
mastery assertions. It resolves the actual owner-bound Circuit attempt and
original event. Unsubmitted, read-only, missing or wrong-source attempts fail.
Legacy aggregate evidence is interpreted in a separate posterior; it does not
silently change newly annotated constituents through shared hierarchy.

## Source-to-decision example

First use the existing `POST /api/circuit/intake` with supplied text and language.
Its response supplies the immutable `contentId`, `version` and `language`.
Example research analysis request:

```json
{
  "requestId": "102dc52b-0837-4cf3-bd7f-2426634b706f",
  "sourceRef": {"contentId": "returned-source-id", "version": 1, "language": "fr"},
  "assessmentMode": "unscored"
}
```

The illustrative `contentId` must be replaced with the actual returned ID.
Ordinary imported text remains unscored. Exact authored fixtures can opt into
`synthetic-fixture` for reproducible software experiments; this is explicitly
not qualified assessment authority. Supplied annotations cannot acquire that
authority through a `reviewed` label. Expected answer keys are removed from
public item responses.

A proposal can ask for a 60-second coherent bundle:

```json
{"analysisId":"returned-analysis-id","policy":"v2","maxItems":3,"timeBudgetSeconds":60}
```

Missing goal weights produce a recorded V1 fallback. Zero seconds permits no
exercise. `null` means unknown time; the bounded planning horizon is reported
as an assumption, not silently converted into user permission or unlimited
time. Candidate estimates and rejected reasons are inspectable. Returned
scores are authored priorities, not learned causal action values.

Preparation includes a source-bound context:

```json
{
  "requestId":"0f0f6ab4-5c67-4d80-8742-344e97b7d31b",
  "analysisId":"returned-analysis-id",
  "sessionId":"870f08df-408c-4055-a3f0-0bfb20a6a242",
  "policy":"v2",
  "context":{
    "sourceRef":{"contentId":"returned-source-id","version":1,"language":"fr"},
    "requested":true,
    "requestedAction":"support",
    "boundary":true,
    "busy":false,
    "timeBudgetSeconds":60
  },
  "executeAfterMs":0,
  "expiresAfterMs":300000
}
```

The delivery call repeats current context and uses the returned plan revision.
It rechecks account authority, goal, source revision, workspace and position,
permissions, modalities, implementation, readiness, expiry, interruption gap
and available time. Reducing the budget to zero cancels the offer. Increasing
a supplied preparation budget cannot enlarge its ceiling. An unsolicited
preparation cannot be upgraded into a learner request during delivery.

Requested help selects supported interpretation only. It does not relabel a
retrieval bundle as help to bypass a no-practice goal. Unsolicited offers remain
off by default and share count/time budgets with the original Circuit service.
Minimum gaps apply across session IDs. `delivered` means a **server-issued
offer**: this backend has not observed actual display, attention or completion.

## Evidence, assistance and historical interpretation

An observation keeps its identity, item/version, source, response, assistance,
time, episode and dependence group. An interpretation receipt separately saves
the complete bounded input, result, result hash, model/policy version and
implementation hash. New models must not rewrite the old score or assistance.

The finite model distinguishes recognition, recall and production. A compound
response contributes a likelihood over joint states, not a certificate for
each component. A partially supplied answer can change beliefs about the
unprovided components under the declared likelihood; that is conditional
evidence, not a fully unaided response. Shared-prior changes are separately
labeled. No global mastery claim is emitted.

Lookups, skipped responses, exposure and playback are not independent successes.
Unrecognized exact-production variants abstain because a different answer may
be valid. Supplied prompts are recorded at attempt start, so cancellation does
not erase assistance already sent. The current service conservatively carries
same-source in-app support across a 30-minute window. It cannot observe external
help, and expiry of that authored window is not empirical proof of independence.
Same-day family repeats remain in history but share a likelihood contribution.
Delayed checks require a matching successful known-unaided event with the same
source and full node/modality loading set; unrelated practice cannot unlock one.

Replay always verifies the saved result against its hash. With the same
implementation it also recomputes deterministically from saved inputs. With
different source bytes it returns the original result and reports that exact
recomputation was not performed. Recover the archived source/environment to
rerun an older implementation. This service does not load arbitrary old code
into the live worker. Explicit reinterpretation creates a new receipt from
the **same historical inputs and time**; a fresh snapshot is needed to include
later evidence. Only `nabu-joint-finite-v1` is currently an accepted target.

## Schema and upgrade behavior

Startup adds six `CREATE TABLE IF NOT EXISTS` tables: `research_analyses`,
`research_attempts`, `research_observations`, `research_receipts`,
`research_plans` and `research_commands`, with owner and lookup indexes.
Existing source, saved-item, goal, event and attempt identities are unchanged.
No migration invents new observations for earlier learners. Old activity enters
the new view only through the explicit source-bound bridge.

Source corrections retain old content, saves and attempts. Graph revisions
refer to the source lineage plus exact revision, and selected spans move only
through recorded exact/changed/unresolved mappings. UTF-16 boundaries cannot
split surrogate pairs; text and combining marks are not normalized away.
No automatic transfer of historical evidence follows a correction.

Back up through the existing SQLite backup tools before an upgrade. New tables
travel with the database snapshot. Restore retains them and revokes sessions
and extension credentials, as the existing restore policy requires. Restore was
tested into a separate local database; independent offsite retrieval is a
separate external gate. An older application binary ignores the additive
tables but does not offer these APIs. Preserve its matching backup and source
if rolling back; do not manually delete or rewrite evidence tables.

Each new table has a 5,000-record per-account admission bound. Reaching a bound
rejects additional nonterminal work and asks the owner to export before an
explicit clear; it never silently discards old evidence. Terminal cancellation
remains possible at capacity, bounded by already admitted pending records.
These are capacity limits, not a time-based retention policy. Exports contain
private source and response information and should be handled as account data.
Routine diagnostics use IDs, statuses and hashes rather than full media text.

## Errors and integration handling

| Status | Meaning and client response |
| --- | --- |
| 401 | Missing, expired or revoked session/extension connection; reconnect to the intended account |
| 403 | Existing origin/CSRF or workspace authority guard failed |
| 404 | Record/source unavailable to this account and scope; never retry with another account ID |
| 409 | Stale revision, changed request content, source/goal/workspace/build change, account mismatch or history bound; inspect current state before a new command |
| 422 | Invalid strict contract, unsupported scoring claim, invalid selection/answer, future snapshot or exceeded model work bound |
| 429 | Existing service rate limit; retain the same idempotency key for the original command |

Do not retry a changed payload under the old request ID. Do not turn an uncertain
network acknowledgment into a fresh answer. Cancellation requires account
authority but can succeed while the inference runtime is unavailable.

## Reproduce software and research evidence

For the source-fingerprint release verifier, use a Git checkout recovered from
the full-history bundle. The source ZIP can run the application but deliberately
has no `.git` metadata. Recover the complete checkout with:

```sh
git clone -b release/2026-11-23-day-one Nabu-Backend-Research-Full-History.bundle nabu
cd nabu
```

```sh
.venv/bin/python -m pip install -r requirements-dev.txt -r requirements-research.txt -c requirements-lock.txt
npm ci
.venv/bin/python -m pip check
.venv/bin/python tools/demo_research_backend.py --output /tmp/nabu-research-http.json
.venv/bin/python tools/release_verify.py --output /tmp/nabu-research-verification
node tools/evaluate_research_planning.mjs --output /tmp/nabu-planning
.venv/bin/python tools/evaluate_research_inference.py --output /tmp/nabu-inference
.venv/bin/python tools/evaluate_arabic_mdl.py --output /tmp/nabu-arabic
.venv/bin/python tools/reproduce_nov19_research.py --output /tmp/nabu-original-experiments
node tools/evaluate_days23.mjs --output /tmp/nabu-days23
```

Use fresh output paths to preserve recorded evidence. The HTTP demo starts the
actual server on loopback with a disposable database and fictional account. It
records French assistance-aware updating and replay, Arabic identifiability,
zero-time cancellation, and saving/resuming an original lyric-shaped Mandarin
text with requested help. It has no audio, licensed song or human participant.
The existing original READS script and byte-matched CSV are preserved under
`inference/original/`; its original run commands and exact discrepancies are
documented in `INFERENCE.md`.

`pytest.ini` scopes ordinary test discovery to the maintained `tests/` directory.
Archived original research programs are preserved byte-for-byte under `docs/`;
some execute experiments when imported and are not test modules. The first
full integration run exposed a duplicate-module collection error between the
two preserved READS copies. Its complete failed receipt and logs remain in
`verification-collection-failure/`; the corrected full run is recorded separately.

## External inputs and next work

The actual three global product modes, Patrick's Lexa schema, a permitted actual
Chinese song and transcript/audio/verified variety, qualified language and
assessment review, controlled HTTPS/provider configuration, installed Chrome,
Android and iOS checks, real-device accessibility/performance/media acceptance,
independent offsite recovery and consented later unaided learner outcomes remain
open. Twelve-language common transport/rehearsal coverage does not establish
equal linguistic, listening, speaking or scoring coverage.

The new [LLM geometry research note](LLM_GEOMETRY_RESEARCH.md) uses Zhong and
coauthors' papers to propose a falsifiable posterior-and-decision-preservation
benchmark. It does not claim that Nabu has trained an LLM, discovered a human
learning manifold or validated an optimal teacher.
