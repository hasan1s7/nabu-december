# Current release record: Nabu desktop journey candidate

**Application label: 1.18.0. Target: 1.18.1 Desktop Alpha. Acceptance: NOT ACCEPTED.**

This is the authoritative record for the steps 16–30 delivery. `release.json`
remains the version authority: `desktop-journey-candidate`, `accepted: false`.
The implementation and available software verification have advanced; native
Windows, real-browser, target performance and unfamiliar-user acceptance remain
unresolved. No accepted Desktop Alpha or accepted release freeze is claimed.
The exact status of each verification run is in the linked evidence, and actual
post-assembly checks belong to the adjacent external delivery receipt.

Patrick owns UX. The existing design, entry points, private data and product-mode
semantics remain intact, including **`productMode: null`**. Reading assistance,
observations, manual marks and assessed outcomes remain distinct. No GitHub push,
external deployment, live-provider call or contact with pilot participants is
part of this delivery.

## 1. Source, runtime and delivered identity

| Item | Identity / scope |
| --- | --- |
| Working source | `/workspace/scratch/b017a2e1f0f3/nabu` |
| Branch | `work/desktop-alpha-foundations` |
| Executable source commit | `b99de210fb320d507f6c4d9331818811afb3cd3c` |
| Build ID | `nabu-1.18.0-desktop-journey-candidate-b99de210fb32-34931119dcc4` |
| Source fingerprint | `34931119dcc48d38481fb87652e65e040046359d822595f1011f4e54a382394b`, policy `nabu-desktop-source-v1`, `495` files |
| Application / target / accepted | `1.18.0` / `1.18.1` / `false` |
| Schema versions | SQLite 4; API 1; Lexa state 3; Lexa contract 1; Circuit workspace 1 |
| Consolidated ZIP | `Nabu-Desktop-Journey-b99de210fb32.zip` in the delivered artifact folder |
| Matching full-history bundle | `Nabu-Desktop-Journey-b99de210fb32.bundle`; the identical bytes are also `Source-History.bundle` inside the ZIP |
| Delivery commit and artifact digests | Adjacent `Nabu-Desktop-Journey-DELIVERY.json` and `Nabu-Desktop-Journey-SHA256SUMS.txt` |
| Final verification index | [VERIFICATION.json](docs/desktop-journey/evidence/VERIFICATION.json) |
| Release gates and known issues | [ACCEPTANCE.json](docs/desktop-journey/ACCEPTANCE.json) and section 7 below |
| Next starting point | [HANDOFF_31_40.md](docs/desktop-journey/HANDOFF_31_40.md) |

The package directory is `Nabu/`; its sibling bundle is recovery history, not
another application to install. `BUILD_MANIFEST.json` identifies executable
source; `public/build-info.json` and `build-info.json` are generated from it.
The later delivery commit contains manifests, generated native assets and
verification documentation. It can differ from the executable source commit
without changing that source fingerprint. Package digests are recorded outside
the ZIP to avoid self-hashing. Retain all adjacent artifacts.

This is a complete Python/browser source delivery, not a signed native binary.
A matching unsigned manifest verifies its inventory; it does not independently
authenticate Git authorship. See the retained
[build identity policy](docs/desktop-foundations/BUILD_IDENTITY.md).

### Starting revision actually identified

Before edits, the repository was clean at prior delivery
`4336ebcb34cfbf503d726c31aee39ef782693ce7`. The normal source identity was
`4f9f4a390c4919aed2b48ca088a18f90441e7508`, build
`nabu-1.18.0-desktop-foundations-candidate-4f9f4a390c49-95d95e69d7b8`, fingerprint
`95d95e69d7b813fbc32400e5f28eaf37b512c81ebc5132220aca1fd015e91eef`.
A newly launched server at `http://127.0.0.1:32845` identified that exact build,
folder and launcher instance before Chromium failed to launch. The retained
[preflight runtime evidence](docs/desktop-journey/evidence/preflight-runtime/results.json)
is an identification observation, not a browser pass or current-code test.
That process was stopped. A second probe used the exact earlier delivered ZIP;
its independent browser could not reach the local service and further inspection
was rejected by URL policy. See
[browser-environments.json](docs/desktop-journey/evidence/browser-environments.json).
No browser workarounds or policy bypasses were attempted.

The final current-source HTTP evidence and delivered-byte receipt record the
later observed folder, address, installation ID and process instance separately.
Do not use an earlier runtime observation to certify the repaired source.
The user's original Windows running copy remains unavailable.

