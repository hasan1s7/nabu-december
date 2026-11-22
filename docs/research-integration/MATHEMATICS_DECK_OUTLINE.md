# Nabu backend mathematics — deck outline

20 November 2026 · source outline only; no presentation file is implied

**Audience:** Hasan, Patrick, technical collaborators and prospective research
reviewers. **Suggested length:** 25–35 minutes plus technical discussion.
**Purpose:** explain the implemented backend, the exact examples it can verify,
the failures the new experiments expose, and the evidence needed before making
a claim about learning.

Use a visible status label on every slide: **implemented software**,
**reproduced finite result**, **synthetic experiment**, or **proposed study**.
Keep labels tied to a particular source/experiment version. This outline does
not confer validation on draft language annotations or assessment rubrics.
Patrick owns product UX; presentation visuals here explain backend contracts.

## Narrative and design direction

Open with one actual source occurrence. Gradually reveal the graph, measurement
model and decision record behind it. Show posterior distributions and competing
explanations before introducing optimization. Present the negative inference,
compression and stopping findings before the proposed human study. End on the
next empirical question rather than an unsupported vision of an optimal tutor.

Use original-script text, compact tables, factor diagrams and real plots from
the repository. Never represent latent probabilities as a single filled
“mastery” sphere. For plots, put units and evidence status in the title or
subtitle. Distinguish direct observation, model-based sharing and structural
annotation with consistent labels; color alone should not carry the distinction.

## Slide 1 — The question Nabu must answer

**Status:** implemented workflow; proposed learning objective.

**Main statement:** What currently enables this learner to succeed, and what
later evidence would show that the capability remains when help or context
changes?

Use `Je comprends et j'aime` as the visible source. The learner can request
help, keep the occurrence, rehearse, respond to a reviewed check, or return to
the source. Understanding the material is a legitimate endpoint; practice and
larger goals are optional.

**Visual:** one source sentence plus the available choices. Show the source ID,
revision and position in a small technical callout, not in a proposed product
interface. **Evidence:** [GRAPH_LADDER.md](GRAPH_LADDER.md), recovered Day Four
handoff and current API contracts.

**Speaker boundary:** No human learning gain has been measured in this work.

## Slide 2 — Four questions require four kinds of evidence

**Status:** research framing.

| Question | Target | Appropriate evidence |
|---|---|---|
| Can structure encode the data? | Complete decodable length | Lossless streams and all model costs |
| What latent state is identifiable? | Equivalence classes/posterior | Measurement design and explicit likelihoods |
| Can we predict a later response? | Held-out response distribution | Proper scoring rules and calibration |
| Does the help cause useful learning? | Later unaided potential outcomes | Consented causal comparison with common resources |

**Takeaway:** A result in one row does not establish the next row.
**Evidence:** [RESEARCH_AGENDA.md](RESEARCH_AGENDA.md), [ARABIC_STUDY.md](ARABIC_STUDY.md).
**Reference note:** Decision-focused compression, student-model identification
and morphological MDL have substantial prior literature; no novelty claim is
made for connecting their vocabulary.

## Slide 3 — The durable unit is an occurrence in a source

**Status:** implemented software.

**Main statement:** A reusable word or construction does not replace the exact
text, position, assistance and item version involved in an observation.

**Visual:** source → revision → occurrence, with separate links to reusable
forms, senses, constructions and candidate analyses. Give the same form two
different contextual senses to show why identity cannot be inferred from string
equality alone.

**Contract:** exact UTF-16 span, optional supplied timing, language/variety,
provenance, annotation version, and explicit revision mapping. Old attempts
retain their original references. “Mapped to new text” does not mean
“automatically transferred evidence.”

**Evidence:** `public/nabu-research-graph.js`, [GRAPH_LADDER.md](GRAPH_LADDER.md).

## Slide 4 — A typed graph can express “and,” “or” and “uncertain”

**Status:** implemented software; authored linguistic fixtures.

Use Arabic `كاتب` to illustrate a root + active-participle route and a
whole-word/lexicalized profession route. A factor can require root, pattern,
features and context jointly; a competing analysis can use a different route.
The current weights are sensitivity assumptions, not independently calibrated
linguistic probabilities.

**Visual:** a small factor diagram with one conjunctive requirement and one
alternative route. Keep the factor object visible so it is not mistaken for a
clique of independent pairwise edges.

