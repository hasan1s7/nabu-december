# Current release record: Nabu desktop foundations

**Application label: 1.18.0. Target: 1.18.1 Desktop Alpha. Status: foundations candidate; Desktop Alpha not accepted.**

This is the authoritative installation, verification, and handoff record for this
delivery. `release.json` is the machine-readable version authority; it declares
`desktop-foundations-candidate` and `accepted: false`. Neither a successful test
run nor a generated package changes that acceptance state. Steps 1–15 have
implemented repairs and scoped verification below, with explicitly open Windows,
real-browser, and delivered-package acceptance requirements.

Patrick owns UX. Existing entry points and working data remain intact. The exact
existing `productMode: null` value is preserved. Explore, Lexa, Read, Saved,
Practice, and Capture are entry points; this delivery does not define new product
modes. No GitHub push or external deployment is authorized by this record.

## 1. Delivery identity and provenance

The executable source is fixed by the manifest identity below. The external
`Nabu-Desktop-Foundations-DELIVERY.json` and
`Nabu-Desktop-Foundations-SHA256SUMS.txt`, supplied beside the ZIP, identify the
completed artifacts, delivery commit, hashes, and package checks actually
observed. Their recorded status governs artifact verification; this file does not
predeclare a pending package check successful. A filename alone is not proof of
the running source. Earlier test results do not certify changed source,
regenerated browser assets, or a newly assembled archive.

| Item | Exact identity or current state |
| --- | --- |
| Application / target | `1.18.0` / `1.18.1`, from `release.json` |
| Channel / accepted | `desktop-foundations-candidate` / `false` |
| Working source folder | `/workspace/scratch/b017a2e1f0f3/nabu` |
| Branch | `work/desktop-alpha-foundations` |
| Final source commit | `4f9f4a390c4919aed2b48ca088a18f90441e7508` |
| Delivery commit | Read the recovered bundle branch HEAD and match the adjacent `Nabu-Desktop-Foundations-DELIVERY.json`. A later documentation/manifest commit does not change the source commit above. |
| Build ID | `nabu-1.18.0-desktop-foundations-candidate-4f9f4a390c49-95d95e69d7b8` |
| Executable/source inventory fingerprint | `95d95e69d7b813fbc32400e5f28eaf37b512c81ebc5132220aca1fd015e91eef` — policy `nabu-desktop-source-v1`, 482 files, clean executable source at generation |
| Consolidated ZIP | `/workspace/scratch/b017a2e1f0f3/deliverables/Nabu-Desktop-Foundations-4f9f4a390c49.zip`; use its actual distributed location after download |
| ZIP digest and artifact status | Adjacent `Nabu-Desktop-Foundations-SHA256SUMS.txt` and `Nabu-Desktop-Foundations-DELIVERY.json` |
| Full-history recovery bundle | `Source-History.bundle` inside the outer ZIP, alongside `Nabu/`; bundle digest and recovered HEAD are in the external delivery receipt/checksum file |
| Final integrated verification index | [VERIFICATION.json](docs/desktop-foundations/evidence/VERIFICATION.json), containing the final suite commands, counts, and results |
| Observed direct-checkout runtime | [Browser-attempt results](docs/desktop-foundations/evidence/browser/results.json) and [launcher log](docs/desktop-foundations/evidence/browser/launcher.log): actual folder `/workspace/scratch/b017a2e1f0f3/nabu`, `http://127.0.0.1:44921`, installation `c1e84232170d7ae6`, instance `9d538dc83acd489ab92f9a7e2a2b3b02`; server startup/health identified, Chromium UI blocked; process stopped afterward |
| Observed disposable inventory-copy runtime | [HTTP results](docs/desktop-foundations/http-integration-results.json) and [redacted launcher log](docs/desktop-foundations/http-integration-results.log): `http://127.0.0.1:56075`, installation `964291d49049cc00`, restart instance `c7b9c6556f384e86b58a39146985efa2`; 32 checks passed, fixture processes/data removed after the run |
| Observed fresh Linux normal-bootstrap runtime | [Fresh bootstrap results](docs/desktop-foundations/evidence/fresh-linux-bootstrap.json) and [log](docs/desktop-foundations/evidence/fresh-linux-bootstrap.log): new writable inventory-staging folder with spaces and `α`, `http://127.0.0.1:57433`, installation `e781086be8f39446`; own dependency environment/default data and backup succeeded, followed by offline restart without dependency downloads |
| Original user Windows runtime and its package/source match | Unavailable in this environment; not inferred from historical filenames |

