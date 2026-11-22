# Native Windows acceptance: open requirements

**Status: not performed.** This is an executable acceptance protocol, not a
passing test report. The available implementation environment was Linux; no
native Windows host or the original user's Windows process was accessible.
Linux fault injection, API tests, and DOM fixtures do not establish Windows
startup, filesystem, browser, or upgrade acceptance.

An actual [fresh Linux normal-bootstrap run](evidence/fresh-linux-bootstrap.json)
and [log](evidence/fresh-linux-bootstrap.log) now record successful setup from an
exact inventory-staging folder with spaces and `α`. The normal launcher used no
`--ready` shortcut, created its own dependency environment and default database,
completed enabled local backups, and restarted with `--offline` without dependency
downloads. This was not the final ZIP, a Windows host, a browser-profile check, or
a restore drill. Every native Windows result below remains **NOT RUN**.

The current package and source must be taken from
[CURRENT_RELEASE.md](../../CURRENT_RELEASE.md). Application label remains
`1.18.0`, target is `1.18.1`, and Desktop Alpha is not accepted. Do not make a
Windows result for an earlier revision stand in for the final delivered package.

## 1. Test identity and private operator record

Create a new result record with these fields for each tested package. Use
synthetic representative content. Keep private filesystem/usernames and recovery
credentials out of shared support evidence; exact paths can remain in the private
operator record while the public report uses path roles and installation IDs.

| Field | Required value before a result can be accepted |
| --- | --- |
| Result | `NOT RUN`, `PASS`, `FAIL`, or `BLOCKED`, with timestamp and tester |
| Windows | Edition, version/build, architecture; native host or explicitly named VM |
| Filesystem/destination | Filesystem type, local/removable/network classification, writable/private ACL check; precise local paths retained privately |
| Python | Full version and selected executable; Python launcher behavior |
| Browser | Product/full version, newly created profile identity, actual address |
| Delivered package | Filename, size, SHA-256, source of trusted checksum |
| Source/build | Source commit, build ID, source fingerprint, schema/API versions |
| Running process | Actual application folder, launcher command, origin/port, installation ID, instance ID, actual database location |
| Build match | Frontend/backend identity, `integrityStatus`, final archive verification result |
| Environment setup | Dependency install log; network availability; any deviation from documented steps |
| Evidence | Safe logs, screenshots, content comparison report, redacted diagnostics; exact command and exit status for each check |

Current values for all actual Windows executions: **NOT RUN**. The intended
package is `Nabu-Desktop-Foundations-4f9f4a390c49.zip`, with designated delivery location
`/workspace/scratch/b017a2e1f0f3/deliverables/`. Verify its digest against the
adjacent `Nabu-Desktop-Foundations-SHA256SUMS.txt` and
`Nabu-Desktop-Foundations-DELIVERY.json`; that external receipt controls artifact
status and the history bundle's delivery commit. The executable source is
`4f9f4a390c4919aed2b48ca088a18f90441e7508`, build
`nabu-1.18.0-desktop-foundations-candidate-4f9f4a390c49-95d95e69d7b8`, fingerprint
`95d95e69d7b813fbc32400e5f28eaf37b512c81ebc5132220aca1fd015e91eef`.
Match these to the manifest and observed runtime, not to a guessed filename.

## 2. Fresh installation: step 6

1. Begin in a new writable, private user-owned folder with no existing Nabu
   database, local environment, or dependency environment. Use a genuinely fresh
   browser profile. Keep the existing installation and profile intact.
2. Verify the supplied archive checksum and extract the whole outer archive. Open
   the extracted `Nabu/` application directory; `Source-History.bundle` is its
   sibling in the outer extraction. In `Nabu/`, confirm
   `Start-Nabu.cmd`, `start_local.py`, requirements and constraints,
   `.env.local.example`, `release.json`, all three generated identity files,
   `public/index.html`, Lexa assets, Capture demo assets, and diagnostics assets
   are present. The launcher's own essential-file check must also pass.
3. With Python 3.11+ installed, open `Start-Nabu.cmd` from Explorer. First setup
   needs internet for the constrained dependencies. Record exactly what happens
   and any required intervention. A missing Python message should explain what
   to install; it is a blocked prerequisite, not a successful startup.