The recovered history contains original integrated baseline
`2389b23d00d330fdc14c935d3416b6c33a981c25`, local recovered-hotfix baseline
`be9cf2d7ebb38bb70c7b1f8bc476580cd74687d7`, the foundation source and its complete
delivery. Historical `b33aeac` was recovered as 27 validated patch payloads;
its original Git object, and historical tested `79d541f`, were not recovered.
`fix/capture-demo-startup` is a historical pointer, not the current branch.

### Identify each running copy

Use the exact URL printed by the launcher, normally
`http://127.0.0.1:8000/explore`. Open **Build & connection** or
`/nabu-diagnostics.html` at the same origin. Frontend/backend build IDs and
fingerprints must match and integrity must be `matched`. `/api/health` and
`/api/diagnostics` identify the installation and current process. The launcher
checks its own instance rather than trusting an arbitrary listener on a port.
After updating, stop the old process, start the intended directory and reload
open tabs. A diagnostics page cannot inspect JavaScript already loaded in another
old tab. Keep the actual database path and launcher details private in an
operator record; use the redacted report for sharing.

## 2. Capabilities, entry points and repairs

| Entry point | Existing purpose and boundary |
| --- | --- |
| Explore `/explore` | Discovery and existing navigation into material |
| Lexa `/lexa` | Bring text, read, select exact occurrences, request configured help, keep notes and manual marks; Sign in / data provides explicit account/import controls |
| Read `/learn`, Read space | Passage reading and intake; `/read` retains the classic reader |
| Saved `/learn`, Saved space | Kept sources/excerpts and source return; `/library` retains classic saved vocabulary; Lexa texts remain in their own reader |
| Practice `/learn`, Practice space | Optional existing assessment where supported or explicitly unscored imported rehearsal; `/review` retains classic card review |
| Capture demo `/capture-demo.html` | Play/Try concept demonstration; its Save/Familiar/Undo actions do not capture another app or write an account |

These are navigation entry points, not newly invented product modes. The
[control acceptance map](docs/desktop-journey/CONTROL_ACCEPTANCE.md) states what
must still be exercised in an actual browser.

This assignment repaired the following observed failure classes. Baseline and
repair evidence is retained in the scoped reports and final verification index.

- **Intake and exact text:** shared TXT/SRT/VTT parsing preserves the original
  upload, BOM/newlines, supplied cue text and timing. Validation rejects malformed
  or oversized input before changing the library. A late file read cannot replace
  a newer draft. Language, declared variety and source metadata travel with the
  material; visible textarea offsets map back to original UTF-16 positions.
- **Help attachment and provenance:** generated term, context, question and line
  help is bound to its source/revision, occurrence, job and explanation language.
  Stale results and malformed batch mappings cannot partially apply to current
  text. Generated help stays labeled unreviewed; imported/manual legacy help is
  visibly unverified. System/interface language is independent of explanation
  language. Late polling cannot reverse acknowledged cancellation.
- **Persistence and handoff:** retrying an older uncertain command preserves a
  newer durable draft and cannot falsely report it Saved. Source/account changes
  during help, keeping or practice handoff are checked around asynchronous work.
  Source-bound positions and historical revisions cannot silently attach to
  corrected or unrelated text.
- **Optional practice:** an exact Lexa occurrence remains the selected occurrence
  through rehearsal and source return. Reader scroll position survives the
  shorter practice view. Cancelled, abandoned and assisted attempts preserve
  their proper meaning; manual marks do not become assessment events.
- **Keyboard and motion:** existing layout/study dialogs gain focus placement,
  trapping and restoration. Study shortcuts leave focused native buttons usable.
  Hidden Capture controls leave keyboard navigation; Try focuses the visible
  phrase; reduced-motion demo paths avoid smooth scrolling and animated dismissals.
  Capture feedback now says explicitly that the action happened in the demo.

### Intake and operating limits

Use paste or UTF-8 `.txt`, `.srt` and `.vtt` files through the existing intake
controls. Limits are **100,000 uploaded bytes**, **20,000 UTF-16 source units**
and **80 supplied subtitle cues**. UTF-16 units match browser offset storage;
an emoji can use more than one unit. The source text and parsed cue offsets are
retained with original import metadata. File decoding errors and unsupported
transcript syntax must explain the missing requirement before material is saved.
Source corrections retain prior revision history and original import context;
they do not retroactively change the uploaded file.

Explicit media references retain their declared source and supplied transcript.
They are not automatic transcription, timing inference or a promise that an
arbitrary URL will play. Remote media requires its own access/connectivity;
locally prepared reading does not supply it. Plain import is unreviewed and
cannot borrow an authored task or rubric to become scored practice.

