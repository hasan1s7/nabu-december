# Actual-code matched-budget planning comparison

Synthetic authored utilities only. No learner outcomes, causal effects or optimal-teaching claims.

| Scoring world | Policy | Utility, 95% seed interval | Regret vs common exact oracle | Seconds |
|---|---|---:|---:|---:|
| aligned | v1 | 0.45322 [0.39093, 0.51552] | 0.44268 [0.39270, 0.49266] | 47.58 |
| aligned | v2 | 0.59261 [0.50796, 0.67725] | 0.30330 [0.27973, 0.32687] | 47.24 |
| aligned | myopic | 0.13994 [0.12427, 0.15561] | 0.75596 [0.67217, 0.83976] | 20.36 |
| goal_shift | v1 | 0.68580 [0.63740, 0.73421] | 0.59041 [0.56394, 0.61688] | 47.58 |
| goal_shift | v2 | 0.56081 [0.51672, 0.60491] | 0.71540 [0.67732, 0.75347] | 47.24 |
| goal_shift | myopic | 0.20172 [0.17835, 0.22508] | 1.07449 [1.02548, 1.12351] | 20.36 |
| wrong_effects | v1 | 0.59861 [0.52037, 0.67685] | 0.58985 [0.53793, 0.64177] | 47.58 |
| wrong_effects | v2 | 0.76252 [0.64072, 0.88433] | 0.42593 [0.40446, 0.44740] | 47.24 |
| wrong_effects | myopic | -0.03094 [-0.04750, -0.01437] | 1.21939 [1.09301, 1.34578] | 20.36 |

## Paired differences

| World | Contrast | Utility difference, 95% seed interval |
|---|---|---:|
| aligned | v2 minus v1 | 0.13938 [0.11056, 0.16820] |
| aligned | myopic minus v1 | -0.31329 [-0.36223, -0.26434] |
| aligned | v2 minus myopic | 0.45267 [0.38151, 0.52383] |
| goal_shift | v2 minus v1 | -0.12499 [-0.14078, -0.10920] |
| goal_shift | myopic minus v1 | -0.48409 [-0.51233, -0.45584] |
| goal_shift | v2 minus myopic | 0.35910 [0.33511, 0.38309] |
| wrong_effects | v2 minus v1 | 0.16391 [0.11525, 0.21258] |
| wrong_effects | myopic minus v1 | -0.62955 [-0.72193, -0.53716] |
| wrong_effects | v2 minus myopic | 0.79346 [0.65907, 0.92785] |

2700 actual planning calls; 300 fictional histories; same candidates, posteriors and time ceilings in each comparison.

Maximum gap from exact maximization of each returned ranking surrogate on these small menus: 0.000000000000. This does not prove optimality for larger menus or unknown causal rewards.

The oracle knows the stipulated hidden probabilities, effect coefficients and true goal; planners do not. It is a conditional reference, not an achievable real-world teacher.

The original 14,400-case matched-time policy simulation and original common-opportunity stopping loss are separate experiments and are not pooled into these rows.
