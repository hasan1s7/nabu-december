# Baseline architecture and claim provenance

**Milestone A — truth and baselines.** Prepared 20 November 2026 (America/New_York).
This record separates the recovered Day Four product, unchanged baseline
reruns, recovered original research, new implementation, and external
acceptance. Final verification of the modified integration belongs to its own
source manifest and receipt; the baseline counts below do not certify the
modified working tree.

## 1. Authoritative source and recovery

| Identifier | Verified value |
|---|---|
| Delivered Day Four head | `2ccbe5a5725c580bff71ba577a6fc6e9a0c48870` |
| Checked-out branch | `release/2026-11-23-day-one` |
| Recovered archive | `Nabu-Day-Four-Full-History.bundle` |
| Bundle SHA-256, recomputed locally | `ea88de2e58cec91d8b3429e73fa85da82f1c307509852d47b84b3ee580681acd` |
| Actual configured origin | Local recovered full-history bundle; no configured GitHub remote |
| Intended upstream from the handoff | `hasan1s7/NA`; this is provenance, not evidence of a push |
| Baseline runtime/source manifest | `dffa189ed7e9b74c189568671620b425123239b112778aabbc90cc4c07f4b988` |
| Baseline receipt | [baseline-verification/results.json](baseline-verification/results.json), generated `2026-11-21T02:26:18.653637+00:00` |

The baseline receipt names this exact head, enumerates 984 source-manifest
files and records `sourceUnchangedDuringRun: true`. Its environment is Python
3.12.14, Node v24.22.3 and Linux. Later uncommitted changes can share the same
Git HEAD while having a different source fingerprint; do not use HEAD alone
as proof that those changes passed.

The older candidate identifiers inside the release records describe earlier
steps in the recovered history. The delivered head above is the recovery
anchor. Read the canonical
[release state](../release-2026-11-23/RELEASE_STATE.md),
[decisions](../release-2026-11-23/DECISIONS.md),
[capabilities](../release-2026-11-23/CAPABILITIES.md),
[evidence](../release-2026-11-23/EVIDENCE.md) and
[acceptance](../release-2026-11-23/ACCEPTANCE.md) together.
No GitHub push, merge, deployment or store submission is represented by this
continuation.

## 2. Architecture map

The preserved journey is source intake → contextual understanding → optional
save/practice → return to the original source and position. Patrick owns UX;
the continuation adds backend and research contracts to the existing product.

| Layer | Recovered implementation | New integration and boundary |
|---|---|---|
| Application/authentication | `server.py`, FastAPI, existing account/session/extension authority and SQLite | Installs `research_backend.py` under the existing authenticated service; full backend required for account/evidence operations |
| Product orchestration | `circuit_backend.py`: sources, workspace/resume, preferences, goals, support, saves, practice and intervention lifecycle | Existing Circuit remains authoritative for product context; research records do not replace its event history |
| Model execution | `circuit_runtime.py`, bounded Node worker, maintained JavaScript models | Research operation dispatch uses the same runtime boundary; `public/nabu-research-core.js` composes graph, inference, scoring and planning |
| Graph and source semantics | `public/nabu-graph-kernel.js`, existing source/content records | `public/nabu-research-graph.js`: versioned typed entities, conjunctive/alternative requirements, uncertain analyses, exact occurrence/revision references |
| Learner inference | Existing `nabu-learner-model.js`, `nabu-support-model.js`, `nabu-decision-analysis.js` and evidence services | `public/nabu-joint-model.js`: bounded finite joint/hierarchical reference, modality-specific uncertainty, declared observation assumptions |
| Exercise and action choice | Existing source-authored tasks and support routing | `public/nabu-research-ladder.js` plus `nabu-research-planner.js`: multi-node bundles, V1/V2/fallback, constrained preparation/delivery/cancellation; priorities are authored |
| Durable evidence | `content_progress.py`, `support_cycles.py`, Circuit attempts/exposures | Additive research analyses, attempts, observations, plans, command identities and receipts; explicit legacy task bindings prevent invented constituent credit |
| Media and feedback | `circuit_media.py`, `media_services.py`, `circuit_feedback.py` | Immutable source identity, UTF-16 selection and supplied timing/locators remain the reference; no missing audio or reviewed rubric is inferred |
| Clients | Existing JavaScript Read/Saved/Practice app; `chrome-extension/`; Android and iOS native/share foundations | Common registry contract preserved; API/controlled transport checks are distinct from installed-client acceptance |
| Recovery and research | Existing backup/restore/revocation tools; original simulations | New inference/planning/Arabic experiments live outside learner evidence; software recovery checks do not establish independent offsite recovery |

