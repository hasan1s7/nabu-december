# Source, goal, resume, and evidence contracts

Date: 19 November 2026. Target release: 23 November 2026.

These are implemented contracts in the existing Nabu application. They extend
the current Circuit API and its SQLite stores. They do not replace the language
registry, intent model, card store, evidence ledger, or review scheduler.

## Capability discovery

Authenticated `GET /api/circuit/catalogue` adds:

```json
{
  "features": {
    "workspace": {"schemaVersion": 1, "method": "PUT"},
    "goal": {"schemaVersion": 1, "method": "POST"}
  }
}
```

Clients check these feature entries before using the new routes. The existing
extension installation mounts the same Circuit implementation under
`/api/extension/circuit`; extension credentials remain distinct from website
session cookies. Existing origin, CSRF, account-header, authentication and tenant
membership checks still apply. No provider credentials are added.

## The three product modes remain unverified

`read`, `saved`, and `practice` below are existing navigation **spaces**. They are
not asserted to be the three product modes required by the four-prompt plan.
The retrieved prompt requires recovering those mode names from product evidence;
the backend does not manufacture them. `productMode` accepts only `null` until
an authoritative mapping is available. A guessed string is rejected with 422.

## Workspace: one resume pointer per account and scope

`GET /api/circuit/workspace?tenantId=...` returns:

```json
{
  "schemaVersion": 1,
  "revision": 0,
  "updatedAt": null,
  "workspace": {
    "space": "read",
    "productMode": null,
    "sourceRef": null,
    "position": {
      "selectionStart": null,
      "selectionEnd": null,
      "seconds": null,
      "scrollFraction": null
    },
    "intentRef": null,
    "explanationLanguage": null,
    "minutes": null
  },
  "intentContext": "existing structured intent-context object",
  "goal": null,
  "intentStatus": "current",
  "productModeMapping": "unverified"
}
```

The string used for `intentContext` above is explanatory: the actual response is
the existing object with actor, selection, immediate intent and organization
objective. Reading the workspace does not create a record or a learning event.
The default `intentRef` reflects an already selected current intent if one exists.

Write with `PUT /api/circuit/workspace`:

```json
{
  "requestId": "9de8abf3-168f-4460-ae8b-0eb543c4eef0",
  "expectedRevision": 0,
  "tenantId": null,
  "workspace": {
    "space": "read",
    "productMode": null,
    "sourceRef": {
      "contentId": "moment:example-from-the-returned-catalogue",
      "version": 1,
      "language": "zh-CN"
    },
    "position": {
      "selectionStart": 0,
      "selectionEnd": 4,
      "seconds": 42,
      "scrollFraction": 0.4
    },
    "intentRef": null,
    "explanationLanguage": "en",
    "minutes": 10
  }
}
```

The example content ID is a placeholder: use a reference returned by the actual
catalogue or intake. The server verifies the exact source owner/scope, version,
language, and selection against that source. It never trusts a client-supplied
passage in this route. The response is the same shape as GET with an incremented
revision and update time.

| Field | Contract |
|---|---|
| `requestId` | 16–80 ASCII letters, digits, hyphens or underscores; reuse the same ID and unchanged body only when retrying the same command |
| `expectedRevision` | Nonnegative integer; 0 creates the first workspace; stale writes return 409 |
| `tenantId` | Null for personal context, otherwise an existing authorized team scope |
| `sourceRef` | Null or the immutable `contentId`, integer `version`, and registry `language` |
| `selectionStart`, `selectionEnd` | Both null or a nonempty range of UTF-16 code units, bounded by the exact source; a surrogate pair may not be split |
| `seconds` | Null or integer media offset from 0 through 86,400 seconds; a locator, not proof of playback |
| `scrollFraction` | Null or finite number from 0 through 1; navigation state, not comprehension evidence |
| `intentRef` | Null or `{id,revision}` matching the **actual currently selected** learner intent |
| `explanationLanguage` | Null or a code from `public/nabu-core.js`'s language registry |
| `minutes` | Null or integer 1–240; explicit UI preference, not observed study duration |

No source means no position. Unknown is represented with null; it is not replaced
with a false observation or zero-valued skill estimate. A workspace stores no
source body, answer, password, provider token, or copied private browser page.

Workspace revision conflicts are distinct from goal conflicts. After a 409,
re-read the workspace and selected goal. Do not silently overwrite a goal changed
on another surface. `intentStatus: "changed"` exposes a saved pointer to an older
intent revision without rewriting the original workspace record.