This desktop delivery runs Python and browser JavaScript from the complete source
package. The fingerprint binds its declared executable/source inventory; it is
not a claim that a separately signed native executable exists.

The ZIP contains an application directory `Nabu/` and its sibling
`Source-History.bundle`. Extract the outer ZIP, then open `Nabu/` to launch the
application. Archive/bundle digests and the later delivery commit are deliberately
recorded outside the ZIP: embedding the ZIP's own digest or the commit containing
this file would create a self-reference. Keep the adjacent delivery receipt and
checksum file with the archive. The package-only checks planned for this delivery
are fresh Linux dependency preparation, prepared offline startup, and bundle
reconstruction; claim them only to the extent the external receipt records their
actual result. A populated delivered-package/browser/Windows recovery remains in
the next assignment.

The direct-checkout probe used the prepared interpreter
`/workspace/scratch/b017a2e1f0f3/.venv/bin/python` with
`/workspace/scratch/b017a2e1f0f3/nabu/start_local.py --ready --no-browser --port 44921`
and a disposable database. Its launcher and health endpoint identified the exact
source before Chromium failed to start. This establishes an identifiable runtime,
not a browser pass or a fresh dependency-installation pass. The separate HTTP run
used an inventory-matched copy whose temporary path is redacted in its retained
log. Neither runtime remains running, and neither is the unseen original Windows
installation.

A separate fresh Linux run exercised the normal launcher without `--ready` from
an exact manifest-inventory staging directory, initially containing no dependency
environment, private configuration, or data directory. It created its own `.venv`,
installed constrained dependencies, copied the default private configuration,
created the default database, and completed an enabled local backup. The same
installation restarted with `--offline` without another dependency installation
or downloads. Both starts reported the expected build and ready backup state.
This is observed inventory-staging evidence, not extraction of the final ZIP,
native Windows execution, a browser-profile check, or full restored-data recovery.

### Recovered starting point

| Reference | What is established |
| --- | --- |
| `2389b23d00d330fdc14c935d3416b6c33a981c25` | Recovered integrated source ZIP and full-history bundle agree on this baseline. |
| Historical hotfix `b33aeac` | Twenty-seven delivered patch payload hashes were validated and applied to the recovered baseline. The original `b33aeac` Git object was not recovered. |
| `be9cf2d7ebb38bb70c7b1f8bc476580cd74687d7` | New local commit recording that recovered baseline plus the validated hotfix payloads. This is the actual baseline for the new upgrade and regression checks. |
| Historical tested reference `79d541f` | Historical pointer only; its Git object and current-package certification are unavailable. |
| Historical branch `fix/capture-demo-startup` | Historical pointer, not the current working branch. |

The new foundation changes are subsequent work; `be9cf2d` is not their final
source identity. Preserve the recovered commits in the recovery bundle so the
populated-upgrade harness can reproduce its prior-version fixture.

### Identify the copy that is actually running

Start the documented launcher from the extracted `Nabu/` folder. Retain its printed
application folder, build ID, installation ID, database path, and exact URL in a
private operator record. The default URL is
`http://127.0.0.1:8000/explore`; use the URL actually printed when a different
port is configured.

Open **Settings → Build & connection**, or `/nabu-diagnostics.html` at that same
origin. Confirm that the frontend and backend build IDs/fingerprints match and
integrity is `matched`. `/api/health` identifies the running service and launcher
instance; `/api/diagnostics` reports current safe operational information. The
launcher opens a browser only when the health response identifies this
installation and this launcher instance. Its readiness check does not simply
trust a listener on the requested port.

