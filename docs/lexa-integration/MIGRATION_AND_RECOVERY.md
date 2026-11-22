# Lexa migration, source correction and recovery

The migration boundary preserves a valid legacy v3 snapshot as inspectable data,
then creates new account-bound document identities for its texts. It does not
infer learning, normalize the source, repair unknown linguistic analysis or
invent old timestamps. The original supplied standalone artifact remains under
`lexa/reference/`; its recovered modules and build reconstruction are separate
from the maintained integration. See [API_AND_OPERATIONS.md](API_AND_OPERATIONS.md)
for live request models and [RESEARCH_BOUNDARIES.md](RESEARCH_BOUNDARIES.md) for
the meaning of saved annotations and manual marks.

## 1. Preserve the original browser data first

The original browser storage key is **`clickable-reader-v0`**. Browser storage
belongs to an origin; a new Nabu server cannot inspect another site's local
storage or an old `file:` page by claiming it is the same product. Signing into
Nabu does not silently upload a guest library. Use explicit export, preview and
import from the original origin.

If the original page has no export control, the following browser-console
snippet, run on that original page, downloads the exact stored JSON string.
It does not parse, rewrite or remove it:

```javascript
const raw = localStorage.getItem('clickable-reader-v0');
if (raw === null) throw new Error('No Lexa state exists on this origin.');
const blob = new Blob([raw], {type: 'application/json'});
const url = URL.createObjectURL(blob);
const link = document.createElement('a');
link.href = url;
link.download = 'Lexa-original-state.json';
document.body.appendChild(link);
link.click();
link.remove();
setTimeout(() => URL.revokeObjectURL(url), 1000);
```

Retain that file unchanged. The maintained reader's account/data dialog can
export the current browser draft, export account history, preview guest import,
or select a JSON export file. Its local export includes a `state` envelope and
available local source-recovery data; on a guest page it also retains the raw
original legacy-storage string. An account export contains server history in
addition to the current state. Importing the state from such an export creates
new texts; it is not a database restore and does not recreate old credentials,
provider authority or scored attempts.

## 2. Validate and preview before importing

The pure contract in `lexa_contracts.py` requires `v:3`, at most 100 texts, a
bounded JSON structure and a canonical state of at most 4 MiB. Each source is at
most 20,000 UTF-16 units. Future/unsupported versions, unsafe object keys,
nonfinite numbers, malformed known fields, invalid manual statuses or exceeded
bounds fail explicitly. Invalid legacy marks are not coerced into Known/Study.
The original file stays recoverable; no partially repaired import is committed.

Validation rejects `__proto__`, `prototype` and `constructor` as object keys at
every nesting level. It bounds depth, node count, collection sizes, keys and
strings, rejects lone surrogates and unsupported control characters, and keeps
integers within the browser's exact integer range. The raw JSON parser also
rejects duplicate object keys. JSON and Unicode validity are prerequisites for
lossless migration; arbitrary malformed or executable input is not accepted.

Source strings retain their exact whitespace, CRLF, punctuation, diacritics,
combining sequences and valid non-BMP characters. Selection offsets use UTF-16
code units into that exact string. A span cannot split a surrogate pair. The
language registry comes from `public/nabu-core.js`; it is not duplicated as a
new independent language list. Declared names/codes resolve to the registry,
including `Chinese`/`Simplified Chinese` to `zh-CN`. Script grouping is not
language identification. Blank text, `Other` and unidentified languages remain
unresolved records with no Circuit source until the learner resolves them.

`POST /api/lexa/import/preview` returns counts for texts, source units, marks,
notes, cards, analyses, translations and questions, together with duplicate-ID
and unresolved-source counts. Warnings identify unreviewed annotations,
untrusted legacy metadata and unknown question-answer language. They do not
fabricate review, provenance or linguistic certainty. `learningEvidenceCreated`
is false.

### Canonical digest is not a raw-file digest

The preview `digest` is SHA-256 over canonical UTF-8 JSON: sorted object keys,
compact separators, preserved Unicode strings and no nonfinite constants. The
`digestBasis` explicitly says `canonical-json-utf8`. Reformatting JSON or
changing its object-key order can leave this digest unchanged. Editing source
whitespace or another stored value changes it.