**Main equation:** `requirements = allOf(...)` or `anyOf(...)`, with versioned
analysis alternatives. **Boundary:** graph reachability proposes candidates;
it does not create learner observations. **Evidence:** graph kernel incidence
adapter and requirement-resolution tests.

## Slide 5 — The exercise recruits a set of nodes

**Status:** implemented software; unreviewed authored task families.

Show the French sentence with five candidate components: the two verb meanings,
agreement, coordination and contextual meaning. Beside it, show a loading
matrix `Q_(item,node,modality)`. One recognition item can load several nodes;
a root diagnostic or production item has a different row.

**Takeaway:** A correct compound answer is one response under one measurement
model. It does not certify five independent components.

**Evidence:** `inferenceProjection`, source-specific exercise contracts and
[GRAPH_LADDER.md](GRAPH_LADDER.md). **Boundary:** arbitrary imported media
receives unresolved span hypotheses and unscored rehearsal until a sufficient
rubric is approved. Patrick's real Lexa table schema is still unavailable;
the explicit adapter is provisional.

## Slide 6 — The ladder is a vector of evidence properties

**Status:** implemented software.

Display distinct columns for encountered/supported recognition, unaided
recognition, contextual recall, production, transfer and retention. For each,
separate direct component evidence from participation in a compound item.

**Visual:** a small matrix for the five French nodes after an assisted answer.
Recognition beliefs can move modestly; production has zero direct observations.
Fully supplied answers leave the finite posterior unchanged.

**Speaker note:** Operational properties are not a fixed sequence of
psychological stages. Reading, listening, writing and speaking are task
directions; recognition, recall and production are different assessment demands.
Neither taxonomy defines the missing three global product modes.

**Evidence:** `ladderSnapshot`, support-aware observation tests and
[INFERENCE.md](INFERENCE.md).

## Slide 7 — A likelihood states what an answer can mean

**Status:** implemented finite model; assumptions explicit.

Let `Z_j` be a binary availability state for one node and modality. A supplied
component changes its effective availability to `x_j = z_j + (1-z_j)a_j`.
For a conjunctive item at zero item difficulty:

\[
P(Y=1\mid z,i,a)=g_i+(1-g_i-s_i)\prod_{j\in Q_i}x_j.
\]

Define every symbol on the slide: guessing `g`, lapse `s`, support `a`, and
loaded components `Q`. Put compensatory weighted means and structured mixtures
in a narrow comparator panel.

**Takeaway:** Assistance changes the measurement. It cannot be erased after a
successful answer. **Boundary:** response-model parameters are authored or
supplied assumptions, not identified automatically by sparse interaction logs.
**Evidence:** [INFERENCE.md](INFERENCE.md), `nabu-joint-finite-v1`.

## Slide 8 — Hierarchy shares uncertainty; it does not manufacture observations

**Status:** implemented finite model.

\[
P(Z_j=1\mid H=h)=\operatorname{logistic}
\{\operatorname{logit}(\pi_j)+\eta h\}.
\]

The current shared learner effect has five support points. Conditional factor
components are enumerated exactly, then mixed over the posterior on `H`.
Use a factor diagram connecting `H` to recognition, recall and production;
item factors connect only the components they assess.

**Speaker note:** A small posterior movement on an untested node can come from
the shared prior. The response is labeled indirect model-based sharing; no new
direct evidence count appears. The prior is not fitted from other users.

**Compute boundary:** bounded components, explicit work caps and refusal of
oversized requests; no silent trimming of history or unnamed approximation.
**Evidence:** finite-state analytical tests and bounded runtime receipt.

## Slide 9 — Why multiplying posterior marginals can be wrong

**Status:** exact finite calculation reproduced in software.

Start with two independent `.5` priors and a noiseless conjunctive item. One
failure leaves states `00`, `01`, `10` equally probable. Each marginal is `1/3`,
but joint success is zero:

\[
E[Z_1Z_2\mid Y=0]=0\ne
E[Z_1\mid Y=0]E[Z_2\mid Y=0]=1/9.
\]

**Visual:** three surviving state cells, not two separate progress bars.
**Takeaway:** The observation creates dependence that matters for the next
compound prediction. **Evidence:** `tests/research-joint-model.test.mjs` and
[production filter comparison](inference/comparison/production-filter-results.json).
**Boundary:** the numerical example verifies inference under its stated
likelihood, not human cognition.