The server captures its executable identity at process creation. Diagnostics
detect changed installation files and ask for a restart. After an upgrade, stop
the old process, start the new copy, and reload already-open Nabu tabs. The
diagnostics page compares the served frontend manifest with the running server;
it cannot inspect JavaScript that another old tab has already loaded.

`BUILD_MANIFEST.json` is the complete inventory. `public/build-info.json` and the
root `build-info.json` are its generated frontend identities. See
[BUILD_IDENTITY.md](docs/desktop-foundations/BUILD_IDENTITY.md) for the exact
fingerprint exclusions, source/delivery commit distinction, and archive trust
boundary. A matching unsigned archive declares provenance; it does not
independently authenticate its claimed Git author or commit.

## 2. Entry points and operating states

| Entry point | Route and purpose | Data/account boundary |
| --- | --- | --- |
| Explore | `/explore`: browse the existing media collection and open a passage. | Main-app account state applies when the server is available. |
| Lexa | `/lexa`: bring your own text, read, request configured help, and keep notes. **Sign in / data** contains account and explicit import controls. | Uses the same receiving server/session as main Nabu; guest material remains separate until explicitly imported. It can be disabled by the server operator. |
| Read | `/learn`, then **Read**, opens the reading beta. `/read` remains the classic text reader. | These are existing reading interfaces, not newly assigned product modes. |
| Saved | `/learn`, then **Saved**, opens kept passages. `/library` retains classic saved word cards. Lexa texts remain in Lexa. | These stores are not silently merged or renamed into one library. |
| Practice | `/learn`, then **Practice**, opens optional passage practice. `/review` retains classic word-card review. | Practice does not retroactively turn assistance, a manual mark, or a note into independent learner success. |
| Capture demo | `/capture-demo.html`: account-free concept demonstration. | Demo actions do not capture another app or save into an account. Extension/native capture acceptance is separate. |

The language registry in `public/nabu-core.js` remains the coverage contract:
`en`, `ar`, `zh-CN`, `fr`, `ru`, `es`, `de`, `it`, `ja`, `ko`, `pt`, `tr`.
Selector presence is not proof that a complete journey works in a language.

| Capability/state | Declared behavior and useful action |
| --- | --- |
| Local server after dependencies are prepared | Accounts, local storage, existing text/notes, bundled word-bank lookup, and existing review do not require an external AI credential. Keep the server running for account operations. |
| Initial installation without prepared dependencies | Internet is required to install the constrained Python dependencies. `--offline` explains what setup is missing and does not download packages. |
| Prepared installation without internet | `--offline` starts using the prepared dependencies. Available local work remains usable; a remote translation, cloud speech, provider request, remote media, or offsite upload still requires its own connection. |
| Server stopped or static preview | The interface must distinguish unavailable account sync from locally retained work. A static server does not create Nabu accounts or run database backups. |
| DeepL translation | Available only when the server is configured and the requested service succeeds. A configured key is not a live verification result. Bundled lookup and manual work remain useful when unavailable. |
| Cloud speech | Requires a configured provider and a voice for the selected language; an available device voice is a separate option. No provider acceptance is implied by a configuration flag. |
| Lexa requested help | Requires the enabled reader and an explicitly permitted provider/model configuration. Existing text, notes, and saved help remain readable when help is unavailable. Model access and language quality remain unverified here. |
| Connected practice/runtime | Requires the bundled worker and a supported Node executable. Diagnostics explains missing prerequisites; detection alone does not verify the version or execute the worker. |
| Council dialogue | No configured adapter in this delivery; the unavailable response explains the missing dependency. Do not infer a working conversation provider. |
| Automatic backup | Enabled in the local launcher template, subject to actual destination/configuration status. Confirm a successful snapshot and restoration. Local backup alone does not establish offsite recovery. |