Detailed contracts: [GRAPH_LADDER.md](GRAPH_LADDER.md),
[INFERENCE.md](INFERENCE.md), [API_SCHEMAS.json](API_SCHEMAS.json),
[ARABIC_STUDY.md](ARABIC_STUDY.md), and
[RESEARCH_AGENDA.md](RESEARCH_AGENDA.md).

## 3. Unchanged baseline verification

All eight gates in [the baseline receipt](baseline-verification/results.json)
exited zero and were recorded as passed. The receipt contains exact commands,
durations, log filenames and log hashes.

| Gate | Executed entry point | Baseline result |
|---|---|---|
| JavaScript | `npm test` | 1,069 passed; zero failed/skipped/unverified |
| DOM/interface | `npm run test:dom` | 211 passed; zero failed/skipped/unverified |
| Python/API/database | Python environment's `-m pytest -q` | 715 passed; zero failed/skipped/unverified |
| Extension assets | `tools/build_circuit_extension.py --check` | Passed |
| Packaged runtime | `tools/check_packaged_runtime.py` | Passed isolated packaged-input execution |
| Baseline HTTP | `tools/day_one_acceptance.py` | Passed local authenticated acceptance |
| Recovery | `tools/day_four_recovery.py` | Passed controlled recovery scenarios |
| Synthetic beta matrix | `node tools/beta_stress.mjs --mode full` | Passed; seed `20261123` |

The [beta record](baseline-verification/beta/RESULTS.json) contains 15,264
primary snapshots: 11,232 matrix snapshots and 4,032 continuity snapshots,
covering the 12 registered languages. Its 26 council perspectives are authored
review lenses. The record explicitly has zero real participants, no installed
client verification and no human retention verification. Repeated focused
tests overlap full suites and must not be added to these totals.

The baseline receipt also explicitly leaves `humanEvidence`,
`installedClientEvidence` and `externalReleaseGatesClosed` false.

## 4. Baseline research reproduction and immutable provenance

### Days Two–Three evaluation

[baseline-days23/results.json](baseline-days23/results.json), its
[README](baseline-days23/README.md),
[summary CSV](baseline-days23/summary.csv) and compressed case file preserve
the unchanged `days23-matched-time-v2` experiment. Seed `20261120`, 192
fictional learners, 15 scenarios and five policies yield **14,400
policy/learner cases**. Every policy receives 600 available training seconds;
practice consumes time otherwise available for media. The common follow-up
measurement is outside that training budget and its 48-hour delay is simulated.

| Reproducibility object | SHA-256 |
|---|---|
| `tools/evaluate_days23.mjs` | `4b2853fbc6b1affb5ed0d0ec3b6e9234d4fe023cb5e207008641211cfed418a2` |
| `public/nabu-decision-analysis.js` | `7d6e8fc3217ba7cf6555453aa5b18a5ea38071ce5c9bb2cf3e6a20e3ceac0982` |
| `baseline-days23/cases.jsonl.gz` | `f9f53de3a077e3339b0c2edf07f867702aaef3ef7d205f53674f573afd57ac6e` |

The two code hashes match the Day Four baseline manifest. The run's ten
explicit checks are true, including finite-oracle agreement, time accounting,
case completeness, evidence admission and goal/capability constraints. The
reference utility remains **`.3795887062` for uncertainty-aware versus
`.3790375923` for stopping**. This unfavorable stopping comparison is retained.
Utility is an authored combination of mean latent retention and interruption
cost; it is neither an observed educational effect nor the complete live
product policy.

Reproduce into a fresh directory without replacing the archived evidence:

```sh
node tools/evaluate_days23.mjs --seed 20261120 --learners 192 --budget 600 --output /tmp/nabu-days23-new-run
```

### November 19 working paper and READS

The recovered paper, *When Prediction Is Not Enough: Linguistic Structure,
Learner Identifiability, and the Timing of Help*, v0.1, is AI-assisted research
synthesis prepared for Hasan and Patrick Pieper, not a peer-reviewed
publication. The [original provenance manifest](arabic/original-reproduction/PROVENANCE.json)
records its source snapshot and code hashes. Three archived result objects
match the reruns as parsed JSON: root decisions, exact delayed choice and the
original media simulation. Its timing experiment uses seed `20261119`, 192
fictional learners, 17 scenarios and five policies. It is a **different
experiment** from the Days Two–Three matched-time evaluation.

