# Lexa research boundaries and the next geometry experiment

Lexa now connects a recovered reader workflow to Nabu's existing account,
immutable-source, graph, assistance and return-path services. This is a software
integration. It does not establish an optimal teacher, validated linguistic
analysis, a calibrated human learner model, or improved learning. Imported and
generated annotations remain unreviewed; ordinary imported-source practice
remains unscored. The exact three global product modes remain undefined and
`productMode` remains null.

The relevant implementation sources are `lexa_contracts.py`, `lexa_backend.py`,
`lexa_provider.py`, `public/lexa-core.js`, `public/lexa-client.js` and the maintained
reader modules. The research services and their measurement assumptions remain
documented in [GRAPH_LADDER.md](../research-integration/GRAPH_LADDER.md),
[INFERENCE.md](../research-integration/INFERENCE.md) and
[RESEARCH_AGENDA.md](../research-integration/RESEARCH_AGENDA.md).

## 1. Keep four kinds of evidence separate

| Record | What it establishes | What it does not establish |
|---|---|---|
| Unit/HTTP/DOM acceptance | The stated implementation path satisfies a checked invariant on the recorded source | Installed native acceptance, qualified language coverage or learning benefit |
| Deterministic generated-output fixture | Request construction, exact item mapping, validation, provenance and error handling work against supplied bytes | Real provider acceptance, factual correctness, natural-language quality or a reviewed rubric |
| Synthetic inference/planning/compression experiment | Behavior under the declared generator, likelihood, cost and action assumptions | The truth of those assumptions for learners or a natural language corpus |
| Consented learner study with independent outcomes | Only the prespecified human estimands supported by its design/data | General effectiveness across untested languages, modalities, tasks or populations |

The current Lexa additions supply the first two kinds. The mock-provider demo
explicitly records `provider:"synthetic-fixture-transport"`,
`transport:"httpx.MockTransport"`, `synthetic:true` and
`liveProviderVerified:false`. It exercises the real provider adapter's parser
using deterministic transport bytes and makes no live provider calls. The
default demo instead demonstrates truthful provider-unavailable behavior.

The final source-bound software run passed all eight gates, including
**1,187 JavaScript tests, 239 DOM/interface tests and 1,032 Python tests**, with zero failed or unverified cases. Its verified
implementation is `9b980f32a178c804098d0f85319081d8cd126f91` and executable source-manifest
SHA-256 is `78fbd3cba991fd8fd6762c5f12f5beff3ffbbfc3d70c03ec7a49cc9c5f8142d8`. The
[final gate receipt](final-verification/results.json) records unchanged source;
[ACCEPTANCE.md](ACCEPTANCE.md) maps the counts and logs to their software scope.
The [provider-disabled HTTP demo](demo-disabled.json),
[fixture-provider HTTP demo](demo-fixture.json),
[actual-bundle HTTP/DOM journey](http-dom-acceptance.json) and
[performance diagnostic](performance.json) all match this repaired source and
record no source change during their runs. These are software and synthetic
transport records, not new scientific or human-learning results. An exploratory
run whose `sourceUnchangedDuringRun` is false is not final release evidence.

## 2. Annotation, exposure and assessment are distinct

A card explains text. A graph proposes linguistic candidates and relations.
A Known mark records the learner's manual organization. None is an observed
independent successful performance. In particular, a model-generated root,
translation, gloss or interpretation cannot create a reviewed task, truth key,
rubric or score by being saved in Lexa.

Generated help is keyed to opaque request IDs and exact source offsets. The
durable job records source reference/digest, output language, prompt/output
hashes, configured and returned model, actual generation timestamps and
unreviewed status. Current frontend cards, analyses and question answers carry
occurrence/job metadata; line-translation strings retain their durable job
record separately. Legacy caches have unknown provenance unless the original
supplied it, and even supplied client metadata is not server authority.
An intact hash proves consistency of retained bytes, not linguistic truth.

`POST /api/lexa/exposures` records help requested for display against an exact
current source revision/span. Its server receipt explicitly makes no attention
or knowledge claim. The existing research service can conservatively recognize
that source help when evaluating a later response, including help shown after
an attempt started. The authored assistance-window rule is an operational
model, not proof that an otherwise unrecorded response was wholly unaided.

The dedicated acceptance suite, `tests/test_lexa_science_bridge.py`, checks:

- Every actual registry language can create/reload a source, resolve exact
  occurrences, request unscored work, save it and return to the correct source.
- Manual Known/Study changes, including undo, do not add research observations
  or change the learner posterior.