## Goal form: an adapter into existing intent records

`POST /api/circuit/goal` provides a small form for the current intent system. It
does not create a parallel goal table or infer a goal from private media.

```json
{
  "requestId": "db60440e-9087-44c3-8ca3-f568d3431a18",
  "tenantId": null,
  "expectedIntentRef": null,
  "goal": {
    "activity": "Understand the words in this song.",
    "destination": "Recognize the chorus without translation",
    "timeHorizon": "In two days",
    "language": "zh-CN",
    "modalities": ["listening"],
    "minutes": 10,
    "explanationLanguage": "en",
    "sourceRef": null
  }
}
```

When there is no selected intent, this creates and selects an existing-format
learner intent. Otherwise, supply its current `{id,revision}` in
`expectedIntentRef`; the same intent receives a new revision. A concurrently
changed selection or revision returns 409. `goal: null` explicitly chooses to
explore, clears the selection, and preserves historical intent records.

The response contains `intent`, `intentContext`, the plain form projection
`goal`, and `learningEvidenceCreated: false`. GET workspace also includes the
current projected `goal`, with `intentRef` and `sourceContent`.

The adapter uses the existing `IntentContent` validator and records
`circuit-goal-form-v1` as its form/provenance identifier. Activity, destination,
time horizon, language, modalities and source are explicit user edits. Missing
destination or time horizon remains unknown. Existing unrelated context,
constraints and preferences are preserved; inferred values do not become
confirmed merely because a different field was edited.

Two structured UI values use existing intent lists:

- Minutes: `time-budget-seconds:600` in constraints.
- Explanation language: `explanation-language:en` in preferences.

The selected goal's explicit time budget can tighten the **optional-help**
seconds ceiling. It does not claim that media time or total session duration has
been measured. Learner-requested help remains distinct from unsolicited offers.
Time horizon remains the learner's text, not an automatically inferred deadline.
The explanation preference records a requested language; provider availability
and actual translated help are still checked by the existing meaning service.

Explicit modality and language constraints are read by the decision layer.
Changing the goal never creates recognition, recall, production, or mastery
evidence.

## Goal changes invalidate old offers

Preparation already freezes the selected learner-intent and organization-objective
references in its receipt. Evaluation or delivery now compares those references
with the current stored selection and revisions. A change returns an auditable
terminal cancellation with reason `goal-changed-since-preparation`.
An explicit new no-interruption constraint retains the existing, more specific
`goal-excludes-interruptions` reason for an unsolicited preparation.

This comparison uses database state, including edits made through the original
`/api/intents` API. A client cannot continue an old offer simply by resending old
UI flags. Cancellation does not require successful inference, and its command-only
receipt can be replayed when the model runtime is unavailable. Fresh independent
evidence with an unchanged goal can still change the final selected help.

## Existing source and evidence contracts retained

| Object | Identity and meaning |
|---|---|
| Source | Intake stores an immutable snapshot. Text/language/URL/media-offset changes create a different content-addressed identity. The prior snapshot is retained |
| Occurrence | Exact selected UTF-16 range within the source, with declared language and optional media locator; an encounter is not scored knowledge |
| Saved moment | Keep writes the existing moment event with original excerpt and location; save mode never implies mastery |
| Task | Versioned task and analysis references from the source's authored catalogue; arbitrary imports do not borrow unrelated tasks |
| Attempt | Owner/scope, task, source, support availability, response and version are fixed for that attempt |
| Response | A bounded choice or answer, its original scoring/rubric interpretation, and the support snapshot at response time |
| Evidence | Immutable original event identity, actor, task/source versions, assistance, modality and event time; no non-click success or automatic neighboring-concept mastery |
| Decision | Versioned implementation and policy, actual goal refs, source hash and event manifest; replay reports unavailable or changed inputs rather than fabricating them |

`POST /practice/start` atomically records its evaluated choice using the existing
decision table with stage `practice-start` and `interventionId: null`. The start
response includes `decision`, `requestedTaskRef`, and `recommendationFollowed`;
`attempt.decisionId` links to the ordinary read/replay routes. The frozen model
snapshot is unchanged. An explicitly requested eligible task can differ from the
recommendation, so neither choice is rewritten to imply agreement. Retrying a
start command does not create another receipt. Older attempts without that
reference remain readable with `decisionId: null`.

`/practice/.../support` records help before an answer. Support opened after the
answer does not retroactively alter the earlier evidence. A duplicate command
does not produce a second response. Navigation, goals, saved positions, media
locators, and silence generate no scored learning evidence.

