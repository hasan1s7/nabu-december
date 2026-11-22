# Lexa API and operations

This document describes the additive implementation in `lexa_backend.py`,
`lexa_contracts.py`, `lexa_provider.py`, `public/lexa-client.js` and the maintained
Lexa frontend. `/lexa`, `/lexa/` and `/lexa.html` serve the reader through the
existing full Nabu server. `/learn` and the existing Circuit and research APIs
remain available. Static hosting can provide local reading; it cannot provide
the account, source-history, generation-job or evidence services described here.

**Verification status:** all eight integrated software gates passed, including
**1,187 JavaScript tests, 239 DOM/interface tests and 1,032 Python tests**, with zero failed or unverified cases.
The verified implementation is `9b980f32a178c804098d0f85319081d8cd126f91`; its executable
source-manifest SHA-256 is `78fbd3cba991fd8fd6762c5f12f5beff3ffbbfc3d70c03ec7a49cc9c5f8142d8`.
The [final gate receipt](final-verification/results.json),
[provider-disabled HTTP demo](demo-disabled.json),
[fixture-provider HTTP demo](demo-fixture.json),
[actual-bundle HTTP/DOM journey](http-dom-acceptance.json) and
[performance diagnostic](performance.json) all record this same source
fingerprint and unchanged source during execution. See
[ACCEPTANCE.md](ACCEPTANCE.md) for the gate/log mapping and evidence limits.
Earlier release counts and exploratory runs do not verify changed source;
these passes do not close real-browser, live-provider, device or human gates.

## Authentication, scope and strict bodies

Lexa authentication and exact account binding run before request-body buffering,
then again in the endpoint and final mutation transaction. Lexa uploads have a
30-second total receive deadline. The 6 MiB wire envelope does not replace the
4 MiB canonical state limit. See [SECURITY.md](SECURITY.md) for the tested
anonymous boundary and its infrastructure limits.
The server revalidates the completed snapshot including its own source metadata
inside the write transaction, so metadata cannot make an accepted state exceed
the next read/synchronization bound. Excess rolls back the entire mutation.

All Lexa endpoints require the current account, including reads. Web clients use
the existing session cookie and send `X-Nabu-Account` with the authenticated user
ID. Mutations also require JSON content, the exact configured `Origin`, and
`X-CSRF-Token`. Every Lexa operation rechecks the account binding and current
session or extension credential inside its database transaction. Generation
rechecks authority after the external operation before retaining a response.
Revocation during generation can discard the response and leave an `uncertain`
job; possession of a previously valid request does not restore authority.

Each route has an equivalent under `/api/extension/lexa`, using the established
extension bearer token and exact bound `chrome-extension://…` origin. Extension
authentication is not a web-cookie bypass. The frontend introduced here uses
the web routes; route parity alone does not establish installed-extension or
native-client acceptance.

An optional `tenantId` selects the existing authorized scope where listed. Its
absence means the personal scope. Documents and jobs derive owner and scope
from their stored records; clients cannot choose another owner. Shared tenant
membership does not grant access to another user's private Lexa records.

All request models are Pydantic strict models with `extra='forbid'`. For example,
a numeric string is not an integer revision, and extra request-envelope fields
are rejected. State contents deliberately permit bounded, safe extension data
through the separate lossless state validator. They are not an unrestricted
request envelope. [API_SCHEMAS.json](API_SCHEMAS.json) contains the generated
request models, provider item models, language registry and runtime bounds.
It also identifies constraints that JSON Schema alone does not express.

## Route inventory

Paths below have the `/api/lexa` prefix. `requestId` is a client-generated UUID
on every durable mutation. Preview is a read-like POST without a command ID.