- Cached Lexa help changes assistance when a response is scored in the separate
  exact authored French **synthetic fixture**. Cancellation does not erase that
  prior help, and help does not become independent mastery.
- Source correction preserves the old source/graph/saved evidence and archives
  old plus incoming annotations, while clearing stale active source-bound data.

The French scoring fixture is enabled explicitly through the existing research
API for that test. Lexa does not enable fixture scoring for ordinary imported
sources. Twelve registry paths do not imply equal reviewed vocabulary,
morphology, listening, speaking, dialect or scoring coverage. Source scripts do
not identify a language or variety; `Other` stays unresolved. Any actual Chinese
song still needs permitted source material and a verified variety before
source-specific linguistic claims can be made.

## 3. Preserve earlier experiments, including unfavorable findings

This integration does not redefine or overwrite the earlier experiment inputs,
seeds, objectives or reports. Their recorded source boundaries remain explicit.

The existing [14,400-case Days Two–Three evaluation](../release-2026-11-23/DAYS23_RESEARCH.md)
compares five policies across fifteen synthetic scenarios and 192 fictional
learners, with 600 available training seconds per policy. The reference
uncertainty-aware heuristic has net utility 0.379589 versus the stopping
comparator's 0.379038. The stopping comparator also has worse Brier score than
the requested-help baseline in that reference table. Those negative comparisons
stay visible; adding a reader is not grounds to relabel that simulation as a
new success or claim validated stopping-policy superiority.

The separate [Arabic mechanism/MDL study](../research-integration/ARABIC_STUDY.md)
reports 190 exact coding round trips and 90 classifier evaluations over five
seeds, with no external natural corpus or learner trial. Its complete explicit
morphology frame costs 3.945 bits per raw UTF-8 byte on unseen root–pattern
combinations; applying zlib to that full frame yields 2.365, while the generic
compressor on raw text yields 1.804. This is an unfavorable compression result
for the broad morphology claim. The artificial structural classifier's
advantage under its supplied pattern-dependent law does not persist as a
general language-model claim under a changed law. The codec's source analyses,
dictionary/model costs, reversible decoder and raw-stream measurements must
remain part of any reproduction.

The [2,700-call planning comparison](../research-integration/PLANNING_EVALUATION.md)
is a third, separate experiment. It uses the actual research code on 300
fictional histories and stipulated coverage/cost objectives. Goal shifts reverse
the reported policy advantage, and the alternative-effects world includes
negative mean utility at the shortest time ceiling. Do not pool this study with
the 14,400 cases or treat its coverage proxy as measured causal learning gain.

The November 19 working paper is an AI-assisted Nabu working paper, not a
peer-reviewed publication. Authored review/council perspectives are test
fixtures, not participation or endorsement by the people whose viewpoints
inspired them. The integration introduces no new compression, model-training,
geometry or human-learning result.

## 4. What the supplied geometry talk contributes

The supplied abstract suggests a useful research question: can a compact
representation preserve the uncertainty and distinctions needed for a later
decision? The existing source-grounded
[LLM geometry appendix](../research-integration/LLM_GEOMETRY_RESEARCH.md)
separates task-vector/posterior experiments, novel-task subspace evidence and
explicit running-state/counting experiments. It also records the limitations
of the examined primary papers and that the particular talk's venue/date were
not independently identified.

An activation direction in an LLM is not automatically a human learner skill.
A nonnegative coordinate vector summing to one is a simplex point by definition;
that does not make it a calibrated posterior. A residual outside a fitted
subspace can reflect misspecification or noise, not necessarily a new concept.
An observable reasoning trace can be useful without exposing a faithful complete
internal computation. These distinctions are why Lexa does not attach new
geometry-driven scores or automatically infer new skills from generated prose.

The protocol below is **proposed, not executed by this integration**. Its
thresholds are engineering/model-fidelity choices to preregister, not validated
educational thresholds. New results need separate raw data, source hashes,
versions and reports before they can influence production decisions.

## 5. A falsifiable protocol with separate data and outcomes

### Hypothesis A: compression can preserve specified belief queries and decisions

Begin with the exact finite two-component reference in the geometry appendix:
four latent states `00`, `01`, `10`, `11`, a declared prior, and supplied
diagnostic likelihoods. Enumerate complete histories rather than inventing an
unobservable ground-truth human learner state. Include correlated priors: equal
mass on `00/11` and equal mass on `01/10` have the same component marginals but
different compound predictions. This mathematical control exposes information
loss from keeping only the marginals.

Fit the full posterior, marginal-only, predictive-score-only, query-complete,
PCA, random-projection and query/value-directed representations on identical
development histories. Charge for basis/decoder, quantization, ordering,
metadata and amortization, not just coordinate count. The query-complete
three-coordinate representation is an invertible control, not compression.

