# Arabic structure, coding and prediction: what was actually tested

20 November 2026 · research implementation `arabic-mechanism-mdl-v1`

## Outcome

The repository now contains a reversible coding experiment, executable decoder,
trained byte/character/BPE/unigram baselines, an explicit morphological codec,
controlled disruptions, and equal-sized shallow prediction models. The final
five-seed run contains **190 exact coding round trips and 90 classifier
evaluations**. No external corpus, independently reviewed assessment, natural
Arabic language model, or learner trial was used.

The main compression result is unfavorable to a broad morphology claim. On
unseen root–pattern combinations, the full explicit morphology frame costs
**3.945 bits per source UTF-8 byte**. Compressing that complete frame with zlib
reduces it to **2.365**. A generic compressor applied directly to the same raw
UTF-8 target costs **1.804**. This bounded study does not establish a compression
advantage over a strong generic baseline.

The structural classifier does better on an artificial task whose generating
law depends on pattern identity: with 1,200 training records, its unseen-pair
accuracy is **0.733**, versus **0.315** for the subword classifier and **0.718**
for the hybrid. Under a deliberately changed transition law, their accuracies
are **0.134, 0.147 and 0.126**. Those numbers establish behavior in the declared
synthetic mechanism. They do not establish better Arabic language modeling,
sample efficiency in a natural corpus, or better instruction.

Canonical outputs:

- [`arabic/final-study/REPORT.md`](arabic/final-study/REPORT.md): compact tables.
- [`arabic/final-study/results.json`](arabic/final-study/results.json): every
  run, seed, cost, runtime, memory peak, corpus manifest and source hash.
- [`arabic/final-study/coding.csv`](arabic/final-study/coding.csv): flat coding
  measurements; no token-count proxy for bits.
- [`arabic/final-study/03_negative_controls.png`](arabic/final-study/03_negative_controls.png):
  generic-compressor loss and predictor failure under shift.
- [`arabic/original-reproduction/PROVENANCE.json`](arabic/original-reproduction/PROVENANCE.json):
  recovered primary-source identities and exact parsed-result comparisons.

## 1. Recovery of the November 19 research

The recovered primary source is *When Prediction Is Not Enough: Linguistic
Structure, Learner Identifiability, and the Timing of Help*, working paper v0.1,
19 November 2026. It identifies itself as AI-assisted synthesis prepared for
Hasan and Patrick Pieper, not peer-reviewed research. The complete plain-text
snapshot and original reference/access ledger are retained under
`research/arabic_mdl/original/`.

The initially discovered `Nabu_Research_Source.zip` and
`Nabu_Research_Paper.tex` belonged to the older *Auditable Semantic Transfer*
paper. They were inspected, identified as different work, and excluded. The
three correctly named experiment scripts were subsequently recovered from the
same file collection. Their bytes are preserved without modification.

| Original program | Source SHA-256 | Reproduced evidence |
|---|---|---|
| `Nabu_Root_Decision_Experiments.py` | `78a6808b1a2d29fcbd18d16af21e2a1e9ecb10dc6b31098ac1bced18abfeecf8` | Entire root/codec/fair-delay result object equals the archived result |
| `Nabu_Exact_Delayed_Choice.py` | `d5516a06aecf572e0aa00bc90cc4c5194ea77a698dc0774edc250de11e5adf1d` | 23 exact checks; entire result object equals the archived result |
| `Nabu_Media_Timing_Simulation.py` | `76e2c6f878ccc7e86a1df0a2dab8a30a4e64815e1e896c293231a68eb16a5993` | 192 fictional learners, 17 scenarios, 5 policies, 8 invariant checks; entire 85-row summary equals the archived summary |

“Equals” here means equality of parsed JSON data, not a claim of byte identity
for plots or environment metadata. The ledger records the comparison scope.

### The exact identifiability result

Profiles `(root, pattern) = (.4, .9)` and `(.9, .4)` both produce ordinary
compound success probability `.36`. The model assumes independent component
operations, unchanged compound probes, and an invented lesson effect
`r -> r + .25(1-r)` or the corresponding update to `p`, costing `.005`.
Correct targeting has net value `.130`; wrong targeting `.005`. Merging the
profiles yields `.0675`, versus an informed value `.130`, so the regret is
exactly `.0625`.