The registry remains `en`, `ar`, `zh-CN`, `fr`, `ru`, `es`, `de`, `it`, `ja`,
`ko`, `pt`, `tr`. Chinese script/variety metadata does not invent a new registry
language. Registry-bound software checks include Arabic marks/direction, repeated
occurrences, emoji and mixed direction, Chinese script/variety, Japanese/Korean
segmentation, Russian and Turkish casing/accents. These checks establish software
workflow behavior, not qualified linguistic or assessment quality.

The existing reader's manual notes and Study/Known marks remain organized by
term within their source; repeated occurrences share those manual annotations.
They are not newly redefined as occurrence-specific assessments. Generated help,
saved excerpts and return positions carry their exact occurrence/revision
context. Card layout controls can show a note field hidden by a retained layout.

After dependencies are prepared, local accounts, sources, notes, marks and
bundled lookup remain usable without an AI key. Backend disconnection is a
separate state from external-provider unavailability. Uncertain saves remain
pending until an appropriate receipt is reconciled. Requested generation requires
an explicitly permitted model/provider configuration; reading and valid existing
annotations remain available when generation is disabled. Device speech depends
on available browser voices; it is not aligned source audio or pronunciation
assessment. Connected practice/research requires supported Node. Council has no
configured dialogue adapter. Offsite backup is not included in local recovery
acceptance. Diagnostics reports configured/available state without claiming a
live provider has been verified.

## 3. Steps 16–30: outcome and acceptance matrix

“Implemented” means the code or procedure exists. “Verified” applies only to the
exact revision, environment and checks in the evidence. “Demonstrated” is weaker
than accepted. “Unavailable” records an unobtainable environment or observation;
“planned” remains unperformed. No old test report certifies this revision.

| Step | Implemented / observed | Acceptance boundary |
| --- | --- | --- |
| 16. Material intake | Shared lossless import, original upload metadata, language/variety and cue mappings, explicit limits and stale file-read guards | Focused parser, backend and shipping-DOM checks; final index governs results. Actual browser file interaction remains open. |
| 17. Exact attachment | Source/revision-bound UTF-16 selection, repeated terms/lines, original textarea mapping and validation | Registry/edge-case software checks and exact backend occurrence comparison; real selection painting/dragging is unperformed. |
| 18. Requested help | Explicit requests, truthful disabled/failed/pending states, cancellation/reconciliation, provenance and language separation | Deterministic provider fixtures and disabled-provider checks; live providers/quality and full browser controls remain separate. |
| 19. Save and return | Notes/manual marks/excerpts and exact source positions; correction history and old revision boundaries | Real HTTP/SQLite and reconstructed DOM state; actual browser close/restart and Windows profile remain open. |
| 20. Optional practice | Exact handoff and scroll return, imported unscored rehearsal, reveal/cancel/abandonment boundaries | All-12 actual-account/ASGI and DOM checks; no learning-effectiveness claim. |
| 21. Real browser | Acceptance harness and advertised-control checklist retained | Unavailable: local Chromium socket restriction; independent browser connection and URL-policy block. No browser pass. |
| 22. All 12 languages | Shared intake/selection/help-state/save/return checks bound to the actual registry | Software coverage only. Full actual-browser journey and qualified language/assessment review remain open. |
| 23. Accessibility/layout | Focus trap/restoration and native button handling; Capture focus/hidden controls/reduced motion | DOM behavior checks. Actual layout, zoom, narrow-window, mixed-direction rendering and assistive technology remain open. |
| 24. Performance | Target-environment measurement protocol and fixture requirements | Windows/browser unavailable; no new startup/interaction performance claim or invented threshold. |
| 25. Interruptions | Durable drafts, exact retry, monotonic job state, source/account guards and retained abandoned practice | Focused fault/race checks plus full regressions; actual browser/network interruption acceptance remains open. |
| 26. Usability pilot | Consent/task/observation protocol prepared | Zero participants observed. Unperformed; no usability or learning conclusion. |
| 27. Blockers/freeze | Reproduced software defects repaired; candidate scope and remaining gates explicit | Immutable delivery checkpoint only. Required acceptance is incomplete, so accepted candidate freeze is not declared. |
| 28. Complete verification | Integrated software gates plus current-source HTTP/DOM/upgrade checks | Exact commands/results in final index. Browser gate remains unresolved. Any source change needs new identity/affected verification. |
| 29. Consolidated delivery | Complete ZIP and matching standalone full-history bundle; normal fresh Linux setup, served assets, offline restart and populated upgrade/restore verifier | Only actual external delivery receipt results count. Native Windows and real-browser delivered recovery remain open. |
| 30. Numbered Desktop Alpha | Manifest/application/package/record consistently identify the unaccepted candidate | **1.18.1 Desktop Alpha is not assigned or accepted.** Version remains 1.18.0 with a distinct candidate build ID. |

