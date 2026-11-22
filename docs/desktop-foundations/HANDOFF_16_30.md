# Handoff for the second assignment: steps 16–30

## Start here

Continue from the exact source and consolidated package recorded in
[CURRENT_RELEASE.md](../../CURRENT_RELEASE.md). This is a **desktop foundations
candidate**, application label `1.18.0`, target `1.18.1`; Desktop Alpha remains
unaccepted. The original wording of roadmap steps 16–30 was not available in this
assignment. The work groups below carry forward the user's stated requirements
for the complete journey, browser acceptance, release verification, and
delivered-package recovery. They are not invented replacements for the missing
numbered roadmap.

| Handoff item | Value to use |
| --- | --- |
| Source folder | `/workspace/scratch/b017a2e1f0f3/nabu` in this working environment; use the actual recovered folder in a later environment |
| Branch | `work/desktop-alpha-foundations` |
| Final source commit | `4f9f4a390c4919aed2b48ca088a18f90441e7508` |
| Delivery commit | Recovered history-bundle branch HEAD, matched to adjacent `Nabu-Desktop-Foundations-DELIVERY.json` |
| Build ID | `nabu-1.18.0-desktop-foundations-candidate-4f9f4a390c49-95d95e69d7b8` |
| Source inventory fingerprint | `95d95e69d7b813fbc32400e5f28eaf37b512c81ebc5132220aca1fd015e91eef`, policy `nabu-desktop-source-v1` |
| Consolidated archive | `/workspace/scratch/b017a2e1f0f3/deliverables/Nabu-Desktop-Foundations-4f9f4a390c49.zip`; after download use its actual local path |
| Archive/bundle digests and artifact status | `Nabu-Desktop-Foundations-SHA256SUMS.txt` and `Nabu-Desktop-Foundations-DELIVERY.json`, supplied alongside the ZIP |
| Full-history bundle | `Source-History.bundle`, a sibling of `Nabu/` inside the outer ZIP |
| Final verification index | [evidence/VERIFICATION.json](evidence/VERIFICATION.json) |
| Direct-checkout runtime | [Browser-attempt results](evidence/browser/results.json) and [launcher log](evidence/browser/launcher.log): `/workspace/scratch/b017a2e1f0f3/nabu` at `127.0.0.1:44921`, installation `c1e84232170d7ae6`, instance `9d538dc83acd489ab92f9a7e2a2b3b02`; startup identified before Chromium failed, then stopped |
| Inventory-copy runtime | [http-integration-results.json](http-integration-results.json) and [launcher log](http-integration-results.log): separate disposable source copy at `127.0.0.1:56075`, installation `964291d49049cc00`, restart instance `c7b9c6556f384e86b58a39146985efa2`; 32 checks passed, then fixture removed |
| Fresh Linux bootstrap | [evidence/fresh-linux-bootstrap.json](evidence/fresh-linux-bootstrap.json) and [log](evidence/fresh-linux-bootstrap.log): normal launcher in a new writable inventory-staging folder with spaces/`α`, own dependency environment/default data, ready local backup, and offline restart without dependency downloads; not final-ZIP/Windows/browser acceptance |

The external delivery receipt governs the results of package-only checks and
records the artifact hashes and later delivery commit. They are not embedded in
the ZIP that they identify, avoiding a circular self-hash. Planned fresh Linux
setup, prepared offline startup, and bundle reconstruction count as verified only
when that receipt records their actual success. Full populated delivered-package,
browser, and Windows recovery remain in the next assignment. If the records
disagree, inspect the manifest, actual Git state, and source bytes; do not choose
the most recent-looking filename.

Read `AGENTS.md`, the current release record, and the three scoped reports:
[BUILD_IDENTITY.md](BUILD_IDENTITY.md), [RECOVERY.md](RECOVERY.md), and
[ACCOUNTS.md](ACCOUNTS.md). Older installation and handoff files under
`docs/history/pre-desktop-foundations/` are historical references.

## What was changed and why

### Identity, diagnostics, and navigation

`release.json` is the version/acceptance/schema authority. `build_identity.py` and
`tools/build_identity.py` generate and verify `BUILD_MANIFEST.json` and the two
frontend `build-info.json` files. The source inventory covers the desktop runtime,
assets, launchers, dependencies/configuration inputs, tools, and tests while
excluding private data, credentials, dependencies, backups, evidence/docs, and
the generated identity files themselves. Read the policy before comparing hashes.

`server.py` captures its running build identity at creation. Its health and
diagnostics endpoints expose safe build, installation, and instance identifiers.
`public/nabu-diagnostics.*` shows frontend/backend identity, connection and account
state, providers, backup status, and entry-point explanations. Main Settings has
the entry to that page. Downloaded reports exclude private content and secrets.
Diagnostics detects file changes requiring a process restart, but it cannot prove
that another already-open tab loaded new JavaScript.

