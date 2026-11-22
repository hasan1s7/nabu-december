# Joint learner inference and the replicated READS study

## What is implemented

`public/nabu-joint-model.js` adds the versioned, opt-in `nabu-joint-finite-v1`
interpretation. It preserves the earlier learner and support engines. It is a
pure function over an already authorized, immutable history; the service layer
owns accounts, scoring authority, persistence, consent, and decision delivery.
No raw cross-account records enter this model. A finite learner-effect prior
provides explicit partial pooling within the submitted scope. It is an authored
prior, not a population model fitted to private users.

The implementation separates recognition, contextual recall, and production.
Each node and modality has a binary latent availability state. A posterior mean
is the model's probability that this state is available now. It is not a global
mastery score, an empirical success rate, or a proficiency certification.
Historical response counts and present uncertainty are separate fields.

The model supports conjunctive, compensatory, and structured-mixture item
loadings, guessing and lapses, supplied support, unknown support, explicit
scorer sensitivity/specificity, shared-response rater panels, missingness
sensitivity, conservative dependence-group admission, and elapsed-time
uncertainty. The caller must choose a bounded scope; the model refuses excessive
work rather than trimming evidence or silently substituting an approximation.

### Exact finite model

For node–modality variable \(Z_j\), a shared learner effect \(H\) has five
default support points \(-2,-1,0,1,2\) with probabilities
\((.1,.2,.4,.2,.1)\). Conditional on \(H=h\),

\[
P(Z_j=1\mid H=h)=\operatorname{logistic}
\{\operatorname{logit}(\pi_j)+\eta h\},\qquad \eta=.65.
\]

The default baseline probabilities are .50 for recognition, .35 for recall,
and .25 for production. All these numbers are authored assumptions and are
visible in the implementation. They have not been calibrated on humans. The
shared effect deliberately induces correlation; indirect changes to another
node or modality are labeled `shared-prior-inference-only` when no direct
unaided evidence exists.

For a conjunctive item with required loading set \(Q_i\), supplied support
changes a component's effective availability from \(z_j\) to
\(x_j=z_j+(1-z_j)a_j\). Explicitly supplied nodes have \(a_j=1\);
otherwise the declared assistance strength supplies \(a_j\). The response
model, at zero item difficulty, is

\[
P(Y=1\mid z,i,a)=g_i+(1-g_i-s_i)\prod_{j\in Q_i}x_j.
\]

Compensatory items replace the product with a loading-weighted mean. Structured
items use an explicit convex mixture of the product and mean. A nonzero item
difficulty shifts the ideal response logit after bounding its endpoints. The
loading weights, mixture coefficient, guessing, lapse and difficulty values
are item assumptions; the filter does not identify them from a sparse history.

An observed rater label is integrated through the latent response. For several
raters on one answer, the likelihood is

\[
p_Y\prod_r P(S_r\mid Y=1)+(1-p_Y)\prod_r P(S_r\mid Y=0).
\]

It is not the product of several separately scored learner answers. Rater
errors are assumed conditionally independent given the response and supplied
confusion matrices. The snapshot preserves disagreement and states this
assumption. Correlated rater errors remain an experimental limitation.

Compound items connect node–modality variables into components. Each component
is enumerated exactly conditional on each value of \(H\). Component marginal
likelihoods update the shared \(H\) posterior, and conditional distributions
are then mixed over \(H\). This is exact **under the specified finite model**;
it is not a claim of exact inference about human cognition. Three separate
five-node modalities need three 32-state components per hierarchy point,
rather than one monolithic 32,768-state enumeration. Mixed-modality items can
connect those components and incur the larger cost.

### Time and a two-year return

The filter applies an independent reset-to-prior transition to each binary
state:

