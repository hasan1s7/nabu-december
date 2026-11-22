# Nabu release decisions — through Day Four

19 November 2026 · One continuous release through 23 November 2026

Day Four implementation commit: `89766c84d5b427e91251ece3a1a1efd3dc75c7d4`.
Earlier canonical records are preserved under `days-two-three-history/` and
`day-one-history/`. Earlier decisions remain in force unless a later row
explicitly changes them; no production deployment or mode taxonomy is implied.

| Decision | Evidence and alternative considered | Consequence |
|---|---|---|
| Continue the actual `hasan1s7/NA` checkout | Main at `db185981be5d0009be6c62afe12f814586975b45`; existing authorized Circuit integration preserved as `cc9aa47`. Circuit95 is a parallel archive, not a later superset | Additive release branch; no blind archive overlay or unrelated rewrite |
| Preserve labels with unresolved mode mapping | Exact Day One prompt distinguishes navigation spaces from product modes; sources do not settle the three names | `productMode:null`; preserve Classic and Read/Saved/Practice; recover names before mode-specific rollout |
| Reuse existing intent records | The app already has versioned learner intentions, selected scope and provenance | `/api/circuit/goal` is an adapter; no competing goal model; no destination required |
| Add a private workspace pointer | Existing Circuit source snapshots and saved events are durable, but current source/position were not shared resume state | Additive SQLite table with ownership, revisions, idempotency and existing export/delete behavior |
| Serialize goal and workspace writes | A source resume acknowledgement can arrive after a goal mutation | Shared UI command queue and stale-account guards; conflicts retain learner edits |
| Keep raw evidence distinct from navigation and predictions | Working paper, assistance audit and current ledger contracts | Goals, Keep, non-clicks and practice opening create no correct response; original assistance order remains immutable |
| Route requested practice using the conditional model | Existing support model supplies independent-condition posteriors; prior policy only used a rule ladder | A real UI choice now uses forecasts. Original rule is recorded as comparator/fallback. No unsolicited learned controller |
| Make the model objective explicit | No causal learning-gain model is identified | Minimize `Var(p)+(E[p]-0.65)^2`; 0.65 is an authored provisional target, not an empirical optimum. Learning/retention gains remain null |
| Use eligibility, not comparator priority, to define the model's task menu | The rule deducts priority after a success; a requested repeat can still be eligible | The model may choose an eligible writing task after prior success; it cannot bypass source, modality, permission or frozen-menu gates |
| Recheck actual goal selection at delivery | Client flags can be stale and goals may change through the original intent API | Cancel old prepared offers on selection/revision changes; explicit opt-out retains its specific reason |
| Preserve deletion across retry receipts | Copying full goal text into a retry receipt can resurface a deleted intent | Goal/workspace receipts retain references/metadata; stale/deleted goal retries cannot restore text or repeat mutations |
| Provide unscored rehearsal for private imports | No reviewed task/rubric exists for arbitrary songs or passages | Hide original, type a transient attempt, reveal original, return; no auto-grading or competence update |
| Start platform discovery immediately | Linux host has no Apple build chain or Android SDK/compiler; Chromium launch is blocked | Prepare independent source/configuration, record exact build failures, and keep installed-device acceptance incomplete |
| Preserve language registry and evidence boundaries | Twelve registered languages; content/assessment/provider coverage differs | All twelve use the common goal/intake/help-availability/Keep/rehearsal path; no unrelated-language task substitution |
| Use clearly synthetic acceptance identities | No real song or live two-day learner observation supplied | Hasan, Patrick and beginner fixtures test software contracts only; real media selection and real elapsed practice remain pending |

No production deployment, new paid provider, expanded distribution audience,
store approval or human-learning efficacy is claimed by these decisions.


## Days Two and Three decisions — 19 November 2026