Diagnostics shows connection, same-server signed-in/signed-out state, configured
services, and backup state. Its downloadable report omits learner text, notes,
credentials, recovery codes, private filesystem paths, and provider secrets.
`configured`, `demonstrated`, and `verified` remain different claims.

## 3. Steps 1–15: implementation and acceptance matrix

**Implemented** means code or an operator procedure exists. **Verified** is
limited to the named environment, source/evidence scope, and observed checks.
**Demonstrated** describes a runnable path without complete acceptance.
**Unavailable** means an environment or original observation could not be
obtained. **Planned** means a remaining check, not a completed capability.

| Step | Implemented or observed in this assignment | Verification and remaining requirement |
| --- | --- | --- |
| 1. Running copy | Direct checkout `/workspace/scratch/b017a2e1f0f3/nabu` launched and identified through health before Chromium failed; a separate inventory-matched copy completed HTTP verification. | Folder/command/address/build and installation/instance IDs are recorded above and in [browser-attempt evidence](docs/desktop-foundations/evidence/browser/results.json); [HTTP results](docs/desktop-foundations/http-integration-results.json) contain 32 passing checks. Original Windows copy remains unavailable. |
| 2. One build identity | `release.json` drives version labels; generated manifest binds source, commit, build ID, and schema/API versions. | Clean source identity observed by the HTTP run; final manifest check is [identity-final.json](docs/desktop-foundations/evidence/identity-final.json), with suite results in [VERIFICATION.json](docs/desktop-foundations/evidence/VERIFICATION.json). Archive verification is recorded externally. |
| 3. About and diagnostics | Dedicated page and main Settings link; safe report, provider availability, connection/account state, backup status. | Final HTTP run verifies served bytes, matching identities, and diagnostic redaction. Final source/API/DOM results are in [VERIFICATION.json](docs/desktop-foundations/evidence/VERIFICATION.json). Actual browser execution is blocked. |
| 4. Authoritative record | This file owns current instructions; scoped reports and historical records are linked separately. | Exact executable identity is above; external delivery receipt owns artifact digests and final packaging observations without circular self-hashing. |
| 5. Entry points | Existing routes and account semantics are described in diagnostics and the table above; `productMode: null` preserved. | Source/API mapping reviewed. Unfamiliar-user navigation and real-browser journey remain open. |
| 6. Fresh Windows install | Launcher checks essential files, prepares constrained dependencies, rejects occupied ports, and distinguishes prepared offline startup. | [Normal fresh Linux bootstrap](docs/desktop-foundations/evidence/fresh-linux-bootstrap.json) passed in a new writable folder with spaces/`α`, its own environment and default data; offline restart needed no dependency downloads. This used staged inventory, not the final ZIP. Native Windows/fresh-profile acceptance remains unperformed. |
| 7. Actionable prerequisites | Missing dependencies/services and configured-versus-live provider status have specific next actions. | Linux/API/DOM coverage within recorded suites; complete advertised-control behavior in declared browser states remains a later acceptance gate. |
| 8. Windows backup OSError | Removed Unix-only `fchmod` dependency, flushed a writable handle, and added platform-appropriate no-overwrite publication and safe error details. | Old failure patterns reproduced under explicit Linux fault injection; corrected cases pass. Original Windows error number, operation/path, and cause are unknown. Native failure/repair evidence remains required. |
| 9. Backup and restore | Consistent SQLite snapshots, validated new-path restore, preserved prior backups, latest-attempt diagnostics, interrupted/failing destination handling. | Synthetic populated recovery and fault tests pass on Linux. Native Windows snapshot/restore comparison and actual destination behavior remain open. |
| 10. Startup/restart | Occupied-port refusal, instance-specific readiness, pending-work preservation mechanisms, origin/profile explanation. | [Final HTTP results](docs/desktop-foundations/http-integration-results.json) verify same-origin restart, sessions, account data, and exact pending-command replay. Its pending client is a command file, not browser storage; native/browser interruptions remain open. |
| 11. Windows account lifecycle | Existing server accounts/recovery retained; receiving-server ownership and account isolation verified through real SQLite/API fixtures. | Linux lifecycle/recovery passes. Windows setup/create/login/logout/relogin/restart/correct-library/recovery is unperformed. |
| 12. Main/Lexa parity | Shared credential contract, consistent signup/recovery constraints, Lexa forgot-password and recovery-code rotation UI. | API/DOM suites pass, including account-switch races. Real-browser parity and Windows behavior remain open. |
| 13. Guest import | Explicit preview/confirmation, atomic guest commit, archived original, durable pending account import/retry, repeated-import deduplication. | All-12-language DOM fixtures plus API bounds/unsupported/failure/retry checks pass. Real-browser confirmation/interruption acceptance remains open. |
| 14. Persistence | Strict save receipts, no premature Saved while newer edits remain queued, exact UUID replay, revision conflicts, account-epoch guards. | Four baseline defects reproduced; repaired client and existing sync/offline/isolation checks pass. This does not certify every browser failure mode or control. |
| 15. Populated upgrade | Actual recovered prior source and shipping bundle are used to populate database/browser fixtures, then opened with current source. | Existing accounts, notes, marks, corrections/history, positions, imports, and pending commands preserved in recorded Linux/DOM checks. Schema remains 4→4. Native Windows and delivered-archive upgrade remain open. |