`desktop_diagnostics.py` maps the existing Explore/Lexa/Read/Saved/Practice/Capture
paths. Their labels are entry points, not a new set of global product modes.
`productMode: null` is unchanged. Configured translation, speech, and reader-help
providers remain distinguished from live verified providers; Council has no
configured adapter. Do not turn a concept demo into a claim of native capture.

### Launch and recovery

`start_local.py` checks essential shipped files, installs requirements under the
lock constraints, validates prepared offline dependencies, rejects occupied ports,
and opens a browser only after the intended instance is ready. It prints the
actual folder, database, URL, and identity. Browser profile/hostname/port changes
are explicitly described as storage boundaries.

`tools/backup_database.py` removes the Unix-only descriptor-permission operation,
flushes through a writable descriptor, and publishes validated snapshots without
overwriting existing destinations. `backup_service.py` preserves successful
backups/receipts when a later attempt fails, records safe numeric OS error details
and actionable status, and tolerates retention cleanup failures. Restore always
targets a new file, validates its snapshot, and revokes prior sessions, extension
tokens, recovery codes, and public word links.

Two old portability patterns were reproduced through Linux fault injection. The
original Windows OSError still lacks its exact OS code, path, operation, and
proven cause. Do not describe the original-machine failure as reproduced or fixed
without a matching Windows observation.

### Accounts, guest imports, persistence, and upgrade

`public/nabu-auth-contract.js` gives the main app and Lexa one request-validation
contract. New/recovered passwords remain 12–128 characters; existing logins retain
1–128-character support. Handles remain 3–24 ASCII letters/digits/underscores.
Password bytes are preserved. `lexa/src/80-nabu.js` exposes password recovery and
recovery-code rotation in the existing account dialog and rejects late responses
belonging to another session.

The Lexa client previously accepted malformed successful JSON as an acknowledged
save and could announce Saved while newer changes were queued. It now validates
the revision, text identity/content, and non-authority fields before removing a
pending record. The only accepted source-bound reset is explicitly marked as a
historically preserved correction. Invalid/lost responses retain the exact UUID,
payload, and draft. Replaying an older receipt is not evidence that its response
is the newest server state.

Guest import now commits a validated candidate and its receipt atomically after
archiving the original. Failure leaves the active durable state intact. Repeated
snapshots are deduplicated. Account imports have dedicated durable pending and
rejected records, with explicit retry/re-preview. `lexa_contracts.py` remaps
positions to imported IDs and archives ambiguity. `public/nabu-account-store.js`
uses account epochs so a multi-step operation cannot continue into a newly
selected account. Signing in performs no automatic guest upload.

The populated-upgrade harness uses actual recovered prior source, not a database
constructed only by the new code. It starts the two versions in separate Python
processes against one populated synthetic database. A DOM test additionally uses
the prior shipping Lexa bundle before the current source. These checks preserve
accounts, notes, marks, positions, corrections/history, import originals, and
pending commands. SQLite remains schema 4→4.

## Evidence you can rely on, within its limits

| Evidence | Result and limitation |
| --- | --- |
| `docs/desktop-foundations/recovery-results.json` and log | 66 targeted Python checks passed on Linux, including populated recovery and fault cases. Source hashes in that report define its scope. |
| `docs/desktop-foundations/backup-portability-reproduction.json` | Recovered helper fails two injected constraints; corrected helper passes. No original native Windows reproduction. |
| `verification/desktop-foundations/accounts-verification.json` | 83 JS/DOM/sync and 110 Python checks passed. No skips in the recorded JS run. Not real-browser or Windows acceptance. |
| `verification/desktop-foundations/accounts-populated-upgrade.json` | Real baseline-source → working-source populated database upgrade passed, with exact replay and isolation/recovery checks. |
| `verification/desktop-foundations/accounts-baseline-regressions.txt` | Four actual recovered-client defects reproduced before repair. |
| [evidence/VERIFICATION.json](evidence/VERIFICATION.json) and [identity-final.json](evidence/identity-final.json) | Final frozen-source commands, counts, exit statuses, and identity. Use their actual recorded results; preliminary scoped counts above do not automatically certify later bytes. |
| [Final populated upgrade](evidence/populated-upgrade-final.json) | Final-source rerun; status is controlled by this evidence and the final index. It does not execute a recovered delivered ZIP in a Windows browser. |
| [Final HTTP integration](http-integration-results.json) | 32 checks passed on source `4f9f4a390c49`: actual launcher, loopback HTTP/cookies, isolated accounts, restart, exact uncertain-command replay, restore, recovery, and diagnostic redaction. The pending client is a command file, not browser storage. |
| [Fresh Linux normal bootstrap](evidence/fresh-linux-bootstrap.json) and [log](evidence/fresh-linux-bootstrap.log) | Passed on exact current inventory: no `--ready`, initially absent environment/configuration/data, new writable folder with spaces/`α`, own constrained dependencies, default database, successful enabled local backup, then prepared offline restart without dependency downloads. Scope is staged inventory, not final ZIP, Windows, browser, or restored-data acceptance. |
| [Final browser attempt](evidence/browser/results.json) and [direct-checkout launcher log](evidence/browser/launcher.log) | The actual root application successfully started and identified its build, folder, origin, and instance. Then Chromium failed before UI; harness exit 2, process-singleton socket creation returned `Operation not permitted`. This establishes the observed root runtime, not passing real-browser acceptance. |

