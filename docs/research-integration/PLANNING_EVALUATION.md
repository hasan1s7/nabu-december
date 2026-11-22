# Actual-code planning comparison under matched time ceilings

## Finding and scope

The current research core was called **2,700 times** on **300 fictional
histories** using the unchanged French, Arabic and Simplified Chinese authored
graphs. V2's explicit goal weighting improves the stipulated coverage utility
when the submitted focus matches the evaluator's focus. That advantage reverses
when the evaluator values the next node instead. All three policies have
negative mean utility at the 20-second ceiling under the alternative effect
assumptions. These are reproducible properties of this declared experiment;
they are not measurements of learning or estimates of causal teaching effects.

The complete numerical record is [planning/results.json](planning/results.json),
with a generated [result table](planning/REPORT.md),
[all 2,700 paired rows](planning/cases.jsonl.gz),
[all 300 fictional histories](planning/histories.jsonl.gz), and
[8,100 scoring rows](planning/metrics.csv). The implementation is
[`tools/evaluate_research_planning.mjs`](../../tools/evaluate_research_planning.mjs).

## What actually ran

Every policy calls `runResearchOperation({operation:'plan', ...})` from
[`public/nabu-research-core.js`](../../public/nabu-research-core.js). This runs
the actual joint posterior, actual ladder candidate eligibility and bounded
bundle search, and actual outer intervention planner. The experiment does not
substitute a simplified selector for those components. The graphs come directly
from `researchExamples()` and `analyzeSource()`; their items, loadings, durations,
dependence groups and review statuses remain unchanged. See
[GRAPH_LADDER.md](GRAPH_LADDER.md) and [INFERENCE.md](INFERENCE.md) for their
contracts and limitations.

| Policy | Actual implementation in this comparison | Deliberate constraint |
|---|---|---|
| V1 holistic | V1 ladder need and tier-fit ranking over a multi-node bundle | At most three items |
| V2 explicit goals | V2 ladder need, uncertainty, tier fit, supplied node relevance, frequency and utility weights | At most three items; the outer planner does not apply those weights a second time |
| Myopic | The same V1 item ranking with `maxItems:1` | One item, even when the supplied time ceiling would permit more |

The outer request is explicit practice: `requested:true`,
`requestedAction:'practice'`, an explicit time ceiling, empty permission/burden
overrides, and `allowUnreviewed:true` **only for these marked synthetic fixtures**.
This exercises research planning, not an account API, provider, media player,
delivery transaction or installed client. No account records are read or
written. Every result states `humanEvidence:false` and
`learningEvidenceCreated:false`.

The supplied ceilings are **20, 50 and 80 seconds**. A paired comparison uses
the same graph, synthetic evidence, as-of timestamp, posterior, goal and
candidate eligibility. The same supplied ceiling is an opportunity constraint;
actual selected duration may differ. Myopic intentionally leaves unused time.
It is therefore a useful one-item comparator, not an equal-dose or equally
powerful optimizer. Its regret is reported against both a common three-item
oracle and a separate one-item oracle.

The full graphs contain seven, nine and seven items, respectively. All evidence
timestamps are within minutes of the planning timestamp. One-day delayed checks
are consequently ineligible, leaving at most **eight eligible items**. There is
no fabricated delayed retention outcome. A zero-second budget is separately
tested and produces the empty bundle for all three policies.

## Fictional histories and heterogeneity

The fixed seeds are **20261120, 20261121, 20261122, 20261123 and 20261124**.
For each seed, the generator creates 20 fictional profiles on each of the three
graphs. Each profile has four to eight response records, generated once and
reused across all three ceilings and policies. The total is
`5 × 20 × 3 × 3 × 3 = 2,700` planning calls. The three scoring worlds evaluate
the same selections; they do not create additional histories or planning calls.

Each profile has a continuous probability for every scoped node and modality.
A shared component, node-specific noise, modality penalties and four profile
types introduce correlated and specialized performance. The types include a
focus-node specialist, a production specialist and alternating strong/weak
nodes. Values are clipped to `[.04,.96]`. They are synthetic response propensities,
not quantities identified from the generated observations. Their continuity
deliberately differs from the production filter's finite binary state model.

Responses use the authored item's guess/lapse values and a conjunction of the
loaded component probabilities, with recorded support where applicable. Ten
percent missing responses and ten percent unknown-assistance records are drawn
independently. Unknown assistance is recorded without asserted aid amounts;
the production model handles it under its own conservative contract. This
generator is not a natural-language task evaluator or a validated account of
dependence, scorer error or missingness.