\[
P(Z'_j=1\mid Z_j=z,H)=s_jz+(1-s_j)p_j(H),\quad
s_j=2^{-\Delta t/d_j}.
\]

Default half-lives \(d_j\) are 180, 120, and 90 days for recognition, recall,
and production. Reversion can raise a formerly low probability and lower a
formerly high probability; it represents loss of confidence in a historical
state, not assumed learning from mere time or exposure. The shared effect is
treated as stable. `historyMode: "static"` disables this transition for finite
reference calculations. Neither mode inserts a causal learning effect after
help. The two-year test preserves historical achievements while broadening
current uncertainty under these explicit assumptions.

### Missingness and dependence

Lookup, exposure, save, skip, and unscored rehearsal never enter the performance
likelihood. Missing response outcomes and unknown assistance leave the default
posterior unchanged. MCAR and observed-covariate MAR assumptions do not turn
silence into a score. An explicitly selected `mnar-sensitivity` model can use a
stipulated state-dependent response propensity. It emits a sensitivity warning
and never records a missing response as an achievement. Its coefficients are
not identified by the function.

An exact duplicate event is idempotent; conflicting contents under one event ID
are rejected. Only the first eligible event in a declared dependence group is
admitted. Where an episode is supplied, source, item family, and episode define
a conservative group. Distinct-source dependence not declared by the caller
remains unresolved. The research comparison below has a richer explicit source
random effect; that quadrature model is **not** claimed to be the production
JavaScript model.

## Stable function contract

```javascript
import {posteriorSnapshot} from './public/nabu-joint-model.js';
const posterior = posteriorSnapshot({
  modelVersion: 'nabu-joint-finite-v1',
  asOf: 1800000000000,
  nodes: [
    {id:'root', language:'ar'},
    {id:'pattern', language:'ar'}
  ],
  items: [{
    id:'authored-compound', version:1,
    loadings:[
      {nodeId:'root', modality:'recognition', weight:1},
      {nodeId:'pattern', modality:'recognition', weight:1}
    ],
    likelihood:'conjunctive', guess:.05, lapse:.05,
    sourceId:'source-1', familyId:'family-1'
  }],
  observations:[{
    id:'immutable-response-1', itemId:'authored-compound', itemVersion:1,
    at:1800000000000, kind:'response', correct:0,
    sourceId:'source-1', episodeId:'episode-1',
    assistance:{known:true, strength:0, providedNodeIds:[]}
  }]
});
```

This example specifies a mathematical item. Server scoring must still enforce
the rubric and authority of the actual stored item. A client cannot make an
unreviewed task authoritative by copying this example.

| Object | Fields |
|---|---|
| Input | `nodes`, `items`, `observations`, `asOf`, optional `modelVersion`, `options`, `priorProvenance` |
| Node projection | `id`, optional `language`, optional modality-keyed `prior` |
| Item projection | `id`, `version`, `loadings`, optional `likelihood`, `guess`, `lapse`, `difficulty`, `sourceId`, `familyId`, `structuredWeight` |
| Loading | `nodeId`, `modality` (`recognition`, `recall`, `production`), optional positive `weight` |
| Observation | `id`, `at`, `kind`, explicit `itemId` and `itemVersion` for responses; `correct` is 0, 1 or null; assistance, scorer/panel, episode/source/dependence and historical context fields |
| Assistance | `known`, `strength` from 0 through 1, `providedNodeIds`; absent assistance is unknown, not assumed unaided |
| Single scorer | `id`, `version`, `sensitivity`, `specificity`; the observation's `correct` supplies its score |
| Rater panel | `scorers` list with separate binary `score` per rater; aggregate `correct` must be null |
| Snapshot | `nodeStates`, `marginals`, `predictions`, `covariances`, `hierarchy`, `nonIdentifiability`, `warnings`, `trace`, and version/provenance fields |

Unsupported keys, malformed numbers, invalid scores, duplicate loading IDs,
foreign source references, and unknown model versions are rejected. Historical
item version mismatches are excluded with a reason rather than reassigned to
new content. The service stores the immutable old score and its interpretation
separately. A snapshot `inputFingerprint` is a deterministic noncryptographic
debug identifier; durable integrity relies on the service's cryptographic
hashes, not that fingerprint.

`nodeStates[nodeId][modality]` exposes `mean`, `variance`, a binary-state
credible interval, and evidence counts. Its credible interval targets the
binary latent variable; it must not be presented as a confidence interval for a
continuous success rate. `predictions[].epistemicVariance` is the variance of
item response probability across the finite posterior states.

Bounds are 32 scoped nodes, 128 items, 512 submitted observations, at most 16
variables in one connected component, 150,000 enumerated states per hierarchy
point, and 24 million conservatively estimated operation units. The combined
work cap can bind before a nominal individual limit. No history is dropped to
make a request pass.

## What a compound answer establishes

With two independent prior probabilities .5, no guessing or lapses, and one
failed conjunctive item, the exact posterior assigns equal probability to
states 00, 01, and 10. Each marginal becomes 1/3, but their joint availability
is zero and covariance is −1/9. Multiplying the marginal means would incorrectly
predict 1/9 success. The failure does not identify which component is missing.

If the root is explicitly supplied and the learner succeeds, only the pattern
is directly tested. With the hierarchy disabled for this finite check, root
recognition stays at .5 while pattern recognition becomes 1; neither production
state receives direct evidence. With full assistance, the response likelihood
is constant over all states and the posterior remains unchanged.

The November 19 paper's separate two-profile counterexample is also executable
as `rootPatternIdentifiability()`: (.4,.9) and (.9,.4) both produce ordinary
compound success .36. Their best teaching targets differ. Under the paper's
stipulated .25 lesson effect and .005 cost, informed net value .13 exceeds the
merged value .0675 by .0625. Pure component probes can distinguish the profiles;
this is a finite counterexample under supplied assumptions, not a causal
finding about Arabic learners.

## Reproduced original READS experiment

The actual recovered `reads_stress_test.py` is retained byte for byte in
`inference/original/`. Running its unchanged copy reproduced all 30 rows of
`reads_results.csv` byte for byte. Code SHA-256:
`02c6b25b8059f249081a3cd09b132cf628bd61cc567aa495889cfc96ba29e1ba`.
CSV SHA-256:
`a1a331d67c9fba24a3668b10b0c29410a788e0a142d344110d47bc424f4645f9`.

| Original configuration | RMSE | Bias |
|---|---:|---:|
| Complete observations, independent items | .1114741063 | +.0568426257 |
| Target missingness .7, dependence loading .35, MNAR | .3540137064 | +.2639313283 |

The source note contains two material description problems. Its implementation
uses `numpy.nanmean`, an **unsmoothed** observed score, despite the prose calling
it smoothed. Its complete-observation baseline already includes assistance with
logit gain .9. All-missing learners have undefined estimates and are omitted by
the original metric function. The original output is preserved; the separate
extension reports all-missing counts and retains those learners through priors.

## New replicated study

`tools/evaluate_research_inference.py` runs five seeds and nine declared
mechanisms, with 800 fictional learners and 24 items per seed–mechanism case.
The first 16 items train and eight later unaided responses evaluate prediction.
Four source clusters train, and two source clusters are held out. An independent
640-learner calibration cohort supplies shrunk item offsets. Evaluation learner
outcomes never estimate those offsets. The 135 model rows include 288,000
held-out prediction evaluations per model. Scenarios deliberately share seeded
learners and random opportunities; the wrong-sign MNAR condition reuses the same
complete histories and held-out outcomes. These counts are not counts of
independent observations. Item offsets for held-out items are available from
the separate calibration cohort, so this is not uncalibrated new-item transfer.

The three estimators receive identical first-rater response histories. The
independent baseline is Beta(1,1) with observed scores. The hierarchy uses a
61-point learner prior and calibrated item offsets. The joint comparator adds
seven-point Gaussian quadrature per source cluster, support, scorer confusion,
and an explicit selection likelihood. It uses strong declared nuisance
information. The extra label from a second rater is evaluated only in a separate
panel ablation, so primary differences do not silently include extra labels.

| Mechanism | Model | RMSE | Held-out log loss | 90% coverage | Assumed decision regret |
|---|---|---:|---:|---:|---:|
| Complete, assisted | Beta | .124369 | .650047 | .84375 | .001739 |
| Complete, assisted | Hierarchical | .120216 | .590879 | .80775 | .001879 |
| Complete, assisted | Joint | .095045 | .575692 | .90200 | .001037 |
| MNAR, declared direction | Beta | .244042 | .758573 | .80050 | .009964 |
| MNAR, declared direction | Hierarchical | .189744 | .643742 | .81225 | .003891 |
| MNAR, declared direction | Joint | .084773 | .570415 | .85825 | .000731 |
| Same MNAR histories, wrong assumed direction | Joint | .335752 | .831293 | .29225 | .019932 |

These are across-seed means. Machine-readable results include individual seeds,
95% seed intervals, paired contrasts, Brier scores, calibration errors,
subgroup errors, interval width, runtime, and the full missingness sensitivity
range. The wrong-direction case is a substantive failure: the richer model is
more inaccurate and more confident than either comparator. Even favorable
MNAR assumptions produce only .85825 coverage for a nominal .90 interval.
Richer modeling is not a substitute for identifying information.

The regret calculation uses a declared two-action menu: help produces an
assumed gain `.18*(1-reference_probability)` and costs `.06`. All estimators
receive the same actions and utility. This evaluates inference-driven choice
under an invented treatment model; it does not measure learning efficacy.

The actual JavaScript filter also runs on 400 separate synthetic histories
with recognition, recall, and production and 1,200 held-out modality outcomes.
Its exact joint prediction is compared against the product of its own
marginals on the **same posterior/history**. Results are in
`comparison/production-filter-results.json`. The generating process uses the
declared finite hyperprior, so this measures executable inference and the cost
of discarding dependence under that model, not population generalization.

## Service evidence boundaries

The authenticated bridge imports an actual submitted Circuit attempt, with its
original event and score intact. An older whole-task score does not supply a
reviewed loading map for the new constituent graph. It therefore enters a
separate `legacyAggregatePosterior`, with a separate learner-effect hierarchy.
It cannot move the main graph's constituent means indirectly through partial
pooling. Owner, source, submission state, and immutable item versions remain
part of the bridge contract. Retrying the import does not create another
likelihood contribution.

Synthetic fixture scoring is explicitly requested and labeled. Its research
records never append successes to the original Circuit learning-event stream.
Ordinary imported material and unreconciled answer variants remain unscored.
An authored compound success records participation in the loaded components;
it does not certify them separately or establish a global mastery level.

Supplied prompt support is recorded when the task is shown. Cancelling that
task cannot erase the exposure. Recent recorded support in the same source
also carries to a later attempt, including across sessions. The current
30-minute window is an authored application rule: its expiry does not establish
that there was no external help or that a previously shown answer was forgotten.
Fully supported responses and skips do not move availability means. Same-day
declared repeats remain in immutable history but contribute only one admitted
response per dependence group. Equal-time events use a deterministic ID
tie-break; a later history extension at that identical timestamp can change
which tied response represents the group.

A delayed task requires a recorded successful, known-unaided response to a
stored item with the same source and complete node/modality/weight loading
set. The old item version must still match. Unscored, abstained, supported,
unknown, legacy aggregate, recognition-only, or partially overlapping attempts
cannot provide that anchor. The recorded anchor event ID and measured interval
travel with the new response. Selecting or starting a delayed task itself
does not create retention evidence. A successful simulated delayed check is
still a synthetic software observation, not a later human learning outcome.

## Verification and reproduction

```sh
node --test tests/research-joint-model.test.mjs
python -m pytest -q tests/test_research_science_bridge.py
python3 docs/research-integration/inference/original-rerun/reads_stress_test.py
python3 tools/evaluate_research_inference.py --output /tmp/nabu-inference-rerun
```

The optional research Python packages are pinned in `inference/requirements.txt`.
They are not runtime dependencies for the FastAPI product. All 17 dedicated
JavaScript tests passed, including all 12 registered languages, analytical
posterior cases, support/missingness/scorer contracts, duplicate history,
version/source isolation, and the two-year return. An additional bounded
runtime probe enumerated a 14-variable component, five hierarchy states, and
a 730-day interval under Node's 128 MB heap limit. Five observed runs took
20.6–51.8 ms, with maximum process RSS 51.3 MB. Those are local measurements,
not loaded-service performance guarantees. The worker's independent 8-second
timeout remains enforced by the service.

The independent scientific bridge suite passed all 24 cases. It exercises the
authenticated API and SQLite evidence records, including account/source
boundaries, original-event preservation, isolated legacy aggregates, supported
compound answers, skipped and repeated responses, cancelled prompt exposure,
replay after a simulated 730-day interval, and matching delayed-recall anchors.
Six pure worker cases additionally check that unknown or unmapped items,
unknown or absent assistance, obsolete versions, and foreign sources cannot
unlock a delayed task through a generic prior-practice timestamp. All clock
jumps, learners, and responses in this suite are controlled test fixtures.

## Remaining scientific limits

The default hierarchy and forgetting curve need external calibration.
Non-identifiable item loadings require safe additional diagnostics. The
production model conservatively excludes declared repeats rather than fitting
every possible residual correlation. Research intervals condition on plug-in
item offsets and fixed nuisance assumptions and can undercover. MNAR needs
external information or sensitivity bounds. Original READS data do not contain
separate language modalities; no modality split is invented for that dataset.
No human learner, delayed human outcome, linguistic reviewer, or causal
intervention study is represented by these synthetic results.
