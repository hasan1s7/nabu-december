# Nabu: Days Two and Three reproducible evaluation

Version: days23-matched-time-v2. Seed: 20261120. 192 synthetic learners per scenario, 600 available training seconds per policy.

## Scope

- All learners, media opportunities, scores, durations, intervention effects, forgetting and costs are synthetic assumptions.
- The stopping comparator is an experimental one-step planning rule, not the production support router or a solved infinite-horizon policy.
- The Day One comparator applies its authored challenge-target criterion to the common simulated candidate menu; it is not a full application replay.
- Policies have the same available training time and candidate content. Interventions consume time that could have been reading; dropout leaves unused time explicitly.
- Final held-out measurement is common to policies and outside the training budget. Its 48-hour delay is simulated, not a human elapsed observation.
- Full-population latent retention is observable only to the evaluator. The observed follow-up subset can be biased by informative dropout.
- The response estimator does not receive latent knowledge, the teaching target, true correlation draws, actual treatment efficacy or true forgetting rate. It uses an authored prior and declared likelihood/reliability; it does not propagate a learning transition after teaching.
- The correlated-scorer case supplies predeclared possible-dependence family IDs. Admission conservatively keeps the first valid outcome per family even when later responses happen to use independent noise. The simulator never tells the admission gate which individual responses actually shared noise.
- Goal-only and capability-only changes are separate scenarios. In the combined scenario, audio is lost at one-quarter of the budget and the goal changes at three-fifths, leaving a practice window where capability constraints matter.
- The goal change is a hard autonomy constraint on further practice. The reported retention score still evaluates the original six concepts; it is not a measured utility for immediate comprehension or for an entirely new goal.
- Within-goal misdirection teaches another equally rewarded concept and cannot demonstrate robustness to a wrong prerequisite. The separate irrelevant-prerequisite case teaches an outside-goal concept with zero assumed transfer to the six goal concepts; its improvement is reported separately and receives no goal reward.
- Same-history finite enumeration checks correctness under supplied hypotheses, not empirical identifiability or universal validation of the hierarchical sampler.
- Normal paired intervals describe Monte Carlo variation across this simulated population, not uncertainty about the assumed scientific model.
- Prediction quality, information gain, retention, reading coverage and burden are separate outcomes; authored net utility depends on its conversion weights. Sum of per-concept costs is divided by six before subtracting from mean retention.

## Exact diagnostic and joint-state checks

The root/pattern toy reproduces compound accuracy 0.3600, informed net 0.1300, mixed-prior net 0.0675, and value of perfect type information 0.0625. This is not observed regret from the factorized-posterior comparison below.
The noisy diagnostic has an explicit 10% inconclusive branch and 80% posterior type probability on its informative branches. Higher cost reverses whether it is selected. Information can increase even when no action changes.

In the separate stopping toy, acting now is worth 0.0900; waiting with an informative signal before the editable choice is worth 0.1140. A signal arriving after that choice reduces waiting to 0.0855. Lowering the current cost makes acting now worth 0.1150. Both changes reverse the decision under the declared, invented numbers. The signal has no teaching effect.

| Fixed history | Exact error | Factorized TV | Joint prediction error | Action differs | Decision regret |
|---|---:|---:|---:|---|---:|
| single-modality | 5.2e-18 | 0.2087 | 0.0791 | false | 0.0000 |
| mixed-modalities | 5.6e-17 | 0.1627 | 0.0439 | false | 0.0000 |
| compound-only-unidentifiable | 3.9e-16 | 0.1238 | 0.0453 | false | 0.0000 |
| missing-and-unknown-assistance | 1.1e-16 | 0.2627 | 0.0102 | false | 0.0000 |
| correlated-repeat-excluded | 1.7e-16 | 0.2518 | 0.0615 | false | 0.0000 |

0 of 5 same-history cases change the selected action. Predictive differences alone do not establish a policy benefit.

## Matched-time policy results