| Method and suffix | Input | Result and purpose |
|---|---|---|
| `GET /capabilities` | Optional `tenantId` query | Registry, provider availability/reason, limits and explicit unreviewed/unvalidated boundaries |
| `GET /state` | Optional `tenantId` query | Current whole-reader snapshot and state revision; an empty account starts at revision 0 |
| `POST /state` | `SaveState`: request ID, optional tenant, expected state revision, `state` | Atomic full-state save with authoritative document metadata |
| `POST /import/preview` | `Preview`: snapshot, optional tenant | Canonical digest, counts, unresolved sources and warnings; no import |
| `POST /import` | `ImportState`: request ID, optional tenant, expected state revision, snapshot, `confirmImport:true` | Append-only source import, preserved original archive and mapping receipt |
| `GET /documents/{document_id}/history` | Server document ID | Current record and historical document/source/annotation snapshots, including deleted-document history |
| `GET /export` | Optional `tenantId` query | Current state plus account/scope Lexa archive; existing Circuit export supplies immutable source and evidence history |
| `DELETE /history` | `Erase`: request ID, optional tenant, expected state revision, `confirmation:"DELETE_MY_LEXA_DATA"` | Clears Lexa content and advances revision; retains identity tombstones, separate Circuit history and bounded admission accounting |
| `POST /jobs` | `Generate`: request ID, document ID, expected document revision, task, output language, items, optional question | Admits a queued job; does not call a provider |
| `GET /jobs/{job_id}` | Server job ID | Current durable job, integrity/applicability state and retained result |
| `POST /jobs/{job_id}/run` | `Transition`: request ID and expected job revision | Explicitly dispatches that queued revision; returns terminal result or truthful uncertainty |
| `POST /jobs/{job_id}/cancel` | `Transition`: request ID and expected job revision | Cancels queued/running work locally; terminal jobs return an `alreadyTerminal` no-op |
| `POST /exposures` | `Exposure`: request ID, document ID, expected document revision, `kind:"support-viewed"`, exact start/end | Records conservative displayed-help exposure in the existing Circuit store; no mastery observation |

History/export tables contain JSON-encoded `payload`, `source_ref`, `result` and
other database fields where those columns are strings. Decode those fields as
JSON for inspection; do not assume every nested record is already expanded.
The exporter never converts a browser claim into authoritative assessment data.

## Three independent revision checks

| Revision | Where to read it | What it controls |
|---|---|---|
| State revision | Top-level `revision` from state/import/export | Optimistic concurrency for the entire reader snapshot and clearing/importing it |
| Document revision | `text._nabu.revision` | Current document content, annotations and organization when requesting generation or recording exposure |
| Job revision | `job.revision` | Dispatch and cancellation of one durable generation job |

Do not substitute the source's `version` for any of these revisions. A source
reference is the immutable `{contentId,version,language}` tuple shared with
Circuit and research. A manual mark can advance a document revision without
changing that source. A whole-state save can advance the state revision while
leaving unchanged documents at their prior document revisions.

Successful state responses have this envelope:

```json
{
  "schemaVersion": 1,
  "revision": 1,
  "state": {
    "v": 3,
    "texts": [],
    "sys": "en"
  },
  "learningEvidenceCreated": false
}
```

Each saved text receives server-owned `_nabu` metadata: `documentId`, document
`revision`, `sourceRef`, raw-source `sourceHash`, `languageStatus`,
`annotationReview:"unreviewed"` and `manualMarksAreAssessment:false`. The server
discards incoming document-level `_nabu` authority and reconstructs it. Unknown
metadata on an annotation can be preserved as data, but does not grant provider,
rubric, review or scoring authority. A raw-source hash is SHA-256 over the exact
UTF-8 string; it is neither an assessment nor a provider signature.

On a `409` conflict, preserve/export the local draft, read the current record
and reconcile explicitly. Do not automatically resubmit with a fresh revision
and overwrite remote changes. `public/lexa-client.js` serializes saves, keeps
pending commands and recovery copies in account-specific browser keys, and
invalidates old callbacks when the account changes.

## Retry, generation and result application

The server stores command fingerprints per account. Repeating the exact command
with the same UUID returns its receipt; using that UUID for changed content
fails with `409 command-conflict`. Job-command retries return the current job,
so a retried admission does not misleadingly return an old queued snapshot.
State/import/clear command retries return their recorded result; a client must
still protect newer local edits and confirm its current account. An uncertain
HTTP response is a reason to inspect/retry the same command, not to create a
fresh paid job automatically.

Generation requires a saved, nonempty source with an explicitly declared
registry language. The output language must be a registry code. Every item has
an opaque unique `id` and exact half-open UTF-16 offsets `start` and `end` into
the original source. The server derives selected text itself. It rejects empty
or whitespace-only selections, out-of-range offsets and surrogate-pair splits.
Repeated spellings at different offsets are distinct occurrences.