| Decision | Reason and evidence | Consequence |
|---|---|---|
| Actual capabilities gate task choice and start | Audio permission did not establish a playable authored asset | Missing capabilities default to executable written tasks; same check repeated at delivery/start |
| Player callbacks and receipts establish playback observations | Clicking Play alone is insufficient | Matching start/end/media/version required; replay is extra support; no claim of attention |
| Reuse original source and intent contracts | Parallel stores would break resume, corrections and privacy | Versioned fields and additive exposure table; original ownership/CSRF/transactions remain |
| Preserve immutable source lineage | Correcting a transcript must not rewrite earlier assessment evidence | New source IDs, explicit revisionOf, ambiguous anchors unresolved, concurrent successor recovery |
| Describe available surface structure honestly | A parser, reviewed sense graph and learner difficulty model are not available for arbitrary text | Counts/sections remain descriptive; all unsupported annotations remain unknown |
| Ship a concrete short-section bridge | A suggestion without content/return is not a complete path | Actual private source created, goal/destination/position preserved across restart |
| Use matched evidence before describing a contrast | Same source-target union can include unrelated tasks | Require exact targets/language/variety/source/conditions/cues; otherwise describe only recent observed difficulty |
| Keep explicit retry and learner choice | Adaptive repair could otherwise loop indefinitely | Try the check overrides the recommendation with an eligible task; receipt records divergence |
| Keep diagnostic value separate from learning | An observation changes beliefs but need not teach | Exact finite EVSI and entropy recorded separately; causal gain remains null |
| Keep full joint inference a reference until justified | Five fixed histories change predictions without changing terminal action | Preserve the negative result; do not claim an observed product decision advantage |
| Use exposure-aware delayed outcomes | Recent reveal/replay invalidates clean elapsed-time interpretation | Source/task exposure receipts affect assistance and retention; outside practice remains unknown |
| Keep deadline confirmation explicit | Relative wording and DST gaps can silently move intended dates | Persist confirmed instant and IANA zone; retain original wording; do not auto-interpret a deadline |
| Restore Chrome's narrow missing routes | UI controls existed while the worker rejected workspace/goal APIs | Add only exact required routes, plus source preparation/correction/bridge/exposure |
| Use a supported iOS Share handoff | Forced containing-app opening workarounds are not a reliable supported route | Explicit protected preparation, manual app opening, Review/Discard, final import; no automatic upload |
| Correct the synthetic accounting before interpretation | Failed delivery time, hidden dependence truth and goal/capability overlap distorted stress results | Actual delivered synthetic duration charged; observable cluster IDs; separated/staggered stressors |
| Compare 15 scenarios under equal available time | Equal interventions do not equal equal study budgets | 600-second budgets, common keyed cases, separate retention/time/burden; 14,400 synthetic cases |
| Preserve negative and null findings | Preferred stopping policy does not always win and loses to the uncertainty heuristic in the reference net objective | Report all comparators and adverse assumptions, including irrelevant prerequisites/provider null result |
| Leave absent inputs absent | Three global mode definitions, chosen song, actual participants and capable device hosts were not supplied | Common journey completed; those specific acceptance rows stay open |
| Do not bypass GitHub's write scope | Fresh authorized blob write again returned403 | Commit locally and deliver full recoverable history; restore contents-write access before publication |

The 2026 paper's execution-time choice motivates final revalidation; its theorem
is not a theorem about Nabu's partially observed, changing, learned product.
Compression motivates preserving action-relevant structure, not minimizing
learner-state bytes at the expense of goals, consent, uncertainty or evidence.

## Day Four decisions — 19 November 2026

