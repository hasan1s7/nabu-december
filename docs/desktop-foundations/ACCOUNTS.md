# Accounts, guest import, persistence, and populated upgrade

This is scoped implementation and verification evidence for roadmap steps 11–15.
The authoritative release record must determine the final build and package
identity. This document does **not** accept the Desktop Alpha or Windows launch.

## Starting point and limits

Work began from recovered commit `be9cf2d7ebb38bb70c7b1f8bc476580cd74687d7`.
The tested source includes the working-tree changes identified in
`verification/desktop-foundations/accounts-verification.json`. Its SHA-256 map
binds the account-specific implementation and tests; the final integrated release
record owns the complete executable fingerprint and final commit.

Environment: Linux x86_64, Python 3.12.14 in the pinned project environment,
Node as recorded in the evidence JSON. Tests used synthetic accounts and content.
No external provider was called and no real learner success was asserted.
Patrick's design and the existing `productMode: null` contract are preserved.

## Repairs

### Confirmed saves require a valid receipt

The previous Lexa client accepted arbitrary JSON accompanying a successful HTTP
status. It could advance the revision, remove its pending command, and announce
Saved even when the returned state was malformed or belonged to different text.
It also briefly announced Saved after one response while newer edits were queued.

The client now validates schema, revision, unique text IDs, and the submitted
text identity/content and all non-authority fields before acknowledging a save.
The only accepted content reset is an explicitly marked, historically preserved
source correction. Invalid responses retain the
exact pending UUID/payload and local draft. Retrying reuses the server receipt.
Saved appears only after all queued edits have been acknowledged. Invalid account
loads cannot change the last verified revision.

Four targeted regressions were run against the actual recovered baseline client;
all four failed there and pass against the repaired client. The baseline failure
output is preserved in `verification/desktop-foundations/accounts-baseline-regressions.txt`.

### Guest import commits atomically and remains explicit

Signing in still performs no guest upload. A guest import is previewed and
explicitly confirmed. The previous guest path mutated the active library before
checking combined bounds and before attempting durable storage; a quota failure
could therefore appear as a completed import.

The repaired path constructs and validates a separate candidate, archives the
original, and commits the imported texts and receipt in one localStorage write.
The active state is replaced only after that write succeeds. A failure preserves
the previous active and durable state. Repeating the exact snapshot recognizes
its receipt instead of duplicating its texts. The import button is guarded while
an import is in progress. Existing archives remain intact.

Account imports now retain a dedicated durable pending-import record, including
the original snapshot and command UUID. A lost acknowledgement can be retried
after restart without constructing a different command. Definitively rejected
imports are archived locally and can be re-previewed after explicit reload.
Local exports include pending/rejected account work and guest import archives.

Reading positions are remapped to imported text IDs while destination positions
remain untouched. A duplicated legacy ID has an ambiguous position: its original
is archived rather than assigned to a guessed text. Notes and manual marks remain
annotations, not assessment evidence.

### Account switching cannot redirect a multi-step mutation

The account adapter now retains an account epoch across batched card import/add,
archive preparation, and account clearing. A switch between asynchronous stages
stops the operation before it can continue into the new account or delete the new
account's cache. Existing offline outbox ownership and UUID replay behavior remain
in place.

### Main-app and Lexa credential/recovery behavior

Both interfaces use `public/nabu-auth-contract.js` for handle/password/invitation
and recovery request validation. Handles remain 3–24 ASCII letters, digits, or
underscores. New and recovered passwords remain 12–128 characters; login accepts
an existing 1–128-character password. Password bytes are never trimmed or
normalized, and no credential is retained by the validator.

Lexa now exposes the existing recovery endpoint and recovery-code rotation in its
existing account dialog. Replacement codes are displayed only after confirming
the corresponding session state. A late response after an account switch cannot
display another account's code. Passwords, recovery codes, and server credentials
are not written to Lexa state, command storage, or exports.

Accounts continue to belong to the receiving server. Changing server origin is
not an account migration. Creating the same handle on another installation does
not make it the same account or grant access to the earlier installation.

## Verification results