| Task | Items per job | Item output |
|---|---:|---|
| `term-cards` | 1–15 | `{id,card}` using the strict Lexa v10 card fields |
| `context-analysis` | Exactly 1 | `{id,analysis}` with v10 `m`, `s`, `i` fields |
| `line-translations` | 1–25 | `{id,translation}` |
| `question` | Exactly 1, plus nonempty `question` | `{id,answer}` |

The `question` field is prohibited for the other tasks. Response IDs must equal
the requested set exactly: no missing, repeated, additional or guessed items.
Schema validation is all-or-nothing; partial output is not silently accepted.
Output order is reconstructed from IDs. Provider text is untrusted text, not
HTML or executable instructions.

Jobs move from `queued` to `running`, then to `completed`, `failed`, `cancelled`
or `uncertain`. A queued job has a five-minute lease; maintenance cancels an
expired queue without dispatching it. A running lease is the configured timeout
plus fifteen seconds. Expired execution and startup recovery conservatively
produce uncertainty, never automatic re-execution. Maintenance runs at startup
and on relevant capabilities/job requests; there is no promise of a background
timer firing at the exact expiry instant.

Before dispatch, the server checks the source, explanation preferences and
provider capability against the admitted job. Provider work runs outside the
SQLite transaction. Before storing a response, it rechecks authority,
cancellation, deletion, preferences and provider configuration. A source
correction during generation may leave a completed result for the original
source; `applicableToCurrentSource:false` prevents it from becoming help for the
corrected text. The frontend must independently check its account, document,
raw source, language, selected range and output language before applying it.

`GET /jobs/{id}` verifies the saved result hash. Corrupt result bytes are withheld
with `result-integrity`. `historicalResultVerified` is an integrity check,
not linguistic validation. `displayObserved:false` means completion does not
claim that the learner saw the result. Completed output does not automatically
enter the reader cache; the frontend saves its explicitly mapped annotation
through the state API.

Cancellation, browser abort and timeout cannot prove that an upstream request
stopped or incurred no cost. `externalExecution` distinguishes `not-dispatched`
from `may-have-incurred-cost`. No API here promises exactly-once provider billing.
Inspect an uncertain job and make any fresh request deliberately.

## Provider configuration

Generation is unavailable by default. Reading, manual organization, imports,
exports and unscored research-source flows do not require a provider. Keep this
explicit configuration for a provider-free installation:

```sh
NABU_LEXA_ENABLED=true
NABU_LEXA_PROVIDER=disabled
```

The implemented external adapter is the versioned Anthropic Messages endpoint
in `lexa_provider.py`. No arbitrary browser-supplied provider URL is accepted.
An operator choosing to enable it supplies all required values privately:

| Setting | Behavior |
|---|---|
| `NABU_LEXA_PROVIDER` | Empty/`disabled` means unavailable; `anthropic` selects the implemented adapter |
| `NABU_LEXA_ANTHROPIC_API_KEY` | Server-only credential; never returned in capabilities |
| `NABU_LEXA_MODEL` | Explicit provider model identifier; no inferred artifact model |
| `NABU_LEXA_ALLOWED_MODELS` | Independent comma-separated allowlist containing that exact configured model |
| `NABU_LEXA_ANTHROPIC_WORKSPACE_ID` | Optional validated workspace identifier, kept server-side |
| `NABU_LEXA_TIMEOUT_SECONDS` | Default 45; finite range 1–60 seconds |
| `NABU_LEXA_MAX_OUTPUT_TOKENS` | Default 4096; integer range 256–4096 |

Model identifiers must satisfy the adapter's `claude-…` syntax. Being syntactically
valid and allowlisted does not prove that a model is available to the operator.
Malformed or incomplete configuration reports an unavailable capability and
sanitized reason. The adapter uses a fixed HTTPS endpoint, no redirects,
`trust_env=False`, no tools, no automatic retries, bounded response bytes and a
full-call deadline. It sends bounded source context needed for the explicit
request, not Nabu account IDs or source-identifying hashes.

