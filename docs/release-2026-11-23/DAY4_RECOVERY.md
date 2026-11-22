# Day Four: recoverable records and a sensible return

Executed 19 November 2026. This record describes source changes and disposable
software drills. All accounts, text, notes, feedback and responses in the drill
are synthetic. The controlled calendar interval is not human retention evidence.

## Repairs

The existing snapshot and restore tools are retained. Two failure boundaries
were corrected:

1. **An old backup could restore revoked extension tokens or consumed recovery
   codes.** Restore now removes web sessions, extension bearer tokens and recovery
   codes, and retains the existing revocation of public word links. User accounts,
   password hashes and learning records are preserved. Users sign in again,
   reconnect extensions, create fresh recovery codes and explicitly recreate any
   public links they still want. These are deliberate restore semantics, not data
   accidentally omitted from the backup.
2. **The destination filename existed while unvalidated bytes were being written.**
   Snapshot and restore now use a private file in the destination directory. The
   complete file is verified and published with a no-overwrite hard link. A
   concurrent destination wins safely; its file is not replaced or removed.
   SQLite handles are explicitly closed, files are synchronized before publication,
   and the parent directory is synchronized where the OS supports that operation.

The plaintext restore streams a completed snapshot. An optional expected SHA-256
checks the supplied file; for an encrypted backup this is the ciphertext digest.
It must come from a trusted backup record. A checksum by itself is not proof of
authentic origin. A live SQLite source with nonempty WAL or rollback-journal
sidecars is rejected; first create a consistent snapshot with the existing SQLite
backup API. This prevents silently restoring only a live database's older main
file and losing committed WAL records.

The encrypted backup pilot retains its 64 MiB plaintext limit. A restored
database is validated with integrity, foreign-key and supported-version checks
before and after credential invalidation. Credential changes are checkpointed
into the main restored file before publication. A failed validation, bad key,
digest mismatch or destination conflict does not publish a partial final file.

The existing backup service now includes the local snapshot SHA-256 in its status
record. Its offsite verification tool passes the trusted ciphertext digest into
restore and checks sessions, extension tokens and recovery codes. No offsite
service was provisioned or called for this Day Four drill.

## Two separate acceptance scenarios

`tools/day_four_recovery.py` creates temporary data using the actual authenticated
ASGI endpoints and SQLite backend. Its standalone command removes the databases
and in-memory random credentials on exit. It writes only a non-personal result
record, without database rows, cookies, password hashes, reset codes or bearer
tokens.

### Populated backup and clean restore

Two isolated synthetic accounts create a private card with a note and review
schedule, a reciprocal relationship and shared-library snapshot, private source
occurrences, reference Keep intent, a declared goal, preference revision and
workspace location. The owner corrects a transcript into an immutable successor,
creates a shorter bridge with a destination reference, records source exposure,
answers a source-matched authored check, prepares an offer and submits feedback
with an idempotent receipt. The other account has a separate Arabic passage.

The drill snapshots the populated database with SQLite's backup API. It compares
fingerprints of every table with the live database, restores to a new directory,
and compares every noncredential table again. Exact original sources, source
lineage, versioned attempt/scorer payloads, events, private notes, goal, preferences,
feedback and relationship data survive. The original database is unchanged.

The restored application rejects the old browser cookie, extension bearer token,
recovery code and public link. A new authenticated session can read its source,
saved note, goal and exact evidence. Its export excludes the second account's
private source.

Deletion is tested only on the disposable restored copy. Circuit-history deletion
preserves the existing learning-event, saved-card, goal and feedback stores; it is
not described as full account deletion. Full account deletion removes the owner's
private data and feedback while the second account and its source remain usable.
Foreign keys remain consistent.

### Learner return after two calendar years

The independent return scenario advances the Circuit's software clock from
**2026-11-19 15:00 America/New_York** to **2028-11-19 15:00 America/New_York**:
**731 elapsed days**. The helper uses calendar years; February 29 maps explicitly
to February 28 when the destination year is not a leap year. It does not assume a
fixed 730-day interval.

The original response remains identical, including its observed-time posterior,
task/source/scoring versions, assistance condition and event identities. Historical
demonstrated contexts remain visible. The provisional forgetting model changes
the present prediction and labels that transition as a prediction, not a new
observation. A due check remains optional; Continue is available and an ordinary
return with unsolicited help disabled selects continuation.

The explicit old deadline is projected as `deadlineStatus: "passed"`. Its original
instant, timezone, wording and goal are preserved. The additive goal projection
uses `none`, `upcoming` or `passed`; it never turns a passed date into a failed
learning outcome. The UI can offer an optional goal review without requiring one.

