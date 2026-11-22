# Milestones 36, 39 and 40: review, delayed outcomes and research

These are separate research milestones. They do not accept the desktop release,
change a product policy, authorize production scoring, or establish learning
effectiveness. Patrick's interface and existing product-mode definitions remain
untouched, including `productMode: null`.

The preceding desktop delivery is preserved separately. Its source was
`b99de210fb320d507f6c4d9331818811afb3cd3c`, with delivery commit
`83865a5f0f67ac2ba8d9aaf312e70e9df850cc40`; it was an **unaccepted** candidate.
The current milestone release record, manifest and evidence bind the newer
source. A prior test does not certify a changed research or product file.

## Reproduce the independent work

Prepare the repository's pinned runtime, developer and research dependencies,
and a supported Node version. The research runtime is explicitly separate from
ordinary desktop startup; no new scientific package is imported by the app.

```text
python -m pip install -r requirements-research.txt
python -m pytest -q tests/test_milestone_research_phase3.py
python tools/research_milestones_phase3.py --output NEW_RESULTS_DIRECTORY
python tools/research_verify_phase3.py --directory NEW_RESULTS_DIRECTORY --output NEW_RESULTS_DIRECTORY/ARTIFACT_VERIFICATION.json
```

The full command executes review/study preparation, finite representation,
finite planning, and natural Arabic coding. Use `--only review-study`,
`--only representation`, `--only planning` or `--only arabic` for a distinct
milestone. Output directories must be new. No network access, provider key,
production account or learner database is required. All supplied natural data
are included with their license and attribution.

The distinct scientific records are `arabic/RESULTS.json`,
`representation/INFERENCE.json`, `planning/RESULTS.json`, and
`representation/GEOMETRY.json`. Inference and geometry deliberately reuse the
same declared histories and stored frames; they are distinct questions, not
independent datasets or replications. See [RESULTS.md](RESULTS.md) for this
assignment's observed results and exact evidence locations.

Each run records exact code/data hashes, source HEAD, whether the working tree
was dirty, environment, command and before/after input checks. The small
research-input fingerprint is not an alternative product-build identity. The
top-level release evidence supplies the delivery/build binding. Timing fields
measure this computation only; they are not Windows/browser performance claims.
The final command reopens actual stored frames, recovers their declared objects,
and reconciles stream, metadata, model, decoder and attribution byte counts.

## 36. Qualified language and assessment review

The tool reads the actual registry from `public/nabu-core.js` and the current
authored source/task catalogue from `public/nabu-research-graph.js`. It creates
source-bound packets for the existing tasks that have a provisional rubric,
and an explicit coverage row for every registered language. It does not invent
answers for languages whose imported material remains unscored.

A packet includes the exact source text and revision, language, declared
variety, task, modality, original rubric version, acceptable answers, supplied
assistance, item loadings and provisional response-model assumptions. Its hash
changes when any of those reviewed objects changes. An undefined variety is a
pending scope field, not an inferred dialect. Listening and speaking quality
remain separate from a written-text review.

`REVIEW_FORMS.json` contains blank forms. No person's name or qualifications are
invented. A completed review must identify its reviewer, qualification evidence,
relevant scope, date, decision, limitations and independent verification record.
Use the following command with **one packet and its corresponding review**:

```text
python tools/research_review_study_phase3.py inspect-review --packet PACKET.json --review COMPLETED_REVIEW.json --output NEW_REVIEW_INSPECTION.json
```

The inspector rejects changed content, wrong language/variety, wrong modality,
missing qualification references and unsupported rubric behavior. Its most
positive result is **structurally complete, unverified review**. A JSON assertion
does not prove reviewer qualifications, and the command never promotes product
scoring. Existing server enforcement that imported/client annotations cannot
self-declare reviewed assessment remains intact. An authorized maintainer must
verify the actual evidence and apply any later content approval in a separate,
audited change. The source/rubric hash must still match.

**External acceptance remains open:** qualified reviewers, completed reviews,
verified expertise for the actual language and variety, approved answer variants
and scoring limits, and any separate listening/speaking review. No independent
Nabu assessment review occurred in this assignment.

## 39. Human-learning study

The protocol continues section 12 of the existing November 19 working paper:
consenting adults, participant randomization, the same 12-minute available wall
clock in both arms, optional support offers, and requested help/skip/continue
available in both arms. Intervention time consumes that wall clock. It does
not make research participation the price of understanding one's own text.

The primary outcome is **48-hour unaided meaning recall**, with a fixed
42–54-hour primary window, new contexts/held-out forms, and blinded scoring
against rubrics frozen before enrollment. Recognition, form recall, production,
supported success, source comprehension, time, uptake and burden are separate
secondary/process measures. Outside practice and actual elapsed time remain
recorded. An assisted answer or a late successful answer is not silently
converted into a primary unaided outcome.