Provider limits include 20,000 UTF-16 source units, 80,000 UTF-8 source bytes,
8,000 UTF-16 context units, 196,608 request bytes and 131,072 response bytes.
Selections must fit the bounded supplied context. Results record configured and
returned model separately, prompt/output hashes, task, output language, source
reference/digest, timestamps, generation parameters, unreviewed status and
provider usage/request ID where actually supplied. Missing provider metadata is
not fabricated. `liveProviderVerified:false` remains explicit: the deterministic
transport fixtures validate software handling, not real service availability or
linguistic accuracy.

## Admission, storage and operational limits

| Limit | Current value |
|---|---:|
| Canonical reader state | 4 MiB; at most 100 texts |
| Source length | 20,000 UTF-16 units per text |
| HTTP body for state/import/preview | 6 MiB; canonical state still has the 4 MiB bound |
| Account storage across Lexa payload/history/receipt tables | 32 MiB |
| Records per account in each bounded history table | 5,000 |
| Queued/running result storage reservation | 196,608 bytes per job |
| Active generation leases | 2 per account; 8 globally |
| Rolling 24-hour admitted jobs with retained reservation | 100 per account |
| Rolling 24-hour admission units | 1,000,000 per account; 20,000,000 globally |
| New generation admissions | 180 per account/hour; accepted exact retries bypass this rate limit |
| Import previews | 60 per account/hour |
| Displayed-help history | Existing Circuit bound of 20,000 exposures per account |

Admission units are conservative full-source UTF-8 bytes plus a 4096 output
ceiling per request. They are not measured tokens or currency. Limits are
transactional across workers. Source storage also retains the existing Circuit
source-capacity limit. The normal record-admission ceiling does not block
terminal cancellation/clear receipts needed to recover at capacity. Capacity
failure rolls back the mutation rather than
discarding older work; export and reconcile before clearing anything.

The minimal `lexa_admission` ledger survives content clearing to prevent budget
reset and premature release of an in-flight provider lease. It contains job ID,
a deterministic hashed account key, scope, admission/dispatch times, reserved
units and lease expiry. It contains no source, prompt, response or credential.
The hash is not a claim of anonymity. Undispatched reservations can be released;
dispatched reservations remain in the rolling 24-hour allowance and become
eligible for removal after that window. Maintenance prunes eligible records.

## Disable, recover and verify

Supplied valid `variety` and safe `sourceUrl`/`audio` locators are part of the
immutable Circuit identity. A change creates a source correction and invalidates
current annotations. The provider receives a nonempty variety of at most 100
UTF-16 units as learner-declared context. Unsupported legacy variety shapes are
preserved but unresolved; no variety is inferred from script. A source link is
not fetched or turned into a media/transcript assertion.

Set **`NABU_LEXA_ENABLED=false`** and restart to disable Lexa API installation
and the Lexa shell. The value is the literal lowercase `false`. The existing
`/learn` route and source/research services remain additive and available; this
switch does not delete data or roll back schema. Disable generation separately
with `NABU_LEXA_PROVIDER=disabled` when only provider work should stop.

Follow [MIGRATION_AND_RECOVERY.md](MIGRATION_AND_RECOVERY.md) for preserved
browser exports, conflicts, backup/restore and the difference between Lexa-only
and Circuit history clearing. Follow
[RESEARCH_BOUNDARIES.md](RESEARCH_BOUNDARIES.md) before interpreting any mark,
annotation, exposure, synthetic result or graph as learning evidence.

Regenerate/check the contracts without creating the server application:

```sh
python tools/export_lexa_contracts.py --output docs/lexa-integration/API_SCHEMAS.json
python tools/export_lexa_contracts.py --output docs/lexa-integration/API_SCHEMAS.json --check
```

The real-loopback demos use disposable synthetic accounts and a temporary
database. Choose new output files; the tools refuse to overwrite receipts:

```sh
python tools/demo_lexa_backend.py --output /tmp/lexa-demo-disabled.json
python tools/demo_lexa_backend.py --fixture-provider --output /tmp/lexa-demo-fixture.json
```

The second command injects `httpx.MockTransport` in that disposable demo app;
it makes no external provider calls and explicitly labels its generated text
synthetic. Both receipts must report unchanged source before being used as
source-bound release evidence. Re-running demos is not native installation,
qualified language review, live-provider acceptance or a human learner study.