## Migration, ownership, export and deletion

`circuit_workspaces` is an additive `CREATE TABLE IF NOT EXISTS` table keyed by
`(owner_user_id,scope)`. It does not renumber the existing database version or
rewrite cards, evidence, sources, schedules, or intent history. Existing startup
schema initialization installs it on a compatible older database.

Workspace and goal writes share `circuit_commands` idempotency. Commands are
owner-scoped and contain an operation/body hash. A changed request under the same
ID is rejected. Unchanged immediate retries return the same result. A workspace
retry retains its original navigation revision but projects the current goal.
A goal retry after the selected goal changed or was deleted returns 409 without
repeating the mutation. Retry receipts contain goal references, not another copy
of private goal text. Clients refresh current state before a subsequent edit.
Team membership is checked before reads,
writes **and retries**. Account-header checks prevent cross-tab account confusion.

Circuit export includes workspaces. Circuit-history deletion clears workspace,
input, command and decision stores, while explicitly retaining the existing goal,
saved-item and evidence stores. Those stores keep their existing deletion
operations. Account deletion cascades all account-owned circuit and intent data.
Stored command metadata is private and removed with circuit history or account
deletion. Deleting an intent through the existing API cannot recover its text
from the new workspace/goal retry routes.

## Verification

`tests/test_circuit_day_one.py` exercises real authenticated HTTP, SQLite and
source contracts. It covers a populated compatible database copy with the new
table absent; card/evidence preservation; source revision identity; UTF-16 bounds;
restart/resume; goal reuse; request conflicts; registry-wide goal/workspace paths;
owner isolation; revoked membership; old-goal offer cancellation; and history and
account deletion. These synthetic checks do not establish human learning gains
or native-device installation success.

Run from the repository:

```bash
.venv/bin/python -m pytest -q tests/test_circuit_day_one.py
.venv/bin/python -m pytest -q tests/test_circuit_backend.py tests/test_circuit_frontend_api.py tests/test_circuit_extension_api.py
.venv/bin/python tools/day_one_acceptance.py --output /tmp/nabu-day-one-acceptance.json
```

The acceptance tool creates three disposable synthetic role accounts with random
in-memory credentials, uses an original Mandarin engineering fixture, checks
capture/goal/Keep/resume and restart, and starts a separate local uvicorn process
to check `/api/health` and `/learn` over actual loopback HTTP. It stops the server
and removes its databases afterward. This is not a released-song, audio,
pronunciation, human-learning, native-installation or production-deployment test.


## Days Two and Three contract additions

`DAYS23_BACKEND.md` is the complete additive contract for this phase, including
request/response fields and honest media boundaries. The earlier JSON examples
above show the Day One subset, not an exhaustive current feature response.

| Addition | Interface / data | Compatibility and evidence rule |
|---|---|---|
| Client execution capability | context.clientCapabilities schemaVersion 1; renderers, responseModes, playableAssets | Omission means written/text/choice; audio permission alone does not grant a playable task |
| Authored playback | practice playback event + exact mediaRef/kind/position | Matching actual start/end; second start records extra replay; no click-to-completion shortcut |
| Source preparation | POST /sources/analysis | Versioned descriptive annotations and unknowns; no learner observation created |
| Immutable correction | POST /sources/revise | New contentId/revisionOf; old evidence remains; 409 exposes successor through analysis.revisionState |
| Real short-section bridge | POST /sources/bridge | Source and persisted destination/returnPosition; no unrelated assessment |
| Source exposure | POST /sources/exposure; circuit_exposures | Owner/scope/request-id, client-observed kind and server receipt time; export/delete/replay manifest |
| Deadline | goal.deadlineAt + deadlineTimeZone | Explicit paired value; omitted fields preserve older deadline; original wording remains |
| Several modalities | Existing goal.modalities array | Reuses structured intents; does not combine recognition/recall/production evidence |
| Delivered repair | selected.assistancePlan and delivery evidenceContext | Exact failed task/support, matched contrasts only, explicit eligible check override |
| Implementation identity | All worker modules plus circuit_media.py and decision-analysis module | Different implementation requires reopening an old attempt; replay never silently substitutes today's model |

New source routes are also available through the existing authenticated
`/api/extension/circuit` facade; the Chrome worker permits only their exact
allowed method/path pairs. No arbitrary URL proxy or extra capture permission
was added. Local text import and original-media controls are frontend delivery
routes, not claims of server transcription or protected-media extraction.
