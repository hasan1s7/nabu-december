# Arabic-script mechanism study

All results are synthetic. No natural-language or human efficacy claim.

| Method | Seen: total bits/byte | Unseen combinations | Artificial shift |
|---|---:|---:|---:|
| utf8 | 8.282 [8.280, 8.284] | 8.285 [8.279, 8.290] | 8.215 [8.213, 8.218] |
| bytes | 8.130 [8.096, 8.165] | 8.156 [8.068, 8.243] | 7.435 [7.422, 7.449] |
| characters | 7.104 [7.071, 7.136] | 7.139 [7.043, 7.235] | 6.867 [6.832, 6.901] |
| byte_lm1 | 48.801 [48.457, 49.144] | 49.196 [48.317, 50.075] | 38.563 [38.188, 38.939] |
| bpe | 9.024 [8.925, 9.124] | 9.295 [9.093, 9.497] | 8.519 [8.459, 8.578] |
| unigram | 9.874 [9.775, 9.973] | 10.096 [9.931, 10.261] | 8.967 [8.902, 9.033] |
| morphology | 3.932 [3.901, 3.963] | 3.945 [3.862, 4.029] | 6.415 [6.377, 6.453] |
| morphology_dictionary | 3.909 [3.886, 3.931] | 3.947 [3.882, 4.013] | 6.795 [6.771, 6.819] |

Exact reconstruction passed in all 190 coding runs. Intervals use independent seeds.

## Generic-compression control

These are independent full-stream zlib comparisons, including model serialization and headers. They do not use a supplied test model or claim held-out language-model likelihood.

| Method | Seen: zlib(full frame) bits/byte | Unseen combinations | Shift |
|---|---:|---:|---:|
| utf8 | 2.502 | 2.145 | 2.126 |
| bytes | 5.297 | 5.296 | 5.299 |
| characters | 3.874 | 3.885 | 4.456 |
| byte_lm1 | 4.321 | 4.326 | 4.702 |
| bpe | 4.663 | 4.905 | 5.276 |
| unigram | 4.702 | 4.888 | 5.077 |
| morphology | 2.369 | 2.365 | 5.300 |
| morphology_dictionary | 2.270 | 2.295 | 5.640 |
| raw UTF-8 + zlib | 2.155 | 1.804 | 1.858 |

## Prediction

| Architecture | Training rows | Unseen accuracy | Unseen log loss (bits) | Shift accuracy |
|---|---:|---:|---:|---:|
| factor | 120 | 0.720 | 1.551 | 0.132 |
| subword | 120 | 0.253 | 2.550 | 0.163 |
| hybrid | 120 | 0.655 | 1.700 | 0.142 |
| factor | 1200 | 0.733 | 1.416 | 0.134 |
| subword | 1200 | 0.315 | 2.471 | 0.147 |
| hybrid | 1200 | 0.718 | 1.531 | 0.126 |

## Interpretation and limits

- No external corpus, independent human review or reference analyzer run.
- NMDL headers use explicit JSON for auditability, not an optimal universal model code. Generic zlib controls compress the complete frame and the raw target separately.
- Supplied morphology grammar is charged but is a stronger structural prior than byte/subword baselines.
- All codecs train on identical surface records; actual model sizes and training compute differ and are reported.
- Total code lengths include transmitted model, grammar, exception inventory, record counts, integrity digest, arithmetic termination and byte padding.
- Unseen-combination test has seen components; domain shift is artificial, not a dialect efficacy test.
- Prediction is next artificial pattern classification, not full language modeling or LLM improvement.
- Predictors share parameter count and dense SGD arithmetic; upstream representation training/feature work differs.
- Seed confidence intervals quantify generator variation, not uncertainty about natural Arabic or learner effects.
- Claim C (learner diagnosis/intervention benefit) is not established by coding or classification.