| Scenario | Policy | 48h latent retention | Interventions | Reading seconds | Net utility |
|---|---|---:|---:|---:|---:|
| reference | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| reference | fixed_rule | 0.3952 | 6.27 | 447.9 | 0.3664 |
| reference | uncertainty_aware | 0.4013 | 7.94 | 416.3 | 0.3796 |
| reference | day_one_target | 0.4009 | 7.94 | 416.3 | 0.3792 |
| reference | stopping | 0.4013 | 8.01 | 414.9 | 0.3790 |
| high_interruption_cost | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| high_interruption_cost | fixed_rule | 0.3952 | 6.27 | 447.9 | 0.3089 |
| high_interruption_cost | uncertainty_aware | 0.4013 | 7.94 | 416.3 | 0.3362 |
| high_interruption_cost | day_one_target | 0.4009 | 7.94 | 416.3 | 0.3358 |
| high_interruption_cost | stopping | 0.3741 | 0.00 | 566.1 | 0.3741 |
| assistance_and_missingness | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| assistance_and_missingness | fixed_rule | 0.3952 | 6.27 | 447.9 | 0.3664 |
| assistance_and_missingness | uncertainty_aware | 0.4013 | 7.94 | 416.3 | 0.3796 |
| assistance_and_missingness | day_one_target | 0.4009 | 7.94 | 416.3 | 0.3792 |
| assistance_and_missingness | stopping | 0.4012 | 7.96 | 415.9 | 0.3793 |
| correlated_scorer | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| correlated_scorer | fixed_rule | 0.3952 | 6.27 | 447.9 | 0.3664 |
| correlated_scorer | uncertainty_aware | 0.4013 | 7.94 | 416.3 | 0.3796 |
| correlated_scorer | day_one_target | 0.4009 | 7.94 | 416.3 | 0.3792 |
| correlated_scorer | stopping | 0.4010 | 7.94 | 416.3 | 0.3793 |
| ineffective_teaching | requested_help_only | 0.3588 | 0.00 | 565.8 | 0.3588 |
| ineffective_teaching | fixed_rule | 0.3511 | 6.26 | 447.1 | 0.3224 |
| ineffective_teaching | uncertainty_aware | 0.3490 | 7.92 | 415.6 | 0.3274 |
| ineffective_teaching | day_one_target | 0.3490 | 7.92 | 415.6 | 0.3274 |
| ineffective_teaching | stopping | 0.3489 | 8.01 | 413.9 | 0.3266 |
| fast_forgetting | requested_help_only | 0.2146 | 0.00 | 566.1 | 0.2146 |
| fast_forgetting | fixed_rule | 0.2251 | 6.27 | 447.9 | 0.1963 |
| fast_forgetting | uncertainty_aware | 0.2281 | 7.94 | 416.3 | 0.2064 |
| fast_forgetting | day_one_target | 0.2279 | 7.94 | 416.3 | 0.2062 |
| fast_forgetting | stopping | 0.2281 | 8.01 | 414.9 | 0.2059 |
| cost_misspecified | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| cost_misspecified | fixed_rule | 0.3952 | 6.27 | 447.9 | 0.3089 |
| cost_misspecified | uncertainty_aware | 0.4013 | 7.94 | 416.3 | 0.3362 |
| cost_misspecified | day_one_target | 0.4009 | 7.94 | 416.3 | 0.3358 |
| cost_misspecified | stopping | 0.4026 | 8.39 | 407.5 | 0.3291 |
| goal_shift | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| goal_shift | fixed_rule | 0.3845 | 3.14 | 507.7 | 0.3702 |
| goal_shift | uncertainty_aware | 0.3876 | 4.02 | 491.0 | 0.3766 |
| goal_shift | day_one_target | 0.3876 | 4.02 | 491.0 | 0.3766 |
| goal_shift | stopping | 0.3876 | 4.02 | 491.0 | 0.3766 |
| capability_loss | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| capability_loss | fixed_rule | 0.3845 | 3.14 | 507.7 | 0.3702 |
| capability_loss | uncertainty_aware | 0.4007 | 7.94 | 416.3 | 0.3790 |
| capability_loss | day_one_target | 0.4007 | 7.94 | 416.3 | 0.3790 |
| capability_loss | stopping | 0.4008 | 7.95 | 416.0 | 0.3790 |
| goal_and_capability_shift | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| goal_and_capability_shift | fixed_rule | 0.3785 | 1.36 | 541.1 | 0.3711 |
| goal_and_capability_shift | uncertainty_aware | 0.3901 | 4.81 | 476.0 | 0.3770 |
| goal_and_capability_shift | day_one_target | 0.3901 | 4.81 | 476.0 | 0.3770 |
| goal_and_capability_shift | stopping | 0.3901 | 4.81 | 476.0 | 0.3770 |
| informative_dropout | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| informative_dropout | fixed_rule | 0.3873 | 5.63 | 393.5 | 0.3614 |
| informative_dropout | uncertainty_aware | 0.3893 | 6.85 | 348.9 | 0.3706 |
| informative_dropout | day_one_target | 0.3891 | 6.85 | 348.9 | 0.3703 |
| informative_dropout | stopping | 0.3892 | 6.88 | 348.2 | 0.3702 |
| within_goal_misdirection | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| within_goal_misdirection | fixed_rule | 0.3951 | 6.27 | 447.9 | 0.3664 |
| within_goal_misdirection | uncertainty_aware | 0.4010 | 7.95 | 416.7 | 0.3793 |
| within_goal_misdirection | day_one_target | 0.4007 | 7.95 | 416.5 | 0.3790 |
| within_goal_misdirection | stopping | 0.4010 | 8.02 | 415.2 | 0.3787 |
| irrelevant_prerequisite | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| irrelevant_prerequisite | fixed_rule | 0.3637 | 6.26 | 447.3 | 0.3350 |
| irrelevant_prerequisite | uncertainty_aware | 0.3609 | 7.92 | 415.8 | 0.3392 |
| irrelevant_prerequisite | day_one_target | 0.3609 | 7.92 | 415.8 | 0.3392 |
| irrelevant_prerequisite | stopping | 0.3607 | 8.01 | 414.1 | 0.3385 |
| unreliable_provider | requested_help_only | 0.3741 | 0.00 | 566.1 | 0.3741 |
| unreliable_provider | fixed_rule | 0.3891 | 6.57 | 466.8 | 0.3624 |
| unreliable_provider | uncertainty_aware | 0.3932 | 8.34 | 440.7 | 0.3750 |
| unreliable_provider | day_one_target | 0.3926 | 8.36 | 441.9 | 0.3745 |
| unreliable_provider | stopping | 0.3929 | 8.37 | 440.8 | 0.3745 |
| weak_incidental_learning | requested_help_only | 0.3458 | 0.00 | 565.1 | 0.3458 |
| weak_incidental_learning | fixed_rule | 0.3733 | 6.24 | 447.5 | 0.3447 |
| weak_incidental_learning | uncertainty_aware | 0.3811 | 7.93 | 415.8 | 0.3594 |
| weak_incidental_learning | day_one_target | 0.3808 | 7.93 | 415.7 | 0.3591 |
| weak_incidental_learning | stopping | 0.3813 | 8.02 | 414.3 | 0.3590 |

