# Nabu research agenda: preserve the distinctions that change useful help

20 November 2026 · proposed program grounded in the recovered Day Four source
and the current backend research implementation

## Research position

The strongest question is whether a small, inspectable representation of
linguistic structure and learner evidence can improve a **specific subsequent
decision** without consuming more of the learner's time than it returns. That
question has four separate parts: what can be encoded, what can be inferred,
what can be predicted, and what an intervention causes. Each needs its own
estimand, comparison and failure criterion.

Nabu now has a useful platform for testing these parts: versioned source and
occurrence references, typed conjunctive/alternative graph requirements,
multi-node item loadings, bounded exact joint inference, an explicit shared
learner prior, a constrained priority scheduler and replayable decisions.
These are software capabilities. Authored structural annotations, likelihoods,
priors, item rubrics and utility weights remain hypotheses requiring review or
calibration. The current research preserves the earlier product and does not
define the unavailable three global product modes or invent Patrick's Lexa
schema. Patrick owns UX; this program specifies backend contracts and evidence
needed to evaluate them. See [GRAPH_LADDER.md](GRAPH_LADDER.md) and
[INFERENCE.md](INFERENCE.md).

Related work already covers student-model non-identifiability, value-directed
POMDP compression, morphological MDL and execution-time action selection. A
future paper must identify a precise additional result; using these ideas in
Nabu is not itself a claim of external scientific novelty. Primary references
are listed at the end.

## 1. What the current evidence establishes

| Evidence | Verified finding | Boundary |
|---|---|---|
| November 19 finite root–pattern example | Profiles `(.4,.9)` and `(.9,.4)` have identical ordinary response probability `.36` but opposite optimal lesson targets; exact assumed regret `.0625` | Supplied independent component likelihood and invented teaching law |
| Original timing simulation | Three-step stopping reduces burden but loses to the same-model myopic comparator on the reference utility | Synthetic common-opportunity simulation; intervention time does not displace media |
| Original READS reproduction | The complete baseline has RMSE `.111474`; the stated MNAR/dependence stress case has `.354014` RMSE and `+.263931` bias | Original implementation uses an unsmoothed observed mean, includes assistance even in the baseline, and omits undefined all-missing estimates |
| New inference comparison | Under the declared MNAR mechanism, joint RMSE `.084773`; reversing the assumed missingness direction on the same histories gives `.335752` and only `.29225` coverage for a nominal `.90` interval | Strong supplied nuisance information; failure under misspecification is retained |
| Exact production filter comparison | Joint prediction and products of its own marginals can differ on identical histories | The generator uses the specified finite prior; this tests inference/representation behavior, not human calibration |
| Actual-code planning comparison | Across 2,700 actual plan calls, V2–V1 stipulated utility is `+.13938` with aligned focus and `−.12499` after evaluator goal shift; all policies lose to no intervention on average under the alternative effect law at the 20-second ceiling | Identical synthetic histories and supplied ceilings; one decision, unvalidated coverage utility, no action transitions or later learning outcomes |
| New morphology code | Every one of 190 coding runs reconstructs exactly; raw UTF-8+zlib beats explicit morphology on every reported regular split | Synthetic Arabic-script mechanism corpus; grammar supplied and charged |
| New shallow predictors | Structural features help the invented next-pattern task, then all predictors fail under the authored shift | Equal classifier size and dense training arithmetic; full feature pipelines have different priors and costs |

Local evidence: [original research provenance](arabic/original-reproduction/PROVENANCE.json),
[Arabic study](ARABIC_STUDY.md), [inference report](INFERENCE.md),
[inference results](inference/comparison/results.json),
[production-filter comparison](inference/comparison/production-filter-results.json),
[actual-code planning evaluation](PLANNING_EVALUATION.md).
Neither software test counts nor synthetic confidence intervals measure human
learning. No human participants or delayed human outcomes are claimed.

## 2. One coherent target, with explicit components

For learner `u`, let `H_t` contain authorized, versioned observations; `X_t`
contain the current source, position, goal, consent and time constraints; and
`b_t = P(Z_t | H_t)` be a model-conditional belief. Define the assessment target
distribution `D_g` **before** comparing policies. Its items must identify
context, modality, permitted support and the elapsed assessment interval.