## 4. Installation and everyday startup

Use the consolidated package named in section 1. Extract the **whole** outer
archive to a new writable, user-owned folder, then enter its `Nabu/` directory;
do not run inside a ZIP viewer. Python 3.11 or
newer is required. Basic desktop startup does not require Node/npm; generated
browser assets are included. Connected practice and research additionally require
a supported Node version listed in package.json. Diagnostics distinguishes a
detected executable from a verified working runtime. Windows acceptance is still pending despite the
implemented Windows launcher.

On Windows, double-click `Start-Nabu.cmd`, or run from that folder:

```powershell
py -3 start_local.py
```

The launcher creates its local `.venv`, installs `requirements.txt` using
`requirements-lock.txt` as constraints, and creates `.env.local` from
`.env.local.example` only if it does not exist. That configuration is private.
The default database is `.data/nabu.sqlite3`; an existing `NABU_DB` can specify a
different location. Preserve the path actually printed by the launcher. The
desktop launcher binds to `127.0.0.1` and opens `/explore` only after confirming
the intended instance. Leave the terminal open; Ctrl+C stops it.

On Linux use `bash start-local.sh`; on macOS use `Start-Nabu.command` or
`bash start-local.sh`. These routes do not confer native macOS acceptance.

Useful Windows commands:

```powershell
py -3 start_local.py --check
py -3 start_local.py --offline --no-browser
py -3 start_local.py --port 8001
```

`--check` does not open or modify the database, but initial setup can install
dependencies and create configuration. `--offline` requires the exact
requirements/constraints to have been prepared already. If dependencies or the
lock file change, run normal setup while online. Do not use the internal
`--ready` flag as an installation shortcut or as fresh-install evidence.

Before changing a port, preserve browser-only work at the old origin. Browser
storage is specific to scheme, hostname, port, and browser profile:
`http://localhost:8000`, `http://127.0.0.1:8000`, and
`http://127.0.0.1:8001` do not share it. The same database at a new address does
not move guest material, cached drafts, pending commands, or local-only media
references. The server receiving a signup/login request owns that account;
reusing a handle on a different server is not account migration.

If an old page remains after an update, retain work and use `/nabu-repair.html`
at the existing origin. Do not clear site data as a repair step.

## 5. Accounts, imports, and uncertain saves

Main Nabu and Lexa use the same server session. Handles are 3–24 ASCII letters,
digits, or underscores. New/recovered passwords are 12–128 Unicode code points; login
continues to accept existing 1–128-character passwords so legacy accounts are
not locked out. Password bytes are not trimmed or normalized. Invitation and
duplicate-handle errors retain the server's meaning in both interfaces.

