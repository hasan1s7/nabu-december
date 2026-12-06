# Hasan's release verdict · December 6, 2026

**NOT RELEASE-READY. Patrick can run the authored founder rehearsal independently.** The largest blocker is the identity of Patrick’s active editable integration. The captured GitHub branch, the source bundle used for the Dec 4 results and the reconstructed Lens runtime have different identities. The branch called release/nabu-audit-candidate currently carries the reconciliation checkpoint. No candidate SHA or release-qualified ZIP exists.

The single gate ledger is [ledger.json](ledger.json). Each entry identifies its scope, environment, asserted behavior, observation, exact source/package when available and receipt. From this directory, run `python3 recover.py` to check its integrity and print the verdict. The private refs carrying each receipt are pinned there. The review tree incorporates compatible verification tools, authored fixtures and sanitized receipts from the three verification branches. The source patch remains a review artifact. Software changes, including fixes made after this review, require a new candidate and fresh gates.

| Release gate | Disposition | Cause |
|---|---|---|
| Reconciled source | BLOCKED | Patrick’s active backend branch and editable runtime remain unidentified. The QA overlay would overwrite 21 existing root files. |
| Clean software and package | BLOCKED | The historical replay reproduced 30,528 snapshots and 122 focused passes. Its ZIP is a diagnostic artifact. |
| Executed candidate CI | BLOCKED | The historical audited SHA has zero runs here. Reconciliation checkpoint run 47656054186 ended before any job executed. |
| Installed Chrome | BLOCKED | Chrome for Testing 158.0.8127.107 reported its version and aborted on clean-profile startup because the host denied a Unix socket. No extension or candidate package was installed. |
| Live Supabase | BLOCKED | No matching deployed SHA, migration ledger, authorized staging identity or disposable session pair. The historical SQLite comparison passed 20/20. |
| Exact combined product | BLOCKED | No product candidate or release package to combine or sign off. All successes in the ledger name their actual source. |

## Rebuilt editable Lens source

The verified QA source recipe produces tree `fe8c66442f39845e5b8c2703439db601a7e852bf`. The generic source port initially failed one Dockerfile hunk because the editable runtime includes two additional Circuit modules. The [QA packaging adjustment](qa-editable-Dockerfile.patch) preserves both. For that exact reconstructed tree, apply the portable patch excluding Dockerfile, followed by this adjustment. Rebuilding the unsigned identity covered 798 source files. The adapted application returned HTTP 200 and matched its new full-tree fingerprint on temporary SQLite. Container staging omitted the same 24 files before and after the port, including occurrence_library.py and the occurrence model. The staged identity check failed. The reconstructed build carries no Git commit attestation. [Actual QA source, staged-input and health results](qa-editable-variant.json)

## Recover without changing a deployment

1. **Hasan obtains Patrick’s active integration branch and full SHA.** Identify its editable backend and extension sources and any required external archive plus ordered patches. Review [the provenances and file dispositions](../reconciliation/README.md) on a fresh target worktree. Bring in the accepted source edits, preserve newer UI and adapters, regenerate artifacts using the target’s builders and compare outputs. Record source, lockfiles, generated extension, migration state and the local/remote candidate ref. Advance only the named private candidate branch by fast-forward. Use a review commit with the existing checkpoint and selected integration in its history if their graphs diverge.
2. **Check the nominated SHA before qualifying.** Use the commands below in a private Git checkout. The preflight compares the authenticated remote, branch ref and clean detached worktree to the supplied SHA. It rejects the historical and evidence-only SHAs in this ledger. The `verify` path must point to the verdict checkout even while the product checkout is the working directory.
3. **Run the actual software suite.** Use [the stress runner and locked environment](../stress/README.md). Keep the new digest emitted in `localSoftwareQualifiedPackageSHA256` with its full candidate SHA. Preserve the two seed denominators, command exit codes, skips, controls and generated-file comparisons. If the new source defines another packaging command or includes untracked generator outputs, use its actual distribution path, compare the installed file list against what the manifest and generator require, and record any changed denominator before qualifying the package.
4. **Require real CI jobs on that exact SHA.** After the candidate is available, use the repository’s software-only **Nabu release quality** workflow on the candidate ref. Run the CI command below, inspect its checkout step and test-artifact contents, and record the successful executed job IDs. The Pages workflow deploys and is outside this qualification.
5. **Give the same package to the browser tester.** Follow [the installed-Chrome procedure](../extension/README.md) on a host that can start Google Chrome in a clean profile. Record package hash, browser version, installed ID, enablement, exact source return, both language cases and actual event histories. Keep a missing capability open.
6. **Check staging identity before testing accounts.** Follow [the two-account matrix](../supabase/README.md). Read deployed commit and migration IDs from the existing private environment, then exercise its actual adapter and ordinary database roles with two authorized disposable accounts. If the deployed SHA differs, stop. Hasan must separately authorize a staging-only deployment by its owner and arrange disposable accounts, scoped readback, applied migration IDs and the build attestation. No production deployment is needed.
7. **Hasan reviews the combined build.** If any accepted product change creates another commit, pin that commit and its new package, rerun CI, software and installed acceptance, and require matching staging. The gate becomes RELEASE-READY FOR REVIEW only after every release assertion has a matching receipt.

```sh
# From the verdict checkout. Supply CANDIDATE_SHA only after source reconciliation.
set -eu
: "${CANDIDATE_SHA:?full reconciled SHA required}"
verify="$(pwd)/qualification/verdict"
test -f "$verify/ledger.json"
git fetch origin refs/heads/release/nabu-audit-candidate
test "$(git rev-parse FETCH_HEAD)" = "$CANDIDATE_SHA"
work="$(mktemp -d)"
git worktree add --detach "$work/product" "$CANDIDATE_SHA"
(cd "$work/product" && python3 "$verify/recover.py" --candidate "$CANDIDATE_SHA")
# Run the locked local suite in ../stress/README.md and the candidate CI workflow.
python3 "$verify/recover.py" --ci "$CANDIDATE_SHA"
```

## Instructor rehearsal

Use the private pilot branch and its existing Decision Desk. In a clean checkout run the commands below. Patrick records the ordinary-materials decision before viewing the trace. Keep the local output outside Git. Use another filename to repeat the rehearsal.

```sh
cd labs/decision-desk/instructor-rehearsal
python3 rehearse.py --check
python3 rehearse.py --out "$HOME/nabu-founder-decision-01.jsonl"
```

For Hasan’s review, the authored evidence favors **review who did what**. The fictional learner recognizes Nora in a rephrased handoff and then selects Nora again when Maya receives the key. Patrick’s own choice, change of mind and timing remain unobserved. An independent instructor should review the Lebanese wording and answer keys before learners see the assignment. Any learning result requires a prospective fresh, unaided check with an actual recorded delay.
