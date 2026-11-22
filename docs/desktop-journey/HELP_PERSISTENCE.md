# Requested help, persistence and return: steps 18, 19 and 25

This report describes the scoped requested-help and persistence work for the
second desktop assignment. The authoritative release record and final frozen
source/package evidence remain owned by `CURRENT_RELEASE.md` and the release
lead. Application version and acceptance come from `release.json`; this work does
not accept Desktop Alpha or redefine `productMode: null`.

## Starting evidence and inspection

The starting delivery was `4336ebc`, with executable source
`4f9f4a390c4919aed2b48ca088a18f90441e7508` and source fingerprint
`95d95e69d7b813fbc32400e5f28eaf37b512c81ebc5132220aca1fd015e91eef`.
`AGENTS.md`, `CURRENT_RELEASE.md`, the steps 16–30 handoff, the actual reader,
transport, account backend and provider adapter were inspected before repairs.
The release lead identified the actual initial checkout runtime at
`127.0.0.1:32845`, installation `c1e84232170d7ae6`, process
`b8e45d92ffe14c5788db3ab136109a8e`, then stopped it before source edits.
Chromium failed at host socket creation before any UI checks.

The DOM reproductions use the unchanged shipped reader through
`NABU_TEST_SHIPPED_LEXA=1`. The backend language-race reproduction was run before
editing `lexa_backend.py`, against working test dependencies. These are targeted
failure observations, not certification of an entire historical release.

| Reproduced failure | Evidence | Repair |
| --- | --- | --- |
| After restart, retry of an older pending command displayed Saved while a newer durable note, manual mark and reading position had not reached the server. | `help-persistence-baseline-dom.log` | Recover the newer draft into the queue, replay the exact prior request, then save the newer contents before Saved. |
| A cached Scribe analysis with an old source reference appeared on the current source. | `help-persistence-baseline-dom.log` | Check source reference/hash, document identity when available, exact occurrence and explanation language before showing generated help. |
| A delayed running poll replaced a later confirmed cancelled job in the interface. | `help-persistence-baseline-dom.log` | Accept job updates monotonically by revision and bind them to the requested job and account epoch. |
| Generated line translations became bare strings, losing their generation/source/occurrence/language provenance. | The 12 registry-language cases in `help-persistence-baseline-dom.log` | Retain the generated translation and its provenance together; distinguish it visibly from legacy/imported help. |
| Closing or returning immediately after selecting a guest occurrence lost its position before the 250 ms timer ran. | `help-position-baseline-dom.log` | Persist the selected occurrence immediately. Account updates use the same durable serialized queue as notes and marks. |
| Keep and Optional practice captured their target only after an awaited save; a newly opened source could receive the old action. | `help-handoff-baseline-dom.log` | Capture the initial source, selected range, explanation language and account before the first await. |
| A source switch while excerpt intake was waiting still dispatched the following Keep command and displayed the old action's success on the new source. | `help-handoff-baseline-dom.log` | Recheck context between actions, after transport preflight, and after responses. Preserve the unresolved original command for export/reconciliation. |
| Changing interface language rejected queued help or cancelled running help even when the explicitly requested explanation language stayed unchanged. | `help-persistence-baseline-python.log`: two failures, four existing protections passing | New jobs bind explanation preferences separately from interface language. Previously queued records retain their original hash contract. |
| A failed displayed-help receipt was retried against a corrected variety, original file or media source reference when its visible text hash stayed unchanged. | `help-exposure-baseline-dom.log`: three failures on the working intake implementation | Bind pending/failed receipts to the original immutable source reference and hash, including the asynchronous session-preflight boundary; withhold a retry against a different source. |
| Keep/reference saving was blocked by an unresolved old-source help receipt even though reference saving creates no practice or assessment evidence. | `help-reference-save-baseline-dom.log`: one failure after the exact-source guard repair | Wait for help-exposure reconciliation only in the Optional practice branch of the Keep/practice action; retain all source/account guards for reference saving. |

The exposure baseline was reproduced later against the working second-assignment
source, after immutable file/media context had been added. It is a separate
working-source observation, not a claim about the original shipped bundle.

The first Python test attempts also exposed two test setup mistakes (an incorrect
helper import and overlong synthetic handles). Their logs are retained as
`help-persistence-initial-collection-error.log` and
`help-persistence-initial-fixture-error.log`; they are not product-defect evidence.

## Implemented behavior

### Saving, interruptions and return

