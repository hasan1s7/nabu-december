# Days Two and Three: research implemented and tested

Executed 19 November 2026. All evaluation learners, tasks and outcomes below are synthetic. This work does not establish a human learning effect.

## What is connected to the product

The shared Circuit calls `chooseAdaptiveAction` from `public/nabu-decision-analysis.js`. It can select already eligible contextual help after recorded unaided difficulty, distinguish a strictly matched written/audio contrast or same-task support contrast, and propose an executable bridge after repeated difficulties at a chosen boundary. Exact targets, language/variety, source/version, task demand and recorded cues must match before Nabu describes a contrast. A different prompt or unrelated target produces only a generic observed-difficulty explanation. The delivered support belongs to the failed authored task. Explicit requests, selected directions, capabilities and available time remain constraints. Old difficulty outside the authored seven-day window requests fresh evidence rather than becoming a current diagnosis. The source/task help, practice support events and return route are the same user-facing workflow.

This is an authored, bounded support-routing policy. It is not an estimated causal learning controller. The conditional response model and its Day One 0.65 challenge-target comparator are retained. The exact finite diagnostic engine is available and verified, but hypothetical latent root/pattern profiles are not silently assigned to production learners.

## Exact computations

The two equally likely root/pattern types are (0.40, 0.90) and (0.90, 0.40). Conditional operation independence gives compound accuracy 0.36 in either type; multiplying the population marginal means instead gives 0.4225. A teaching effect of 0.25(1-q) is an assumed law in this toy. Targeting the weaker component gives raw gain 0.135; targeting the stronger gives 0.010. Subtracting the common cost 0.005 yields oracle-informed value 0.130, merged-information value 0.0675, and value of perfect type information 0.0625 (called regret relative to that oracle). This is not measured regret from the separate factorized-posterior comparator.

The noisy diagnostic has likelihood rows (0.72,0.18), (0.18,0.72), and (0.10,0.10). Its informative branches produce posterior type probability 0.80; its inconclusive branch leaves the prior unchanged. Expected decision value before diagnostic cost improves by 0.03375. A cost of 0.01 makes it worthwhile under those assumptions; 0.04 does not. A separate case learns information without changing the available terminal action, so information gain is positive while decision value is zero. None of these quantities is an observed teaching effect.

Five fixed-history comparisons feed the same admitted observations to the operational exact updater, independent full-history enumeration, and an approximation that projects to independent marginals after each update. Maximum exact numerical error is 3.89e-16. Factorization changes posterior and compound predictions. In these five specified terminal-choice cases, it does not change the selected action. This negative finding is retained; posterior disagreement alone is not proof that joint inference improves product decisions.

### Waiting can change the available decision

A separate invented example uses two equally likely types. Action A succeeds
with probabilities (0.9,0.3), action B with (0.3,0.9), and a signal identifies
type correctly with probability 0.75. A success is worth 0.20 utility units;
action cost is 0.03 and waiting discounts utility by 0.95. Choosing now gives
0.6×0.20−0.03=0.090. Waiting for the signal before choosing gives
0.95×(0.75×0.20−0.03)=0.114. If the signal arrives only after the final choice,
waiting gives 0.95×(0.6×0.20−0.03)=0.0855, so acting now wins. Lowering the current
cost to 0.005 also reverses the first decision: acting now is worth 0.115.
The signal changes action selection; it does not itself cause learning. These
four values and both decision reversals have explicit automated assertions.

## Matched-time simulation

Command: `node tools/evaluate_days23.mjs --output docs/days23-evaluation`. Seed: 20261120. Each of fifteen scenarios contains the same 192 synthetic learners for five policies, producing 14,400 policy/learner cases. Every policy has 600 available training seconds. Explanations, player use represented by synthetic durations, practice responses and transitions consume that budget; dropout and unused time remain explicit. The separate held-out assessment is common to policies and outside the training budget.

