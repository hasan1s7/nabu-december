# Nabu — release repair decisions

20 November 2026. Verified candidate `2b200623b56aa829ba853fad9fe9fc82cc257c1b`.
Prior decisions remain in `day-four-history/DECISIONS.md`; the current decisions
below supersede publication timing and the old dependency/scorer assumptions.

| Decision | Concrete reason | Resulting behavior and limit |
| --- | --- | --- |
| Defer GitHub completely | Owner explicitly requested it | No calls/push; omitted from current gates and daily audit work |
| Continue the existing source branch | Preserve Day One through Day Four working product and history | Additive fixes, full-history bundle, no unrelated rebuild |
| Reproduce critical failures before repairing | Earlier aggregate passes missed adverse races and malformed legacy events | Regression cases demonstrate failure then pass; full suites rerun on final source |
| Separate password verification cost from transactional credential freshness | Recovery can commit after slow derivation | Recheck the same hash under the write lock before session/deletion mutation |
| End scored practice when leaving | Seeing the source changes the meaning of a later answer | Retire exact attempt, reconcile uncertain receipts; do not force practice to continue reading |
| Bind asynchronous work to full connection/source/action identity | Generation alone after dispatch does not prevent sending old payloads elsewhere | Worker rechecks expected origin/account/token before request; UI rejects stale continuations |
| Refuse guessed ownership of legacy drafts | No account identity exists on old unbound draft | Preserve raw local data and disclose unavailable ownership; do not silently import into connected account |
| Version scoring corrections | Old impossible responses were accepted as wrong evidence | Scorer v2 abstains; raw history preserved and projected rule/analysis changes explicit |
| Lock dependency environments and repair reported advisories | Clean installs exposed missing lock plus known native/server vulnerabilities | Matched framework upgrades, exact constraints and before/after audit records; no blanket security claim |
| Validate declared packaging inputs independently | Missing module broke isolated startup; ignoring context rules could falsely pass | Fail-closed supported staging and actual API/SQLite smoke; OCI runtime remains separate |
| Permit independent recovery reference | Lost original host cannot supply status.json | Explicit trusted remote key+digest, existing encryption key; no invented reconciliation record |
| Preserve existing safety of prompts and learning evidence | No causal gain or missing product definition is newly identified | Requested help stays separate from opt-in interruptions; no invented three modes, song or human outcome |

Policy remains `ux-circuit-decision-v4`; bounded support remains
`bounded-support-decision-v3`; authored scoring becomes `support-authored-score-v2`.
No theorem, fictional council or aggregate test count proves Nabu optimal or
establishes learning efficacy. The previous negative/null research findings are
preserved with their own source and assumptions.