The learner's focused node has supplied relevance 9; other nodes have .15.
Frequency weights vary from 1 to 6 and utility weights from .6 to 1.4. A profile
also receives one of four effect multipliers `[.7,1,1.3,1.6]` and time prices
`[.0015,.002,.003,.004]` utility units per second. All hidden probabilities and
evaluation coefficients are saved with the raw rows. They are **not provided to
the planning algorithm**. Their hashes, the evidence hashes, and the candidate
and posterior hashes make the pairing inspectable.

## Two different objectives

### The planner's declared ranking surrogate

The ladder returns a contribution for each loaded node-modality. Its bundle
objective sums those contributions, discounting repeated coverage of the same
node-modality by a factor of `.35` for each previous occurrence. V1 and V2 use
different contribution formulas, documented in their code and
[GRAPH_LADDER.md](GRAPH_LADDER.md). These are authored priority units. The current
implementation explicitly leaves causal learning gain unidentified.

The evaluator independently enumerates every feasible subset of the small
eligible menu, including the empty subset, under the supplied duration ceiling,
dependence-group restriction and the policy's own item cap. It evaluates the
returned contribution values directly, without calling or reproducing the
beam-search selector. The largest observed difference between the exact
surrogate maximum and the actual selected surrogate value was **zero**.

That result checks the bounded search on these menus. It does not establish
global optimality on larger menus, validate the ranking formula, or show that
maximizing it teaches best. In particular, there is substantial regret under
the separate evaluator below despite zero surrogate-search gap.

### The declared coverage and cost evaluator

For a selected item `i`, the authored effect coefficient is divided across its
loading weights. A loading contributes in proportion to its focused-node
weight, unmet hidden probability, profile effect multiplier and a `.45` repeat
discount for previous coverage of the same node-modality. Items are evaluated
in stable item-ID order. The definition is:

\[
U(S)=\sum_{i\in S}\sum_{\ell\in L_i}
 w_{n(\ell)}(1-\theta_{n(\ell),m(\ell)})
 e_i h\,\frac{a_\ell}{\sum_{k\in L_i}a_k}
 (.45)^{c_\ell}
 -\lambda\sum_{i\in S}t_i-.015|S|.
\]

Here `a` is the authored loading weight, `h` the profile multiplier, `c` the
previous coverage count, `t` the item duration, and `λ` the profile time price.
This formula is a deliberately transparent coverage proxy. The word “effect”
names a stipulated coefficient; there is no simulated post-action skill update
or measured learning effect. A count of covered nodes is not mastery.

| Item family | Baseline coefficient |
|---|---:|
| Supported interpretation | .12 |
| Unassisted recognition | .20 |
| Contextual retrieval | .30 |
| Varied production | .40 |
| Construction substitution | .35 |
| Cross-context transfer | .25 |
| Delayed check | .30; ineligible in this experiment |

Three declared worlds use this same formula:

1. **Aligned focus:** the evaluator's focus is the supplied focus. “Aligned”
   refers to this agreement; the evaluator still differs from the planner's
   surrogate and does not reproduce its frequency/utility multipliers.
2. **Goal shift:** the next scoped node becomes the evaluator's focus while
   the original submitted goal and selected items are held fixed. This is
   sensitivity to evaluating the wrong goal. It is not a test of changed-goal
   delivery authorization; the actual service separately rechecks currentness.
3. **Alternative effects (`wrong_effects`):** recognition coefficients are
   multiplied by `.08`, and recall/production coefficients by `1.8`. This asks
   how conclusions change under a different unvalidated action-effect law.
   The planning code does not claim to have estimated either law.

For each world the exact reference enumerates the same feasible bundles,
permits at most three items and knows the stipulated hidden probabilities,
goal and coefficients. It can choose no intervention, whose utility is zero.
Regret is its maximum utility minus the selected utility. This deliberately
strong oracle is conditional on the invented model. Its access to hidden
quantities is not an achievable real-world information advantage claimed for
Nabu. Own-item-cap regret is also retained for the one-item comparator.

## Results, including reversals and losses

Intervals are two-sided Student-t intervals across **five seed-level means**
using four degrees of freedom. Paired contrasts first subtract within a seed.
The fictional learners, languages, budgets and policies inside a seed are not
treated as independent replicates. These intervals describe this generator;
they are not population confidence intervals for learners or languages.

| Scoring world | V1 mean utility | V2 mean utility | Myopic mean utility | V2 minus V1, 95% seed interval |
|---|---:|---:|---:|---:|
| Aligned focus | .45322 | .59261 | .13994 | **.13938 [.11056, .16820]** |
| Goal shift | .68580 | .56081 | .20172 | **−.12499 [−.14078, −.10920]** |
| Alternative effects | .59861 | .76252 | −.03094 | **.16391 [.11525, .21258]** |

