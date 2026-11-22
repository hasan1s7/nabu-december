# Response-contract scoring repair

## Reproduced failure

The shared authored scorer accepted any response containing a `choice` field and
compared it with the answer key. The historical event envelope allowed a bounded
integer such as `99`; it did not establish that this choice appeared in the
resolved task's menu. On each of the 12 registered languages, an impossible choice
on a three-option task was projected as an incorrect independent response and
contributed one model estimate. The current Circuit practice endpoint already
checked its menu, but historical/imported support-cycle records and the shared
scorer needed the same invariant.

A separate schema-valid response could label a written-answer task as `speech`.
The projector checked the task's input modality but omitted its response modality,
so that mismatched record was admitted as written-answer evidence.

These were software reproductions using synthetic fixture events, not observations
of real learner records. The original 16 focused regression tests failed before
the repair. In particular, an impossible response changed the estimate without
providing a valid observation of the learner.

## Repair and historical behavior

`public/nabu-support-cycle.js` now identifies its scorer as
`support-authored-score-v2`. It requires exactly one answer in the resolved task's
response form. Choice responses must be integers indexing the actual menu, and the
reviewed answer key must also index that menu. Text/speech task responses must
contain a nonempty bounded string. Wrong types, missing or extra fields, unavailable
menus and impossible choices abstain with a null score and zero reliability. An
actual offered wrong answer still scores zero and can supply direct evidence.

Projection additionally checks that the recorded response modality agrees with
the versioned task. A mismatch receives `response-modality-mismatch` and is excluded
from model admission. Existing language normalization, support/dependence handling,
model mathematics and task versions are unchanged.

Raw event IDs, response data, assistance records and recorded scoring are not
rewritten. `historicalScoring` retains the recorded result and rule version. Each
projected row includes `scoringProvenance` with the recorded/applied rule versions,
whether the rule or analysis changed, and whether the outcome or reliability
changed. Its classification distinguishes:

- `same-rule-replay`
- `rule-version-rescoring`
- `analysis-rescoring`
- `rule-and-analysis-rescoring`

Thus a historical v1 impossible choice can remain visible as an originally
recorded incorrect answer while its current v2 projection abstains. It no longer
contributes a posterior observation. A historical legitimate wrong choice remains
incorrect under v2; a scoring-rule update is not itself evidence of learning.

## Focused verification

The new `tests/support-response-contract.test.mjs` contains 19 tests. It exercises
impossible historical choices, valid offered wrong choices, response types, missing
menus, invalid answer keys, mismatched response modalities, immutable raw records,
model exclusion and rule/analysis provenance. The recognition/menu invariants run
over the actual registry: `en`, `ar`, `zh-CN`, `fr`, `ru`, `es`, `de`, `it`, `ja`,
`ko`, `pt`, `tr`. Text-response checks cover the authored text tasks that exist;
they do not imply equivalent text or speech assessment in every language.

```sh
node --test --test-reporter=dot tests/support-response-contract.test.mjs tests/support-cycle.test.mjs tests/universal-support.test.mjs tests/new-user-languages.test.mjs tests/circuit-core.test.mjs tests/moments.test.mjs
```

Result: **92 passed, 0 failed** across these focused files. Existing ambiguity,
reviewed-correction, assistance, guessing/slips, forgetting, account scope and
direct-evidence checks remain covered by the existing suites. These counts are
focused evidence and must not be added to the final full-suite totals.

```sh
.venv/bin/python -m pytest -q tests/test_support_cycles.py tests/test_circuit_backend.py
```

Result: **71 passed** in 41.39 seconds; one pre-existing AnyIO deprecation warning.
This exercises the actual authenticated API/SQLite support-cycle and Circuit
paths, including acceptance of versioned historical envelopes.

Generated web/extension/native assets must be rebuilt from the changed shared
module before their final release verification. This repair does not certify
linguistic rubrics, real-device behavior or causal learning efficacy.