The generator has six concept probabilities, learner heterogeneity, source repetition/novelty, incidental learning, an assumed practice effect, uncertain/assisted/missing responses, scorer disagreement, correlated repeats, provider failure and two simulated days of forgetting. Policies cannot inspect the true knowledge vector. Keyed random draws use learner, concept, segment and episode identities so evaluation order or another policy consuming more draws does not change unrelated potential cases.

The stopping comparator uses one-step expected retention gain versus continuation to a later boundary. Its modeled half-life is six days; actual half-lives vary, and deliberate shifts break its assumptions. It is an experimental comparator, not a claim to reproduce the full production router or solve infinite-horizon control. The Day One comparator reuses the authored squared-distance criterion on the common synthetic menu.

### Utility units

`retention = mean(q_1(48h), ..., q_6(48h))`. Interruption costs are authored per-concept probability-equivalent costs. `netUtility = retention - sum(interruptionCosts)/6`. The same per-concept scale is used for the stopping calculation before normalizing to a mean. Information bits are never added to learning probability. Measured prediction error, time, retention, coverage and burden remain separate outputs.

### Every comparator in the reference scenario

| Policy | Mean latent 48-hour retention | Net utility | Brier score | Optional interventions |
|---|---:|---:|---:|---:|
| requested_help_only | 0.374084 | 0.374084 | 0.240009 | 0.00 |
| fixed_rule | 0.395155 | 0.366417 | 0.244094 | 6.27 |
| uncertainty_aware | 0.401285 | 0.379589 | 0.243609 | 7.94 |
| day_one_target | 0.400863 | 0.379167 | 0.242828 | 7.94 |
| stopping | 0.401252 | 0.379038 | 0.247496 | 8.01 |

The uncertainty-aware heuristic has higher reference net utility than the
stopping comparator. The stopping comparator also has worse Brier score than
the requested-help baseline. Prediction, retention and burden answer different
questions; the reference run does not establish stopping-policy superiority.

### Selected stress results

| Scenario | Requested-help-only retention | Stopping retention | Stopping interventions | Stopping reading seconds | Paired net-utility difference |
|---|---:|---:|---:|---:|---:|
| reference | 0.3741 | 0.4013 | 8.01 | 414.9 | +0.0050 [+0.0042, +0.0057] |
| high_interruption_cost | 0.3741 | 0.3741 | 0.00 | 566.1 | +0.0000 [+0.0000, +0.0000] |
| ineffective_teaching | 0.3588 | 0.3489 | 8.01 | 413.9 | -0.0322 [-0.0328, -0.0315] |
| cost_misspecified | 0.3741 | 0.4026 | 8.39 | 407.5 | -0.0449 [-0.0462, -0.0437] |
| informative_dropout | 0.3741 | 0.3892 | 6.88 | 348.2 | -0.0038 [-0.0060, -0.0017] |
| irrelevant_prerequisite | 0.3741 | 0.3607 | 8.01 | 414.1 | -0.0356 [-0.0365, -0.0347] |
| unreliable_provider | 0.3741 | 0.3929 | 8.37 | 440.8 | +0.0004 [-0.0003, +0.0012] |

The stopping policy abstains when modeled interruption costs are high. It loses
when teaching is ineffective, costs are underestimated, the prerequisite teaches
outside the goal, or dropout erases enough opportunities. The provider-failure
interval includes zero; it is neither an established win nor loss under that
synthetic case. Paired intervals describe Monte Carlo sampling variation in the
specified population, not uncertainty about whether the assumptions fit people.

#### Independent review corrections retained in version 2

- Failed delivery incurs its actual four seconds of synthetic effort plus two
  transition seconds, with a separately authored annoyance cost. It no longer
  incurs an 18-second successful-delivery effort cost.
- Goal change and capability loss have separate scenarios and staggered changes
  in the combined scenario, so one constraint cannot hide the other.
- `within_goal_misdirection` teaches another equally rewarded concept;
  `irrelevant_prerequisite` instead teaches an outside-goal concept with assumed
  zero transfer. Its learning is reported separately and earns no goal reward.