Hold out entire priors, correlated regimes, diagnostic schedules and history
trees; prefixes of one history must not leak into another split. Freeze basis,
dimensions, decoder and tuning budget before the held-out set. Add independent
challenge blocks for misspecified guessing/lapse, full/partial/unknown support,
dependent repeats and missing scores. First hold observations fixed to isolate
representation error. A later sequential policy experiment must use a common
opportunity process and explicitly charged action durations.

Primary endpoints are maximum query-probability error and action regret under
a declared feasible action/cost grid. Also report reconstructed-posterior total
variation, proper predictive scores, changed-goal failures, worst cases and
complete stored bytes. The appendix proposes exact-control error below `1e-12`,
maximum query error at most `.01` and regret at most `.005` as candidate finite
model tolerances. Any claim of useful compression also requires reduced total
bytes. Failure on any preregistered primary bound falsifies acceptance of that
candidate for the tested use; an attractive projection plot cannot reverse it.

### Hypothesis B: residual directions identify genuinely missing task structure

Use controlled task mixtures with known latent task labels and oracle
posteriors before attempting a pretrained-model extension. Separate held-out
examples of known tasks from genuinely unseen tasks, shifts in difficulty,
changed surface vocabulary, noise and altered assistance. Freeze the trained
task anchors, centering/whitening and layer selection using development data.
Fit decoders only on the authorized training split.

Measure out-of-sample posterior alignment, known/new-task discrimination,
calibration, false novelty alarms and decision effects. Report residual norms
and principal angles against norm-matched random directions and matched-rank
subspaces. Orthogonality is a quantity to test, not an imposed explanation of
every failure. A linear probe's predictive success is association; causal
evidence requires controlled projection, ablation or transplant interventions
with matched perturbation magnitude and retained task/source identity.

The hypothesis fails for the proposed detector if residuals respond mainly to
noise or difficulty, novelty detection is uncalibrated on the held-out tasks,
or a simpler uncertainty/density baseline achieves the same decision fidelity
without the claimed geometric distinction. Publish those failures. Do not
reinterpret them as newly discovered learner concepts.

### Hypothesis C: explicit verifiable state improves reliability at matched cost

Compare a versioned structured running state against a summary-only state and
an equal-compute/equal-context baseline on tasks with checkable intermediate
states and final answers. The structured state must retain source/version,
selected occurrence, uncertainty, assistance and pending action, rather than
compressing away authorization or chronology. Control extra tokens, retrieval,
visible cues, latency and opportunity cost; more computation alone cannot be
attributed to the proposed representation.

Measure final accuracy, transition consistency, stale-source attachment,
incorrect result application after account changes, full storage size and
latency. Where model interventions are appropriate, compare correct, shuffled
and selectively corrupted state while keeping nuisance content matched. The
model-mechanism arm and the application-reliability arm have distinct outcome
files and claims. Failure to improve under matched budgets, or improvement only
when a visible answer cue is added, weakens the proposed mechanism. Shorter
text alone does not establish lower MDL or faithful reasoning.

## 6. Data and service boundary for future work

Store a proposed geometry run in a new research experiment directory with its
frozen protocol, generator/data manifest, split identities, seeds, environment,
source/model hashes, decoder costs, raw per-case output and analysis. Do not
overwrite the archived Arabic, Days Two–Three, inference or planning results.
No production account data is required for the finite benchmark. A later
consented data study needs explicit inclusion, retention and measurement rules;
private reader content is not an implicit training dataset.

The existing `/api/research/sources/analyze`, `/occurrences/resolve`,
`/posterior/snapshot`, `/exercises/propose` and attempt/intervention routes keep
their current strict contracts. The API does not expose an unrestricted joint
probability tensor or a new LLM geometry endpoint. A prototype encoder should
be an offline experiment first. Its failure must not mutate source evidence,
revise assistance, admit unreviewed observations or bypass current permissions,
source validity, time ceilings or provider capability checks.

Only after model-fidelity work should a proposed learner study test learning
benefit. That design needs independent reviewed tasks, consent, a specified
target population and language/modality scope, comparable available study time,
requested-help access, measured burden and genuinely later unaided outcomes
with blinded scoring where feasible. Retention, transfer, calibration, source
understanding and time are distinct endpoints. Prespecify missing-data and
attrition handling, confidence intervals and decision rules, and report null
or unfavorable results. Until such evidence exists, the honest product claim
is that Nabu offers contextual support, manual organization and bounded,
auditable research workflows.