`public/lexa-client.js` keeps the original pending UUID and payload through lost
acknowledgements. On explicit retry after a restart, it compares the durable draft
with that pending state. It acknowledges the original request first and then
submits any newer user changes with a new UUID and the verified revision. Saved
is emitted only when the whole queue has been acknowledged.

When newer work follows an acknowledged command, the next outbox entry replaces
the old entry atomically. A failed storage write retains both the original
command and the newer durable draft. A replayed receipt older than an already
observed server revision pauses with a specific export/reload instruction. It
cannot certify that the displayed draft is the latest account state.

Reading positions now carry the intake agent's bounded SHA-256 source-context
anchor, plus authoritative document/source identity when available. A position
whose anchor belongs to a different source is retained for export and withheld
from automatic selection. Existing unbound positions remain usable with a
visible legacy notice; selecting a passage binds a new position to the current
source. Server source corrections archive the previous and incoming positions,
remove obsolete active offsets, and mark the reset explicitly in the save
receipt. Guest correction archives the original position together with the text,
notes and manual marks before clearing active source-bound data.

The explicit correction receipt is the only new allowance in strict save-receipt
validation. Canonical reconciliation removes a reset position only if the local
position still equals the sent position. A newer local selection remains
recoverable and is independently checked against its source anchor.

### Requested help and its states

Term cards, context analysis, line translations and answers to questions remain
explicit actions. Reading, changing the interface language or selecting a term
does not dispatch a provider request. A missing provider leaves manual reading,
notes and marks available; the error points to Build & connection for setup.

Current generated help is bound to the exact source reference, source hash,
document identity, UTF-16 range and explanation language. All mappings and result
shapes are checked before any item in a batch is applied. A malformed later item
cannot leave a partially applied batch to be saved by a later unrelated action.
Source corrections and changed help language prevent stale application. Stored
historical bytes remain available in recovery/history/export.

Generated Scribe analyses, questions and line translations now receive the same
source checks as term cards. Visible labels identify generated help as
unreviewed and legacy/manual/imported help as having unverified context and
explanation language. Legacy Scribe, question and translation caches remain
readable through their original signatures. The active generated signatures use
absolute start/end offsets, so repeated words and identical lines do not share
generated occurrence caches.

Job inspection explains queued, running, completed, failed, cancelled and
uncertain states. A confirmed terminal revision cannot be replaced by an older
poll response. Cancellation describes the local effect without promising that
upstream execution or billing was cancelled. Uncertain requests are inspectable
and are not automatically dispatched again. Account-epoch checks also protect
recovered-result application and job transitions.

New generation records use `preferencesVersion: 2`: the explicit explanation
preference is separate from the interface-language setting. The configured
provider capability is still checked independently. Old queued records without
that version retain their original preference hash, allowing exact recovery
without reinterpretation or automatic redispatch.

### Source provenance and the existing Nabu handoff

Coordinated intake work adds validated TXT/SRT/VTT provenance, supplied cue
timings and learner-supplied media. Lexa's backend now includes these declarations
when deciding source identity and immutable correction lineage. A timing or
provenance correction cannot reuse a help source reference merely because its
visible text is unchanged. The previous source and manual annotations remain in
history. Declared varieties are labeled learner-declared/unreviewed; invalid
declarations remain unresolved.

Keep and Optional practice retain their existing meaning and design. The action
captures its original account, source and occurrence before waiting for saves or
help-exposure receipts. It checks that context before subsequent writes and
navigation. The transport can repeat those checks after its own asynchronous
session preflight. A switch prevents the next write; a command whose response
arrived after the switch remains recoverable under its original account.
The existing practice workspace still receives `productMode: null`, the exact
source reference and selection offsets. Excerpt intake carries the original
validated file provenance, timings and media declarations.
Keep/reference saving does not wait for historical help-exposure reconciliation;
it saves the current source as a reference and preserves unresolved original
commands. The Optional practice branch still reconciles displayed-help evidence
before writing its workspace handoff.

Displayed-help receipt keys and pending entries now include their exact original
source reference and text hash. Retry checks that binding before dispatch and
again after asynchronous account confirmation. Unchanged-source retries remain
available. A metadata-only correction cannot attribute earlier help to a newly
created source reference simply because the reader text is identical.