The [READS reproduction receipt](inference/original-reproduction.json) records
seed `20261119`, 800 fictional learners × 24 binary items and a byte-identical
rerun CSV. The code hash is
`02c6b25b8059f249081a3cd09b132cf628bd61cc567aa495889cfc96ba29e1ba`.
It also preserves corrections to the prose description: the estimator uses an
unsmoothed observed mean; assistance is present in the baseline; undefined
all-missing estimates are excluded by the original metric. These are recorded
limitations, not reasons to redefine the old experiment. Full commands and
interpretation are in [INFERENCE.md](INFERENCE.md) and
[ARABIC_STUDY.md](ARABIC_STUDY.md).

## 5. Itemized claim, provenance and evidence boundary

| Claim or object | Provenance / evidence | Supported interpretation and boundary |
|---|---|---|
| Exact Day Four source recovered | Bundle checksum, branch/head and baseline source manifest above | Recoverable source and history; subsequent code requires its own verification |
| Existing product still runs under baseline checks | Eight-gate receipt and hashed logs | Executed software/fixture checks on the baseline; no hosted or installed-client inference |
| Registry-wide common flow | `public/nabu-core.js`, baseline beta coverage, new registry contract tests | English, Arabic, Simplified Chinese, French, Russian, Spanish, German, Italian, Japanese, Korean, Portuguese and Turkish; no equal linguistic or speech/scoring quality claim |
| Three global product modes | Release decisions and blocked acceptance gate | Authoritative definitions unavailable; `productMode` remains null; Read/Saved/Practice are navigation, and older individual/organization combinations are not substitutes |
| Patrick's Lexa schema | No authoritative table/schema supplied | Adapter and examples are explicitly provisional; no compatibility claim with an unseen real table |
| Original root–pattern counterexample | [Original exact results](arabic/original-reproduction/root/root_decision_results.json) and source hashes | Equal ordinary response prediction can conceal different best actions under supplied assumptions; not an empirical Arabic learner result |
| Original timing and compression examples | [Original reproduction provenance](arabic/original-reproduction/PROVENANCE.json) | Exact/synthetic results reproduced without merging definitions; original stopping loss remains visible |
| Days Two–Three comparison | [Baseline results](baseline-days23/results.json), cases, seed and code hashes | Same available simulated training time; uncertainty-aware wins the reference utility comparison; no human follow-up |
| Original READS stress case | [READS receipt](inference/original-reproduction.json) | Baseline RMSE `.1114741063`; stated MNAR/dependence stress RMSE `.3540137064`, bias `+.2639313283`; outcomes depend on the specified simulation |
| New typed graph and multi-node ladder | [Graph/ladder contracts](GRAPH_LADDER.md), dedicated tests and source files | Implemented versioned contracts and operational routing; rich French/Arabic/Chinese analyses are authored fixtures; general sources preserve unresolved analyses |
| New joint/hierarchical posterior | [Inference specification](INFERENCE.md), analytical checks and comparison artifacts | Implemented finite statistical inference with explicit assumptions; shared posterior movement is not independent constituent certification |
| New durable backend and extension routes | `research_backend.py`, `nabu-research-core.js`, API schemas and integration/authority tests | Implemented persistence and authority contracts; final full-suite status must come from the changed-tree verification receipt |
| New action planner | Maintained planner source and [planning results](planning/results.json) | Bounded authored priorities and synthetic comparisons; a fitted response model is not a validated causal action-value model |
| New Arabic codec/model study | [Study report](ARABIC_STUDY.md) and [frozen results](arabic/final-study/results.json) | Exact synthetic coding and controlled predictor evidence; generic compression wins remain reported; no natural-corpus or human learning claim |
| LLM geometry connection | [Source-grounded appendix](LLM_GEOMETRY_RESEARCH.md) | External papers motivate falsifiable proposals; the proposed Nabu posterior projection and explicit-state experiments were not executed |
| Requested Chinese song scenario | Release acceptance and source-rights/variety requirements | Actual permitted song/audio/transcript and qualified review remain absent; fixtures cannot close this gate |
| Chrome / Android / iOS acceptance | Release external gates | Source, packaging and controlled transport foundations exist; actual extension installation and native compile/install/device evidence remain outstanding |
| Recovery and deployment | Controlled recovery receipt and release acceptance | Independent authorized offsite restore, controlled HTTPS/provider configuration and actual Docker-image execution remain separate requirements |
| Human efficacy and scientific status | No consented learner dataset or genuinely later human outcomes in these artifacts | No measured human learning improvement, optimal-teacher proof, accepted-publication claim or external scientific novelty established |

## 6. Handoff rule for later work

Preserve original code, results, observation identities and assistance. Attach
each new result to the source files, model/policy version, data provenance,
seed/configuration and actual command that produced it. Keep original research,
new synthetic experiments, software verification, installed-client evidence
and human evidence separately labeled. A later integration receipt may add
new software passes; it must not retroactively promote these baselines into
device acceptance or human validation.