The comparison contract binds the existing `planInterventions` implementation
and its dependency by SHA-256. The fixed arm passes `policy: 'v1'` and uses a
frozen candidate order; the decision-sensitive arm passes `policy: 'v2'` and
uses its explicit authored priority. Both have the same candidate inventory,
authority/eligibility checks, 120-second total optional-offer budget and
three-offer session cap. The numerical feature definitions, language, source,
reviewed item inventory and baseline strata must still be frozen before
registration. This is a source-bound experimental contract, not a claim that
the two-arm study flow is installed or that priority scores measure learning.

`PROTOCOL.json` defines a fixed feasibility maximum of 60 randomized adults, 30
per arm. This is a proposed feasibility cohort with **no superiority-power
claim**. Reviewed materials, language/variety, baseline strata, human governance,
registration, study ownership, private storage and participants are launch
dependencies. The preliminary minimum useful difference of .05 is a planning
criterion for a later justified trial, not a detected effect. A favorable
interim result must not alter the primary outcome or stopping rule.

`LOCAL_PREREGISTRATION.json` commits the exact protocol hash before human data.
It explicitly says that no external registry or independent timestamp has been
obtained. A local file is not presented as public preregistration. Any revision
needs a new hash; human rows must name the exact protocol hash. Register the
approved protocol and frozen task inventory before first randomization.

The analysis keeps every randomized participant in the denominator. For bounded
scores in `[0,1]`, unobserved primary outcomes give lower/upper arm-mean bounds;
subtracting those bounds yields a bounded intention-to-treat contrast. A point
contrast is reported as identified from these records only when both arms have
complete eligible follow-up. Observed-case contrasts, participant bootstrap
intervals and a prespecified missingness sensitivity grid are explicitly
conditional calculations. They do not repair selective dropout. Outside
practice remains in the primary denominator rather than being adjusted away as
though it could not be affected by assignment.

```text
python tools/research_review_study_phase3.py analyze-study --protocol PROTOCOL.json --participants PARTICIPANTS.json --provenance human-supplied-unverified --output NEW_ANALYSIS.json
```

The command also supports `--provenance synthetic-fixture` for software checks.
Neither input label proves a human study occurred. Independent records must
establish consent, randomization, data provenance, qualified scoring, follow-up,
and the protocol's prior registration. The analysis never emits a verified
human-learning claim by itself.

**Observed human results: zero participants, no intervention assignment, no
human follow-up and no human-learning effect estimate.** `HUMAN_RESULTS.json`
records that empty state. Synthetic test rows are confined to tests and are
never placed into this human-results record.

## 40. Four distinct experiments

### A. Arabic compression

The previous mechanism corpus stays labeled synthetic. The new benchmark uses
the separately licensed **Arabic PUD** corpus: exact `original_text` fields,
1,000 human-translated news/Wikipedia sentences and 397 document IDs. Original
upstream bytes, README, attribution, license and immutable Git blob identities
are retained in `research/milestones31_40/data/arabic-pud/`. See
[PROVENANCE.json](../../../research/milestones31_40/data/arabic-pud/PROVENANCE.json).
The upstream repository commit was not supplied by the retrieval API; no
commit ID is fabricated. Exact bundled blob and SHA-256 identities pin the data.

Ten document-disjoint folds follow the upstream recommendation to use ten-fold
cross-validation when training on this test-labelled corpus. Vocabulary,
frequency tables, BPE merges and exception dictionaries use the other nine
folds only. The inherited 16-root/six-pattern inventory is a fixed, supplied,
unreviewed hypothesis; it is not gold morphology or an independently validated
Arabic analyzer. All original Unicode, marks and whitespace survive exact
decoding. Sentence order and identity are retained.

Comparators are raw UTF-8, gzip, xz, inherited byte/BPE coding, the finite
morphology codec and morphology with a dictionary. Every transmitted model,
frequency table, grammar, exception dictionary, record separator, source-ID
metadata and header is charged. Whole-frame zlib is an additional control so
repetitive model JSON is not silently excused. Decoder source cost is reported
separately and once over the ten stored archives, with amortized per-sentence
cost. The reported code cost is the same complete shared benchmark decoder for
all methods; it is not a minimal standalone gzip or morphology executable.
Common runtime installation is identified as external infrastructure, not
claimed to shrink.
License, upstream attribution and provenance bytes are also reported separately
and once in the full shared-decoder-and-rights total. The original benchmark
corpus and analysis reports are reproducibility materials, not hidden inputs
required to decode a compressed archive.

The criterion is exact reconstruction plus an advantage over the best complete
generic-compression stream. A negative result is retained. Even an advantage
would concern this coding object only. It would not establish Arabic semantic
identifiability, an unseen-root-family result, learner competence or a teaching
effect. PUD is translated news/wiki text, not a representative sample of every
Arabic variety. Its upstream annotation provenance is not a qualified review
of Nabu's assessment content.

### B. Inference and representation fidelity