**Remaining recovery limitation:** when the original help receipt failed and the
source reference subsequently changed, the original command remains preserved.
Optional practice and the generic Learn handoff remain paused in that reader
session because both reconcile assistance evidence. Reading within the current
Lexa interface, current-source reference saving, source history and export remain
available for preserving work; this does not mean every navigation route remains
open. Opening history does not reconcile or clear the failed receipt, and this
implementation provides no automatic historical reattribution. The affected
error states that the receipt is unresolved and history does not resolve it; it
does not claim successful recovery. An explicit, verified original-source
receipt reconciliation remains necessary before that unresolved assistance can
be treated as settled.

## Verification and exact scope

The current measured commands, exit codes, environment, source-input hashes and
log hashes are in [help-persistence-results.json](help-persistence-results.json).
The final scoped logs are
[help-persistence-final-dom.log](help-persistence-final-dom.log) and
[help-persistence-final-python.log](help-persistence-final-python.log).
Those original scoped runs passed 64 JavaScript/DOM checks and 168 Python checks.
The later exposure repair is bound separately by
[help-exposure-results.json](help-exposure-results.json) and
[help-exposure-final-dom.log](help-exposure-final-dom.log): the combined
JavaScript/DOM gate passes 69 checks, including three source-context corrections,
an unchanged-source retry and a correction during account preflight. The prior
receipt and logs are retained unchanged; they do not certify the later edit.
The final reference-save correction is measured in
[help-reference-save-results.json](help-reference-save-results.json) and
[help-reference-save-final-dom.log](help-reference-save-final-dom.log): **70
JavaScript/DOM checks pass**, including saving the corrected source as a reference
while retaining the exact original failed command and keeping Optional practice
paused. The first new-test assertion compared a command revision with a later
position-save revision; `help-reference-save-fixture-assertion.log` retains that
test mistake. The final test compares the original command and UUID directly.

```sh
node --test tests/lexa-client.test.mjs \
  tests/desktop-journey.help-persistence.dom.mjs \
  tests/desktop-foundations.accounts.dom.mjs \
  tests/desktop-journey.exposure.dom.mjs

python -m pytest -q tests/test_desktop_journey_help.py \
  tests/test_lexa_backend.py tests/test_lexa_authority.py \
  tests/test_lexa_provider.py
```

The DOM suite bundles the current source in memory and leaves generated shipping
assets unchanged. It covers all four requested-help tasks, distinct source and
explanation languages, persisted provenance and return in every registered
language: English, Arabic, Chinese, French, Russian, Spanish, German, Italian,
Japanese, Korean, Portuguese and Turkish. These use deterministic synthetic
provider fixtures and verify software contracts, not linguistic output quality.

Other targeted cases include lost/malformed acknowledgements, interrupted queue
replacement, remote conflicts, old account replies, account credential rotation,
unavailable storage, guest import/recovery, stale help, incorrect occurrence
mappings, cancellation races, uncertain provider outcomes, source-switch
handoffs, source corrections and obsolete reading anchors. Python checks use
actual ASGI routes and SQLite persistence with injected offline providers. The
provider suite exercises the real adapter through mocked HTTP transport.

The measured environment is Linux with Python 3.12.14 and Node v24.22.3. No live
provider requests or real user records were used. JSDOM is not a real browser;
these runs do not establish native Windows acceptance, actual Chromium layout,
keyboard behavior on an installed browser, live-provider acceptance or a final
delivered-package recovery. Final release gates must run after the release lead
rebuilds shipping assets, freezes source and generates its identity.

## Upgrade and rollback boundary

The current reader/server accepts existing string translations and the new
optional `{text, _nabu}` generated-translation values. The earlier foundations
reader/server does not understand the new generated values. SQLite remaining at
schema version 4 does not establish application-only rollback compatibility.
Keep the current database/export and the previous installation/snapshot. A
rollback to old application code requires restoring a compatible pre-upgrade
snapshot into a separate installation and explicitly reconciling newer browser
outboxes. Existing recovery/session-revocation boundaries still apply.

## Remaining acceptance

- Run the complete delivered journey in an installed browser and on the
  documented native Windows environment; retain exact build/package identity.
- Verify live requested-help output only with an authorized configured provider,
  including language quality and real provider cancellation/uncertainty limits.
- Exercise the final package's populated upgrade, rollback/restoration and
  browser-storage recovery. The tests here establish scoped source behavior.
- Resolve the documented original-source help-receipt recovery limitation
  without assigning prior assistance to a corrected source. Current behavior
  preserves the uncertainty and pauses Optional practice and the generic Learn
  handoff; reading inside current Lexa and reference saving remain available.
- Preserve the distinction between assistance, manual marks, notes and assessed
  learner responses. This implementation creates no new learner-success claim.