The scoped environment was Linux x86_64, Python 3.12.14, Node v24.22.3. Tests used
synthetic content, no real user records, and no external provider calls. Historical
commits `b33aeac` and `79d541f` remain pointers, not recovered Git objects. The
recovered baseline is `2389b23d00d330fdc14c935d3416b6c33a981c25` plus 27 validated
patch payloads, locally committed as
`be9cf2d7ebb38bb70c7b1f8bc476580cd74687d7`.

## Remaining work that must stay visible

1. **Native Windows:** execute [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md).
   Fresh launch, original backup diagnosis or explicit non-reproduction,
   representative backup/restore, failure recovery, account lifecycle, and
   populated browser/database upgrade are unperformed. This assignment could not
   inspect the original Windows installation or process.
2. **Real browser:** use a host where the browser can start. The available Linux
   Chromium failed before UI because of a workspace socket restriction. API/DOM
   checks and HTTP launch/restart evidence do not close actual browser acceptance.
3. **Final package:** verify the bytes the user receives after clean extraction,
   not only the development checkout. Establish build/runtime identity and
   recovery against that exact package and checksum.
4. **Complete journey:** demonstrate a coherent newcomer flow with existing
   navigation, account/guest boundaries, requested help, save/persistence,
   optional practice, and return to work. Preserve Patrick's design and record
   any UX issue for his decision rather than redesigning the product by inference.
5. **Capability claims:** live providers, language output quality, offsite
   recovery, native capture/mobile, and unfamiliar-user usability are not accepted
   by foundation test counts. Verify only authorized/configured services and
   record unavailable ones accurately.

## A concrete starting sequence for the next assignment

### A. Recover and bind the intended source

Obtain the consolidated archive and its adjacent delivery receipt/checksums.
Verify the SHA-256 digests, then extract the outer ZIP into a new writable folder.
It contains `Nabu/` with the runnable application and `Source-History.bundle`
alongside. Inspect the current instructions inside `Nabu/`. To recover Git history,
run from the outer extraction folder into a separate new checkout:

```sh
git clone --branch work/desktop-alpha-foundations Source-History.bundle Nabu-history
git -C Nabu-history rev-parse HEAD
git -C Nabu-history merge-base --is-ancestor 4f9f4a390c4919aed2b48ca088a18f90441e7508 HEAD
```

Match the recovered HEAD to the external delivery receipt. Check that the prior
baseline exists if reproducing the upgrade test. Do not overwrite the runnable
extracted `Nabu/` directory while reconstructing history.
Do not use GitHub main as an automatic replacement for the recovered delivery.
Do not push, deploy, or publish without authorization.

From `Nabu/`, use the prepared project's Python interpreter for the asset/identity
checks. The identity check needs no Node development installation. For the Lexa
bundle rebuild check, install a Node version supported by `package.json`, then
run `npm ci --ignore-scripts` in this same directory to prepare the pinned
development dependencies, including esbuild. This is a developer verification
prerequisite; normal desktop startup uses the shipped bundle and prepares only
the Python dependencies. Run Git commands in the reconstructed `Nabu-history/`
checkout:

```sh
python tools/build_identity.py --check
npm ci --ignore-scripts
python tools/build_lexa.py --check
git -C ../Nabu-history status --short
git -C ../Nabu-history rev-parse HEAD
```

If the complete source ZIP has no `.git`, the manifest can verify its declared
source bytes with archive provenance. Restore history from the supplied bundle
when Git-based source authentication or prior-source upgrade reproduction is
needed. Do not convert a missing history prerequisite into a silent skipped pass.

