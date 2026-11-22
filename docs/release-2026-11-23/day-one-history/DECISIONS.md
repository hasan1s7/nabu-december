# Day One decisions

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