With two root and two pattern probes, known guessing/slip `.05`, and probes
assumed not to teach, expected value becomes `.107865` before probe costs.
The result concerns a known two-profile model. It does not identify a real
learner from one ordinary answer, and the probe assumptions are not imported
as human learning facts.

### The original codec and timing loss remain visible

The old finite-table codec again reconstructs its artificial table from 102
bytes versus 676 raw bytes when regular, and 774 bytes when every cell is an
exception. Its alphabet and table are artificial, not Arabic. It is preserved
as a mechanism example, not recast as a corpus benchmark.

The matched late-choice example again gives 1.25 to early commitment with
delivery cancellation and 1.8 to late content choice with the same information
and cancellation rights. Those are invented utility units.

The original repeated-media stopping policy again loses: expected day-7
accuracy **37.652753%**, compared with **38.464184%** for the same-model myopic
policy. Stopping uses 8.729167 optional interventions and 69.833333 extra
seconds, versus 10.890625 and 89.0. Its utility advantage over no interruption
is `.264614`, below the myopic policy's `.318302`. The original simulator
charges intervention time but does not displace media; it is not the newer
equal-available-time evaluation.

## 2. Corpus, partitions and provenance

The new corpus is generated by `research/arabic_mdl/corpus.py`. It combines
16 Arabic-script three-character roots, six supplied template skeletons, six
prefix strings and four suffix strings. **The Cartesian combinations are
synthetic mechanism strings, not a validated Arabic lexicon.** Some generated
forms and clitic combinations are not idiomatic Arabic.

Each of five seeds (`20261120` through `20261124`) supplies 1,200 training
records, 200 development records, and 400 records in each of three test
partitions. The development split is reserved and is not used to choose the
reported configuration. Data sizes, parameter budgets, template inventory and
learning schedule were fixed in code before the final run. Every record has a
unique synthetic source ID. No learner or third-party source text is included.

The partition rule withholds a subset of root–pattern pairs before generation.
The held-out combinations use roots and patterns present individually in
training. The “seen” test samples new records from training-supported pairs;
it is not a novel-word guarantee. The artificial shift test adds prefixes,
combining marks and suffixes outside the specified grammar. This is a stress
condition, not evidence about any real dialect.

The text is UTF-8, one newline-free form per line with a final LF. No Unicode
normalization, diacritic stripping or spelling correction occurs. Tests include
combining marks, emoji, a supplementary-plane character, Greek, decomposed
Latin accents, empty records and unseen strings. Exact reconstruction refers
to these original bytes.

The corpus manifest states origin, rights/provenance, register, split units,
review status and checksums. Bounded examples such as `مكتوب`, `مفتوح` and
the ambiguity of undiacritized `كتب` are separately labeled AI-authored and
not independently reviewed. No external Arabic analyzer was executed. CAMeL
Tools is a documented future comparator, not an installed integration.

## 3. What the codecs transmit

The NMDL frame contains a magic/version identifier, exact byte lengths,
canonical UTF-8 JSON metadata and model, the encoded payload, record count,
decoded byte count and SHA-256 integrity digest. The arithmetic coder uses a
32-bit interval and transmitted positive integer frequency tables. It emits
termination and final byte padding. A fresh decoder receives only the frame;
it does not need training records, a separate vocabulary, external bit length,
labels or annotations.

The cost ledger is exact:

`total_bytes = model_bytes + headers_bytes + payload_bytes`.

For morphology, model bytes contain all roots, patterns, prefix/suffix
inventories, probability tables, optional exception dictionary and analysis
policy. For BPE, they contain the vocabulary, merge rules and probability
table. Unigram includes its vocabulary and segmentation weights. Code lengths
refer to the implemented reference-codec catalog; the shared Python decoder
implementation is not separately transmitted for each file. This is not a
Kolmogorov-complexity or universal-optimality result.

| Method | Training and encoding |
|---|---|
| UTF-8 | Literal bytes inside the same versioned frame |
| Bytes | Smoothed byte frequencies learned from training; arithmetic coding |
| Characters | Training Unicode character inventory, with exact byte fallback for unseen characters |
| Byte LM | Training first-order byte transitions, explicit context tables and full-support fallback |
| BPE | Greedy pair merges learned only from training; deterministic segmentation and arithmetic coding |
| Unigram | Training substring vocabulary, four EM passes over all segmentations, Viterbi encoding; a transparent fixed-vocabulary unigram model |
| Morphology | Supplied and fully charged grammar, all exact candidate decompositions, learned component frequencies and literal fallback |
| Morphology with dictionary | Same grammar, plus a charged training exception lexicon and literal fallback for unseen exceptions |