From `Nabu/`, start via `Start-Nabu.cmd`/`py -3 start_local.py` on Windows or
`bash start-local.sh` on Linux. Record the actual folder, database, origin, build,
installation ID, and instance ID. Confirm frontend/backend match before changing
files. Native fresh-install evidence must use the normal launcher path, not the
test harness's internal prepared-environment shortcut.

The separate fresh Linux bootstrap record now proves the normal setup path for
the current staged inventory, including its own dependencies and default enabled
backup. Preserve that evidence instead of treating the prepared HTTP/browser
harness as its substitute. Use the external delivery receipt to determine which
actual final-ZIP setup/reconstruction checks have also completed; staged-source
success does not automatically certify the archive.

### B. Reproduce the browser blocker or move to an available host

`tools/desktop_browser_acceptance.py` is an actual Chromium/launcher/restart
harness on disposable records, with external provider requests excluded. It was
included for continuation but did not reach UI in this workspace. On a compatible
Linux host with Playwright and an installed browser, run it with a new evidence
directory:

```sh
python tools/desktop_browser_acceptance.py --chromium /usr/bin/chromium --output verification/desktop-foundations/browser-new-run
```

Inspect its current code and recorded scope before calling it a complete journey.
Its `--ready` invocation deliberately uses a prepared test environment, so even
a pass does not verify first dependency installation. Its own report keeps
Windows acceptance false. The native Windows protocol is a separate execution.
If any environment is unavailable, continue independent work and retain the
exact blocked requirement and error.

### C. Exercise the complete declared journey

Derive the path from the actual interfaces and original roadmap if it becomes
available. The current known acceptance scope includes entry → text/media intake
or selection → reading → an intentional help request or its unavailable state →
explicit saving → optional practice → return after reload/restart. Cover both
guest and same-server account work, with source identity and private data intact.

Use the registry in `public/nabu-core.js` for all 12 languages. Verify the real
content/help/save/practice/return behavior introduced by each feature; a selector
alone is insufficient. Include keyboard navigation, visible focus and status,
RTL/long text where relevant, connection loss, invalid provider responses,
uncertain saves, import/recovery prompts, and account switching where these
behaviors affect the journey. Record controls that work, explain a missing
dependency, are demonstrations, or remain planned. Do not invent new modes or
substitute unrelated-language exercises to make a test pass.

Retain event identities and versioned evidence. Notes, assistance, corrections,
manual marks, and independent learner responses have different meanings; no new
test or UI should manufacture learner success or retroactively change assistance.

### D. Verify the final delivered archive and recovery

Extract the exact outer package into a fresh writable directory and enter `Nabu/`.
Compare all declared inventory bytes and manifests, and confirm required assets
are present. Review the adjacent external delivery receipt before repeating any
already recorded package-only setup checks; its actual outcome governs their
status. Startup
must identify this extraction and the expected build. Use the packaged launcher,
not paths or installed dependencies borrowed from the development checkout.

Perform a populated upgrade and a restoration drill using a disposable copy of
representative previous data plus relevant browser state. Keep the original
installation, consistent snapshot, private configuration, browser exports, and
old package. Confirm accounts/isolation, source histories, notes/marks, positions,
guest originals, and pending command replay. Test an interrupted/failing backup
and restart using the actual delivery. Retain failure and repair evidence.

Application rollback and database restoration are separate operations. Restoring
an older database can remove newer records and command receipts; reconcile newer
browser outboxes explicitly. Restore revokes sessions, extension tokens, recovery
codes, and public links. Keep password access and issue a new recovery code after
successful restored login. Do not clear site data or mix stale WAL/SHM sidecars
with a different main database.

### E. Freeze and produce the next precise handoff

When source edits are complete, regenerate the affected shipped assets and run
the relevant checks. The existing generators are `tools/build_lexa.py`,
`tools/build_standalone.py`, and `tools/build_pages.py`; inspect their current
contracts and avoid rewriting unrelated generated assets. Commit source changes
locally only when appropriate, then generate and check the clean identity:

```sh
python tools/build_identity.py --write --require-clean
python tools/build_identity.py --check
```

If canonical version repair changes package metadata, commit that source change
before requiring a clean manifest. A later documentation/identity-only delivery
commit can preserve the source commit; a changed executable file cannot. Rebind
the affected verification to the new fingerprint after any code/asset change.

Update the one authoritative release record with exact commits, build identity,
archive/bundle checksums, environments, commands, results, defects, remaining
checks, and install/backup/restore/upgrade/rollback instructions. Preserve earlier
evidence as earlier evidence. Do not overwrite a failed run to manufacture an
unbroken success history. Finish the next handoff with the precise remaining
journey/release/package requirements and the acceptance state justified by actual
observations. **Do not declare Desktop Alpha accepted merely because assignment
one or assignment two has a completed implementation list.**