Save the displayed recovery code privately when creating an account or rotating
its code. Lexa's **Sign in / data** offers password recovery and, while signed
in, a replacement recovery code. A code is displayed only after the matching
session is confirmed, and a late response cannot show another account's code.
Recovery codes do not belong in screenshots, support reports, source archives,
or learner-state exports.

Signing in does not upload or merge guest material. Preview an import, review its
destination, and explicitly confirm it. Unsupported or failed migrations retain
their original. Repeating the same successful import must not create duplicate
texts. Imported positions follow remapped text IDs; ambiguous old IDs remain in
the archive instead of being assigned to a guessed text.

For an uncertain save/import, retain and export local work before reconciliation.
Retry uses the preserved command UUID and payload. Do not clear pending storage
or manufacture a new command to dismiss an error. A definitive conflict requires
review/reload and explicit reconciliation; a lost acknowledgement may represent
an already accepted command. “Saved on this device,” “pending,” and a verified
server receipt mean different things. A receipt for an old retry establishes that
command's effect, not that its historical response is the newest server state.

## 6. Backup, restoration, upgrade, and rollback

### Create and prove a backup

Use the database path printed by the launcher and choose a **new** backup name.
The examples below use the default path and the interpreter prepared by the
launcher. The SQLite backup API includes committed WAL data; copying a live main
database file alone is insufficient.

```powershell
.\.venv\Scripts\python.exe tools/backup_database.py --db ".data\nabu.sqlite3" --out ".data\backups\before-upgrade-001.sqlite3"
Get-FileHash -Algorithm SHA256 ".data\backups\before-upgrade-001.sqlite3"
.\.venv\Scripts\python.exe tools/restore_database.py --backup ".data\backups\before-upgrade-001.sqlite3" --out ".data\restore-drill-001.sqlite3" --sha256 "REPLACE_WITH_RECORDED_SHA256"
```

On Linux/macOS substitute `.venv/bin/python` and ordinary slash-separated paths.
The backup and restore tools refuse to overwrite an existing destination. Retain
the trusted digest separately from the snapshot. A digest detects different
bytes; it does not authenticate an untrusted backup source.

Use a separate disposable installation to open the restored database and compare
representative accounts, sources, notes, corrections, positions, marks, and
history. A restore intentionally revokes old web sessions, extension tokens,
recovery codes, and public word links. Confirm password access, sign in again,
and issue a fresh recovery code. An old recovery code alone is not a usable
post-restore login method.

Automatic-worker status is visible in diagnostics. Operator CLI checks:

```powershell
.\.venv\Scripts\python.exe tools/backup_status.py --db ".data\nabu.sqlite3" --directory ".data\backups" --diagnose
.\.venv\Scripts\python.exe tools/backup_status.py --directory ".data\backups"
```

These standalone tools do not load `.env.local`; specify the actual database and
destination, and privately supply required environment settings when applicable.
The first command reports safe diagnostics; the second validates worker receipt
freshness and returns nonzero on failure. A manual snapshot does not fabricate a
successful scheduled-worker receipt. An unwritable destination may prevent the
latest-attempt receipt from being persisted; the running process retains safe
details, but a later standalone CLI cannot recover an unwritten receipt.

For an existing encrypted backup, add `--encrypted` to restore and provide
`NABU_BACKUP_KEY` privately in the environment. Do not put the key in command
arguments. Encrypted pilot snapshots have a 64 MiB plaintext limit. Offsite upload
requires the existing explicitly configured destination, credentials, and key;
no offsite service was exercised in this assignment. Retain a secure second copy
of the key and separately verify download/decryption/restoration before claiming
offsite recovery.

### Upgrade an existing installation

1. Record its exact source/package identity, database path, origin/port, and
   browser profile. Record representative accounts and data to compare. Export
   unsynced browser work, guest originals, and pending commands without publishing
   them. Confirm password access and retain the current application package.
2. Create a verified consistent snapshot with a new name, and perform a
   disposable restore drill. Preserve `.env.local` and any externally located
   database; do not assume everything lives beneath the application folder.