The server archives the exact accepted **parsed snapshot**, including safe
unknown fields and original legacy IDs. It does not claim to retain the original
JSON file's indentation, escape spelling or raw byte order. Keep the raw export
when byte-for-byte file recovery matters; compute/store its separate file hash
without labeling it the migration digest.

## 3. Explicit import and identities

An import supplies `requestId`, `expectedRevision`, optional `tenantId`, the
previewed `snapshot`, and `confirmImport:true`. The server repeats validation
inside the authorized workflow. A preview does not reserve the account revision;
if the library changed, reconcile before importing.

Every imported text receives a deterministic UUID derived from the canonical
import digest and its original array index. Two legacy rows with the same `id`
remain two rows. An identical source already in the destination is never merged
by migration. The mapping receipt records each index, legacy ID and new client
ID; the backend separately assigns the server document ID. Circuit may reuse a
content-derived source reference for identical source content, but that is not
a merge of Lexa documents, notes or manual marks.

The account/scope/digest import ledger prevents repeated imports of the same
canonical snapshot, even with a fresh command UUID. It returns `alreadyImported`
and the original mapping receipt with current state. Exact command retries use
the command receipt. This ledger is account-scoped and disappears when Lexa
content/history is explicitly cleared; it is not a perpetual global ban on
reimporting a previously exported library.

Preserved data includes active `gloss`, `lines`, `lt` and `qa`, alternate
language banks `gl`, `ll` and `tl`, notes, manual statuses, settings, safe unknown
fields and orphan annotations that currently match no visible token. Existing
destination settings win conflicts; missing destination settings can be copied
from the guest snapshot. The complete original remains in the import archive,
so a setting conflict does not erase its prior value. Imported active caches do
not acquire a verified explanation language merely because the destination has
a different UI/help language. The reader labels legacy annotations as
unverified in both occurrence context and explanation language.

Document-level `_nabu` from an import is stripped from the executable copy and
rebuilt by the server. Its old value remains in the original archive. Legacy
provider names, timestamps, review flags or annotation metadata, where supplied,
are data to inspect; they do not become trusted provenance. Missing timestamps
remain missing, and an existing numeric zero remains zero. New server import
receipts record the actual import time, which is a different event.

Manual marks have exactly these meanings:

| Stored value | Reader label | Evidence meaning |
|---|---|---|
| `0` | Unsorted | Manual organization |
| `1` | Study | Learner-chosen organization/rehearsal set |
| `2` | Known | Learner self-report, not a scored success |

An imported cache or mark cannot create a research observation, advance a
posterior, satisfy an unaided delayed check, confer a rubric, or supply a missing
product mode.

## 4. Editing a source preserves its earlier history

A source-text or declared-language edit is not an in-place rewrite of the old
source. The backend stores the previous document and the incoming source-bound
cache fields in document history. It then clears active `gloss`, `status`,
`lines`, `notes`, `lt`, `qa`, `gl`, `ll` and `tl` for the corrected document.
Archiving both the old document and incoming stale fields matters: a newer local
draft may contain notes or generated help that the last server snapshot lacks.

The returned `_nabu.correction` records that history is preserved, active
source-bound data was reset and occurrence mapping is unresolved. Same-language
text corrections use the existing immutable Circuit lineage. A language change
creates a separate source and transfers no linguistic credit. Empty/unresolved
corrections have no active source reference. If the old source already has a
newer correction, the server reports a conflict for explicit reconciliation.

Do not recover a note or generated answer by matching only a normalized word.
Review its original source revision, exact span and language. Repeated words
can have different meanings or roles. The old source, saved events and attempts
retain their original references and may still be a valid return destination.
They are not retroactively retargeted to the corrected text.

`GET /api/lexa/documents/{document_id}/history` and the account export retain
these records. Removing a document cancels queued/running local jobs and keeps
an identity tombstone. A stale whole-state save cannot resurrect that client
ID; an intentional recovery is an explicit import/new copy.

## 5. Reconcile network and account interruptions

The connected browser stores draft, pending-state and command data under the
current account ID. A save first persists its exact command locally, sends it,
then removes the pending entry only after a confirmed response. Account/session
changes increment the client epoch, abort active fetches and reject callbacks
from the old account. Browser abort cannot undo a server-side commit or a
provider request, so inspect the durable record before starting new work.