4. Observe the folder, database, origin, build, and installation ID printed by the
   launcher. Leave its terminal open. Confirm that the browser opens the intended
   Nabu `/explore`, not another process already using the port.
5. Open Settings → Build & connection or `/nabu-diagnostics.html`. Record a
   matching frontend/backend identity and `integrityStatus: matched`. Download
   the redacted report and check that it contains no fixture text, passwords,
   recovery codes, raw private paths, or provider credentials.
6. Follow Explore, Lexa, Read, Saved, Practice, and Capture demo using the map in
   the current release record. Verify the difference between the concept demo,
   reading interfaces, and each saved store. Retain `productMode: null`.

**Pass requirement:** the complete supplied package starts through the documented
launcher from the new folder/profile without undocumented developer intervention.
Installing missing build tools, hand-copying omitted assets, editing source, using
the hidden `--ready` option, or pointing the new copy at a developer dependency
environment does not satisfy this requirement. Record and repair the cause, then
repeat from a fresh folder.

Basic startup does not require Node/npm. For connected practice or research,
record a Node version supported by `package.json` and verify the actual operation;
diagnostics detecting an executable is not a working-runtime check. If Node is
unavailable, its dependent controls must explain the missing prerequisite while
the available local reading/account paths remain usable.

### Initial setup versus prepared offline operation

After the successful online setup, stop the server and disconnect external
network access. In the same prepared installation:

```powershell
py -3 start_local.py --offline --no-browser
```

Open the exact printed origin manually. Confirm existing text/notes, local
accounts, bundled lookup, and available review. Attempt an unconfigured or
disconnected provider control; it must describe the missing service and useful
next action. A configured key or model name does not constitute successful live
provider verification. No provider purchase or credential is required for this
local acceptance scope.

In a separate untouched folder, `--offline` must explain that the exact
dependencies first need preparation; it must not silently download them. Run
`py -3 start_local.py --check` and record that it does not create/open the database;
initial dependency/configuration preparation may still write its setup files.

## 3. Account lifecycle and interface parity: steps 11–12

Use two disposable accounts and record the receiving server/installation for
every request. Never include passwords or displayed recovery codes in shared
evidence.

| Scenario | Required observation |
| --- | --- |
| Create in main Nabu; open Lexa | One same-server session and the intended account; no unexpected guest upload. |
| Create in Lexa; open main Nabu | The same meaning and result, including initial recovery-code display. |
| Handles | 3–24 ASCII letters/digits/underscores; invalid, duplicate, and disallowed requests have consistent actionable errors. |
| Password boundaries | New/reset passwords of 12 and 128 characters accepted; 11 and 129 rejected. Preserve literal password bytes. Legacy login acceptance is separate from new-password policy. |
| Invitation configuration | A closed/invited disposable server handles missing, wrong, and valid invitations consistently in both interfaces. Preserve and restore the fixture configuration afterward. |
| Logout/relogin | Logout ends the session; relogin opens this account's correct library. Guest state remains separate. |
| Server restart | Existing accounts and library contents persist at the same origin/database. |
| Isolation | Account A's texts, notes, marks, history, pending work, and caches do not become account B's work. Test a switch while a multi-step import/save is pending. |
| Recovery | Use the one-time code to set a valid new password, then verify old session/password behavior and one-use code behavior. Keep the replacement code privately. |
| Recovery-code rotation | Rotate in Lexa and verify that only the matching confirmed account sees the new code; a late other-account response is discarded. |
| Different server | A second disposable server does not inherit an account merely because its handle matches. Record which server receives the request. |

The real Windows browser must perform these operations; passing an in-process
API fixture alone does not close this row. Use fresh-profile and returning-profile
cases, and show consistent signed-out, signed-in, and unverified connection states.

## 4. Guest import and persistence: steps 13–14

Prepare guest text with notes, manual marks, reading positions, and an original
export. Include representative records for the current language registry. Retain
an untouched original before each interrupted/failing operation.

