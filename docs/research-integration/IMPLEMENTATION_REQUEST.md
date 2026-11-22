# NABU — BACKEND AND RESEARCH INTEGRATION MANDATE
**Version:** 20 November 2026  
**Primary research source:** *When Prediction Is Not Enough: Linguistic Structure, Learner Identifiability, and the Timing of Help*, Nabu working paper v0.1, 19 November 2026.  
**Other source:** *What Does a Correct Answer Actually Tell Us? A Synthetic Stress Test for READS*, methodological note, 19 November 2026.  
**Product context:** Nabu's current integrated release and its Day Four verification record.

You are the technical research lead and senior backend engineer working in Nabu's EXISTING codebase. Your assignment is to connect Nabu's currently implemented product, the mathematical language graph, the learner model, a genuinely multi-node ladder, and a reproducible research platform. **Do not work on general UI polish: Patrick owns UX.** Work against real code and actual test results. Continue through implementation, tests, experiments, and a reproducible handoff rather than stopping at a plan. Avoid unrelated refactors, feature theater, invented citations, and unverified performance claims.

## 0 — Recover the system and establish truth

1. Read repository instructions (`AGENTS.md` and equivalents), package manifests, database schemas/migrations, source ingestion, graph implementation, model code, event log, scoring, practice ladder, scheduling, intervention policy, web/extension/mobile API contracts, and release documentation. Inspect `docs/release-2026-11-23/` and its `RELEASE_STATE.md`, `DECISIONS.md`, `CAPABILITIES.md`, `EVIDENCE.md`, and `ACCEPTANCE.md` if present. Determine the actual configured repository, branch, and build provenance; do not assume prior conversation text reflects checked-out code. Do not push to GitHub without explicit authorization.
2. Recover Nabu's **exact three product modes from authoritative source**. Read/Saved/Practice are product areas, not necessarily the three modes. Preserve the real modes and associated user data. Do not replace them with older individual/organization intent categories or invent mode names.
3. Record what is implemented, what is fixture-only, what has passed software tests, what has been installed on devices, and what has human validation. The Day Four report records 1,069 JS, 211 DOM, and 715 Python passes; eight integrated software gates and 15,264 synthetic council snapshots. Treat those as historical evidence attached to a specific source fingerprint, **not** proof that a different checkout, mobile installation, or current backend still passes.
4. Read the actual November 19 working paper critically. It is **AI-assisted research synthesis prepared for Hasan Laith and Patrick Pieper, not a peer-reviewed publication**. Its exact finite examples are evidence for specific counterexamples, not a universal theorem. Check bibliographic provenance and original sources before repeating any literature claim. Never cite our own unpublished material as independent external work.
5. Produce a baseline architecture map and reproduce relevant old experiments BEFORE changing their definitions. Record seeds, code hashes, input corpora, baseline configurations, target estimands, run commands, and known limits.

## 1 — A single typed, inspectable language graph

The primary object is not a vocabulary flashcard. It is an occurrence of language in a meaningful source, connected to reusable linguistic structures, contexts, and a particular learner.

Define versioned, typed graph entities (or reconcile existing equivalents) for: source document/media item; source revision; span and occurrence with offsets/timecodes; orthographic form; tokenization hypothesis; lemma; sense; root; pattern; affix; morphological feature; grammatical construction; syntactic hypothesis; semantic relation; pronunciation; translation/gloss; exercise/item; goal/intent; learner ability; observation; and intervention.

Allow **hyperedges** or factor nodes for genuinely compositional requirements: a form such as an Arabic participle can depend jointly on a root, pattern, inflection, lexicalized exceptions, and sentence context. A single word-lookup node cannot capture those dependencies. Preserve many-to-many mappings, uncertain analyses, conflicting candidates, source provenance, annotator/model versions, confidence, and language-specific applicability. Do not require Arabic-style morphology for all languages; morphology, word order, particles, agreement, derivation, and semantics should enter through typed, extensible analyses.

Define graph contracts:
- Every claim has source, version, provenance, and explicit uncertainty where appropriate; distinguish linguistic truth or annotation evidence from learner performance evidence.
- Media spans survive source correction through a recorded mapping, not silent mutation; save/review references preserve original text and position.
- A source analysis can output **a set of required nodes** with prerequisite/conjunctive/alternative relationships. The set can include multiple words, morphemes, constructions, and contextual senses.
- A term may appear in many media sources, but evidence from one source does not automatically transfer to all senses or modalities.
- The graph supports replay, migration, and reproducible inspection: “Why did Nabu choose this explanation?” must have a traceable answer.