An old pending intervention expires on delivery. A simulated release-hash change
refuses exact replay with HTTP 409 while the historical receipt/attempt remains
readable and current inference can consume the preserved evidence. This tests
release compatibility; it does not evaluate a new mathematical learner model or
claim that an unavailable old scorer has been reconstructed.

## Actual supported older-schema migration

The runner separately constructs the existing **v3** schema from the repository's
base, social and upgrade schema definitions, before starting the current app.
It populates a user and private scheduled card in those original tables. This is
not a freshly initialized current database relabeled as old.

A consistent v3 backup restores into another new file. The actual current app
startup upgrades it to v4 and adds the current Circuit tables. The original card,
note, schedule and owner survive; no invented learning events appear. Integrity
and foreign-key checks pass. This verifies the supported additive v3 path, not
every possible corrupted or manually modified historical database.

## Reproduce

Run from the repository root after installing the existing development
dependencies:

```sh
.venv/bin/python tools/day_four_recovery.py --output /tmp/nabu-day4-recovery.json
.venv/bin/python -m pytest -q tests/test_day4_recovery.py tests/test_backups.py tests/test_word_links.py tests/test_circuit_day_one.py tests/test_circuit_days23.py
```

The unit cases also cover committed WAL data, a wrong checksum, an injected
validation interruption, a concurrent destination, credential invalidation and
the leap-day calendar rule. The canonical final regression record remains
`EVIDENCE.md`; focused counts overlap that full suite.

Observed focused run: **89 passed in 42.14 seconds**, with the existing
Starlette/AnyIO deprecation warning. The separate latest standalone run passed
and wrote `DAY4_RECOVERY_RESULTS.json`: **42 noncredential tables compared,
19 populated**, exact retained learner data, and all four tested old access
routes rejected. These numbers describe this synthetic fixture, not a production
account population or an independent machine recovery.

## Operator backup, restore and rollback

Use private controlled paths. The names below are examples, not a request to
replace an existing database. The tools refuse overwriting a destination.

```sh
.venv/bin/python tools/backup_database.py --db /var/data/nabu.sqlite3 --out /var/data/backups/nabu-before-update.sqlite3
sha256sum /var/data/backups/nabu-before-update.sqlite3
.venv/bin/python tools/restore_database.py --backup /var/data/backups/nabu-before-update.sqlite3 --out /var/data/recovery/nabu-restored.sqlite3 --sha256 EXPECTED_SHA256_FROM_TRUSTED_RECORD
```

For the existing encrypted route, set `NABU_BACKUP_KEY` privately in the environment
and add `--encrypted`. Never place the key on a command line or in a committed
configuration. Keep the digest and relevant source commit/dependency lockfiles
with the backup record, separately from publicly shared release reports.

Stop the application before switching its `NABU_DB` to the restored path. Preserve
the previous database as a separate private recovery source; do not overwrite or
delete it while testing the restored candidate. Start the same reviewed source
version against the restored file, check health, authenticate, inspect a known
record and verify account isolation. An older source version must be proven
compatible on a copy before using it as a rollback. The current migration is
additive; a future destructive schema change requires its own rollback plan.

If a candidate fails, stop it and point `NABU_DB` back to the preserved previous
database/source pair. Do not copy only a live SQLite main file or casually delete
its WAL; use SQLite backup on the stopped/preserved source when a new copy is
needed. Writes performed after the snapshot do not exist in the snapshot. A
rollback that switches databases requires reconciling such writes before normal
service resumes.

## Boundaries operators must preserve

- This is a same-host temporary restore drill. It does not prove that independent
  offsite storage, keys, hosting or a failed machine can be recovered. The existing
  `tools/verify_offsite_backup.py` route performs an actual configured download and
  restore when the permitted offsite service and credentials are available.
- Password hashes and account data return to the snapshot state. Later password
  changes, user deletions, permission revocations and consent withdrawals cannot
  be inferred from an older snapshot. Reconcile a trusted later audit/deletion
  record before reconnecting a restored service. Token/reset-code invalidation
  closes its specific credential gaps; it does not solve all post-backup history.
- SQLite backups contain private account data. File mode 0600 and private parent
  directories help local access control; they do not encrypt local snapshots.
  The existing offsite path requires encryption before upload.
- External audio/video locators may no longer resolve after a return. This drill
  preserves the permitted stored text and references, not third-party availability.
- Dependencies, browser versions, security fixes and host maintenance remain
  necessary. No two-year unattended-service guarantee or human retention claim is
  made by a clock-controlled regression.