For a future study, let `Y_48(a)` be unaided performance after 48 real hours
under assignment to permitted policy `a`. Keep distinct coordinates for
contextual meaning, recall, production and cross-source transfer. Let `T(a)`
be consumed time in seconds, `I(a)` unsolicited interruptions, and `B(a)` a
separately elicited burden measure when justified. A possible declared value is

\[
V_\lambda(a)=E[Y_{48}(a)]+\lambda_{tr}E[Y_{transfer}(a)]
-\lambda_t E[T(a)]-\lambda_i E[I(a)]-\lambda_b E[B(a)].
\]

This is a **proposed estimand**, not the current planner's identified value
function. Units and weights must be declared; reporting the components remains
mandatory even if a scalarization is used. Consent, account ownership, source
rights, accessibility and hard time ceilings are feasibility constraints. A
large predicted benefit cannot buy permission to violate them.

Inference regret is a different target. Holding a stipulated action-effect
model fixed, compare the decision selected from an approximate belief with
the decision selected from its exact reference. This isolates inferential
loss. Policy regret after actions change later histories is a separate
sequential experiment. Mixing the two makes it impossible to tell whether a
model, an action, or additional practice caused an apparent advantage.

## 3. Study A — When can a compound response identify its cause?

**Hypothesis.** Explicit item-to-node structure plus a small number of reviewed
component probes can improve decision-relevant identification over compound
responses alone, at a cost small enough to justify acquiring them.

**Estimands.** For a specified latent-state family, estimate (i) equivalence
classes of states inducing the same observation law, (ii) posterior prediction
error on disambiguating held-out probes, (iii) probability of selecting the
correct target under a fixed action-effect table, and (iv) net value after
charging probe time and any probe-induced learning. Do not interpret an
increase in entropy reduction alone as a useful educational outcome.

Start from the exact pair `(.4,.9)` and `(.9,.4)` with `P(Y=1)=rp` and extend
one assumption at a time: guessing/lapse uncertainty, whole-form retrieval,
correlated root/pattern operations, partial assistance, lexicalized meanings,
and probes that teach. The first artifact should be a theorem/counterexample
ledger specifying the likelihood family and allowable diagnostics. Rank or
Q-matrix conditions from a different diagnosis model must not be imported
without proving the mapping; Gu and Xu's DINA result is a relevant comparison,
not an automatic certificate [R2].

Use three reviewed task families: French coordination, Arabic root–pattern
alternatives, and a Mandarin relation/particle construction. For every item,
reviewers should record plausible alternate solution routes, supplied cues,
assessed modality and the minimum interpretation a response supports. Inter-rater
agreement on graph labels is a measurement result, not proof that the graph
captures a learner's actual mental process.

**Baselines.** A whole-item predictor; independent node marginals; exact joint
inference on bounded components; a flexible response predictor without the
linguistic factorization. Compare all on identical observations before allowing
adaptive diagnostic choice. Then separately compare diagnostic policies under
the same information/time budget.

**Falsification.** Structural attribution fails if indistinguishable states
remain after the proposed probes, attribution changes materially under
plausible alternate solution routes, or improved component prediction never
changes a useful action after probe cost. A decisive negative result should
restrict the graph's allowed evidential use, rather than be hidden by aggregate
response accuracy. Beck and Chang show why predictive fit does not itself
identify latent student knowledge [R1].

**Evidence for a future paper.** A precise new identification statement or
counterexample beyond established models; an independently reviewed task bank;
public synthetic generators; and a preregistered study showing that the
identified contrast predicts a held-out diagnostic or changes an effective
teaching choice. A new graph drawing alone would not suffice.

## 4. Study B — Honest inference under missingness, support and dependence

**Hypothesis.** Explicit support and dependence models improve calibration when
their assumptions are credible; sensitivity-aware reporting protects decisions
when the observation process is not identified.

The current finite production model and the richer Python quadrature research
model are different implementations. Validate each against a matching reference
and state which one generates every result. The production model uses an
authored five-point learner-effect prior and binary node/modality availability;
it does not fit a population hierarchy from private users. The research model
conditions on calibrated item offsets and supplied nuisance mechanisms.

