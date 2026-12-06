# Two-account persistence

**Live Supabase gate — BLOCKED.** No authorized private staging identity, deployed source SHA, applicable migration ledger or two disposable staging sessions were available for this run. The local files below use a newly created temporary SQLite database and two generated accounts. Every local observation is tied to the full SHA in its receipt.

## Reproduce the local run

From a checkout of the verification branch, set `HARNESS` to this directory and `SOURCE` to the clean worktree whose app is under test. Supply its exact 40-character commit ID as `TEST_SHA`. The runner checks HEAD and tracked changes before creating a temporary database. It has no remote URL mode. Run in a clean development environment with the source's Python dependencies and a Node runtime capable of running its Circuit worker.

```sh
python3 "$HARNESS/two_account.py" "$SOURCE" --sha "$TEST_SHA" --output two-account-local.json
cd "$SOURCE"
python3 -m pytest -q --disable-warnings \
  tests/test_circuit_backend.py::test_new_sources_preserve_selection_and_remain_owner_private \
  tests/test_circuit_days23.py::test_source_correction_preserves_old_saved_evidence_and_rejects_concurrent_replacement \
  tests/test_circuit_days23.py::test_ambiguous_correction_keeps_original_anchor_and_requires_deliberate_new_selection \
  tests/test_content_progress.py::test_events_private_idempotent_and_survive_server_restart \
  tests/test_circuit_extension_api.py::test_extension_and_website_use_same_private_sources_preferences_and_saved_history \
  tests/test_account_recovery_races.py
```

## Diagnostic run on the recovered historical source

Source `dca98f40766b02bb4693c819cdb9f9f54e214b53`. The JSON receipt records 20 expected/observed comparisons, all passing, and local schema `PRAGMA user_version=4`. The seven repository tests above completed with 7 passed, one warning, no skips and exit 0. Python 3.12.16, pytest 9.2.0, FastAPI 0.141.1, Starlette 1.6.0, httpx 0.28.1 and Node v24.22.3 were available. The source declares Python 3.13.5 and FastAPI 0.165.0. These are diagnostics on the recovered source under available runtimes.

| Operation | Expected | Locally observed | Live observation |
|---|---|---|---|
| Both owners keep the first “blue atlas” | One source locator and one keep per owner, even with identical command ID | Same content ID and offset, 1/1 persisted keep rows | BLOCKED |
| Different selections, then A retries | Two saved IDs and two version-bound events per owner | Direct counts 2/2. Each read matched its expected IDs. Retry returned original receipt | BLOCKED |
| B requests revision of A's distinct source | Request denied without exposing source | API returned 404 | BLOCKED |
| A edits a source to introduce a second matching occurrence | Revision requires review. Original binding survives | New content identity, revision number 2, needs-review, keep returned 422. Old stream unchanged | BLOCKED |
| Log out, reopen backend, sign in | Signed-out read denied. Both owners retain records | Session counts 0/0 after logout, read 401. Both complete saved/event sets matched on fresh app and login | BLOCKED |
| Reset A with a read response pending | Cleared source stays cleared and B remains unchanged | A snapshot was produced by the actual API and held at the client transport. A's history was cleared. The actual JS client was explicitly reset, then rejected the delivered response with CIRCUIT_STALE. A/B source counts 0/2. B's export and visible records matched | BLOCKED |
| Keep saved events through Circuit history clearing | Reset retains saved events by design. Final logout revokes test sessions | Keep counts 2/2. Final sessions 0/0. Temporary database removed on exit | BLOCKED |
| Database role enforcement and deployed migrations | Own operations allowed in the supported identity model. Cross-owner operations inaccessible. Migrations match the candidate | No PostgreSQL role, Supabase Auth session or applied migration was exercised | BLOCKED |

The request barrier synchronizes the start of the two application requests. SQLite serializes writes; the run cannot describe PostgreSQL lock scheduling. Each source version has its own content identity. The local response test holds a real read at the transport boundary and explicitly invokes the application client's reset method. Browser/UI reset wiring, offline storage, live refresh-token behavior and installed-extension state remain untested here.

## Live recovery

1. Obtain the exact candidate SHA. Retrieve the already-authorized private staging app's deployed SHA from its build provenance and the applied migration IDs from the matching project. If the app or migration state cannot be identified, stop at this gate. If versions differ, Hasan must separately authorize and arrange a staging deployment; this qualification does not deploy.
2. Determine the supported identity boundary from this exact release. The recovered historical tree uses app sessions with server-side SQLite. Its PostgreSQL review SQL enables and forces RLS on 46 tables with zero policies and no non-owner role grants. Its catalog-inspection script describes single-user mode; that mode cannot exercise ordinary user permissions. Identify the deployed adapter and its actual role/policy tests before making a live claim.
3. Open two isolated ordinary sessions for disposable A and B. Use the authored sentence above (full text in the Python runner). Save the same selected occurrence from both sessions, then the distinct selections. Retry A with its original command ID. Record normalized source/version/occurrence labels, actor, status, visible IDs, event counts and durable owner-row counts using an authorized read-only, fixture-scoped observer. Run the repository role-policy tests with ordinary app/DB roles. Capture expected denial outcomes and matching own-operation success.
4. Exercise re-login, a source correction with duplicate matches, and the user's real reset action while A's read is paused. Deliver the old response, reload both sessions, compare A's cleared state and B's identical records. Verify that the reset retained or removed exactly the documented categories. Sign out and verify intended session cleanup. Store only the aggregate expected/observed comparisons, version IDs and non-sensitive receipt references.