3. Stop the old server. Preserve the original database and its associated
   `-wal`/`-shm` sidecars together before any file replacement. Do not combine a
   copied/restored main database with another copy's stale sidecars.
4. Extract the complete new package into a separate writable folder and open its
   `Nabu/` application directory. Preserve the
   private configuration and use the intended existing database or a carefully
   prepared disposable copy for the rehearsal. Do not run two application
   processes against the same active database during the upgrade.
5. Start through the documented launcher, keep the same browser profile and
   exact origin for the actual upgrade, reload tabs, and verify the new build
   identity. A rehearsal on another port/profile must separately account for
   the browser state it does not inherit.
6. Compare accounts/isolation, source text and IDs, notes, marks, corrections and
   history, reading positions, original-import archives, and pending commands.
   Reconcile uncertain acknowledgements before asserting sync success. Retain
   the old package, snapshot, and browser exports until acceptance is complete.

The recorded populated upgrade is recovered `be9cf2d` → this assignment's
working source with SQLite schema **4 → 4**. Its prior-source database and
prior-shipping-bundle browser fixtures are meaningful upgrade evidence. They are
not a Windows installation upgrade or proof for a subsequently changed package.

### Rollback boundaries

Application rollback changes executable files. It does not undo database changes,
recover deleted records, reverse accepted commands, or move browser storage. Only
run an older application against a database whose schema and data semantics that
application supports. Never force an unsupported database version to open.

Database restoration returns server data to the snapshot's time and revokes the
credentials listed above. Newer accepted writes and command receipts may be
absent. Preserve the failed/newer database and browser exports before switching,
then reconcile newer browser outboxes against the restored state explicitly;
blind replay can change meaning after receipts are rolled back. Restore into a
new path, stop Nabu before a controlled switch, and preserve originals until the
recovered installation and reconciled work have been compared successfully.

## 7. Verification evidence and known limitations

Recorded scoped results were obtained on Linux x86_64, Python 3.12.14, and Node
v24.22.3 using synthetic data. No real learner records or live external provider
calls were used in those scopes. The reports bind their own working-source hashes
and commands. [VERIFICATION.json](docs/desktop-foundations/evidence/VERIFICATION.json)
records the final integrated suite results against the frozen source above; use
the recorded outcomes and counts there. The adjacent external delivery receipt
separately binds packaging observations to the actual archive and bundle hashes.

The final full regression run on source `4f9f4a390c49` passed **2,545 tests**:
**1,199 JavaScript**, **262 DOM**, and **1,084 Python**, with **zero failures and
zero skips**. The source inventory remained unchanged during the run. Two Python
test-client deprecation warnings are retained in the log. These results establish
the recorded Linux/API/DOM scope; they do not close the browser or native Windows
gates. Earlier failed or interrupted attempts remain in the evidence index with
their actual results and resolutions.