1. Sign in without importing. Confirm the guest material has not been uploaded,
   merged, or deleted. Preview the intended import and cancel; confirm no change.
2. Preview again and explicitly confirm. Check imported source contents, IDs,
   notes, marks, and remapped positions. Re-import the exact same snapshot and
   confirm no duplicates. An ambiguous duplicated legacy ID must remain archived
   instead of acquiring an invented position mapping.
3. Interrupt a confirmed import and retain its original and pending record. Retry
   after restart. An accepted-but-unacknowledged command must reuse the same
   UUID/payload. A definitively rejected/unsupported import must preserve the
   original and explain re-preview/reconciliation rather than claim success.
4. Exercise storage refusal/quota in a disposable profile, an unsupported export,
   and an import exceeding supported combined bounds. The active library must
   remain the previous durable library when the commit fails.
5. Interrupt a save before sending, after server acceptance but before the
   browser receives the response, and while a newer edit is queued. Preserve the
   pending UUID, payload, and draft. Do not show Saved until the corresponding
   valid receipts cover all queued work.
6. Edit the same record in two tabs. Confirm the stale revision produces an
   understandable conflict instead of silent overwriting. Disconnect/reconnect
   and retry uncertain work; confirm no duplicate records or evidence events.
7. Export pending/rejected work before reconciliation and verify that the original
   and relevant recovery data are recoverable. Do not clear site data or delete
   an outbox to manufacture a green result.

Use browser request controls or a local test proxy only as documented fault
injection in a disposable setup. Label an injected case separately from an actual
network failure. DOM fixtures from this assignment already cover specific
branches; this protocol tests the actual delivered browser assets and storage.

## 5. Original backup OSError and snapshot recovery: steps 8–9

The historical observation is the word **OSError**. Its exact errno, Windows
error number, failing operation, destination, and machine state were unavailable.
The repaired Unix-only `fchmod` and read-only flush patterns are confirmed software
portability defects under Linux injection; they are not a proven diagnosis of
that original machine.

If the original environment is available, preserve a pre-change snapshot and
record the failure safely. Record Windows/Python version, filesystem, source and
destination roles, exact configured paths privately, error type, numeric `errno`
and `winerror`, failing operation, and the permissions/locking/destination state.
Keep the new diagnostics and the original failure evidence. Do not infer a
specific root cause from the exception class alone.

If the original machine/error cannot be reproduced, record **original failure not
reproduced** and verify the supported new Windows conditions below. Do not turn a
successful unrelated backup into proof of the original cause.

### Representative backup and restore drill

Use two populated synthetic accounts with sources, note/mark text, source
corrections, history, reading positions, an accepted retryable command, and an
unsent pending browser command. Record expected content/counts/identities before
backup. Use new filenames and the actual configured paths; these examples use
the defaults:

```powershell
.\.venv\Scripts\python.exe tools/backup_database.py --db ".data\nabu.sqlite3" --out ".data\backups\windows-drill-001.sqlite3"
Get-FileHash -Algorithm SHA256 ".data\backups\windows-drill-001.sqlite3"
.\.venv\Scripts\python.exe tools/restore_database.py --backup ".data\backups\windows-drill-001.sqlite3" --out ".data\restored-windows-drill-001.sqlite3" --sha256 "REPLACE_WITH_RECORDED_SHA256"
.\.venv\Scripts\python.exe tools/backup_status.py --db ".data\nabu.sqlite3" --directory ".data\backups" --diagnose
```

The CLI does not read `.env.local`; supply actual paths and any required private
environment settings. A manual snapshot is not a successful scheduled-worker
receipt. Check both manual restoration and automatic status separately.

Open the restored file in a separate disposable installation, with the original
server stopped when reusing its port. Set that installation's `NABU_DB` to the new
restored path before starting through its launcher. Compare content and account
isolation. A restore revokes existing sessions, extension tokens, recovery codes,
and public word links: verify password login and obtain a new recovery code.
Browser guest state and outboxes are not inside the SQLite snapshot; compare the
preserved browser exports/profile separately.

### Failure and interruption matrix