## Slide 10 — Equal response prediction can conceal opposite lessons

**Status:** reproduced November 19 exact result.

| Profile | Root | Pattern | Ordinary success | Best lesson |
|---|---:|---:|---:|---|
| A | .4 | .9 | .36 | Root |
| B | .9 | .4 | .36 | Pattern |

Show the assumed teaching law `r -> r + .25(1-r)` and lesson cost `.005`.
Informed net value is `.130`; merged value `.0675`; exact regret `.0625`.
Two pure probes per component raise value to `.107865` before probe costs.

**Takeaway:** No number of unchanged ordinary compound responses separates
these two profiles under the specified model. **Boundary:** pure-probe validity,
known guess/slip and measurement-only probes are assumptions. **Evidence:**
[original provenance](arabic/original-reproduction/PROVENANCE.json),
`Nabu_Root_Decision_Experiments.py`. **Prior art:** Beck–Chang and Gu–Xu.

## Slide 11 — Missingness and scorer disagreement are part of the observation

**Status:** implemented model contracts; synthetic research.

Use a response record showing known/unknown assistance, scorer version,
source/episode, observation status and immutable event ID. Contrast two raters
on one answer with two independent answers. Their likelihood integrates a
shared latent response rather than multiplying repeated learner successes.

Show the default treatment of silence: **no scored response**. A stipulated
MNAR model can change an inference as a sensitivity analysis, with no invented
achievement. Repeated declared dependence groups are conservatively admitted
once in production; the research quadrature model is a different comparator.

**Evidence:** [INFERENCE.md](INFERENCE.md). **Prior reference:** Mohan–Pearl–Tian
on recoverability under specified missingness structures. **Boundary:** a
latent missingness parameter is not automatically identified by observing who
did not answer.

## Slide 12 — The richer model can become more confidently wrong

**Status:** five-seed synthetic comparison.

Use the actual MNAR sensitivity plot from
`inference/comparison/mnar-sensitivity.png`. Highlight:

- Declared-direction joint RMSE: `.084773`; nominal 90% interval coverage:
  `.85825`.
- Wrong-direction joint RMSE on the same histories: `.335752`; coverage:
  `.29225`.

The independent and hierarchical baselines use the same first-rater histories;
extra rater information is a separate ablation. The richer model uses strong
supplied nuisance assumptions.

**Takeaway:** Model complexity is useful only with credible measurement
assumptions and honest sensitivity reporting. **Evidence:**
[comparison results](inference/comparison/results.json), original READS
reproduction, [INFERENCE.md](INFERENCE.md). **Boundary:** synthetic mechanism
variation is not a student population confidence interval.

## Slide 13 — A two-year return changes present uncertainty, not the archive

**Status:** implemented model behavior; transition assumptions.