| Decision | Concrete reason and evidence | Resulting behavior and limit |
| --- | --- | --- |
| Execute the recovered Sunday requirements on the existing branch | `DAY_FOUR_PROMPT.txt` is the exact recovered repair/release prompt; delivered Days Two/Three head is `df23376be3a4b41ea467397912e6b9e3fe22f370` | Continue source/data/contracts. Preserve historical reports separately; final gates refer to frozen current source. |
| Apply remaining time before any policy selects a candidate | The beta regression reproduced a 15-second check selected with zero/five seconds remaining | `ux-circuit-decision-v4` gates every non-continuation candidate. Direct start and final delivery recheck the value; receipts retain it. Unknown and zero stay distinct. Durations remain authored estimates. |
| Preserve requested help independently of unsolicited burden | An interruption allowance is not a prohibition on learner-requested help | Exhausted unsolicited allowance does not remove requested help. A separate explicit time ceiling still constrains an action; adaptive repair uses the smaller applicable allowance. |
| Freeze feedback identity and content across uncertain acknowledgement | A committed report could lose its acknowledgement; editing/navigation could change retried content or clear later text | Hold exact note/category/context/request ID in live-tab memory, lock pending fields and retry the same report. Definite rejection permits correction; account reset clears private state. No durable offline outbox or human-read receipt. |
| Guard selected-text help with a source-operation epoch | A late intake could open help on a newer same-language source | Both account and exact source operation must remain current. A language match alone is insufficient. |
| Make focus follow visible practice and return controls | Hidden reading/practice controls could retain focus across navigation | Focus the visible heading, then restore the original phrase/title with `preventScroll`. Registry-driven DOM tests pass; actual device/screen-reader acceptance remains separate. |
| Project deadline status without rewriting intent | A stored past deadline looked current after a long absence | Add `none/upcoming/passed` and optional purpose review. Preserve wording, instant, zone and history; no forced test or inferred failure. |
| Reuse and repair existing backup/restore tooling | Restore could resurrect old extension tokens/reset codes; final files existed mid-write | Stage privately, validate, atomically publish without overwrite; revoke sessions/tokens/recovery codes/public links. Preserve account/password hashes and learner data. Later post-snapshot changes need reconciliation. |
| Reject live SQLite restore inputs with sidecar data | Copying only a live main file can omit committed WAL state | Create a consistent SQLite snapshot first. Optional SHA-256 checks copied bytes against a trusted record; a checksum is not authentication by itself. |
| Separate restore from a returning-learner clock test | Durability and current prediction answer different questions | Verify whole-table populated restore, supported v3→v4 migration and a separate two-calendar-year/731-day return. Historical observations stay unchanged; current predictions remain provisional and checks optional. |
| Turn council perspectives into reproducible failure conditions | The user requested aggressive testing with previously invoked characters; real people did not agree to participate | Ground 26 accessible lenses in provenance and 14 risk families. Test actual core/client behavior without invented quotes, endorsements or personal-biography reconstruction. |
| State language and proficiency coverage precisely | A selector/persona label does not establish linguistic quality or proficiency | Twelve registered languages × six distinct evidence profiles; unknown/beginner/developing/advanced/returning/heritage are synthetic histories, not CEFR certification or inferred demographic knowledge. |
| Separate scenario counts from human outcomes | Large totals can obscure what was actually tested | 11,232 matrix plus 4,032 daily continuity snapshots = 15,264 primary core snapshots. Twelve language-specific transport cases are separate; human participant/retention counts stay zero. |
| Separate future audits from immediate simulated dates | The request covers Days Five through Month Two | Enable daily real audits November 23–January 17, 56 occurrences, with no run yet at handoff. Report future run receipts/failures as they occur; simulated dates are not future execution. |
| Keep proposed human beta consent-based and bounded | Fixtures cannot establish uncoached usability, burden or lasting learning | Stage own-media use, voluntary return, separately consented later checks and bounded comparisons only when prerequisites exist. Do not contact, enroll or message people automatically. |
| Bind complete release gates to source bytes | Selective totals, empty logs or changing source can invalidate verification | One verifier records commands/log hashes/totals/source manifest and fails on errors, unverified cases, timeouts or source changes. Installed/native/mode/human gates remain independently open. |
| Prepare manual quality CI without deployment | Verification must not silently publish or purchase a service | Read-only permissions, manual trigger and no schedule/push/deployment job. The workflow remains prepared source until published and actually run on an authorized runner. |
| Preserve the fresh GitHub write denial | Completed Day Four publication again returned HTTP403, Resource not accessible by integration | Keep the reviewed local branch and verified full-history bundle/handoff. Restore exact integration contents-write scope before publishing; do not bypass the denial. |
| Leave promised external capabilities open | Mode contract, native/Chrome hosts, controlled HTTPS, chosen song, participants and independent offsite recovery remain missing | Complete independent preparation while withholding a whole-release-complete claim. A fallback does not turn an unverified required client into a pass. |

The implemented objective remains the provisional conditional challenge criterion
with bounded evidence-based support routing. Neither the 2026 theorem, compression
analogy, large beta matrix nor fictional review lenses establishes policy
optimality, human learning benefit or universal language quality. Negative and
null findings from the earlier research comparison remain retained.
