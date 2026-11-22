# Day One source reconciliation

Inspected on 19 November 2026. This is a read-only reconciliation of recovered
sources against the preserved release baseline. No code from the recovered ZIP
was executed, installed, merged, or treated as a verified deployment.

## Decision

Continue the existing checkout and its shared Circuit implementation. The
recovered Circuit-95 archive is a **parallel reconstruction from an older ZIP**,
not a later superset of this checkout. It supplies useful acceptance cases and
design evidence, but replacing the current server, evidence model, extension or
reader with it would discard working integration and change data contracts.

The exact names and transitions of the requested **three product modes remain
unresolved**. Neither the recovered archive nor the original Language Graph
materials establishes that contract. Preserve actual labels and keep
`productMode` unset; do not relabel three navigation spaces, three graph layers,
three save states, or actor/destination combinations as those product modes.

## Source identity and access

| Source | Exact inspected material | Access and limits |
|---|---|---|
| Current baseline | Git `cc9aa47f8bbc5c8a6210f92d5a29abe4e0c5db76`, branch `release/2026-11-23-day-one` | Preserved local Circuit integration, based on remote main `db185981be5d0009be6c62afe12f814586975b45`. Archive comparison uses this immutable commit, not a concurrently changing working tree |
| Recovered source | `/workspace/scratch/137d47d70de8/day-one-sources/nabu/Circuit-95-Release/Nabu-Circuit-95-Full-Source.zip` | 38,873,930 bytes, 471 files, root `Nabu-Circuit-95/`. Read ZIP entries as data only |
| Original graph deck | `/workspace/scratch/137d47d70de8/day-one-sources/Nabu_Language_Graph_Workspace.txt` | Complete 34-page text extraction, 20,829 bytes, 3,583 whitespace-separated words. All pages read; draft 0.2, 13 November 2026 |
| Original graph workbook | `/workspace/scratch/137d47d70de8/day-one-sources/Nabu_Language_Graph_Workspace_(1).txt` | Complete 515-page text extraction, 330,026 bytes, 48,984 whitespace-separated words. Pages 1–37 closely read. All later pages loaded, searched and inventoried; representative table pages inspected. This is not a manual linguistic validation of every verb or inspection of original spreadsheet formulas |

SHA-256 fingerprints:

```text
Circuit-95 ZIP
e71732e55e630eabee2248091781465cceeacbe14a8e6d37be3c8c754d4bda50

34-page graph text
bc4cb66bb6182f4217593081fc695b205074beea2c7441e63b9005c272a241d3

515-page graph workbook text
228fc7f5f950e924a93036c4b389b8beed951eb0235f522d1b1dd204ee3938b9
```

The workbook's reported page count is its text extraction's `PAGE N` inventory.
Word counts are local `str.split()` counts and may differ from another extractor.
The text includes workbook tables and source notes; the original analysis script
and live spreadsheet formula evaluation were not recovered or rerun here.

Archive close reading covered `docs/CIRCUIT_95.md`,
`docs/CIRCUIT_95_RELEASE.md`, startup instructions, relevant README sections,
the complete `circuit_engine.py`, and relevant request validation, persistence,
task admission, assistance, response and deletion paths in `circuit_api.py`.
The selection/card/Keep/practice portions of `public/learn.js` and the API test
inventory were inspected. Other text files were searched for mode definitions.
The bundled Git bundle was inventoried but not fetched or executed.

Current source comparison covered the shared Circuit backend/client/UI,
support-cycle evidence admission, support model, relevant contract/tests and
platform files. Existing release reports were read as historical reports, not
substitutes for the final Day One test run.

This audit does not claim access to the complete UX Circuit draft 0.5 or its
unavailable slide 21. Language Graph pages 21–23 are a different document and
must not be presented as UX Circuit slides 21–23.

## Archive provenance and byte comparison

The archive's own `docs/CIRCUIT_95_RELEASE.md` states that the precise earlier
unpushed Circuit build was unavailable. It was reconstructed additively from
the supplied `Nabu-1.18.0.zip`, with a warning that its `server.py` could differ
from remote main. It reports failed GitHub blob/branch creation with HTTP 403
on 19 November and no resulting commit, branch, PR, merge or deployment.

