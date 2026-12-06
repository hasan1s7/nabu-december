# Remote identity and integration disposition

Observed on 2026-12-06. The GitHub repository reports private visibility, repository ID 1467874592, clone URL https://github.com/hasan1s7/nabu-december.git and push permission for the authenticated owner. The branch API listed 13 heads. GitHub lists one tagged release, dated November 22, and five open PRs. No listed release or PR designates a December backend integration maintained by Patrick.

The shell lacked a GitHub credential for a direct clone. Authenticated, read-only GitHub Git Data and Contents responses supplied refs, commit identities and recursive trees. Every blob at each of the eleven relevant branch tips matched its Git object ID, including blobs recovered from existing local snapshots. Commit and tree objects were independently hashed and checked. Main and the active review tips were reconstructed locally. The unrelated Marduk and Pages trees were inventoried only.

| Ref | Tip | Delta from main | Scope observed |
|---|---|---:|---|
| main | cbd427ed9f2655838d4f7c41f17d5208ba89ee05 | baseline | App and Lexama distribution, root tree a57263ad0d0cf14f2f09377c3f996c08661bf55e |
| sandbox/patrick-whiteboard | 07a4f7517654c418cff3c16ddf9cb62ee89e27e9 | +5 commits, 207 paths | Codespaces whiteboard and private founder planning. Descends from the persona review and PR 2. Root server, extension and locks match main. |
| feat/private-founder-planning | e1878695b6718685af7845b99c0c3b6e3fd18ae1 | +2, 190 | PR 2. The founder app includes backend and frontend patch artifacts targeting the connected ZIP. |
| review/persona-study-xvi | 00db78bf9a0e6b0e4881463b2f4574cac427f659 | +3, 194 | PR 4 targets feat/private-founder-planning. Session-budget and individual-evidence rules. |
| feat/sentence-bridge-language-packs | 38462ea2f355cb0d1c09263af3e7efb1f14795a7 | +3, 22 | PR 3. Authored local language packs, Patrick’s Sentences card and isolated replay. |
| qa/lens-lexa-installed | 31cad925b7a2d8dd24c36d5951869a030e0e6847 | +4, 29 | Descends from PR 3. Holds Lens patches, a prebuilt ZIP, an overlay and a QA workflow. The root shipping tree omits the installed runner. |
| feat/decision-desk | 77303a5fed13cac5b19a3f16a7574957fc8da231 | +1, 43 | PR 5. A complete standalone instructor demo under labs/decision-desk. Suitable independent demo base. |
| feature/contextual-grammar-2026-11-23 | f1f33b4c95789c11c8aa8a96b3c40eabf3bb3d0d | +17, 37 | PR 1 explicitly marks full verification blocked. Contains source adapters, tests and a UX handoff. |
| feature/contextual-grammar-occurrences | b2b33ced1905b8548bd2cadd7968ab47d1a4d748 | +1, 1 | Draft occurrence fixtures. |
| review/push-pull-upgrade-2026-11-28 | 18d1bf1556276bf490f8404246c32cd5e1a5c669 | +5, 35 | Published local push/pull review materials. |
| review/owner-roadmap-2026-12-03 | ae00e8e8019fc59323d88558170c54a9dd4a9c81 | +2, 1 | One owner planning HTML path. |

All listed branch tips identify Hasan as commit author. Patrick’s November 28 view handoff supplies independent Lexa, Chinese Pilot and Exercise Simulator exports with shared boundary code. The November 29 Nabu-Connected-Backend-Verification.json records a reconstructed source fingerprint, null branch, null commit and SQLite schema version 4. PR 2 backend and frontend PROVENANCE files identify that same 34caf68bd70c74ea8f45fe8711a4c13a3058c063a7f40e7eddad6d6ed27eaec6 ZIP and expressly disavow Git ancestry. These sources establish the provenance of those interfaces and patches. Patrick’s current canonical integration tip remains unverified.

## Reconciliation checks

The recovered dca98f40766b02bb4693c819cdb9f9f54e214b53 and main have independent Git roots. A path-by-path comparison with rename detection disabled counts 770 paths only in audit, 1,045 only in main, and 76 modified in both. Default Git rename detection reports 1,856 changed paths. Audit against whiteboard reports 2,059 changed paths with rename detection. The same package-lock.json, beta stress runner, extension manifest and extension build script appear in all three. The Python dependency lock, HTTP server, Circuit runtime, extension adapters, generated extension metadata and reader output differ between audit and main. The audited Postgres SQL and transfer tools are research candidates under docs. The audited deployment readiness report describes the shipping FastAPI SQLite adapter. No live migration or Postgres release identity follows from those files.

| Check | Observed | Disposition |
|---|---|---|
| Lens overlay inspection | SHA-256 f0d21d285e0262e1de8743362b996ba5e9834f37f49501cef7d907dda5d5fd17. Its 93 regular files would add 72 and overwrite 21 on main, whiteboard and QA. On audit they would add 80 and overwrite 13. It contains zero SQL files. | Rebuild from the corresponding source and generators. The overlay would replace both adapter and generated output without version resolution. |
| QA patch prerequisites | Applied the three documented patches in order to a disposable Git index of the connected ZIP’s local source baseline 134537331548029d0ad934251b0ae8aabe852d0f. All three exited 0. The resulting Git tree is fe8c66442f39845e5b8c2703439db601a7e852bf. Independently recomputed the ZIP SHA-256. | A separately reproducible review runtime. Its source differs from the committed root of the QA branch. |
| QA recipe on proposed roots | The first patch verified-base.patch failed its preimage check with exit 1 on exact main, whiteboard, QA and audit. All checks used disposable index files. | Keep QA’s historical package and audit provenance separate. |
| Local source of Patrick’s shipping integration | Branch description, PR bases, QA recipe and recovered reports support multiple review contexts. There is no explicit designation of one current shipping integration. | Hasan and Patrick must identify the integration tip or explicitly designate the host tree before treating reconciliation as complete. |
