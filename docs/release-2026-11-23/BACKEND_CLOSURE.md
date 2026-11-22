# Release repair: account recovery races and offsite verification

Executed 20 November 2026, America/New_York. These changes continue the Day Four
source. All tested accounts, passwords, media and storage objects are disposable
software fixtures. No production database, provider or offsite service was used.

## Two reproduced account-security failures

The Day Four login route read a password hash, performed the expensive check,
and only then opened a write transaction to issue a session. An actual recovery
request could commit in that interval: change the password, revoke the existing
sessions, and return. The first request would then issue a fresh session using
the now-obsolete password. Account deletion had the same gap between its password
check and the destructive write.

`tests/test_account_recovery_races.py` interleaves the actual `/api/recover`
handler after the first request verifies the old hash but before its protected
write. Both assertions failed before the repair:

- Old-password login returned **200**, although recovery had already committed.
  It must return **401** and create no session.
- Old-password account deletion returned **200**, deleting the account after the
  password had changed. It must return **403** and preserve the account.

The repaired routes do the expensive password derivation outside SQLite's write
lock, then acquire `BEGIN IMMEDIATE` and read the current hash again. Session
issuance or deletion proceeds only if the account and checked hash still match.
The protected write commits in the same transaction. A concurrent reset cannot
commit between that revalidation and the write. The tests also confirm the old
session is revoked, no stale session remains, and the new password can sign in.
No new learner-state inference, password format or account identity is introduced.

## A fresh recovery host can use a retained backup reference

The existing offsite verifier required `status.json` from the original backup
volume. That is suitable for routine monitoring, but it prevents a replacement
host with only separately retained recovery records from running the existing
download/decrypt/restore drill.

The same verifier now supports an explicit pair:

```sh
.venv/bin/python tools/verify_offsite_backup.py \
  --directory /private/recovery-check \
  --remote-key nabu/EXACT_RECORDED_SNAPSHOT.sqlite3.fernet \
  --sha256 EXACT_TRUSTED_CIPHERTEXT_SHA256
```

`NABU_BACKUP_BUCKET`, `NABU_BACKUP_KEY` and the existing storage credentials must
already be supplied privately. The encryption key never belongs on the command
line. Keep the object key and digest in a trusted recovery record outside the
failed volume; this tool does not authenticate a record simply because an
operator supplied it. Do not substitute untrusted remote metadata for that record.

The default local-status workflow is unchanged. Explicit mode requires both
values, validates their format, downloads into private temporary storage, checks
the encrypted pilot size before hashing/decrypting, streams the digest check,
and runs the same SQLite and credential-invalidating restore. The receipt records
whether the reference came from local status or an explicit trusted record.
No live database is replaced.

The oversized-download check bounds hashing/decryption memory after download;
it does not establish a network-transfer or disk-quota bound for the storage SDK.
The existing 64 MiB plaintext / 90 MiB ciphertext pilot limits remain explicit.

## Observed focused checks

```sh
.venv/bin/python -m pytest -q tests/test_account_recovery_races.py tests/test_server.py tests/test_upgrades.py
.venv/bin/python -m pytest -q tests/test_backups.py tests/test_day4_recovery.py tests/test_operations.py
```

- Account/server/upgrade group: **61 passed in 31.51 seconds**.
- Backup/recovery/operations group: **29 passed in 5.85 seconds**.
- Both runs emitted the existing Starlette/AnyIO deprecation warning.
- No existing assertion was weakened. Focused totals are not added to the final
  complete release-suite totals.

The offsite-reference tests use a controlled storage client and real encrypted
SQLite bytes, including a new directory with no local backup status. They prove
that code path and reject incomplete references, mismatched digests and oversized
ciphertext. They are not an actual independent remote-host disaster-recovery run.

## Remaining boundary

These repairs do not reconstruct events that happened after a snapshot. Later
account deletions, consent withdrawals, permission changes and password changes
still require a trusted later record and reconciliation before a restored service
is reconnected. The snapshot's older password is not automatically a current
credential. An actual storage service, retained key/reference and independent
host are still needed to exercise real offsite recovery. None was invented or
provisioned during this work.