**Estimands and splits.** Log loss and Brier score target a frozen unaided
assessment distribution; bias/coverage target the declared latent quantity;
regret targets a fixed intervention menu. Hold out learners, source clusters,
item families, modalities and future time as separate transfer questions.
Calibration on a held-out item from another cohort does not establish transfer
to an uncalibrated new item. Report all-missing learners, abstentions and
unavailable outcomes. Confidence intervals must use the dependence unit
appropriate to the design, rather than treating repeated learner answers as
independent trials.

Continue the five-seed READS extension with explicit crossed stress factors:
MCAR, MAR conditional on recorded covariates, MNAR sensitivities of both signs,
unknown assistance, repeated source/item effects, correlated scorer errors,
heterogeneous ability and misspecified forgetting. Keep the raw-score/Beta,
hierarchical and joint comparators on the **same first-rater histories**. Extra
rater labels and extra diagnostics belong in distinct information-budget
ablations. The existing wrong-sign MNAR failure is a mandatory regression.

No generic procedure can recover an unidentified missingness mechanism merely
by adding a latent variable. State a recoverability argument for the target or
report sensitivity bounds; the graphical missing-data literature provides a
framework for asking that question [R3]. For an action contrast `Delta(m)`
over plausible mechanisms `m`, return a robust recommendation only when its
sign is stable. Otherwise expose the range, prefer a low-cost defensible
default, or acquire an authorized diagnostic.

**Falsification.** The richer model loses if held-out calibration deteriorates,
nominal intervals undercover materially, conclusions reverse across plausible
missingness/scorer assumptions, or runtime makes a bounded exact reference
unusable. An apparently sharper posterior is not an improvement when it is
more confidently wrong.

**Evidence for a future paper.** Independent calibration data, a benchmark with
well-defined missingness/assistance ground truth or externally justified bounds,
proper uncertainty for fitted nuisance parameters, and transparent failure
regions. For human use, establish construct validity before treating a latent
node estimate as a capability measure.

## 5. Study C — Does morphology pay for itself?

Separate three claims. **A:** the representation reduces complete description
length. **B:** it improves predictive/sample efficiency on a declared natural
task. **C:** it improves learner diagnosis or intervention. The current work
provides an exact code and a useful failure of a broad A claim; its artificial
B task is a mechanism demonstration; it does not establish C.

For A, the primary estimand is held-out total bits per original UTF-8 byte,
including model, grammar, roots, patterns, affixes, exception/ambiguity handling,
metadata and termination. Also report conditional payload length and amortized
model reuse at fixed declared corpus sizes. Reference-codec choices affect
description length; do not mistake verbose JSON overhead for linguistic
structure. Direct generic compression must remain in the comparison. Goldsmith's
MDL morphology work is prior art for this broad framing [R5].

Acquire a permitted natural corpus with explicit MSA/dialect/register metadata,
diacritization and orthography policies. Freeze documents into train/dev/test
before analyzer tuning; use held-out root–pattern combinations, unseen roots,
unseen patterns, lexical exceptions, genre and variety shifts as distinct tests.
Add a modest independently reviewed subset and retain ambiguous analyses rather
than selecting one “gold” decomposition when reviewers disagree. Audit
reference-analyzer licenses and versions independently from corpus rights.

Compare literal UTF-8, byte language models, strong generic compressors,
production BPE/unigram tokenizers, morphological segmenters and hybrid models.
For B, marginalize over alternative analyses when evaluating surface likelihood;
our current Viterbi/codepath loss is not that marginalized quantity. Match total
training tokens/bytes, parameter counts, wall time/compute, initialization and
hyperparameter-search budget, and report any resource that cannot be matched.
Use a model-size/compute Pareto frontier instead of one favorable budget.

**Falsification.** Morphology fails A if its overhead or exceptions eliminate
the saving; it fails B if gain disappears under matched total resources or on
held-out forms/domains. The current negative control already shows that a
compact explicit representation can lose to a generic compressor. Neither
failure logically prevents useful linguistic explanations, but it narrows the
claim about compression or modeling.