- Dependent-response admission uses observable predeclared exercise-family IDs,
  never the simulator's hidden correlation draw. Missing outcomes, unknown
  assistance and excluded repeats are checked against the full posterior vector
  before/after update. Across this run the respective checked row counts are
  5,584, 7,787 and 1,494; these counts can overlap.
- Every policy gets the same 600-second available budget. All charged categories
  and dropout/unused time are preserved. The estimator has no latent-state access
  and does not propagate an assumed learning transition after teaching. This is
  a deliberate simplification, not a validated learning model. A goal change
  suppresses practice; the reported retention still uses the original six
  concepts and is not reinterpreted as utility for a different goal.

`results.json` contains fixed histories, exact posteriors, policy summaries, paired intervals and sensitivity to the target/forgetting assumptions. `cases.jsonl.gz` contains each learner trajectory and is checksummed in the result manifest. Three figures are generated directly from those outputs by `tools/plot_days23.py`.

## Sources and what actually transfers

- [Hamadène and Hdhiri, arXiv:2601.15803v1](https://arxiv.org/abs/2601.15803): exact title is *Optimal stochastic impulse control problem with delay with actions decided at the execution time*. The primary record and selected full-text setup were checked during this implementation, and the recovered prior full-text research audit was read. The fixed-delay model permits final impulse size to depend on execution-time information. Nabu revalidates a prepared menu at delivery; it does not inherit the paper's optimality theorem. Its partial observations, learned laws, cancellation, variable jobs and changing goals require their own analysis.
- [Djehiche, Hamadène, Hdhiri and Zaatra, arXiv:1904.11924](https://arxiv.org/abs/1904.11924): earlier infinite-horizon delayed impulse-control foundation; kept separate from the 2026 paper. Current product execution and measurement delays are not identified with a single fixed mathematical delay.
- [3Blue1Brown, compression part 3](https://3blue1brown.substack.com/p/how-to-compress-text-to-1-bit-per) and [the user's video](https://www.youtube.com/watch?v=qbsb9DpdZ6s): official metadata/companion material and the recovered source audit inform the representation question. No complete-video viewing is claimed. Our counterexamples test what action-relevant dependence is lost by a compact summary; compression quality alone is not a tutoring objective.
- Existing Nabu sources: `SOURCE_RECONCILIATION.md`, `SOURCE_TO_FEATURE_MATRIX.md`, the recovered *When Prediction Is Not Enough* experiments, support model/learner evaluation code, and Language Graph workbook review gates. Prior reports remain proposals or previous evidence unless this branch implements and verifies them.

## Low-risk human follow-up protocol — prepared, not launched

First obtain the actual permitted song/text, declared variety, participants and consent. Keep separate goals and histories. Verify usable playback and source correction before the initial session. Capture a short unaided baseline and record all Nabu support. Keep requested help available throughout. For an authorized randomized comparison, randomize optional assistance only among equally feasible candidates at suitable boundaries, define the primary outcome as unaided performance on a specified later task, and record burden/time separately. Do not infer benefit from clicks or longer sessions.

Stop optional assistance on consent withdrawal, repeated disruption, an unusable media path or any account/privacy error. Treat missing later responses as missing, examine informative dropout, and report both the observation window and recent support. A 24/48-hour outcome requires actual elapsed time since relevant exposure; unknown outside practice remains unknown. Participants were not contacted and no real learner result was fabricated in this run.

## Graph source review gates

The current graph remains the authoritative implemented graph. The external workbook has not been bulk imported. The contradictory ḥabb meaning/membership note and the apparent `marciendo>attestation criteria [1 cells]` contamination remain quarantined source proposals pending linguistic/source review. No corresponding learner observations or mastery updates were created. Source-level counts and shorter-section suggestions are descriptive heuristics; unannotated senses, prerequisites and constructions remain unknown.

The structured withholding/review record is `GRAPH_IMPORT_REVIEW.json`; it also keeps the invented lookup log and extraction-layout loss out of a production import.