The four states `00,01,10,11` are formal binary components in one modality.
Three diagnostic likelihoods are `.1 + .8 r`, `.1 + .8 p` and `.1 + .8 rp`.
These probabilities are stipulated, not estimated from people. Enumerating
every ordered item/outcome history of length zero through four produces exactly
**1,555 histories per prior**. Four disjoint test priors give 6,220 histories.
Development uses two other priors and complete root/pattern-only trees; compound
diagnostic schedules are held out of fitting.

The primary full-joint baseline stores three independent float64 probabilities,
**24 bytes per state**; the fourth is one minus their sum. An additional full
four-coordinate **32-byte** control makes the redundancy explicit. Compression
criteria use the smaller 24-byte reference. Query-complete coordinates are
another exact control. Marginals, one
compound-success score, 8-bit joint quantization, one-/two-/three-dimensional
PCA, five seeded random projections and query-directed projections are explicit
alternatives. Linear candidates use the same least-squares decoder class and
development data. Dimension and fitting budgets are fixed before testing.
Projection back to the probability simplex is measured separately: invalid
preprojection rows and before/after query errors are retained.

Metrics include maximum query error, exact-history probability-weighted Brier
excess, expected ten-bin reliability/calibration under the synthetic history
distribution, posterior total variation, complete stored bytes and
action-value/regret errors. Calibration compares predictions with enumerated
conditional event probabilities, not fabricated human responses. A calibrated
aggregate may still have large per-history errors. Every representation has a
stored frame and an independent frame decode
check. The frame transmits its basis, decoder and precision. Shared model,
case/source identity, headers and complete decoder source costs are counted;
both single-case and 6,220-case storage scopes, plus amortized model/basis/decoder
costs, are reported. Exhaustive model
enumeration receives no invented participant confidence interval.

The inherited engineering criteria are maximum query error `.01`, maximum
regret `.005`, exact-control error below `1e-12`, and fewer complete bytes than
the full-joint reference. Regret evaluates both actions with the reference
belief under varied goals, costs, delays and budgets. An invalid/zero-time
action cannot become feasible through compression. The separate changed
guess/lapse block shows the effect of a wrong measurement model; storing a full
posterior cannot make that model correct.

### C. Planning

The bounded planner gets the same explicit opportunity budget as greedy,
weakest-marginal and fixed-root policies. A diagnostic consumes one opportunity;
a terminal lesson consumes another. The two-stage policy can choose a diagnostic
and then condition its terminal action on its enumerated response. The reference
includes a no-action choice and a hard zero-budget case.

The declared decision window permits **at most one terminal lesson for every
policy**. A budget of two allows a preceding diagnostic, not two successive
lessons. The comparison is the value of this bounded diagnostic option, not a
general optimal-curriculum claim. Every policy starts from the same observed
history; only the planning experiment allows an additional policy-dependent
diagnostic history. The inference experiment above holds histories fixed.

Under the supplied action model, unknown components become known with probability
`.25`. A separate sensitivity world changes the true root/pattern effect rates
to `.02` and `.45` while holding the chosen policies fixed. That comparison
retains harmful cases rather than replacing the assumed world after seeing
results. Goals, delay, probe costs and lesson costs are varied. The data are
synthetic and outcomes are enumerated; none of these kernels is an estimated
causal effect on human learners. A planner that includes greedy as an option is
expected to dominate greedy under its own exact model. The useful evidence is
the magnitude, costs and failure boundaries, not a tautological product claim.

### D. Geometry and the Zhong connection

This is an executed finite posterior-projection experiment inspired by the
earlier source-grounded proposal, **not a replication of transformer training
or activation interventions**. The two-bit example gives equal marginals with
different dependence and compound predictions. The lost correlation direction
is orthogonal to the marginal map by construction; that algebra is not evidence
that a neural model learned a semantic orthogonal subspace.

The tested question is whether a smaller representation preserves the queries
and decisions over the declared changes of goal, time, cost and feasible set.
Variance preservation, visual simplicity and predictive agreement on one item
are not sufficient criteria. Exact query-complete coordinates are a change of
coordinates, not dimensional compression. The proposed live-model, explicit
ledger versus full-history and causal-activation experiments remain unexecuted.
They need a permitted frozen model, resource budget and controlled comparison.

See [SOURCES.md](SOURCES.md) for the narrowly supported primary-paper claims.

## Decision boundaries for the next release

Keep a successful coding result, a correct inference computation, a planning
utility under stipulated effects, and a geometric reconstruction result in
different records. Only policy-relevant evidence can justify changing that
policy. Source/account correctness and preserved pending work remain necessary
product requirements independently of research results.

Qualified language/assessment review and the human study remain externally
unaccepted. The next research decisions are to inspect complete-cost failures,
test surviving encodings beyond this small state space and measurement model,
obtain reviewed source-bound tasks, and register a feasible human protocol.
No automatic learner promotion, new mode definition, external enrollment or
product-policy rollout is part of these tools.
