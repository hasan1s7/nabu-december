# Desktop foundations: startup, backup and recovery

This record covers steps 6–10. Implementation and Linux verification are separate
from native Windows acceptance. The original screenshot reports only `OSError`:
it does not contain an errno, Windows error number, failing operation or complete
destination details. Its exact cause is therefore **not established**.

## Corrections implemented

1. `private_staging` no longer calls Unix-only `os.fchmod`. `mkstemp` already
   creates a restrictive 0600 file on POSIX. On Windows, file privacy depends on
   the containing directory's ACL; use a private, user-owned application and
   backup folder. Native Windows ACL acceptance remains open.
2. Snapshot publication flushes a **writable** descriptor. The previous code
   opened the snapshot read-only before `fsync`, a Windows-incompatible flush
   pattern. Fault injection reproduces a rejection of the old pattern and checks
   the new path; this is not a native Windows error reproduction.
3. Windows publication uses same-filesystem, no-overwrite rename. POSIX retains
   no-overwrite hard-link publication because POSIX rename can replace a target.
   A complete, validated stage is published only after its content has been
   flushed. Existing destinations, including concurrent creators, are preserved.
4. Backup status uses uniquely named staging files and atomic receipt replacement.
   Failed attempts do not overwrite the last successful receipt or rotate its
   backups. Retention cleanup failures retain extra copies instead of hiding a
   completed backup.
5. The latest attempt has a separate safe receipt. A failed latest attempt is
   visible even when an earlier snapshot succeeded. Diagnostics expose numeric
   errno/winerror, controlled operation/path-role identifiers, and remediation;
   they omit absolute paths, raw OS/SDK messages, provider URLs, bucket names,
   keys and user records. If the destination cannot store a receipt, the running
   application retains those details in memory and logs the controlled fields.
   A separate CLI cannot recover an unwritten receipt after that process exits.
   A terminated process can leave a private incomplete staging file and an
   unfinished-attempt receipt. It does not publish that partial file as a backup;
   the next attempt uses a new stage and can complete without replacing old data.
6. An invalid backup interval disables that worker with an actionable diagnostic
   instead of preventing the application from starting.
7. The launcher checks essential shipped files, reads version/build identity from
   the shared identity module, and distinguishes unavailable/unpackaged/mismatched
   identity. Unreadable identity yields an actionable error, not a `KeyError`.
8. First setup applies `requirements-lock.txt` as pip constraints. The dependency
   marker covers both requirements and constraints. `--offline` never downloads
   packages: it requires an already prepared environment for those exact files.
   A changed lock or missing dependency requires an online setup repair. Missing
   dependencies invalidate the marker so retrying setup actually repairs them.
9. An occupied port is rejected without opening a browser or stopping another
   process. The browser opens only when health identifies this installation and
   this particular launcher instance, preventing a readiness race to another app.
10. Launcher output explains that browser profile, `localhost` versus `127.0.0.1`,
    and port are distinct storage contexts. A port change does not migrate guest
    work, pending browser commands or local-only media references.

## Installation and operation

Extract the complete consolidated package into a writable user-owned folder.
Keep `.data`, `.env.local`, any externally configured `NABU_DB`, and the original
browser profile private. Do not run from inside the ZIP viewer.

On Windows, use Python 3.11 or newer and `Start-Nabu.cmd`. The launcher explains
when Python is missing. First dependency setup requires internet. Once prepared,
`py -3 start_local.py --offline` uses existing dependencies without downloading.

`py -3 start_local.py --check` checks installation/configuration without opening
the database or starting the server. On first use it can prepare dependencies
and create the private configuration file; it is not a zero-write setup check.
`--no-browser` suppresses automatic browser opening.

Use the exact origin printed by the launcher and leave its terminal open. Stop
that server with Ctrl+C before restarting it. Do not solve a stale page by
clearing site data: preserve guest work and pending commands, and use the existing
repair-loading page when necessary.

## Manual local backup and restore drill

Use the database path printed by your launcher. These examples use the default;
substitute the configured path if `NABU_DB` points elsewhere.

```powershell
py -3 tools/backup_database.py --db ".data\nabu.sqlite3" --out ".data\backups\before-upgrade.sqlite3"
Get-FileHash -Algorithm SHA256 ".data\backups\before-upgrade.sqlite3"
py -3 tools/restore_database.py --backup ".data\backups\before-upgrade.sqlite3" --out ".data\restore-drill.sqlite3" --sha256 "REPLACE_WITH_THE_RECORDED_SHA256"
```

Choose new output names. Both tools refuse to overwrite existing files. SQLite
backup includes committed WAL content; copying a live main database file alone
does not. Restore rejects a plaintext source with a nonempty WAL/journal and
validates the recovered database before publishing it.

Restore intentionally revokes web sessions, extension tokens, recovery codes and
public word links. Account records and learner data remain. Log in again using
the account password and obtain a new recovery code. Confirm password access
before a real recovery; an old recovery code is intentionally unusable afterward.

Do not swap live database files while Nabu is running. Preserve the original
database **and its associated WAL/SHM files together** before any operator swap;
do not combine a restored main file with stale sidecars from the previous one.
Keep the original configuration and browser origin. A source-code rollback does
not undo database changes or restore deleted records; a database restore rolls
data back to the snapshot and invalidates the credentials described above.

Scheduled status can be checked with:

```powershell
py -3 tools/backup_status.py --directory ".data\backups" --diagnose
```

The default status monitor concerns worker receipts. A direct manual
`backup_database.py` snapshot does not manufacture a successful scheduled-worker
receipt. Demonstrate restoration of that manual snapshot separately. Local
backup is not independent offsite disaster recovery.

## Verification and evidence boundaries

`recovery-results.json` and `recovery-tests.log` record the targeted verification
command and its environment. Existing populated recovery tests compare learner
tables and exercise credentials, versioned source corrections, notes, goals,
workspace position, history and a populated legacy schema. New tests cover
unavailable destinations, interrupted publication, failed receipt replacement,
safe errors, current-versus-old backup status, invalid worker setup, occupied
ports, wrong-instance readiness, missing assets and offline stale-lock handling.

`backup-portability-reproduction.json` compares the recovered original helper
with the corrected helper under explicitly injected Windows-style constraints.
Those cases are software fault simulations executed on Linux. They do not close
the original machine's Windows failure or prove every Windows filesystem's
rename, locking, durability or ACL behavior.

### Remaining native Windows acceptance

- Record Windows version, Python version, extracted folder, launcher, exact
  origin/profile and the build/installation identity shown in diagnostics.
- Perform fresh setup and startup from a writable private folder without
  undocumented intervention; verify prepared offline startup afterward.
- Reproduce the original backup warning if it remains. Retain numeric errno,
  winerror, operation/path role, and the locally inspected configured destination.
  Never place configuration secrets in a support report.
- Produce a representative snapshot and restore to a new disposable location;
  compare accounts, sources, corrections, notes, positions and retained history.
- Exercise an unavailable/locked destination and interruption. Confirm active
  data and prior usable backups survive, and confirm failure is visible.
- Verify same-origin restart, account recovery, guest/pending work and a
  populated-install upgrade in the real browser. These checks complement, rather
  than follow automatically from, Linux/API/DOM verification.
- Check the destination ACL and filesystem behavior on the actual Windows
  installation. No native Windows result was available in this environment.