The archive targets `feature/nabu-circuit-95` in `hasan1s7/NA`; this is recorded
intent, not proof that such a remote branch exists. Its “9.5” wording is a
product-quality target, not a measured release score.

For every non-directory ZIP entry, strip `Nabu-Circuit-95/`, hash its bytes as a
Git blob, and compare to `git ls-tree -rz --full-tree cc9aa47`. This avoids
executing archive code and avoids reading changing working-tree bytes.

| Comparison category | File count |
|---|---:|
| Byte-identical in archive and preserved baseline | 434 |
| Same path, different bytes | 26 |
| Archive only | 11 |
| Preserved baseline only | 500 |

The release note says “470 files”; the supplied ZIP actually contains 471.
That inventory discrepancy does not establish which code is newer or correct.

### Same-path differences

```text
Dockerfile
README.md
chrome-extension/README.md
chrome-extension/background.js
chrome-extension/common.js
chrome-extension/extension.css
chrome-extension/manifest.json
chrome-extension/sidepanel.html
chrome-extension/sidepanel.js
index.html
media_services.py
mobile/www/index.html
nabu-sw.js
package.json
public/index.html
public/nabu-app.js
public/nabu-links.js
public/nabu-moment-tasks.js
public/nabu-moments.js
public/nabu-support-ui.js
public/nabu-sw.js
server.py
tests/support-cycle-bundle.dom.mjs
tests/test_server.py
tools/build_standalone.py
tools/index.template.html
```

### Archive-only files

```text
Nabu-1.18.0-Pages.bundle
PUBLISH.txt
circuit_api.py
circuit_engine.py
docs/CIRCUIT_95.md
docs/CIRCUIT_95_RELEASE.md
public/learn.css
public/learn.html
public/learn.js
tests/test_circuit_api.py
tests/test_circuit_ui_contract.py
```

Important baseline-only components include `circuit_backend.py`,
`circuit_runtime.py`, `circuit_feedback.py`, the shared
`public/nabu-circuit-{client,core,ui,web}.js` modules, their styles and tests,
and `chrome-extension/circuit-panel.js`, `circuit-transport.js` and the
packaged shared Circuit modules. There are 113 archive test files versus 125
baseline test files; file counts are not test-pass counts or quality scores.

## Functional differences and port decisions

| Area | Recovered archive | Current implementation / decision |
|---|---|---|
| Reader and extension | Separate `learn.html/js/css`; extension captures context and opens `/learn?source=<UUID>` in a web tab | Shared Circuit UI/client inside both web app and side panel. Retain this integration |
| Saved material | New Circuit source/keep tables; archive explicitly says Classic and Circuit saved projections are not merged | Existing Moments ownership, keeping and scheduling remain the shared source of saved-item semantics. Do not introduce a second competing save store |
| Language coverage | All registry languages can enter text, but scored Circuit tasks are narrow authored Spanish, Arabic and French demos; English meanings are the explicit reveal | Existing shared catalogue/coverage checks cover all twelve registry languages. Day One adds an unscored self-practice route for arbitrary text. Neither a selector nor a demo proves arbitrary-media assessment |
| Task choice | `choose_next` is a deterministic first-eligible rule with reading-only/opt-in gates | Existing versioned candidate policy/evidence lifecycle retained. Day One model-assisted choice is new work in the current branch; it is not inherited from the ZIP |
| Beliefs and outcomes | Small recognition ladder over three authored tasks; other modalities remain untested | Current conditional model and separate reading/listening/writing/speaking evidence retained; causal learning gain remains unknown |
| Assistance timing | Server event-sequence cutoff disambiguates same-millisecond events; recent help within ten minutes is tagged separately | Current server writes a monotonic per-attempt event chain and frozen cue snapshot. Current projection also considers earlier overlapping responses/help with a provisional thirty-minute window. Preserve current contract; compare behavior rather than copying the ZIP's cutoff field |
| Selection coordinates | ZIP API uses Unicode code-point indices; JS explicitly converts with `Array.from` | Current intake uses UTF-16 units and rejects split surrogate pairs. These contracts are not interchangeable. Any future data importer needs explicit coordinate conversion and source-version validation |
| Due dates | An early repeat does not advance an already-future due date | Useful acceptance case to retain in scheduler review. Do not copy a separate scheduler over existing Moments. The ZIP's later-check convention based on keep age is not sufficient for the Day One requirement to consider more recent exposure/practice |
| Guest persistence | Circuit guest state is tab-local `sessionStorage` | Do not adopt this as durable cross-session/account save behavior. Existing guest and account persistence require their own verified migration paths |
| Native delivery | Bundled web assets, but standalone `learn.js` uses ordinary relative fetch; no native Android/iOS target in archive | Keep repaired native transport and generated official Android target. APK, iOS build and installed-client acceptance remain external-toolchain work |