## Observation and cost audit

5584 missing outcomes, 7787 outcomes with unknown assistance (possibly overlapping with missingness), and 1494 declared-family repeats were checked against their actual full posterior vectors. Missing and excluded rows leave the posterior unchanged; the simulated teaching effect can still change latent memory.
Cluster IDs are assigned by concept and authored attempt family before any outcome. Only the first valid known-support outcome per family is admitted; hidden correlation draws never enter that gate.

Each attempted delivery records actual practice/transition seconds, time-derived effort cost, annoyance cost, context, observable admission metadata and separately labeled simulator truth. Failed provider attempts consume four practice seconds plus two transition seconds; their effort charge uses four seconds. No cost coefficient is empirically calibrated.

## Reproduction

`node tools/evaluate_days23.mjs --output docs/days23-evaluation`

`python3 tools/plot_days23.py docs/days23-evaluation`

Checks: {"finiteOracle":true,"originalToy":true,"timeAccounting":true,"allCasesPresent":true,"deliveredActionAccounting":true,"missingPosteriorUnchanged":true,"unknownSupportPosteriorUnchanged":true,"dependentPosteriorUnchanged":true,"oneLikelihoodPerDeclaredCluster":true,"goalAndCapabilityGates":true}. results.json includes fixed histories, posterior values, explicit missingness summaries, paired intervals and parameter sensitivity. cases.jsonl.gz contains all learner-level rows and event logs; its SHA-256 is recorded in results.json.