| Check | Result | What it establishes |
| --- | --- | --- |
| Account adapter, Lexa transport, shared validation, source DOM, existing sync/outbox tests | 83 passed; 0 failed; 0 skipped | Receipt validation, retry identity, isolation/races, offline/conflict behavior, all-12-language guest import, recovery UI behavior |
| Lexa contracts/backend, upgrades, account-recovery races | 110 passed | Actual account/SQLite/ASGI contracts, import bounds/history, recovery/session revocation and migration behavior |
| Populated recovered source → current source | Passed | Existing synthetic data survives a real prior-source installation and subsequent current-source startup against its database |
| Recovered shipping Lexa bundle → current source DOM | Passed, included above | Populated browser state and an accepted-but-unacknowledged save retain notes, manual marks, position, unknown safe settings, and exact retry payload |
| Baseline malformed-save/status/load regressions | 4 failures reproduced | The repaired conditions were observable defects in the recovered client |

Commands:

```sh
node --test --test-concurrency=1 tests/desktop-foundations.accounts.dom.mjs tests/lexa-client.test.mjs tests/account-store.test.mjs tests/auth-contract.test.mjs tests/sync.test.mjs
python -m pytest -q tests/test_lexa_contracts.py tests/test_lexa_backend.py tests/test_upgrades.py tests/test_account_recovery_races.py
python tools/verify_populated_account_upgrade.py --baseline-ref be9cf2d --output verification/desktop-foundations/accounts-populated-upgrade.json
```

The populated-upgrade harness extracts the actual recovered baseline from Git,
runs its server in one Python process, and uses the new source in another process
against the same database. It populates two isolated accounts, a card with private
notes, a review, translation history, two texts, current marks/notes, source
correction history, reading positions, original import archives, an accepted
command whose acknowledgement is treated as lost, and an unsent pending command.
It compares existing records, retries pending work, tests logout/relogin and
one-use recovery, and checks SQLite integrity and foreign keys. Database schema
is 4 before and after; this is a populated application upgrade, not a claim of a
new schema migration. Export creation timestamps are the sole excluded
comparison field because each export is newly produced.

The prior-bundle browser test requires the recovered history. It explicitly skips
when that history is absent; it did not skip during the recorded verification.
Source DOM tests compile a private in-memory bundle and do not alter shipping
assets. Generated shipping assets require the final integrated rebuild and its
own acceptance. Deprecation warnings from FastAPI/Starlette's test-client stack
were observed; the targeted Python tests passed.

## Upgrade and recovery boundaries

Keep the old application stopped before copying its database and environment
configuration. Preserve the same configured database location, origin, port, and
browser profile. Existing account caches, guest material, reading positions, and
outboxes are origin-specific browser data; copying only the SQLite database does
not move them to another browser or origin. Export unsynced work first.

Do not clear site data to repair application loading. Guest state, account drafts,
pending commands, original import archives, and recovery copies can be lost by
that action. A failed import or save should be exported and reconciled using its
preserved record. Replaying an accepted command proves that command's effect;
it does not mean a historical response is the newest server snapshot.

An application rollback is not a database restore. Keep a verified pre-upgrade
database backup and browser exports. Restoring an older database can remove newer
accepted writes and command receipts; replaying newer browser outboxes against
that older database requires explicit reconciliation. Retain the original
database and pending exports until that reconciliation succeeds.

## Remaining acceptance gates and handoff

- Actual Windows account creation/login/logout/relogin/recovery, fresh profile,
  restart, and populated-install upgrade remain **unperformed** in this Linux
  environment.
- Real-browser behavior of the regenerated main/Lexa assets belongs to the final
  integrated checks and steps 16–30. DOM fixtures are not real-browser acceptance.
- Hardware/device-native acceptance and a real unfamiliar-user pilot remain open.
- Existing unsupported guest exports remain rejected without overwriting the
  original. Ambiguous legacy positions remain in their original archive.
- Rebuild generated assets once all contributors finish, run integrated gates on
  the resulting source identity, and retain this scoped evidence as historical
  evidence if that identity subsequently changes.

Steps 16–30 should start from the release record's final source/package identity,
exercise the full intake/select/help/save/practice/return journey, and verify the
actual delivered package. Nothing in this report declares Desktop Alpha accepted.
