# Reconciliation checkpoint · December 6, 2026

**Candidate nomination is blocked.** This branch carries a source comparison, a portable proposed patch and two independent build histories. It is based on the existing Lens QA ref so reviewers can inspect its source recipe alongside the evidence. Its tip is an evidence checkpoint. The release candidate SHA and installable release package hash are both unset. Use it as an input to reconciliation only.

| Source | Identity | What was verified |
|---|---|---|
| Private GitHub target | Repository ID 1467874592, hasan1s7/nabu-december | Canonical clone URL, private visibility, unarchived, owner login and write permission. The initial list contained 13 refs. |
| Current main | cbd427ed9f2655838d4f7c41f17d5208ba89ee05 | Independently reconstructed tree a57263ad0d0cf14f2f09377c3f996c08661bf55e. The distribution was imported with separate Git ancestry. |
| Dec 4 audit source | dca98f40766b02bb4693c819cdb9f9f54e214b53 | Present in the complete Nov 30 Git bundle. GitHub commit lookup failed against this remote. Both bundle verification and full Git fsck passed locally. |
| Connected Lens QA | 31cad925b7a2d8dd24c36d5951869a030e0e6847 | Its documented external source plus three ordered patches produced tree fe8c66442f39845e5b8c2703439db601a7e852bf. Generators reproduced 37/37 installed-directory files in the historical ZIP. |
| Active Patrick integration | Unidentified | The whiteboard, packaged Lens runtime, contextual backend PR and Decision Desk have distinct provenance and purposes. See disposition.md for the comparisons. |

The Dec 4 audit report is Library file libfile_47c49481db9881918ead0c866e24dadd and its execution receipt is libfile_48779c76e2408191b42c325d95418e30. The report points back to Nabu-Progress-Truth-Review-2026-11-30.bundle (libfile_a4538c3c887c8191ae80a01cd91e0cf6), SHA-256 2986c2fd8a7a07bf4e21bafe09e23d0adec193e7c9d5c18630b1b2d6fb5656be. The companion AUDIT-AND-HANDOFF-2026-11-30.md (libfile_f942c3f468b48191bdd06269ed12f105) has SHA-256 90c178d6ff1bf4371d930346e76caea14678c126169f755acd7726fbae197488. No separate Dec 4 source bundle was recorded.

## File decisions

| Surface | Reconciliation disposition |
|---|---|
| Runtime source | The dated Day Four manifest is identical across the 12 server-bearing tips and the audit. Eight review patch paths port the later fail-closed runtime validator and held-out-scoring verifier. Small changes preserve the current server factory, container copy list and ignore rules. Source-slice tests passed 10/10 and 18/18. All 12 sets of touched preimages accepted the patch. |
| Extension and frontend | Preserve the newer source-intake generation, permission revocation handling and draft preservation. The archive-only runtime in the QA overlay would overwrite 21 root paths on the QA checkout. Its first prerequisite patch fails there. Regeneration on its own documented source verified 20 shared modules plus the Lexa HTML, CSS and JS. Its historical ZIP hash is 2ce112ab21bec486a3e867a6ec59f91f49dc624554bd326732cd88a711cdde56. |
| Dependency locks | The JavaScript lock and beta runner match the audit. Keep the target Python lock including its NumPy pin. Each product checkout must install from its own locks. |
| Adapters and migrations | The recovered server uses SQLite. The frozen PostgreSQL review was keyed to 46 tables. Static inspection counts 59 on main, with more schema left unresolved by the scanner. Its readiness command returned 2. Keep the research SQL and historical migration assumptions out of an application migration. |
| Historical evidence | Leave prior logs, SQLite snapshots, the external archive, release binaries and learner data out of these changes. Evidence counts are tied to specific source identities in the release ledger. |

Uncompress paths.csv.gz for the 3,085-path decision inventory and branch-deltas.json.gz for the tip map and per-ref object deltas. Numeric indices in the CSV refer to entries in that JSON. The inventory includes paths that are unchanged. See source-port.json, persistence-source-review.json and qa-rebuild-receipt.json for the actual executions. The archive's readiness scanner and frozen table-count test are held for re-authoring against the selected target inventory.

## Resume on the intended source

Hasan and Patrick identify the private integration branch, full commit and the editable runtime the build actually consumes. If it depends on a patch stack, identify the immutable base and ordered patches. Compare its root to the tested preimages. With the confirmed private target checked out cleanly and the relevant artifacts in QUAL, these commands check the proposed patch without modifying source.

```sh
git status --porcelain
git rev-parse HEAD
python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$QUAL/portable-main.patch"
git apply --check "$QUAL/portable-main.patch"
```

Expected patch SHA-256 is d99340b3e8d07250a227d5830f925563d95a3e4857aa726ae94cd4e745880344. Resolve the Lens and server source differences on a fresh local integration worktree, then apply only accepted source changes and regenerate with that target's builders. Compare adapter, schema, dependency and installed-directory bytes with this inventory. Record the new full SHA on the release branch through a normal forward update, with the confirmed integration commit included in its history. Then start the clean qualification from that SHA. Keep the branch's earlier checkpoint reachable.