Implement or repair the minimum actual service interfaces needed: `analyze_source`, `resolve_occurrence`, `get_required_nodes`, `propose_exercises`, `record_observation`, `posterior_snapshot`, `plan_interventions`, and `replay_decision`. Adapt names to the existing code. Document stable request/response schemas and migration behavior.

## 2 — Replace one-term-at-a-time learning with a joint, multi-node ladder

Patrick's Lexa table is a possible exercise/material input, not an excuse to render flashcards. Read its actual schema if available. Where unavailable, specify an adapter and deterministic fixtures rather than inventing a production Lexa integration.

The **ladder belongs to the graph**: an exercise can recruit a *set of nodes* and each node can have a different current tier, evidence strength, modality profile, and relevance. For the sentence *Je comprends et j'aime*, a diagnostic can involve the first verb, the second verb, subject agreement, coordination, and meaning in context. It must not mark all five as “mastered” after one correct answer.

Implement:
- Tier definitions as operational, evidence-backed capabilities, not unsupported developmental stages. Include at minimum encountered/supported recognition, unassisted recognition, contextual recall, production, and transfer or retention evidence as separately scored properties. Preserve any existing tier vocabulary via adapters and migrations rather than forcing arbitrary new labels.
- An **item-to-node loading matrix** or explicit factor model. One observation may update beliefs over multiple nodes, with non-identifiability surfaced where an observation does not distinguish which node failed.
- Multiple item families: supported contextual interpretation, unassisted recognition, retrieval, morphologically varied production, construction substitution, cross-context transfer, and delayed check. Validate which modalities each item actually supports.
- Holistic session planning: under a learner's time budget, pick a coherent small set of exercises maximizing expected useful coverage across nodes, avoiding repeated near-duplicates and adjusting for prerequisites and item dependence. Do not simply take the top term repeatedly.
- V1 comparator: deterministic, understandable tier/need routing with multi-node updates. V2: user-goal relevance, frequency, utility, uncertainty, and intervention cost influence prioritization, with stable fallback to V1.
- Stopping, skipping, and voluntary lookup are legitimate outcomes. A lookup or silence is not scored independent mastery. Requested assistance must not be conflated with permission for unsolicited interruption.

Deliver worked examples in at least French coordination and Arabic root–pattern composition, plus a third non-concatenative or non-inflectional language structure. For each, show the before/after posterior and explain why credit moves to some nodes but not all.

## 3 — Hierarchical inference under incomplete and dependent evidence

Maintain a **posterior distribution**, not a single magical mastery number. Let `z_(u,k,m,t)` represent learner `u`'s capability on node `k`, modality `m`, and time `t`. Separate recognition, unaided recall, and production; correlate them only through explicit shared effects and evidence. Hierarchical partial pooling may connect learners, forms, structures, sources, and items while preserving individual differences.

Use a likelihood of the general form:

`p(y | z, item, source, assistance, guess/lapse, scorer, exposure, elapsed_time, context, observation_process)`

The exact parameterization must be justified with identifiability and compute constraints. Crucial problems from the November 19 READS note are **informative missingness, item dependence, assistance, scorer disagreement, and learner heterogeneity**. Reproduce the note's synthetic baseline (800 fictional learners × 24 binary items); its approximately 0.111 RMSE baseline and approximately 0.354 RMSE / +0.264 bias stressed configuration are **specific simulation outputs**, not measured educational effect sizes. Then stress-test the new Nabu inference implementation across multiple seeds and misspecified mechanisms.

Build independent baselines: smoothed raw-score/Beta–Binomial, hierarchical learner–item model, and a richer joint observation model. Compare honest held-out log loss, Brier score, calibration, interval coverage, bias under controlled generating mechanisms, decision regret, and runtime. Split by learner, item family, source, modality, and time as needed to prevent leakage. Distinguish missing completely at random, missing at random conditional on observed covariates, and non-identifiable missing-not-at-random mechanisms; use explicit sensitivity analyses rather than claiming to identify what data cannot reveal.

For compound items, compare conjunctive, compensatory, and structured-factor likelihoods. Show when two learner states produce indistinguishable ordinary response distributions and what *additional safe diagnostic* would separate them. Make that result directly test the exact root–pattern identifiability counterexample in *When Prediction Is Not Enough*.