Use **Retry pending save** for uncertain transport completion. Use **Archive
local draft and reload account** when explicit reconciliation is needed; that
path keeps a browser recovery copy instead of forcing a conflicting overwrite.
Export before resetting unavailable/full browser storage. Logging into another
account never authorizes uploading the previous account's private draft.

After restart, running generation becomes `uncertain`. Queued work is not
automatically executed; expired leases are conservatively retired. Inspect its
source binding and status. Any fresh generation request is explicit and can
incur a separate provider charge.

## 6. Export and clear have different scopes

| Operation | Content affected | What remains |
|---|---|---|
| Local/browser export | No deletion | Raw legacy string where available, current draft and local recovery |
| Lexa account export | No deletion | Current snapshot, documents/history, imports, commands, jobs and admission records in that scope |
| Circuit export | No deletion | Existing immutable sources/evidence plus research and Lexa archives |
| `DELETE /api/lexa/history` | Lexa annotations, active state, histories, imports, jobs and old commands | Advanced state revision, document identity tombstones, separate Circuit source/assessment history and minimal admission accounting |
| `DELETE /api/circuit/history` | Existing Circuit operational history/sources/workspaces plus research and Lexa history | Existing goals, saved items and learning evidence in their separate stores; Lexa identity/accounting safeguards |

The Circuit clear body uses the existing
`{"confirm":"delete-circuit-history"}` contract and optional `tenantId`.
The Lexa clear uses its own UUID/revision/confirmation contract. Neither should
be called as an automatic conflict repair. The minimal admission ledger is
non-content accounting for a rolling 24-hour bound; clearing content cannot
reset incurred reservations or free an in-flight provider call. It becomes
eligible for removal after the retention window and is pruned by maintenance.
Its hashed owner key is not claimed to be anonymous.

## 7. Backup, restore and rollback

Use the existing SQLite backup tool; copying a live database file alone can
omit committed WAL state. Choose a new destination:

```sh
python tools/backup_database.py --db /private/nabu.sqlite3 --out /private/backups/nabu-before-lexa.sqlite3
```

Restore a completed, verified snapshot to a **new** database path with the
existing recovery tool:

```sh
python tools/restore_database.py --backup /private/backups/nabu-before-lexa.sqlite3 --out /private/nabu-restored.sqlite3 --sha256 EXPECTED_FILE_SHA256
```

Replace the digest with the trusted backup-file digest. The tool refuses an
existing output, validates the database, checkpoints recovery changes and
publishes a complete file. Encrypted backups additionally use `--encrypted`
and a privately supplied `NABU_BACKUP_KEY`, never a key in command arguments.
Stop the application before an operator swaps production database files.

Restore revokes stored sessions, extension tokens and recovery codes, and marks
old public word links revoked. Users sign in or reconnect after recovery; old
browser requests are not a recovery credential. Startup recovers in-flight
Lexa jobs conservatively without dispatching them again. Keep the consistent
backup and original raw export until the intended data is verified.

For an additive feature rollback, set `NABU_LEXA_ENABLED=false` and restart.
That removes the Lexa shell/API surface without removing existing `/learn` or
destroying Lexa tables. A database restore is a distinct, broader operation;
disabling a reader does not require replacing unrelated learner history.

The recorded software recovery gate passed within the final eight-gate run,
which also passed **1,187 JavaScript tests, 239 DOM/interface tests and 1,032 Python tests** with zero failed or unverified cases.
The verified implementation is `9b980f32a178c804098d0f85319081d8cd126f91` with executable
source-manifest SHA-256 `78fbd3cba991fd8fd6762c5f12f5beff3ffbbfc3d70c03ec7a49cc9c5f8142d8`; the
[final gate receipt](final-verification/results.json) records unchanged source.
The [provider-disabled HTTP demo](demo-disabled.json),
[fixture-provider HTTP demo](demo-fixture.json) and
[actual-bundle HTTP/DOM journey](http-dom-acceptance.json) match that repaired
source. The latter explicitly checked original import preservation, source
correction history, reload and account isolation through real HTTP.

See [ACCEPTANCE.md](ACCEPTANCE.md) for exact counts, logs and scope. Independent
offsite recovery, a production migration, installed native clients and a live
provider restoration remain separate acceptance work. Fresh recovery of the
final ZIP/bundle requires its own delivery receipt; passing the software
backup/restore gate does not establish that those later archive bytes were
recovered successfully.