\[
P(Z'_j=1\mid Z_j=z,H)=s_jz+(1-s_j)p_j(H),\qquad
s_j=2^{-\Delta t/d_j}.
\]

Show the immutable old attempt beside the current posterior after elapsed
time. Historical success remains historical; present availability reverts
toward the declared prior. A low former probability can rise through uncertainty
reversion, which is not asserted learning from time or exposure.

**Speaker note:** Half-lives and stability of the shared learner effect require
external calibration. Store model version and interpretation separately so
reanalysis cannot rewrite what happened. **Evidence:** two-year return tests
and model trace. **Boundary:** no synthetic future timestamp establishes a real
later assessment.

## Slide 14 — The live planner has an inspectable priority, not a measured gain

**Status:** implemented bounded scheduler; proposed causal objective.

The current scheduler uses node need/tier fit, relevance, frequency, uncertainty,
time and unsupported-claim penalties as declared ranking terms. V1 is a
deterministic comparator; V2 uses supplied goal weights and falls back
explicitly when unavailable. The bundle search is bounded and makes no global
optimality claim.

**Small actual-code comparison:** 2,700 planning calls share histories,
candidates and supplied 20/50/80-second ceilings. V2 minus V1 coverage utility
is **+.13938 [.11056, .16820]** with aligned focus and
**−.12499 [−.14078, −.10920]** after evaluator goal shift. The intervals are
across five simulation seeds. Exact enumeration finds zero search gap for the
returned surrogate on these at-most-eight-item eligible menus, while all
policies retain regret against the separate hidden-parameter coverage oracle.
Show the reversal in a compact two-row table; put the full experiment in the
appendix. This is selection evidence under declared coefficients, not learning.

Beside that implementation, show the **future** target:

\[
E[Y_{48}+\lambda_{tr}Y_{transfer}
-\lambda_tT-\lambda_iI-\lambda_bB].
\]

**Takeaway:** Leave causal action values unknown until evidence estimates them.
**Visual:** separate panels labeled “implemented priority” and “proposed
outcome objective.” **Evidence:** planner/core source and
[PLANNING_EVALUATION.md](PLANNING_EVALUATION.md),
[RESEARCH_AGENDA.md](RESEARCH_AGENDA.md). **Boundary:** do not label the priority
units as seconds, retention probability or causal gain.

## Slide 15 — A belief-state controller needs context and feasible actions

**Status:** implemented constraints; mathematical formulation proposed.

State contains belief, current passage/revision, position, goal, remaining
time, permission, capability and pending preparation. The feasible menu includes
requested support, an eligible exercise bundle, rehearsal and no intervention.
Requested assistance is separate from permission for unsolicited practice.

**Visual:** a compact state/action table. Show zero time versus unknown time:
zero is a hard ceiling; unknown must remain labeled unknown even when an
explicit bounded planning horizon is used.

**Main equation:** `a* ∈ argmax_(a∈A_valid(x)) Q(b,x,a)`.
**Boundary:** feasibility comes before optimization. No reward weight can
override account isolation, revoked consent or an invalid source revision.
**Evidence:** service admission/delivery tests; exact gate counts belong in
the final integration receipt, not this static outline.

## Slide 16 — Prepare candidates, recheck, then choose or cancel

**Status:** implemented lifecycle; reproduced finite timing example.

Show a timeline with preparation, new information/context, eligibility check
and final delivery/cancellation. The receipt identifies the candidate set,
policy/model versions, rejected options, selected action and its actual status.
Historical replay explains the old decision without delivering it again.

Present the fair finite contrast: early content commitment with delivery
cancellation **1.25**, late content choice with the same information and
cancellation **1.8**. Gain **.55** in invented utility units; extra late
computation or preparation cost can erase it.

**Prior source:** Hamadène–Hdhiri's execution-time action-choice model.
**Boundary:** this mathematical inspiration does not prove Nabu optimal; fixed
delay, information structure and dynamics differ. **Evidence:** original exact
programs and durable lifecycle traces.

## Slide 17 — Stopping is an option, not a guaranteed improvement

**Status:** exact diagnostic reference and original synthetic comparison.

For a bounded reference, show a three-probe recursion: choose a terminal action
now or pay for a diagnostic, update belief and recurse. Diagnostic outcomes
do not secretly teach. If a budget is called total session time, terminal-action
duration must be included; a probe-only budget must be labeled accordingly.

Use the original result table or `original-reproduction/timing/01_learning_burden.png`:
stopping day-7 accuracy **37.652753%** versus myopic **38.464184%**; stopping uses
fewer interventions and less added time but lower reference utility.

**Takeaway:** Keep wins and losses under the same assumptions. **Boundary:**
the old simulator does not displace media when intervention time is added;
the newer matched-time benchmark is a different experiment. Do not merge their
estimates or call either one a human outcome.

## Slide 18 — Lossless morphology must pay every cost

**Status:** implemented codec; synthetic Arabic-script corpus.

\[
L_{total}=L_{model}+L_{grammar/inventory}+L_{exceptions}
+L_{metadata}+L_{payload}.
\]

Show an actual `.nmdl` stream with model/header/payload byte counts, then the
fresh decoder restoring exact UTF-8 without an external vocabulary or bit length.
The recorded accounting groups grammar and exception inventory inside model
bytes; nothing is free merely because it is linguistically interpretable.

**Baselines:** bytes, characters, first-order byte model, learned BPE, learned
unigram and explicit morphology, plus generic-compressor controls. **Boundary:**
this is not a natural Arabic corpus; all generated combinations and bounded
examples are unreviewed. **Evidence:** [ARABIC_STUDY.md](ARABIC_STUDY.md),
190 exact reconstruction runs and source manifests.

## Slide 19 — The generic compressor wins

**Status:** five-seed synthetic experiment.

Use `arabic/final-study/03_negative_controls.png`, left panel. On unseen pairs:

| Method | Complete bits / source UTF-8 byte |
|---|---:|
| Explicit morphology frame | 3.945 |
| Morphology + zlib of complete frame | 2.365 |
| Direct raw UTF-8 + zlib | 1.804 |

**Takeaway:** This experiment rejects a broad compression-win story for this
implementation and corpus. It does not reject the usefulness of linguistic
explanations or determine what happens on natural data.

**Speaker note:** Also show the shifted-domain loss and charged exception
handling. Direct zlib is an online compressor, not a supplied-model held-out
likelihood; report that distinction. **Evidence:** final `results.json`,
`coding.csv` and exact round-trip tests.

## Slide 20 — A structural predictor can win its mechanism and fail transfer

**Status:** equal-sized shallow synthetic classifiers.

Use the right panel of the same negative-controls figure. At 1,200 training
records, unseen-pattern accuracy is **.733 factor**, **.315 subword**,
**.718 hybrid**. Under the authored transition/string shift, it becomes
**.134, .147, .126**.

All three have 390 float64 coefficients, 60 identical updates and matched dense
classifier arithmetic. Upstream grammar/tokenizer/feature work differs.

**Takeaway:** The result explains when a supplied structural prior is useful;
it is not evidence of improved language modeling or natural Arabic sample
efficiency. **Next test:** rights-resolved natural corpora, reviewed ambiguity,
marginal surface likelihood and a total-resource comparison. **Evidence:**
`prediction_rows` and resource ledger in the final Arabic results.

## Slide 21 — Security and provenance are part of scientific validity

**Status:** implemented contracts; integrated verification reported separately.

Show one evidence lineage: account/scope → immutable source revision → task and
rubric version → attempt → support shown → response receipt → interpretation
version → later decision. Every arrow must be inspectable.

**Questions the backend must answer:** Did the action execute? Was the learner
in the same account/source? Did permission or goal change? Was this a retry of
the same response? Was assistance displayed before the answer? Is the new
posterior a reinterpretation or an old recorded score?

**Takeaway:** A cross-account race or stale-source attachment can invalidate
both product behavior and research evidence. **Boundary:** local synthetic/API
checks do not establish installed native clients, independent offsite recovery,
reviewed language coverage or a controlled hosted deployment.

## Slide 22 — Geometry must earn the right to be interpreted

**Status:** proposed research.

**Source and experiment appendix:**
[LLM_GEOMETRY_RESEARCH.md](LLM_GEOMETRY_RESEARCH.md) connects the supplied
Yiqiao Zhong talk to two distinct papers and specifies an exact posterior
projection benchmark. Keep observational decoding, computational intervention
effects and human outcomes separate. The proposed Nabu geometry experiments
have not been executed.

Compare full beliefs, PCA, random projections, predictive embeddings and
decision-focused embeddings at fixed storage budgets. Do not impose a sphere.
Evaluate held-out calibration, changed-goal decision distortion, neighborhood
stability and sensitivity to dimension/seed.

\[
D(C)=E[\max_a Q(H,a;g,x)-Q\{H,\pi(C(H),g,x);g,x\}].
\]

**Visual:** a plot placeholder labeled “requires data and validation,” plus a
small diagnostic checklist. Secants are differences between observations;
local derivatives are model sensitivity; reachable sets depend on an uncertain
transition model. None is an observed psychological trajectory by default.

**Prior art:** Poupart–Boutilier on value-directed POMDP compression.
**Falsification:** reject the embedding if it merges histories requiring
different decisions or only preserves one frozen action label.

## Slide 23 — The first real experiment should be small and decisive

**Status:** proposed; no recruitment or human study performed.

Start with one independently reviewed task family, consenting learners, a
common 12-minute available session and a 48-hour unaided outcome. Requested
help is available in every arm. Compare V1 with a preregistered decision-sensitive
policy; include all preparation, interruption and practice time.

**Primary outcome:** a specified unaided assessment distribution. **Secondary:**
meaning, recall, production, transfer, burden and follow-up availability.
Randomization/carryover and missingness assumptions must be explicit. Choose
sample size after feasibility estimates and a minimum worthwhile effect are
declared, not from synthetic effect sizes.

**Evidence needed:** reviewed construct/rubric mappings, consent/governance,
delivered-action receipts, actual elapsed time, and a preregistered analysis.
**Evidence:** [RESEARCH_AGENDA.md](RESEARCH_AGENDA.md), inherited working-paper
pilot proposal. No illustrative participant count should be shown as recruited.

## Slide 24 — What would make a future paper convincing?

**Status:** proposed program and current handoff.

| Result to seek | Evidence that would support it | Result that would narrow or reject it |
|---|---|---|
| Decision-relevant identification | Precise conditions plus reviewed diagnostic contrasts | Alternate solution routes remain indistinguishable |
| Useful compression | Full cost frontier on natural held-out data | Generic baseline or exceptions eliminate the gain |
| Useful learner inference | External calibration and robust held-out uncertainty | Wrong nuisance assumptions create confident errors |
| Better intervention timing | Common-budget later unaided outcomes | Costs/latency erase gains or simpler policy wins |
| Useful geometry | Stable changed-goal decisions after compression | Pretty coordinates lose calibration or action contrasts |

Close with the next high-value empirical question: **Can a reviewed, low-cost
diagnostic change a useful teaching decision enough to justify its cost?**
Provide links to executable source, frozen evidence and the open input list.
Do not close with a claim of optimality, accepted publication or human efficacy.

## Optional technical appendix

1. Full graph entity types, source-revision mapping and explicit unresolved
   occurrence behavior for all 12 registered languages.
2. Binary-state versus continuous-probability interval interpretation; why the
   production credible interval must not be presented as a confidence interval
   for a response rate.
3. Exact hierarchy/component factorization and work bounds; where mixed-modality
   items enlarge connected components.
4. Shared-response rater likelihood and sensitivity to correlated rater errors.
5. Original READS reproduction: unsmoothed estimator and all-missing exclusion
   identified without rewriting the archived findings.
6. Inference-only versus policy-changing comparisons; common histories,
   opportunities, random numbers and resource constraints. Include the actual
   planner's five-seed paired results, common versus one-item oracle regrets,
   the alternative-effect 20-second loss to no intervention, and the distinction
   between an available ceiling and equal time actually spent.
7. NMDL frame layout, arithmetic termination, vocabulary/exception costs,
   marginalized likelihood versus deterministic representation-path loss.
8. Candidate/permission/goal/source hashes in preparation, delivery and replay;
   synthetic evidence remains distinct from the existing Circuit evidence log.
9. Native/hosted/review inputs still outstanding; exact product modes remain
   undefined and the provisional Lexa adapter remains labeled accordingly.

## Reference slide and presenter source notes

Use these primary URLs; substantive literature statements should be restricted
to what the cited work actually establishes:

- Beck and Chang (2007), [student-model identification](https://www.cs.cmu.edu/~kkchang/paper/BeckChang.2007.UserModeling.IdentifiabilityStudentModel.pdf).
- Gu and Xu (2019), [DINA identifiability conditions](https://arxiv.org/abs/1711.03174).
- Mohan, Pearl and Tian (2013), [missing-data recoverability](https://proceedings.neurips.cc/paper_files/paper/2013/hash/0ff8033cf9437c213ee13937b1c4c455-Abstract.html).
- Poupart and Boutilier (2002), [value-directed POMDP compression](https://papers.nips.cc/paper_files/paper/2002/file/14ea0d5b0cf49525d1866cb1e95ada5d-Paper.pdf).
- Goldsmith (2001), [MDL morphology](https://aclanthology.org/J01-2001/).
- Hamadène and Hdhiri (2026), [execution-time impulse choice](https://arxiv.org/abs/2601.15803).
- Sennrich et al. (2016), [BPE](https://aclanthology.org/P16-1162/);
  Kudo (2018), [unigram segmentation](https://aclanthology.org/P18-1007/);
  Kudo and Richardson (2018), [SentencePiece](https://aclanthology.org/D18-2012/);
  Obeid et al. (2020), [CAMeL Tools](https://aclanthology.org/2020.lrec-1.868/).

Project sources: [GRAPH_LADDER.md](GRAPH_LADDER.md),
[INFERENCE.md](INFERENCE.md), [ARABIC_STUDY.md](ARABIC_STUDY.md),
[RESEARCH_AGENDA.md](RESEARCH_AGENDA.md), the frozen experiment results and the
final integrated verification receipt. The November 19 Nabu paper remains an
AI-assisted, unreviewed working paper prepared for Hasan and Patrick Pieper;
none of the named scholars is represented as a participant or endorser.