**Evidence for a future paper.** Rights-resolved natural data, versioned analyzer
outputs, reviewed ambiguity, at least one genuinely external domain, strong
generic/neural baselines and independently reproducible lossless streams.
Improving the synthetic classifier alone does not meet that standard.

## 6. Study D — Does deciding later help, after charging for it?

Use a factorial timing design so three mechanisms remain distinct:

| Factor | Comparison | Must be held equal |
|---|---|---|
| New information | Deliver with versus without a permitted later signal | Action menu, cancellation, delivery time and any teaching effect of signal acquisition |
| Late content choice | Fix content when prepared versus choose at delivery | Same observed information and cancellation rights |
| Cancellation | Execute an eligible prepared action versus permit cancellation | Information, action-selection timing and costs, subject to learner consent always being respected |

Cancellation cannot be experimentally disabled when it would override a user's
withdrawal. “No cancellation” belongs only in an explicitly permitted synthetic
comparison or an observational decomposition that does not violate autonomy.

**Estimands.** In finite known models, isolate value differences and policy
regret. In a learner study, estimate assignment effects on later unaided
outcomes and burden under the same available wall-clock budget. Make requested
help available in every arm; optional practice is the randomized offer.

Preserve the reference myopic, uncertainty-aware, V1 multi-node, V2 relevance
and three-step stopping comparators, but ensure that an ablation named
“timing-only” shares candidates, likelihoods, utility and information. The
current live planner is an authored priority scheduler, not an identified
causal POMDP solver. The exact stopping reference assumes information-only
probes and now charges terminal-action duration against its supplied total
budget. Discrete delays, changing goals, denied capabilities
and stale sources should be explicit state variables.

The new actual-code comparison already holds histories, graph candidates,
posteriors and 20/50/80-second supplied ceilings fixed across V1, V2 and
one-item V1. Its exact subset comparator finds zero surrogate-search gap on
the small menus, while its declared coverage utility shows a V2 loss after
goal shift. That establishes a reproducible selection sensitivity, not a
sequential learning result. A next simulation must add explicitly varied
action transitions and later outcome measurements instead of treating this
proxy as an identified teaching law. See [PLANNING_EVALUATION.md](PLANNING_EVALUATION.md).

Hamadène and Hdhiri's January 2026 preprint motivates execution-time action
selection in its specified stochastic impulse-control model [R6]. Its
existence result does not prove that Nabu's unknown learner process, authored
rewards or bounded policy is optimal. A continuous-time solver is a later
research object, justified only if variable timing changes a demonstrated
decision problem.

**Falsification.** Late choice fails if its computation/latency cost consumes
its benefit, if the signal does not change the decision, or if causal rewards
are misspecified. Stopping fails if its fewer interruptions merely reduce
useful practice enough to worsen the declared objective. The archived stopping
loss is an expected possible outcome, not a defect to tune away after testing.

## 7. Study E — Multi-node sessions and a consented causal experiment

**Hypothesis.** A coherent multi-node exercise bundle, selected under the
learner's actual goal and time budget, yields better later unaided performance
than a simple multi-node V1 comparator at acceptable burden.

First validate the intervention itself. Qualified reviewers must approve item
loadings, distractors, solution routes, modality, support policy and scoring
rubric. Importing Patrick's table can propose materials once its schema is
known; it cannot silently confer assessment authority. Arbitrary imported
material remains usable for unscored rehearsal while review is unavailable.

For the first real study, use a small, fixed, reviewed task family and a common
12-minute available session, followed by an assessment after **48 actual
hours**. Those values are a proposed design inherited from the working paper,
not completed visits. Randomize consenting learners to V1 versus a preregistered
decision-sensitive policy. Keep source difficulty, permitted help, optional
action cap and assessment opportunity equal. Include time spent preparing,
reading, seeking help and responding, so interventions displace another use
of the session rather than creating free training time.

Choose the randomization unit to limit carryover: participant or disjoint
task-family blocks, with a prespecified analysis for repeated measures.
Estimate the intention-to-treat assignment effect on the primary unaided
target. Report comprehension, recall, production, transfer, burden and missing
follow-up separately. A per-protocol analysis is secondary and needs explicit
assumptions. Record outside practice if learners choose to report it; do not
claim complete measurement of their exposure.