Earlier Windows prerequisites were not inferred successful. The original Windows
backup OSError cause remains unconfirmed: prior Linux fault injection repaired
specific portability patterns, but does not identify the actual Windows error.
Windows fresh setup, accounts, recovery and populated upgrade remain blockers.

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

The current upgrade check populates the actual prior delivered source
`4336ebcb34cfbf503d726c31aee39ef782693ce7` and opens that persistent database
with the new code. Its schema remains **4 → 4**. The external delivery receipt
records the separate rerun using the application extracted from the delivered ZIP
and predecessor history recovered from the matching bundle. These synthetic
ASGI/SQLite checks do not exercise a real browser profile or Windows upgrade.
Earlier upgrade evidence from recovered baseline `be9cf2d` remains historical.

### Rollback boundaries

Application rollback changes executable files. It does not undo database changes,
recover deleted records, reverse accepted commands, or move browser storage. Only
run an older application against a database whose schema and data semantics that
application supports. Never force an unsupported database version to open.

This candidate preserves generated line-translation provenance as a `{text,
_nabu}` value while still reading legacy string translations. The older
foundations reader/server does not understand those new values. SQLite remaining
at schema 4 does not make an application-only rollback safe. Retain the current
database and exports, then restore a verified pre-upgrade snapshot into a separate
old installation when reverting to that earlier application. Do not silently
strip provenance to make old code accept newer data.

Database restoration returns server data to the snapshot's time and revokes the
credentials listed above. Newer accepted writes and command receipts may be
absent. Preserve the failed/newer database and browser exports before switching,
then reconcile newer browser outboxes against the restored state explicitly;
blind replay can change meaning after receipts are rolled back. Restore into a
new path, stop Nabu before a controlled switch, and preserve originals until the
recovered installation and reconciled work have been compared successfully.

## 7. Verification, remaining gates and problem reporting

### Observed final software results

All eight integrated software gates passed on executable source `b99de210fb320d507f6c4d9331818811afb3cd3c`, with unchanged source inventory, build identity, verification HEAD and coordinator bytes during the run. The canonical executable fingerprint remains `34931119dcc48d38481fb87652e65e040046359d822595f1011f4e54a382394b`.

| Verification | Observed result |
| --- | --- |
| JavaScript | 1219 passed; 0 failed; 0 skipped or otherwise unverified |
| Shipping DOM | 323 passed; 0 failed; 0 skipped or otherwise unverified |
| Python | 1150 passed; 0 failed; 0 skipped or otherwise unverified |
| Extension assets, packaged runtime, baseline HTTP, populated recovery, full synthetic beta matrix | All five gates passed |
| Actual launcher / HTTP / restart / recovery | 32 checks passed; providers disabled |
| Served Lexa HTTP/DOM journey | 12 registry languages, 1042 HTTP operations, 15 explicit fixture-help jobs; passed with source unchanged |
| Populated previous-delivery upgrade | Passed from `4336ebcb34cfbf503d726c31aee39ef782693ce7`; schema 4 → 4; exact pending command had one effect across two submissions |

The unit/DOM/API suite total is **2692 passing tests**, excluding the additional workflows and synthetic-matrix cases. The full suite recorded two existing dependency deprecation warnings. These are Linux software results; the Windows, installed-browser, performance and human gates below remain open. Post-assembly artifact results are recorded separately in the external delivery receipt.

The [final verification index](docs/desktop-journey/evidence/VERIFICATION.json)
records source commit/fingerprint, exact commands, Linux/Python/Node environment,
results, counts and log digests. It distinguishes the integrated release gates
from focused baseline/repair evidence and from post-assembly package checks.
The recorded final run reported unchanged source inventory. Earlier failures are kept;
repairing the harness or implementation does not erase them.

The required integrated gates are JavaScript tests, shipping-DOM tests, complete
Python suite, extension asset consistency, packaged runtime, baseline HTTP,
populated backup/recovery and the full synthetic beta matrix. The additional
served-bundle HTTP/DOM journey uses a real local service, cookies, SQLite and
explicit deterministic provider fixture; its DOM environment is not a real
browser. It requests help, keeps notes/manual marks and exact references, and
reconstructs client state across all 12 registered languages. Provider-disabled
real HTTP and populated prior-source upgrade checks are separate evidence.