No independently verified superior working component was found that warrants
wholesale porting. The archive contributes concrete regression cases: repeated
source/keep request IDs, same-millisecond help order, prior-help contamination,
Unicode selection ranges, explicit opt-out, cross-account source handoff and
early-practice scheduling. Several already have stronger shared equivalents.
Targeted tests and any remaining repairs should use the current contracts.

## What the sources actually call “modes”

| Source construct | Exact recovered names | Interpretation |
|---|---|---|
| Circuit spaces | Read / Saved / Practice | Navigation spaces, explicitly called spaces in archive and current docs |
| Explanation depth | At a glance / In depth | Two card presentation choices |
| Current goal choices | Understand this piece / Make room for practice / Just browse | Goal/context choices in current UI; not verified as the requested product modes |
| Current keeping choices | Keep for practice / Save as reference / Already familiar | Save intent/status; not product modes |
| Graph layers | Pattern / Meaning / Use | Language representation layers; not product modes |
| Graph blocks | Root or stem / Pattern / Form | Ontology node families; not product modes |
| Older task modes | recognition / recall / related-context in authoring notes; recognition / production / listening / cloze in other existing modules | Task taxonomies with differing purposes; not a single global product-mode contract |

The full workbook text has zero occurrences of `mode`, `modes`, `card` or
`ladder`. This does not prove that the missing modes never existed elsewhere;
it identifies that this recovered source cannot supply them. The latest Day One
prompt explicitly prohibits inventing the mapping. `CONTRACTS.md` and
`DAY_ONE_FRONTEND.md` record the resulting unresolved requirement.

## Original Language Graph requirements

The deck and workbook are design work with explicit open decisions. “Settled”,
“leaning”, “open”, and “parked” are meaningful statuses, not synonyms for shipped.

| Verified source content | Implementation responsibility and Day One consequence |
|---|---|
| One language graph, separate learner and target profiles on the same nodes (deck 13–14) | Keep language assertions, user evidence and declared goals distinct. The intent and evidence stores already serve different responsibilities; do not bake a learner's success into the shared graph |
| Root/stem, pattern and form; no separate lemma node in this draft; dictionary-headword flag retained | Preserve node identity and provenance when considering imports. Do not claim the full workbook ontology is already implemented by existing graph modules |
| Computable regular forms; stored exceptions or independently meaningful/evidenced forms | Generated strings need attestation and meaning checks. Arabic root/template similarity is not proof of a shared sense or of learner transfer |
| Three independent bases as a proposed hub threshold | Treat this as a representation heuristic. It is not a learning threshold, corpus frequency or proof of optimal compression |
| Named frequency, target relevance and learner uncertainty weights | Keep units/provenance separate. Current policy/model parameters cannot be relabeled as measured “difficulty” or causal learning benefit |
| Recognition, recall and production as target depth; plain-language goal first | Goal form should accept what the learner wants to do. A later graph projection must preserve depth and modality; one independent recognition answer cannot establish production |
| Append evidence with time/context, derive profile (deck 14, 28) | Preserve event identity/version, assistance conditions and replay inputs. Day One must not replace historic facts with only a compressed scalar |
| Diagnostic `runned` example (deck 15) | Consider competing explanations and discriminating observations. The percentages are hand-set illustrations, not fitted Bayesian posteriors or validated causal diagnosis |
| Seven competency questions before adding structure (deck 22) | Use the graph to answer concrete coverage, bottleneck, pattern and media-choice questions. Do not add decorative nodes. Standard-scale placement and “next best” choices remain validation problems |
| Senses/phrases as nodes parked in first build (deck 23) | Preserve existing sense/context metadata where present; do not retroactively claim the draft specified a completed sense ontology |
| Impact formula explicitly “to argue with, not to implement” (deck 27) | Do not present coverage × unlock × uncertainty / effort as a validated utility or ship it as an unexplained truth |
| Steiner route proposed; pictured examples are unions of shortest paths | No theorem of optimal curriculum or confirmed learning transfer follows. Route objectives, edge costs and empirical comparison remain required |
| Learner-facing graph view parked | Keep card/ladder language understandable. A raw graph/debugging screen is not required to complete the learner journey |

