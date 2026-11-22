# Nabu release decisions

19 November 2026 · One continuous release through 23 November 2026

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
