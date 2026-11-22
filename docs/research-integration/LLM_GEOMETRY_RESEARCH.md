# Yiqiao Zhong talk: geometry evidence and a Nabu research extension

**Status:** source-grounded research proposal, prepared 20 November 2026 (America/New_York).
This appendix responds to the supplied talk abstract. It identifies two papers
matching its three substantive claims, plus a related earlier paper. The talk's
recording, date and venue have not been independently identified. No model
training, new geometry implementation, learner study or production change was
performed for this appendix.

The useful connection is a testable question: **which representation preserves
the uncertain state needed for the next decision?** A visually simple embedding
is insufficient evidence. The experiments below keep prediction, internal
computational effects, and effects on human learning as separate estimands.

## 1. Primary sources and the claims they support

The author's [official publication list](https://pages.stat.wisc.edu/~zhong35/publications.html)
links the following papers. Versioned URLs fix the material examined.

### P1 — Task vectors, posterior coefficients and novel tasks

**Hao Yan, Haolin Yang and Yiqiao Zhong. _Task Vector Geometry Underlies Dual
Modes of Task Inference in Transformers._** First submitted 5 May 2026;
examined v2, 7 November 2026.
[Abstract](https://arxiv.org/abs/2605.03780v2) ·
[Full text](https://arxiv.org/html/2605.03780v2) ·
[Author-linked code](https://github.com/ezyhdxm/mini-ICL).

Experiments use synthetic dice, noisy linear regression and Markov mixtures.
Sections 4.1–5 compare activation-space task coefficients with known Bayesian
posteriors; these are not weight-space task vectors.

Theorem 1, formalized as Theorem 3 in Appendix B.2, is conditional expressivity:
posterior-aligned states, a LayerNorm-free transformer, shared centering,
independent uncentered anchors and positive transition probabilities permit
two appended blocks to approximate Bayesian prediction. It does not prove
training finds that construction.

Theorem 2, formalized by the packing result in Appendix B.4, requires bounded
representations, regular decoding and sufficient local predictive dimension;
it can force departure from a small task subspace, **not orthogonality**.
Near-orthogonality receives empirical and intervention evidence in Section 6.
Section 7 supplies a planted-Dyck failure boundary. Pretrained-persona results
lack an oracle posterior and are explicitly qualitative (Section 6.2).

### P2 — Counting with a trace and an evolving internal state

**Liang Twist Shan, Tianyu Hu, Hao Yan and Yiqiao Zhong. _Targeted Retrieval,
Compact Representations: How CoT Reasoning Improves Long-Context Counting._**
First submitted and examined v1, 30 September 2026.
[Abstract](https://arxiv.org/abs/2609.38958v1) ·
[Full text](https://arxiv.org/html/2609.38958v1) ·
[Author-linked code](https://github.com/Twist-Shan/CoT_NIAH_Counting).

This is an empirical counting study, not a general reasoning theorem. Twelve
comparison groups motivate mechanistic work chiefly on Qwen3-8B and
Gemma-4-E4B. Enumeration accompanies targeted retrieval and more separable
counter states; compactness here is not a measured storage or MDL saving.

Sections 3–4 distinguish regression from interventions: readable count
directions did not reliably steer answers, while head ablations, state
transplants and trace removal support computational roles. Unnumbered traces
address the explicit-number cue. Section 5 adds controlled small-transformer
experiments.

Section 6 acknowledges that transplanted states carry record content as well
as count, leaving the precise update circuit unresolved. Parsed-trace
selection, task specificity and checkpoint differences limit generalization.
Neither accurate counting nor a successful transplant establishes human
learning effects or universal faithfulness of generated reasoning.

### P3 — Related earlier geometry work, a separate result

**Haolin Yang, Hakaze Cho, Yiqiao Zhong and Naoya Inoue. _Unifying Attention
Heads and Task Vectors via Hidden State Geometry in In-Context Learning._**
First submitted 24 May 2025; examined abstract for v2, 18 October 2025.
[Primary record](https://arxiv.org/abs/2505.18752v2).

This classification-focused paper links early separability and later alignment
of query states to attention heads and task vectors through layer analysis and
ablation. It is useful context, but is not the source of P1's posterior and
novel-task results or P2's counting results. Its full proof and experiment
details were not audited for this appendix.

## 2. Define the Nabu objects before borrowing the analogy

Nabu already has distinct objects that should remain distinct. Their contracts
are documented in [GRAPH_LADDER.md](GRAPH_LADDER.md),
[INFERENCE.md](INFERENCE.md) and [RESEARCH_AGENDA.md](RESEARCH_AGENDA.md).

| Object | Meaning for the proposed study | What must remain explicit |
|---|---|---|
| Source analysis | A versioned set of linguistic candidates and relations | Exact source revision, UTF-16 spans, uncertainty and provenance |
| Learner belief | A distribution over specified node/modality variables under a supplied measurement model | Joint dependence, support, scorer assumptions, time and unidentified components |
| Representation | A proposed encoding of that belief and its relevant context | Decoder, storage cost, scope of validity and residual error |
| Controller state | Belief plus current goal, source, permissions, capabilities, time and pending actions | Eligibility and actual execution state |
| Observation ledger | Immutable records of what happened | Identity, dependencies, assistance, receipt and version references |

An activation coefficient in a language model is not automatically the
probability that a learner understands an Arabic root. A source analysis is
also not evidence that its reader knows the analyzed constituents. Any mapping
between these objects needs a named measurement model and held-out checks.

A probability vector belongs to a simplex because its entries are nonnegative
and sum to one. This fact does not imply that all Nabu states lie on a sphere,
that Euclidean proximity measures pedagogical similarity, or that a
two-dimensional drawing exposes the true learning process. Constraining fitted
coordinates to a simplex does not by itself make them calibrated posteriors.

The research target should therefore be **decision fidelity under uncertainty**,
with geometric simplicity treated as a possible means. Do not normalize away
confidence, residual magnitude, source identity or the distinction between
recognition, recall and production to obtain a convenient picture.

## 3. Three falsifiable Nabu hypotheses

### H1 — A smaller representation can preserve the required belief queries

Let `H` be an authorized, versioned history, `x` the current product context,
`z` the specified joint latent state and `b_H(z)` its reference posterior. Let
`C` encode this posterior and let `D` reconstruct a distribution or answer a
declared family of queries. For an item `j`, the predictive query is

\[
p_j(b_H)=\sum_z P(Y_j=1\mid z,j,\text{support})b_H(z).
\]

For a declared action model, compare the best feasible reference action with
the action chosen using the encoding:

\[
R_C(H,g,x)=\max_{a\in A(x)}Q(b_H,g,x,a)
-Q\bigl(b_H,g,x,\pi(C(b_H),g,x)\bigr).
\]

The final evaluation uses the reference belief on both terms. Evaluating the
chosen action only under the compressed model could conceal its own errors.
The goal `g`, costs and feasible set must vary; reproducing one frozen action
label is too weak a target. An authored `Q` measures fidelity to an authored
model and cannot establish a causal teaching benefit.

**Prediction:** at a prespecified storage budget, some encodings preserve the
needed item predictions and action contrasts better than variance-only or
random projections. **Rejection:** a candidate loses calibration, merges
histories requiring different actions, fails after a goal change, or saves
no space after including its decoder and metadata.

The existing finite example already exposes a necessary check: after one
noiseless conjunctive failure from independent `.5` priors, the two marginals
are `1/3`, while joint success is zero. Multiplying marginals predicts `1/9`.
A representation that drops this induced dependence cannot preserve that
prediction. This is an exact model example, not a learner finding; see
[INFERENCE.md](INFERENCE.md).

### H2 — Residual information can flag a missing task distinction

Fit a candidate subspace using only declared development task families. On
new histories, measure the information left outside it and test whether that
information improves prediction or selects a useful diagnostic. Separate
held-out combinations of known nodes from genuinely absent nodes, changed
rubrics, modality shifts, source revisions and ordinary measurement noise.

**Prediction:** residual features contribute held-out information beyond
known features and nuisance covariates for at least one declared shift.
**Rejection:** their apparent benefit disappears after controlling for text
length, tokenization, source identity, assistance or noise; or a same-rank
random feature set performs equally well.

Orthogonality is an optional measured property, not the definition of novelty.
A residual is orthogonal by construction to the fitted projection subspace;
that algebra alone says nothing about its semantic role. Furthermore, angles
depend on the metric: general rescaling can change them while leaving
recoverable information intact. Report unwhitened and declared-whitened
analyses, rank, conditioning and random-subspace controls. If a new observation
falls outside the graph's supported analysis or scoring model, preserve it as
unresolved. Residual magnitude cannot authorize invented nodes, scored
successes or automatic mastery.

### H3 — Explicit verified state reduces avoidable reasoning errors

For a future bounded assistant experiment, compare a full history with a
compact, independently checkable ledger of source references, admitted
observations, support, pending actions and current constraints. Make every
state field reconstructible from a receipt or an explicit model assumption.
This is a proposed software interface for public facts and state, not a demand
to capture hidden internal reasoning.

**Prediction:** the ledger reduces omissions, duplicate evidence, incorrect
source attachments or invalid action selection at a matched resource budget.
**Rejection:** improvement disappears when extra computation is matched, the
ledger introduces unverifiable conclusions, or corrupted state is accepted
without detecting inconsistency. Better administrative reasoning does not
establish a better teaching policy.

## 4. Smallest useful experiment: an exact posterior projection benchmark

**Proposed only; not run here.** This experiment needs CPU enumeration and
small linear algebra, not transformer training. It extends the finite
references already documented in [INFERENCE.md](INFERENCE.md) and the geometry
study in [RESEARCH_AGENDA.md](RESEARCH_AGENDA.md).

### 4.1 Reference process and frozen observations

Use two binary components `r,p` in one modality, with four states
`00,01,10,11`. These are formal labels; the rich Arabic fixture remains
linguistically unreviewed. Use three known diagnostic likelihoods:

\[
P(Y=1\mid r,p,j_r)=0.1+0.8r,\quad
P(Y=1\mid r,p,j_p)=0.1+0.8p,\quad
P(Y=1\mid r,p,j_{rp})=0.1+0.8rp.
\]

The `.1` guess/lapse values are stipulated, not estimated. Enumerate every
ordered history of up to four item/outcome pairs. For each fixed prior there
are `1+6+36+216+1296=1555` histories. Weight aggregate scores by the declared
sampling policy and likelihood, and also report worst-case errors; uniform
counting of history strings is a separate estimand.

Include asymmetric independent priors and correlated priors. In particular,
compare equal mass on `00/11` with equal mass on `01/10`: both have `.5`
marginals, but compound success probabilities differ. Add separate stress
blocks for a fully supplied answer, one supplied component, unknown support,
duplicate/dependent records and missing scores, using the current admission
contracts. Keep these blocks outside the clean measurement comparison so a
change in evidence admission cannot masquerade as a better encoder.

The four-state posterior is an explicit analytical reference. This proposal
does not claim the current public snapshot API exports an unrestricted joint
probability tensor. Its existing marginals and item predictions can serve as
cross-checks in configurations supported by the current model.

### 4.2 Encodings and fair accounting

| Comparator | Stored variable part | Purpose |
|---|---|---|
| Full reference | Three free posterior coordinates | Exact comparison target |
| Marginals | `E[r], E[p]` | Expose lost dependence |
| One predictive score | `E[rp]` | Expose loss of diagnostic/action distinctions |
| Query-complete coordinates | `E[r], E[p], E[rp]` | Exact invertible control for this two-bit model |
| PCA | One or two coordinates, with frozen basis and decoder | Variance-preserving comparator |
| Random projection | Same dimensions and decoder class | Geometry-independent comparator |
| Query/value-directed projection | Same dimensions and fitting budget | Candidate optimized for prespecified query contrasts |

The query-complete control uses three dimensions, so it demonstrates a change
of coordinates, not compression. Its inverse is
`b11=E[rp]`, `b10=E[r]-E[rp]`, `b01=E[p]-E[rp]`, and
`b00=1-E[r]-E[p]+E[rp]`. These exact relations also catch coordinate-order bugs.

Charge for basis matrices, decoder, quantization, node ordering, model version
and source metadata. Specify the number of stored histories over which shared
cost is amortized. Report absolute bytes as well as dimensions. Fix the
decoder family and tuning budget across candidates; report projection to a
valid probability simplex as a separate transformation and measure errors
both before and after it.

### 4.3 Split, decisions and measurements

Freeze development priors and complete history trees before fitting. Hold out
other prior values, correlated priors and entire diagnostic schedules; do not
scatter prefixes of the same generated history between train and test. Choose
dimension, regularization and any layer/basis using development data only.
Use a separate challenge set with a different guess/lapse regime to measure
model misspecification rather than silently changing the reference truth.

For a decision calculation, declare three terminal actions: no lesson, a root
lesson and a pattern lesson. One illustrative kernel changes an unknown target
component to known with probability `.25`; a lesson costs `.005`. Those values
are supplied simulation assumptions. Vary goal weights on root, pattern and
compound success, costs and budgets. Include a hard zero-time case. Keep
source validity, permissions and capability checks explicit outside the
compressed numerical state. A representation must never turn an infeasible
action into an available one.

Run two distinct comparisons. First, feed every encoder the identical
observation histories to isolate representation error. Second, if the first
comparison passes, evaluate closed-loop diagnostic choices under the same
available opportunities, action durations and declared response kernels.
Changes in selected observations belong to the policy comparison, not the
inference-only result.

Report posterior total variation when a distribution is reconstructed,
maximum item-probability error, proper predictive scores, action-value error,
regret, changed-goal failures, worst-case failures and complete byte cost.
Retain confidence and dependence diagnostics; an attractive scatterplot is
only an illustration. Random projections need fixed seeds and their entire
range of outcomes. Exhaustive finite evaluation needs no invented learner
population confidence interval.

Suggested preregistered engineering criteria are exact-control errors below
`1e-12`, maximum query error at most `.01`, and maximum regret at most `.005`
for the declared goal/cost grid. These are proposed model-fidelity tolerances,
not educational thresholds. A compressed candidate is acceptable only if it
also reduces complete stored bytes. Publish failures even if no candidate
passes. No result from this benchmark validates the assumed action kernels.

## 5. Follow-up model experiments, only if the finite test warrants them

These are proposed extensions requiring a separate resource decision. They do
not change the production product or imply that Nabu needs a language model
trained from scratch.

### 5.1 Separate decoding from computational intervention

Begin with a task generator having known latent tasks, prior and likelihood,
so an oracle posterior exists. Freeze a model, prompts, task mixtures and
evaluation families. First estimate task/token effects and regress hidden
states onto known beliefs on development data. Test coefficient calibration,
predictive accuracy and residual information on untouched task families.
Label this phase **observational decoding**.

Then, separately, replace or remove proposed components and measure output
changes. Include unchanged-state shams, layer-matched and same-rank random
directions, matched perturbation norms, wrong vertex assignments, and controls
that preserve token/content features. Select directions and intervention
strength without using test outcomes. Report both intended-task effects and
collateral errors; a large perturbation that damages every task is weak
evidence for a specific mechanism.

A selective intervention effect supports a role in the tested model's
computation. A good regression without a selective effect establishes
readability only. Neither result identifies an effect of instruction on a
human learner. Failure of one linear intervention also need not prove the
information unused: decoder mismatch, nonlinear coding and intervention
distribution shift remain alternative explanations to test.

### 5.2 Test explicit state with verifiable intermediate outputs

Use synthetic source/evidence records, with ground truth for which observations
are admissible and which actions are feasible. Compare full history, a
verified state ledger, an equally sized irrelevant ledger, a deliberately
corrupted ledger and a history-plus-extra-compute control. Randomize record
order, duplicate appearances, interruptions, source corrections and goal
changes. Score evidence inclusion, source attribution, duplicate rejection,
feasible-action selection and final answer accuracy separately.

Freeze the checkpoint and decoding policy. Charge all state construction,
verification, generated tokens, calls and elapsed computation. If total compute
cannot be matched, report the accuracy/cost frontier instead of claiming a
pure state-representation effect. For a black-box model, use checkable record
IDs and state fields; make no activation-mechanism claim.

A compact correct ledger may legitimately contain more usable information than
a lossy prose summary. Measure that information difference and reconstruction
errors. Otherwise, gains could come from better preprocessing rather than the
proposed representation geometry.

## 6. Integration and acceptance boundary

This appendix adds three precise research questions to the existing program:
preserve posterior queries and changed-goal decisions; test whether residual
information exposes unsupported task distinctions; and evaluate verified
explicit state under controlled costs. Its immediate deliverable is the
experiment specification above.

The typed graph remains a representation of sources and claims. The inference
model remains a bounded, explicit statistical model. The ladder remains an
authored scheduler whose priorities require independent validation. Existing
evidence counts, observation identities, account isolation and source revisions
must survive any future encoding experiment unchanged.

Before claiming a production benefit, require a useful target, a complete
resource comparison, held-out failures and a reproducible artifact. Before
claiming human benefit, require reviewed measurements and an independently
designed, consented causal study with genuinely later unaided outcomes. The
talk and these papers provide hypotheses and methods for testing them; they
do not establish a spherical model of cognition, optimal Nabu teaching, or
validated learning gains.