Two old proposals require explicit correction under the latest requirements:

1. Deck 14 says that a node's pattern and neighbours “move a little”. A relation
   may propose an inference, but direct evidence must not be copied into related
   concepts as if they were independently tested. Any transfer model needs a
   version, assumptions and uncertainty.
2. Deck 29 proposes weak positive evidence for an unflagged word. Non-clicks
   may be logged as interaction context; the current release must not promote
   them to demonstrated comprehension, recognition or mastery. Attention and
   understanding are unobserved without additional evidence.

These corrections are consistent with the latest Day One prompt and existing
support-cycle admission rules. They do not require deleting the original design
notes or rewriting old observations.

### Source-to-code and regression map

These are integration responsibilities and regression locations, not an extra
test-pass claim. Final execution belongs in the release evidence record.

| Source requirement | Current owner / integration | Regression location or unresolved gap |
|---|---|---|
| Graph 14/28: event history distinct from inferred profile | `public/nabu-support-cycle.js`, `public/nabu-support-model.js`, `support_cycles.py`; retain immutable evidence and versioned projections | `tests/support-cycle.test.mjs`, `tests/test_support_cycles.py`, Circuit replay/API cases |
| Graph 14/29: learner goal includes desired depth and context | Existing intent model plus Day One goal/workspace adapter in `circuit_backend.py` | `tests/test_circuit_day_one.py`, `tests/circuit-client.test.mjs`, shared goal-form DOM cases; automatic graph-depth extraction remains unvalidated |
| Graph 15: observations can distinguish competing causes | Existing conditional model and Day One candidate choice in `public/nabu-circuit-core.js` | `tests/circuit-model-choice.test.mjs`, `tests/circuit-day-one-model.dom.mjs`; not proof that the illustrative `runned` causal diagnosis is implemented |
| Archive: card/help/Keep/return continuity | Current shared `public/nabu-circuit-ui.js`, client and backend; no parallel `learn.js` port | `tests/circuit-experience.dom.mjs`, `tests/circuit-product.dom.mjs`, `tests/test_circuit_frontend_api.py` |
| Archive: Unicode selection and idempotent persistence | Current UTF-16 intake and existing event/command transactions | `tests/test_circuit_backend.py`, `tests/circuit-client.test.mjs`; any future archive import needs explicit code-point conversion |
| Archive: recent help and answer ordering | Existing frozen cue snapshot and earlier-exposure admission | `tests/support-cycle.test.mjs`, `tests/test_circuit_frontend_api.py`; the archive's event-row cutoff is not copied into a conflicting schema |
| Graph/workbook: source assertions differ from invented learner rows | Existing graph interfaces are an integration point, not an automatic importer | No workbook import is shipped; malformed patterns, source conflicts and invented learner rows must fail a future review/import gate |
| Day One: native capture into the same card journey | Android local plugin → native review controller → shared intake draft | `tests/native-capture.test.mjs`, shared stage-capture DOM cases; Java compilation and device acceptance remain blocked as recorded in `PLATFORMS.md` |

## Workbook structure, data quality and limits

Pages 1–21 provide schema, examples, source caveats, the verb-test summary and
decision log. Pages 22–37 define the 91 pattern IDs, expected-to-actual changes,
base examples and spelling rules. Pages 38–276 contain the verb/class/status/
pattern table. Pages 277–515 contain its continuation columns for spelling,
strong preterite stem, shared full paradigm and source. All 91 defined pattern
IDs occur in the verb table; no undefined `Pnnn` reference was found in the text.
Continuation-column source labels count 6,676 UniMorph and five Wiktionary rows.
This is an extraction-level check, not a revalidation of each linguistic form.