The goal-shift result is an explicit counterexample to reading the aligned
result as robust policy superiority. V2 allocates toward the supplied focus;
that choice loses when the evaluator rewards a different focus. In the
alternative-effect world V2 still exceeds V1 overall, so that particular
stress does not reverse their ordering. However, **all three policies score
−.05125 on average at the 20-second ceiling**, where their selected bundles
coincide. No intervention's zero utility is better on average there. Across
all ceilings in that world, 59.9% of V1, 52.0% of V2 and 97.8% of myopic rows
have negative utility. Requested practice is fulfilled by the actual code;
this retrospective unvalidated proxy does not authorize refusing a request.

| Supplied ceiling | V1 aligned utility | V2 aligned utility | Myopic aligned utility |
|---|---:|---:|---:|
| 20 seconds | .13562 | .13562 | .13562 |
| 50 seconds | .39416 | .59055 | .14210 |
| 80 seconds | .82989 | 1.05165 | .14210 |

The average selected durations are **47.58 seconds V1, 47.24 seconds V2 and
20.36 seconds myopic** across an equally weighted mixture of the ceilings.
Aligned-focus mean distinct node-modalities covered are 6.466, 6.323 and 4.256.
V2's weighted utility advantage is therefore not a claim that it touches more
nodes. The coverage and time figures are part of the same synthetic report.

Common-oracle regret in the aligned world is **.44268 for V1, .30330 for V2 and
.75596 for myopic**. Myopic's own one-item-oracle regret is **.53705**: its loss
is not solely the three-item comparator's larger menu. These figures quantify
disagreement with the specified evaluator, not missed human learning.

## Verification and reproducibility

From the repository root, with Node and no added dependencies:

```sh
node --test tests/research-planning-evaluation.test.mjs
node tools/evaluate_research_planning.mjs --output /tmp/nabu-planning-reproduction
```

The output directory must be new or empty, preventing accidental overwrite of
the recorded result. The complete run took **10.653 seconds** in the recorded
environment. The five focused tests pass. They check actual paired graph/
posterior/evidence inputs, ceilings and one-item caps, zero-budget behavior,
exhaustive dependence constraints, immutable sensitivity inputs and deterministic
seeded rows. The run also rejects source changes while it executes.

| Recorded object | SHA-256 |
|---|---|
| Uncompressed `cases.jsonl` | `a4a7a27194e49daa0b9191dc0ab79f5685316271e939caf6f8b6c1f55afb61f6` |
| Uncompressed `histories.jsonl` | `888b5c425655cd91aa76e64883c1e253141c99d71eaa1b8997930243bc837a78` |
| Evaluator source | `f3e45b68d25806ea8cb06c28a1da4661556fe357a8f07f174b1194f19dbeec53` |
| Actual research core source | `2ddda5e2e40684fc7019268bfde67deb19aa5ccd7db9045a76e87dd9da926e56` |

`results.json` includes the source hashes for every `public/nabu-*.js` module,
Node/platform details, runtime, formula constants, all summary intervals and
invariant receipts. Runtime is environment-dependent; seeded raw records are
deterministic for the recorded implementation. A later source change requires
a new run and a new receipt before claiming these results for that source.

## Evidence boundaries and next experiment

This comparison isolates one actual planning decision on a common history.
Selected actions are never applied to change the next history. It cannot
estimate the performance of a sequential teaching policy, delayed retention,
transfer, listening or speaking competence, learner burden in practice, or
real population effects. The three authored graphs are illustrative fixtures,
not reviewed assessment coverage for three languages or all twelve registry
languages. The live software's consent, account isolation, currentness and
preparation/delivery constraints require their separate integration tests.

The prior **14,400-case equal-training-time simulation** remains a different
experiment. The recovered **original common-opportunity media/stopping
simulation** also remains separate: its stopping policy lost to the reference
myopic comparator on the stated utility, and intervention time did not displace
media in that simulator. Neither is pooled into the new 2,700 calls, renamed
as a new-policy result, or used as human evidence. The primary-paper
reproduction and negative codec findings remain documented in
[ARABIC_STUDY.md](ARABIC_STUDY.md).

A next sequential simulation must specify and stress-test action transitions,
opportunity costs and later unaided measurements before claiming learning
benefit. A real study needs independently reviewed tasks and a preregistered,
consented comparison with later unaided outcomes and matched available time.
The hypotheses, estimands, falsification criteria and resource phases are in
[RESEARCH_AGENDA.md](RESEARCH_AGENDA.md).