| Evidence | Recorded result and boundary |
| --- | --- |
| [Recovery results](docs/desktop-foundations/recovery-results.json), [log](docs/desktop-foundations/recovery-tests.log) | 66 targeted Python checks passed: backups, populated recovery, launcher, operations, release audit. Native Windows false. |
| [Backup portability reproduction](docs/desktop-foundations/backup-portability-reproduction.json) | Two recovered failure patterns fail under injected constraints and pass after repair on Linux. The original Windows OSError cause is not established. |
| [Accounts verification](verification/desktop-foundations/accounts-verification.json) | 83 JS/DOM/sync checks passed, no skips; 110 account/backend/upgrade Python checks passed. Source fixtures and real temporary SQLite/ASGI, not native browser acceptance. |
| [Scoped populated upgrade](verification/desktop-foundations/accounts-populated-upgrade.json) | Actual prior source and working source use the same populated synthetic database in separate processes; state, replay, recovery, and isolation checks passed. |
| [Final populated-upgrade run](docs/desktop-foundations/evidence/populated-upgrade-final.json) | Final-source run; its recorded status and the final verification index govern the outcome. This is not a recovered delivered-ZIP/browser/Windows upgrade. |
| [Baseline regressions](verification/desktop-foundations/accounts-baseline-regressions.txt) | Four malformed-save/status/load defects reproduced against the recovered client. |
| [Final identity check](docs/desktop-foundations/evidence/identity-final.json), [full verification index](docs/desktop-foundations/evidence/VERIFICATION.json) | Exact commands, suite counts, exit statuses, and source identity are recorded in these artifacts; scoped preliminary counts above remain historical evidence. |
| [Actual launcher/HTTP/restart check](docs/desktop-foundations/http-integration-results.json) | 32 checks passed on frozen source `4f9f4a390c49`, including identity, served assets, isolated sessions, restart, uncertain-command replay, snapshot/restore, recovery, and redaction. Disposable source copy; no real browser or final ZIP reconstruction. |
| [Fresh Linux normal bootstrap](docs/desktop-foundations/evidence/fresh-linux-bootstrap.json), [log](docs/desktop-foundations/evidence/fresh-linux-bootstrap.log) | Passed on exact staged inventory for source `4f9f4a390c49`: normal launcher without `--ready`, new writable folder with spaces/`α`, own constrained dependency environment, default configuration/database, successful enabled backup, and prepared offline restart without dependency downloads. Not final-ZIP, Windows, browser, or independent restore acceptance. |
| [Attempted real Chromium execution](docs/desktop-foundations/evidence/browser/results.json) | Blocked before UI by `process_singleton_posix.cc` socket creation: `Operation not permitted` in this workspace. Final-build attempt records exit 2. Browser acceptance is unperformed. |
| Native Windows fresh install, backup failure/repair, lifecycle, upgrade | Unavailable; all native acceptance requirements remain open in [WINDOWS_ACCEPTANCE.md](docs/desktop-foundations/WINDOWS_ACCEPTANCE.md). |
| Delivered archive: fresh Linux setup, prepared offline startup, history-bundle reconstruction | Actual result is controlled by the adjacent external `Nabu-Desktop-Foundations-DELIVERY.json` and checksums. These planned packaging checks are separate from checkout tests; full populated package/browser/Windows recovery remains open for the next assignment. |

The exact original Windows OS error number, path, destination, and failing
operation were not available; do not report its root cause as proven. Native
Windows ACLs, locking, rename/flush behavior, browser storage, and a fresh
installation remain unverified. Real-browser testing is also unavailable in this
Linux workspace because Chromium cannot start; DOM tests do not close that gate.
Live provider access, per-language output quality, offsite recovery, native mobile
behavior, and a complete unfamiliar-user journey are not accepted by this record.

Scoped technical reports:
[build identity](docs/desktop-foundations/BUILD_IDENTITY.md),
[startup/backup/recovery](docs/desktop-foundations/RECOVERY.md), and
[accounts/import/persistence/upgrade](docs/desktop-foundations/ACCOUNTS.md).
FastAPI/Starlette test-client deprecation warnings were observed in passing
targeted tests; they are recorded tooling warnings, not native acceptance.

## 8. Historical records and next assignment

Earlier installation/handoff documents retained under
`docs/history/pre-desktop-foundations/`, the versioned `RELEASE_MANIFEST_*` and
release notes, and the original `DELIVERY_MANIFEST.json` describe older deliveries.
Their versions, commands, and successful checks are historical evidence. Use this
file and its final identity fields for this delivery. The manifest's schema/API
versions are currently SQLite 4, API 1, Lexa state 3, Lexa contract 1, and circuit
workspace 1; changing them requires implementation and corresponding verification.

Start the next assignment with
[HANDOFF_16_30.md](docs/desktop-foundations/HANDOFF_16_30.md), using the exact final
source and consolidated package from section 1. Carry the Windows requirements
forward explicitly. The next assignment must cover the complete user journey,
real-browser acceptance, release verification, and recovery from the actual
delivered package. The unavailable original wording of roadmap steps 16–30 must
not be replaced with invented numbered requirements. **Desktop Alpha remains
unaccepted.**