The workbook reports 6,681 analysed verbs, 19 incomplete entries excluded,
4,431 fully regular, 1,382 regular with spelling rules and 868 irregular. It
reports 57 hubs/835 irregular verbs covered when counting three verbs, versus
34 hubs/729 covered when requiring three independent bases. Those percentages
describe this workbook's inventory and heuristic classification. They are not
token frequency, learner retention, transfer success or production coverage.
The original script output and underlying source versions were not rerun.

The workbook itself says the learner log is empty except for an invented
example, morphology operations/stems include author modelling, some Spanish
forms are archaic, and an independent base is inferred partly by spelling
suffix. Its five Wiktionary additions and the English `run`/dialect `rin`
source discrepancy require provenance, not silent normalization.

Concrete issues to quarantine before importing product data:

- The Arabic `ḥabb` grains/seeds example is annotated as unrelated meaning,
  with no root link in the extracted source, yet a membership row connects it
  to `AR-R-hbb` through `AR-P-FAL`. Resolve the conflicting assertion and root/
  sense identities before treating it as a semantic family or learner transfer.
- Page 30 contains `marciendo>attestation criteria [1 cells]` as a stored
  irregular-pattern change. This is an apparent non-form contamination that
  needs source inspection. It must not become an accepted conjugation rule.
- The invented lookup example describes “strong: did not know”. That is
  illustrative schema data, not a real learner event or a justified universal
  interpretation of lookup. Never migrate it into an account's evidence.
- Text extraction joins at least one verb/class cell and loses spreadsheet
  layout/formulas. An importer should consume validated structured source,
  with explicit versions and review status, rather than reconstruct IDs and
  morphology from this PDF-style text dump.

## Test and claim reconciliation

| Report/source | What it actually reports | How to use it |
|---|---|---|
| Recovered Circuit-95 release note | 894 Node tests; 56 focused Python tests included in 573 full Python passes; DOM blocked by missing jsdom | Historical claims for the separate reconstruction. Not rerun here and not added to current totals |
| Recovered screenshots | Static Chromium rendering of actual UI source with authored demo state; HTTP navigation blocked | Not installed-extension screenshots or evidence of an authenticated backend journey |
| Current `docs/CIRCUIT_BACKEND.md` | Earlier stage: 932 Node and 592 Python passes, plus overlapping focused checks | Historical backend milestone, superseded in scope by later integration |
| Current `docs/CIRCUIT_FRONTEND_VERIFICATION.md` | 961 JS, 161 DOM; 630 Python passes plus one outdated-label failure, then that targeted assertion rerun passed | Historical current-branch integration evidence. It explicitly does not claim a fresh all-green 631-case full run or installed Chromium acceptance |
| Day One | Current source, platform/model/UI changes and fresh commands in release handoff | Use the final `EVIDENCE.md` and acceptance results. Do not sum focused/full runs or reuse older counts as fresh results |

The archive's weaker integration and narrower authored catalogue are concrete
reasons to retain the current branch. More tests alone would not establish that
decision. No recovered test proves human learning, causal intervention value,
optimal control, production deployment, cross-browser support or native install.

## Follow-through

1. Complete the current shared release build and its account-isolated acceptance
   scenarios. Preserve original language registry, source versions and saved
   evidence rather than replacing modules with the parallel reconstruction.
2. Keep the three-mode mapping explicitly unresolved until an authoritative
   source gives names, meaning and transitions. Existing navigation remains.
3. Add graph workbook provenance/review gates before any bulk data import;
   quarantine the two concrete conflicting/contaminated examples above.
4. Use archive edge cases to inspect existing tests; add a test only for a
   concrete missing invariant. Its second server/store is not required.
5. Carry actual platform blockers and final build verification forward in
   `PLATFORMS.md` and the parent release records. A recovered ZIP is not an
   installed product or a substitute for the remaining external device checks.