Reproduce from the recovered source with prepared pinned dependencies:

```text
python tools/build_identity.py --check
python tools/release_verify.py --python PATH_TO_PREPARED_PYTHON --output NEW_RESULTS_DIRECTORY
node tools/lexa_http_dom_acceptance.mjs --python PATH_TO_PREPARED_PYTHON --output NEW_HTTP_DOM_RESULTS.json
python tests/local_http_smoke.py --output NEW_HTTP_RESULTS.json
python tools/verify_populated_account_upgrade.py --baseline-ref 4336ebcb34cfbf503d726c31aee39ef782693ce7 --output NEW_UPGRADE_RESULTS.json
python tools/verify_desktop_package.py --archive DELIVERED_ZIP --bundle DELIVERED_BUNDLE --output NEW_PACKAGE_RESULTS_DIRECTORY
```

Use the exact command arguments in the final evidence when reproducing. Never
replace an earlier result file. Node must satisfy the engine constraint in
`package.json`; the observed Linux environment used Node 24.22.3 and Python
3.12.14. No real learner data or external providers are required by these checks.
Developer timing from these small or synthetic fixtures is not Windows
performance evidence.

The following gates remain unresolved even if every available software check
passes:

- **SOURCE-EXPOSURE-01:** if a help-reveal receipt is unresolved and the source
  reference changes, its preserved command is not relabeled onto the new source.
  Reading, history and export remain available, but optional practice and the general Nabu reading/practice handoff stay
  paused. Inspecting history alone does not reconcile the old receipt. Preserve
  the original command/export for exact historical reconciliation; this delivery
  does not provide a new completion path for that case. Accepting interrupted-help
  recovery requires resolving and verifying it.
- **WIN-01–04:** fresh native Windows installation, populated upgrade including
  existing browser state, full account/recovery lifecycle, original backup error
  diagnosis where reproducible, successful backup/restore and fault recovery.
- **BROWSER-01 / JOURNEY-01:** actual advertised controls, console/network/CSP,
  exact visible selection and complete journey across all 12 languages.
- **A11Y-01:** real keyboard/focus and layout acceptance including zoom, narrow
  windows, mixed direction, scrolling and relevant assistive technology.
- **PERF-01:** target Windows/browser measurements near supported material limits;
  follow [PERFORMANCE_PROTOCOL.md](docs/desktop-journey/PERFORMANCE_PROTOCOL.md).
- **PILOT-01:** observed consenting unfamiliar users; follow
  [USABILITY_PILOT.md](docs/desktop-journey/USABILITY_PILOT.md). No participants
  were available and none were contacted.
- **RELEASE-01:** accepted scope, final numbered build generation, verification,
  packaging and delivered-byte recovery after all required gates pass.

The detailed original Windows procedure is retained in
[WINDOWS_ACCEPTANCE.md](docs/desktop-foundations/WINDOWS_ACCEPTANCE.md); bind each
new observation to this candidate's identity and current artifact hashes. Do not
reuse its historical check results as current acceptance.

Report a problem with the redacted Build & connection report, package SHA-256,
application/build ID, OS/browser versions, exact entry point and action, expected
and actual result, source format/size/language/variety, account connection state,
provider mode, and whether work is saved/pending/uncertain. Include a synthetic
reproduction and safe error code. Keep passwords, recovery codes, provider keys,
learner text and private paths out of shared reports. Preserve the original
installation, browser drafts and failing evidence before troubleshooting.

## 8. History and next assignment

Read [HANDOFF_31_40.md](docs/desktop-journey/HANDOFF_31_40.md) and the scoped
[intake/selection](docs/desktop-journey/INTAKE_SELECTION.md),
[help/persistence](docs/desktop-journey/HELP_PERSISTENCE.md) and
[practice/evidence](docs/desktop-journey/PRACTICE_EVIDENCE.md) reports. They identify
implementation, meaningful tests, limits and the next exact acceptance actions.
The delivered candidate is the continuation point; there is no accepted desktop
source identity to preserve yet.

The prior authoritative record and root instructions are retained unchanged under
[desktop foundations history](docs/history/desktop-foundations/INDEX.md). Earlier
[pre-foundations records](docs/history/pre-desktop-foundations/INDEX.md), Lexa,
Capture and research reports remain historical evidence. Their labels, totals
and dates do not certify this package.

Live providers, hosted service, Chrome capture unless explicitly included and
accepted, offsite recovery, Android/iOS, broad distribution, qualified linguistic
and assessment quality, human-learning claims and research retain independent
acceptance gates. Desktop workflow software checks do not close them.