| Case | Required invariant and evidence |
| --- | --- |
| Destination unavailable/read-only/permission-denied | Specific useful diagnostic; active database and previous usable backups survive. Record numeric OS codes and local destination conditions. |
| Locked file/destination on Windows | Actual lock behavior observed; error/action is accurate and a retry after releasing the lock succeeds. |
| Existing output, including concurrent creator | Existing bytes survive; choose a new name. No silent replacement. |
| Interrupted snapshot/publication | No partial stage is advertised as a completed backup; prior backups remain usable; a later attempt can succeed. |
| Failed status/receipt write | No false successful latest-attempt state. Previous successful receipt and backup remain distinguishable from the latest failure. |
| Retention cleanup denied | Completed backup remains available; failure to remove an old copy retains extra copies. |
| Private directory/ACL | The actual Windows folder's ACL protects snapshots/stages as intended. POSIX permission tests do not prove Windows ACL privacy. |
| Encrypted/offsite, only if already configured and in scope | Validate encrypted retrieval and actual restoration; never upload plaintext or put a key into arguments/reports. Local success alone is insufficient. |

Record the repaired build identity and a successful representative backup/restore
after each resolved failure. Preserve failure and repair evidence without altering
the failed observation. Do not delete the active database to make a backup pass.

## 6. Startup, port, interruption, and restart: step 10

Use disposable data for intentional process termination.

- Occupy the intended port with another harmless process. Starting Nabu must
  refuse that port, explain how to proceed, leave the existing process intact,
  and avoid opening the wrong app. Retain both instance identities.
- Choose another unused port only after recording that this is a new browser
  origin. Confirm the old origin/profile still retains its guest and pending
  work. Returning to the old origin should make that work available again.
- Stop the server normally and restart at the same origin/database. Confirm
  account/library continuity and actual connection status.
- Interrupt the disposable server with accepted/unacknowledged and unsent work
  pending. Restart, sign in if needed, reconcile/retry, and compare the result.
  A process restart is not permission to discard the browser outbox.
- Use an unavailable backup destination during startup. Confirm that local app
  behavior and backup failure are both accurately reported; a backup warning
  must not be represented as a saved backup.
- Confirm repair-loading preserves browser data. A different profile, hostname,
  or port is a different storage context, not an implicit migration.

## 7. Populated upgrade and rollback: step 15

Start from an actual previous delivered installation, not a newly empty database.
Record its exact version, commit/package hash, configuration, source and database
schemas, browser profile/origin, and representative expected state. The recovered
`be9cf2d` baseline is available in the history bundle for a reproducible fixture;
do not label it as the unavailable original `b33aeac` Git object.

Follow the upgrade sequence in the current release record. Preserve a consistent
pre-upgrade database backup, original private configuration, browser exports, and
the previous complete package. Upgrade through a separate extraction. Preserve
accounts, sources, notes, marks, corrections and history, reading positions,
guest originals, and both accepted/unsent pending commands in the returning
browser profile. Record comparisons after reload and restart.

Exercise an application rollback only against data compatible with that older
application. Exercise a database restore into a new path separately. Demonstrate
that restoration removes newer server writes/receipts according to the snapshot
time and requires deliberate browser-outbox reconciliation. Never combine a
restored main database with unrelated old WAL/SHM sidecars; keep the stopped
original database and its sidecars together until recovery is verified.

**Pass requirement:** the actual populated prior installation, including relevant
browser state, upgrades on Windows without loss, silent merge, duplicate retry,
or falsely acknowledged save. A clean install, an API fixture, or a passing Linux
upgrade is insufficient.

## 8. Acceptance result and release boundary

For each section, record PASS/FAIL/BLOCKED/NOT RUN, build/package identity, exact
environment, command/action, expected versus observed state, and evidence paths.
Record defects with their original evidence and a retest on the repaired build.
If code or generated assets change, rebind relevant checks to the new fingerprint.

This protocol can close the native Windows portions of steps 6 and 8–15 only when
its actual observations exist. It does not by itself close the complete journey,
browser release verification, and delivered-package recovery required in the next
assignment. Update the authoritative record; keep Desktop Alpha unaccepted until
all release acceptance gates have been explicitly completed.