The unigram implementation does not reproduce SentencePiece's pruning or
claim to be SentencePiece. Vocabulary budgets for BPE/unigram are 320, including
the 256 byte fallbacks. The byte-context model has a larger effective table;
its full size and runtime are reported rather than called parameter-matched.

The morphology analyzer retains every decomposition that reconstructs a form.
It uses normalized products of component frequencies to rank alternatives;
those are model-conditional encoding probabilities, not calibrated linguistic
confidence. The chosen root/pattern/prefix/suffix IDs explicitly transmit the
decoding choice. Alternative *meanings* are not resolved by this codec.

`heldout_cross_entropy_bits_per_byte` in the raw results is the log loss of the
**transmitted deterministic representation path** under its training model.
For a unigram or ambiguous morphology model, it is not the marginalized
surface-form likelihood over all possible segmentations/analyses. Actual
arithmetic payload length, total stream length, and this representation loss
are reported separately. Generator analyses/provenance are a separate JSON
target whose raw and compressed sidecar costs are disclosed; they are not
silently supplied to any decoder.

### Generic compression is an essential control

Explicit JSON makes model inspection easy but is not a parsimonious model
serialization. We therefore also compress every complete NMDL frame with the
same zlib setting and compare direct zlib compression of the original UTF-8
target. These are valid separate complete-stream code lengths. The direct zlib
baseline adapts to the target stream; it is an online compression comparator,
not a held-out fixed-model likelihood.

On unseen pairs, raw zlib achieves **1.804 bits/byte**. The compressed morphology
frame uses **2.365**, and the dictionary variant **2.295**. On shifted strings,
the respective values are **1.858, 5.300 and 5.640**. Thus neither transmitting
an explicit decomposition nor having a shorter uncompressed token sequence
establishes the desired compression claim.

## 4. Ablations and prediction experiments

The coding suite includes four regular baselines plus byte, byte-context and
morphology variants, and these predeclared disturbances:

- **Destroyed within-word order:** independently permute each form's characters;
  retrain every baseline on the destroyed training set and evaluate destroyed
  test strings. This changes order while retaining each word's character bag.
- **Wrong root-slot alignment:** use a frozen incorrect root-to-template slot
  mapping. A global renaming would preserve the grammar and would not test
  structure; the ablation instead makes the declared rendering relation wrong.
- **Clitic removal:** remove prefix/suffix choices from the model and count the
  increased fallback rate and code length.
- **Exception treatments:** compare literal fallback against a fully charged
  exception dictionary learned only from training.
- **Unseen combinations and artificial shift:** inspect generalization and
  failure without presenting the shift as a natural dialect.

All streams reconstruct exactly, including disrupted cases. Positive support
and literal fallback are mandatory; an unknown form cannot be discarded to
improve the compression score. Five-seed t intervals quantify variation under
the specified generator, not uncertainty about Arabic in general.

The second experiment is next-pattern classification. Given a raw preceding
form and a generated context category, predict the next artificial pattern.
The training law deliberately depends on the preceding pattern and context.
The structural model extracts candidate analyses from the raw form; it never
receives the hidden generator root/pattern indices as input. Labels are used
only as training targets and to compute the held-out outcome. A test mutates
hidden generator labels and verifies that feature vectors remain unchanged.

The factor, subword and hybrid classifiers have **390 float64 coefficients**,
identical source records, 60 full-batch updates, the same learning rate and
regularization, and the same dense matrix operation counts. Training uses 120
or 1,200 records. At 1,200 records, the declared dense arithmetic estimate is
115,776,000 operations per model. The model stores 3,120 parameter bytes.
Feature construction time and upstream vocabulary/grammar work are measured
separately. **The whole pipelines are not compute-matched**: explicit grammar
and learned subword representations impose different priors and preprocessing
costs. The report does not claim otherwise.