No global “mastered” label may be inferred from assisted recognition alone. No historical evidence may be silently overwritten when an observation model changes. Store the old score, interpretation/version, new posterior, and explanation separately.

## 4 — Trajectories, intervention timing, and the geometry question

A trajectory is a belief-state and decision process, not a decorative 3D sphere. Define learner belief `b_t = p(z_t | history_t)`; available actions `a` might include explain now, invite a short probe, vary context, rehearse, wait, defer, or return to media. Include **no intervention** and learner-initiated assistance as distinct options. State includes current passage, goal, available time, previous help, engagement context, latency, and privacy/consent settings.

Optimize an explicit constrained objective such as:

`max_policy E[delayed_unaided_gain + transfer_gain + goal_progress - lambda_time*time - lambda_burden*interruptions - lambda_risk*unsupported_claims]`

subject to action validity, permission, exact time budget, source revision, account isolation, and presentation constraints. Report each reward term and its units; where effects are unknown, call them assumptions. A fitted response predictor is **not** a validated causal action-value model. Include a simple uncertainty-aware comparator, a myopic decision baseline, and the previously analyzed three-step stopping policy. The working paper's original synthetic stopping policy lost to its myopic comparator on the reference objective; preserve that unfavorable result.

Research the value of **when** to decide: early prepared action versus recomputing at delivery versus canceling a stale action. Distinguish the value of information, late selection, and cancellation separately. Recheck eligibility immediately before execution. Record policy version, candidate set, estimates, rejected options, selected action, displayed assistance, observed response, and next-state update.

Only after this is coherent, test low-dimensional embeddings or geometric trajectories: learned latent manifolds, distances, tangent/local sensitivity directions, secants between observations, and reachable sets. Propose mathematical diagnostics (held-out likelihood, downstream regret preservation, topology/metric stability, and calibration) before drawing spheres. Do not assume a spherical manifold; establish geometry from data if supported.

## 5 — Arabic morphology as a genuine information-theoretic experiment

Implement a standalone, reproducible, reversible encoding study for Arabic surface forms and morphological analyses. The hypothesis is NOT “Arabic roots compress language automatically”; test whether explicit root/pattern/affix representations yield useful **reusable structure** after paying every encoding cost and whether they improve predictive or decision-relevant tasks.

Required protocol:
- Corpus provenance, licensing, dialect/register, orthography, diacritics, normalization, train/dev/test and out-of-domain partitions; evaluate both seen and unseen root/pattern combinations.
- Reference analyzers and human-checked bounded examples; handle ambiguous analyses as distributions, not one unquestionable parse.
- Baselines: characters/UTF-8 bytes, byte-level language model coding, BPE, unigram subword, and a morphological segmenter. Token count is NOT bits; estimate actual code length with probability coding or a principled likelihood. Use a fair identical information budget.
- Description length: `L_total = L(grammar/inventory) + L(corpus | grammar) + L(exceptions) + L(metadata/headers)`. Keep the code lossless or explicitly report distortion. Charge for roots, patterns, affixes, ambiguity resolution, lexicon, exception table, and headers.
- Controlled ablations: shuffled root–pattern alignments, destroyed morphological structure, alternative exception treatments, clitic segmentation, dialect/domain shifts, and held-out morphological generalization.
- Model experiments: held-out bits per byte; exact reconstruction; morphological and contextual prediction; compositional generalization; calibration; training/inference FLOPs and memory; matched compute/data/parameter budgets. Compare explicit-factor, subword-only, and hybrid architectures.
- Three separable claims: (A) representation compresses data; (B) it improves language modeling or sample efficiency; (C) it improves Nabu's learner diagnosis or interventions. Prove or reject each separately. A wins does not imply B or C.

Short, frequent Arabic particles or clitics may be cheap **per occurrence** under a good distribution but are not free. Treat coverage and exception cost quantitatively. Do not generalize Arabic morphology results to all languages. Extend the same evaluation discipline to typologically different languages after Arabic baselines are stable.

## 6 — Durable backend contracts and threat model

Preserve source materials, media rights/provenance, learner private state, goals, assessment histories, and versioned transformations. Operate with event-sourced or otherwise replayable evidence semantics compatible with existing infrastructure. Add or verify:
- event IDs, idempotency keys, causal context, source epoch/revision, account/workspace identity, model/policy version, and consent/authority scope;
- atomic saved-item and scored-attempt state transitions, exact retry behavior when acknowledgements disappear, race-safe password reset and account change, and no stale UI or extension task crossing accounts;
- denied, rescinded, and expired permission behavior; bounded audit retention and privacy-safe analysis exports;
- migration and compatibility behavior for long-returning learners (including two-year absences), backup, independent restore, and revoked credentials;
- deterministic replay of old histories under original model versions and opt-in reinterpretation under new versions, preserving original observations;
- useful system observability: traces and metrics that reveal what changed, why, and whether the intervention was delivered, without logging sensitive full media unnecessarily.