Do not invent a fixed sample size from current synthetic effect sizes. Begin
with a feasibility study to estimate adherence, outcome variance, within-learner
correlation and missing follow-up. Select a minimum practically worthwhile
effect with Hasan, Patrick and relevant educators, then perform an explicit
power/precision analysis with those assumptions. Declare the primary contrast,
missingness sensitivity, multiplicity policy and stopping criteria before
looking at confirmatory outcomes.

**Falsification.** V2 fails if improvement is absent within the chosen precision,
depends on extra time/help, is restricted to assisted immediate answers, or
creates unacceptable friction. Software receipts can establish delivered
actions; they cannot establish comprehension without the outcome measure.

## 8. Study F — Geometry that preserves decisions, if geometry is useful

The supplied Yiqiao Zhong talk is developed in
[LLM_GEOMETRY_RESEARCH.md](LLM_GEOMETRY_RESEARCH.md), which maps its claims to
versioned primary papers and separates posterior decoding, computational
interventions and human learning effects. It proposes a small exact posterior
projection benchmark before any model training, followed by controlled tests
of residual information and verified explicit state. These are research
proposals; their results are not part of the executed evidence above.

Do not assume a sphere, a single scalar progress axis or one shared manifold
for all modalities and languages. The empirical object is a collection of
authorized beliefs, observations and their decision consequences.

Start with a reference representation containing posterior marginals plus the
dependencies needed by the item/action family. Compare it with PCA, a random
projection, a learned predictive embedding and a value-directed embedding at
fixed storage budgets. Vary dimensions before choosing a visualization. Train
on one set of source/learner histories and test on held-out learners, sources,
modalities, times and goal weights.

Define a decision distortion for a declared utility family:

\[
D(C)=E\left[\max_a Q(H,a;g,x)-Q\{H,\pi(C(H),g,x);g,x\}\right].
\]

A small value computed from an authored model means fidelity to that model;
it is not a causal learning result. Evaluate action-value contrasts across
goals/costs, not just reproduction of one frozen action label. Poupart and
Boutilier provide direct prior work on decision-preserving POMDP compression
[R4]; a Nabu contribution must go beyond restating that objective.

Before interpreting geometric language, require these diagnostics:

1. **Held-out predictive validity:** proper scoring rules and calibration after
   compression, including uncertainty and rare failure cases.
2. **Decision validity:** mean and worst-group distortion, action-ranking flips
   near thresholds, changed-goal performance and permission invariance.
3. **Metric stability:** neighborhood overlap and pairwise-distance agreement
   across bootstrap samples, seeds and harmless coordinate rotations.
4. **Topology sensitivity:** repeat at several dimensions/neighborhood scales;
   reject interpretations that depend on one plotting parameter.
5. **Local sensitivity:** finite changes in posterior/action contrasts following
   specified diagnostic outcomes. Tangent vectors are model derivatives, not
   observed cognitive directions.
6. **Reachable sets:** propagate uncertain permitted action/observation models;
   report their assumptions. A line between two observations is a secant, not
   evidence that a learner traveled continuously along it.

**Falsification.** Reject the geometric representation if it is unstable,
destroys calibration, merges states requiring different help, or fails changed
goals despite preserving ordinary prediction. A clear table may remain the
better interface. Visualization polish belongs to Patrick after the
representation earns a useful interpretive role.

## 9. Practical phases and evidence gates

The following resource estimates are planning assumptions, not calendar
commitments or scheduled work.