Held-out outputs include multiclass log loss, Brier score, accuracy and ten-bin
calibration error. The artificial shift changes both strings and the transition
law. Failure there shows the model's limited assumptions. It does not measure
human transfer, and this shallow classifier is not a language model.

## 5. Three claims, three evidence requirements

| Claim | Current evidence | What remains required |
|---|---|---|
| A: explicit morphology compresses the target | Exact finite codec and overhead accounting; it loses to raw zlib in this corpus | Licensed natural corpora, independent analysis review, better shared model serialization, matched strong compressors, held-out domains |
| B: structure improves prediction or sample efficiency | Conditional improvement on an authored pattern-transition classification task; collapse under shift | Natural contextual prediction, calibrated marginal surface likelihood, reference tokenizers/analyzers, matched total data/parameter/compute budgets and held-out roots/domains |
| C: structure improves learner diagnosis or intervention | Exact finite aliasing counterexample reproduced; no human benefit measured | Reviewed diagnostic construct mappings, identifiability study, consented common-budget experiment and genuinely later unaided outcomes |

These claims cannot be substituted for one another. A correct decoder is
software evidence. A synthetic classifier win is evidence about a defined
generator. A language-model comparison and a learner intervention trial require
their own targets, data and validation.

## 6. Reproduce and inspect

From the repository root, with NumPy and Matplotlib available:

```sh
python3 tools/evaluate_arabic_mdl.py --output /tmp/nabu-arabic-new-run
python3 -m pytest -q tests/test_arabic_mdl.py
python3 tools/reproduce_nov19_research.py --output /tmp/nabu-original-reproduction
python3 research/arabic_mdl/original/Nabu_Root_Decision_Experiments.py --output /tmp/nabu-root-original
python3 research/arabic_mdl/original/Nabu_Exact_Delayed_Choice.py --output-dir /tmp/nabu-exact-original
python3 research/arabic_mdl/original/Nabu_Media_Timing_Simulation.py --output /tmp/nabu-timing-original
```

The original timing programs additionally use pandas. The codec itself uses
only Python's standard library. Experiment output directories must be empty
or new. Earlier records are not overwritten. The test suite passed **20 tests**
on this source; the full application gates are recorded separately.

Standalone BPE coding, with an independently executable fresh decoder:

```sh
python3 -m research.arabic_mdl train --input docs/research-integration/arabic/final-study/corpora/20261120/train.txt --method bpe --output /tmp/nabu-bpe-model.json
python3 -m research.arabic_mdl encode --input docs/research-integration/arabic/final-study/corpora/20261120/test_unseen.txt --model /tmp/nabu-bpe-model.json --output /tmp/nabu-unseen.nmdl
python3 -m research.arabic_mdl decode --input /tmp/nabu-unseen.nmdl --output /tmp/nabu-unseen-decoded.txt
cmp docs/research-integration/arabic/final-study/corpora/20261120/test_unseen.txt /tmp/nabu-unseen-decoded.txt
```

The CLI refuses to replace an existing output. The encode step verifies its
round trip before writing. The fresh decode+`cmp` workflow was executed
successfully, in addition to the experiment's internal comparisons.

## 7. External primary references checked

- Rico Sennrich, Barry Haddow and Alexandra Birch (2016), [*Neural Machine
  Translation of Rare Words with Subword Units*](https://aclanthology.org/P16-1162/).
  This is the subword BPE reference, not a result reproduced by our task.
- Taku Kudo (2018), [*Subword Regularization: Improving Neural Network
  Translation Models with Multiple Subword Candidates*](https://aclanthology.org/P18-1007/).
  The paper proposes probabilistic subword training and a unigram segmentation
  model; our bounded implementation differs in vocabulary selection and pruning.
- Taku Kudo and John Richardson (2018), [*SentencePiece*](https://aclanthology.org/D18-2012/).
  A production tokenizer implementation to compare in the future; it was not
  available in this environment and no SentencePiece result is claimed.
- Ossama Obeid and colleagues (2020), [*CAMeL Tools: An Open Source Python
  Toolkit for Arabic Natural Language Processing*](https://aclanthology.org/2020.lrec-1.868/).
  A documented morphological-modeling reference; no installed analyzer,
  redistribution permission for its datasets, or human validation is implied.

The archived Nabu working paper remains a local primary project artifact, not
an independent external validation or evidence of scientific novelty.