No fabricated mobile installation claims. Web/Chrome may be testable locally; iOS/Android native capability requires native toolchains and installed device or simulator evidence. Avoid touching Patrick's UX except for minimal API/data contract fixes.

## 7 — Execute six engineering/research milestones

**Milestone A — Truth and baselines.** Architecture and capability inventory; reproduction of the November 19 paper's finite examples and synthetic timing case; inspect current model and release fixtures. Produce an itemized claim/provenance table.

**Milestone B — Typed graph.** Schema/adapters, migrations, multi-node occurrence resolution, uncertain morphological analyses, versioned source tracking, unit/property tests. Show an API trace from source span to graph nodes.

**Milestone C — Multi-node ladder.** Holistic exercise-set generator, joint evidence update, V1 fallback and V2 relevance policy, examples, idempotent observations. Prove one answer never automatically certifies all required nodes.

**Milestone D — Decision engine.** Constrained belief-state planning with no-intervention choice, delivery-time validity checks, receipts, replay, and matched common-opportunity baselines. Report both policy wins and losses.

**Milestone E — Research suite.** Reproduce READS synthetic stress test; implement Arabic MDL codec and model baselines; sensitivity/ablation plots with confidence intervals across seeds; clearly separate empirical findings from conjecture.

**Milestone F — Integrated verification and handoff.** Real API/database integration tests; old-data migration; cross-account isolation; extension transport races; goal changes; time ceiling zero versus unknown; invalid answers; duplicate offline sends; long-term return; backup/restore; source-revision changes; clean install; packaged startup. Run relevant full gates and record exact results. Do not claim completed tests unless commands actually ran.

## 8 — Hard acceptance cases

1. **French multi-node**: A novice encounters *Je comprends et j'aime*; the system maps required structure and chooses a short exercise bundle; correct contextual recognition with help changes the correct posterior components but does not certify production or all nodes.
2. **Arabic root–pattern**: Two learners make the same observed surface-form response for different latent reasons; targeted diagnostic produces different posterior and potential teaching choices; log the assumptions and ambiguity.
3. **Chinese song**: A learner supplies a permitted Mandarin song and a two-day goal, uses contextual help, saves a line, returns later, and has their requested support distinguished from unsolicited practice. Do not pretend to have licensed or decoded audio that is not present.
4. **READS stress test**: Independent, hierarchical, and joint observation models run on identical synthetic histories with missingness, dependence, scorer noise, and assistance. Report calibration, bias, coverage, and decision regret, including negative results.
5. **Compression**: An exact Arabic coding run charges grammar and exception overhead, compares fixed baselines, and reports bits per byte on held-out data and morphology-disrupted controls. No token-count masquerading as compression.
6. **Staleness/security**: After switching account/source or resetting credentials, delayed inference, feedback, and capture tasks cannot mutate a new account or reopen an old passage. A lost acknowledgement retries the same scored submission exactly once logically.
7. **Long return**: Returning after two years preserves original achievements and context while recalibrating present uncertainty; old observations remain auditable.

## 9 — Deliverables and standard of honesty

Return actual changed files or a reviewable patch, not just a design memo. Include schema docs, API examples, executable commands, migration notes, regression tests, verified tables/plots, and a clearly written backend mathematics deck outline covering: typed graph, compound likelihoods, hierarchical inference, partial observability, objective/constraints, timing, exact identifiability counterexample, MDL experiment, limitations, and research ambition. Add a publication-grade research agenda mapping hypotheses to estimands, data, baselines, falsification tests, and evidence needed for a future paper.

End with a compact but precise handoff: **implemented; experimentally reproduced; tested; not yet verified; blocked by external input; next highest-value experiment**. Distinguish software correctness, synthetic simulation, genuine human learning, and external scientific novelty. Do not rename a working paper as an accepted publication. Do not assert that structured tokenization improves language models until matched experiments demonstrate it.

**Core question:** *What distinctions in linguistic structure and learner history must a system preserve so that it can choose the right help, at the right time, for the right person — and how much of those distinctions can be compressed without losing decision quality?*