| Phase | Proposed resources | Deliverable and exit criterion |
|---|---|---|
| 0. Freeze the current claim ledger | 1–2 backend/research days | Reproducible source hashes, complete negative results, full software gate receipt; no changed scientific definitions |
| 1. Review a bounded task family | 1–2 research weeks plus compensated qualified reviewers | Versioned candidate analyses, construct/rubric review and disagreement log; sufficient evidence to score the selected tasks |
| 2. Identify the measurement model | 2–3 research weeks; CPU simulation plus separately authorized calibration data | Exact reference comparisons, sensitivity regions, held-out calibration and runtime bounds; do not promote unidentified latent scores |
| 3. Natural morphology benchmark | 2–4 research weeks after rights/access are resolved; CPU baselines, then budgeted accelerators if justified | Document-level splits, analyzer/version ledger, lossless artifacts and resource-matched prediction frontier |
| 4. Feasibility and confirmatory design | Duration determined by recruitment and real follow-up; explicit consent and review | Feasibility estimates, prespecified effect/precision target and analysis plan; no synthetic time substitutions |
| 5. Confirmatory policy comparison | Determined by the justified sample size and follow-up plan | Common-budget intention-to-treat outcomes, missingness sensitivity, burden and external replication materials |
| 6. Geometry/compression extension | Only after a validated target exists | Stable compressed beliefs preserving held-out decisions across changed goals; retain full reference and failure cases |

Human work requires separate authorization, participant consent and any
applicable institutional review. This document does not recruit, contact,
schedule or enroll anyone. Infrastructure needs remain concrete: controlled
HTTPS, reviewed support configuration, actual native installation acceptance,
verified source rights/variety and independent recovery. Research analysis
must not close those product gates by implication.

## 10. Candidate future papers and the evidence needed

**Candidate 1: decision-relevant identification under supported compound
responses.** A defensible paper would combine a nontrivial identification or
partial-identification result with reviewed tasks, an efficient diagnostic
design and a held-out test of attribution/decision value. Its most useful
negative outcome may be a theorem showing when a proposed graph cannot support
the intended learner claim.

**Candidate 2: representation cost versus diagnostic sufficiency.** The target
would be a reproducible Pareto frontier of representation bits, inference cost,
predictive loss and decision distortion across explicit linguistic structures.
Natural corpus coding and learner diagnosis would be separate experiments,
with their connection tested rather than assumed.

**Candidate 3: delivery-time decisions under uncertain instructional effects.**
A useful contribution would isolate information, action flexibility and
cancellation under matched resources, then validate a narrowly specified
benefit on later unaided outcomes. The simpler policy winning is a scientifically
useful result when the experiment is credible.

These are working directions. No venue acceptance, priority, collaborator
participation, endorsement or human result is asserted.

## Primary references and project evidence

- **R1.** Beck and Chang (2007), [*Identifiability: A Fundamental Problem of
  Student Modeling*](https://www.cs.cmu.edu/~kkchang/paper/BeckChang.2007.UserModeling.IdentifiabilityStudentModel.pdf).
- **R2.** Gu and Xu (2019), [*The Sufficient and Necessary Condition for the
  Identifiability and Estimability of the DINA Model*](https://arxiv.org/abs/1711.03174).
- **R3.** Mohan, Pearl and Tian (2013), [*Graphical Models for Inference with
  Missing Data*](https://proceedings.neurips.cc/paper_files/paper/2013/hash/0ff8033cf9437c213ee13937b1c4c455-Abstract.html).
- **R4.** Poupart and Boutilier (2002), [*Value-Directed Compression of
  POMDPs*](https://papers.nips.cc/paper_files/paper/2002/file/14ea0d5b0cf49525d1866cb1e95ada5d-Paper.pdf).
- **R5.** Goldsmith (2001), [*Unsupervised Learning of the Morphology of a
  Natural Language*](https://aclanthology.org/J01-2001/).
- **R6.** Hamadène and Hdhiri (2026), [*Optimal Stochastic Impulse Control
  Problem with Delay with Actions Decided at the Execution Time*](https://arxiv.org/abs/2601.15803).
- **R7.** Sennrich, Haddow and Birch (2016), [BPE subword baseline](https://aclanthology.org/P16-1162/);
  Kudo (2018), [unigram segmentation](https://aclanthology.org/P18-1007/);
  Kudo and Richardson (2018), [SentencePiece](https://aclanthology.org/D18-2012/).
- **R8.** Obeid and colleagues (2020), [CAMeL Tools](https://aclanthology.org/2020.lrec-1.868/).

Primary source records were checked for this agenda. These references support
their stated methods and problem settings, not the claim that their theorems
apply unchanged to Nabu. The November 19 project paper is an AI-assisted working
paper, retained in `research/arabic_mdl/original/`; its own finite examples and
synthetic results are local project evidence rather than independent external
validation.
