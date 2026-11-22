# Lexama: definition and supremacy criteria
Draft 0.1 • 22 November 2026

## The definition

Lexama is Nabu’s evidence-backed map of language. Given an occurrence in real media, it connects the original text or speech to its possible morphological structures, lexical meanings, grammatical relationships, and related constructions. It preserves the evidence and uncertainty behind those connections.

Lexama answers “What is happening in this language?” Nabu’s learner model answers “What does this person understand?” Nabu’s decision layer uses both to decide what assistance to offer. A lookup does not establish mastery, and an uncertain linguistic analysis must not become certain learner evidence.

The initial measurable ambition is Arabic morphology and contextual lexical meaning, with Modern Standard Arabic and Lebanese/Levantine evaluated separately. General language understanding, every Arabic dialect, and cross-language semantic equivalence remain separate claims requiring separate evidence.

“Supremacy” means a demonstrated advantage over the strongest eligible comparison systems on a declared task and population. It is a working ambition, not an achieved result or a claim about every LLM.

## What Lexama must represent

| Entity | Required information |
| --- | --- |
| Occurrence | Original surface, source and context, exact offsets, language/variety hypotheses |
| Morphological analysis | Segmentation, lemma, root where applicable, pattern, features, alternatives |
| Sense | Stable ID, definition, attested uses, register, variety, historical period where known |
| Construction | Multiword or discontinuous structure, grammatical constraints, roles |
| Relation | Typed link such as inflection-of, derivation-of, sense-of, translation-of |
| Evidence | Source/version, supporting span, rights/access metadata, annotation and review status |
| Decision | Candidate scores, calibration version, selected reading or unresolved alternatives |

A root is a useful structural relationship. Sharing a root does not imply that two words have interchangeable meanings or that knowledge of one proves knowledge of the other. Cross-language links must allow partial and context-dependent equivalence. Pronunciation variants and historical links need their own evidence.

Preserve original spelling and maintain a reversible mapping for normalized text. Root radicals need not occupy one continuous span. Represent missing information explicitly rather than inventing a root, definition, timestamp, or confidence score.

## How Doha could contribute

The Doha Historical Dictionary’s institutional description presents it as a record of changes in words and meanings, supported by attestations and sources across time [1]. This makes it a promising source for lexical identities, differentiated senses, historical context, and evidence for explanations.

First confirm which structured data and uses are available through an authorized export, partnership, or documented interface. Public browsing alone does not establish bulk access or redistribution rights. No public API or training license is assumed in this draft.

Ingest permitted entries into a versioned lexical store. Preserve distinct senses, source references, dates and uncertainty. Join morphological candidates to lexical entries. Retrieve the relevant attestations, then rank senses against the actual sentence, genre, variety, and period. Validate the explanation against that evidence.

Historical attestation does not establish present-day frequency, modern slang meaning, or Lebanese usage. Add contemporary corpora and reviewed dialect material for those purposes. Retain conflicts between sources for review.

Existing morphology resources should be evaluated as components and baselines. Camel Morph MSA provides an Arabic analyzer/generator with extensive lemma coverage and CAMeL Tools integration [2]. Its fit and relevant data/code licenses need checking before integration.

## Proposed backend

1. Preserve the occurrence and reversible normalization.
2. Generate plausible morphological analyses using lexical and grammatical constraints.
3. Retrieve lexical senses, attested examples, and construction evidence.
4. Rank joint interpretations using sentence context and variety hypotheses.
5. Calibrate uncertainty, retain credible alternatives, and abstain when unsupported.
6. Return a compact explanation with exact highlights and inspectable evidence.
7. Record reviewed corrections and versioned outcomes for evaluation and improvement.

Use a fast lexical/grammar path for common cases. Route difficult cases to a contextual model when it improves measured quality. A language model may propose, rank, or explain analyses, but unsupported proposals remain unverified.

Cache by the inputs the result actually depends on, including context, source versions and analyzer version. A surface string alone is insufficient for caching a contextual meaning. Bound candidate expansion and measure the recall lost by pruning. Report timeouts and resource limits as outcomes.

## Concrete visual behavior

For the authored example فسيكتبونها, show the morpheme sequence ف | س | ي | كتب | ون | ها with highlighted source spans. Explain the future marker, verb and agreement jointly, and the attached object pronoun. The sentence still determines antecedents and the most appropriate reading.

The original فكلمتلكياهم remains a useful dialect stress case. Its intended segmentation, pronunciation, participants and interpretation need speaker validation. A visually persuasive diagram does not count as linguistic validation.

The reader initially sees the useful contextual meaning. Expanding reveals the pieces, alternatives and evidence. Backend richness should not require a user to navigate a graph or decipher tags.

## Proposed acceptance gates

These are design targets, not measured results or established industry thresholds. Freeze them before evaluating the final blind set. Report every gate separately.

| Dimension | Proposed gate | Measurement |
| --- | --- | --- |
| Source fidelity | 100% valid offsets and reversible normalization on conformance suite | Unicode, diacritics, spaces, punctuation, RTL rendering, discontinuous radical spans |
| Morphological accuracy | At least 98% exact joint accuracy on answered in-scope MSA occurrences at at least 95% coverage | Segmentation, lemma and required features jointly correct; abstentions count against coverage |
| Dialect morphology | At least 95% exact joint accuracy at at least 85% coverage for the explicitly declared Levantine scope | Qualified speaker-reviewed data; report Lebanese and other included varieties separately |
| Contextual sense | At least 90% correct top-ranked sense at at least 90% coverage | Adjudicated sense inventory; equivalent answers accepted under a frozen rubric |
| Ambiguity | At least 95% recall of adjudicated plausible readings with at most five returned candidates | Also report candidate precision and average set size; ambiguity scored separately from top-one sense |
| Reliable uncertainty | At most 1% error among high-confidence answers at at least 80% coverage | Threshold chosen on development data; publish risk-versus-coverage and calibration plots |
| Evidence | Every factual lexical claim carries a source or explicit inference label; at least 99% source support in a blinded audit | A valid URL alone does not establish support; measure invented citations separately |
| Generalization | At least 90% morphology joint accuracy on unseen valid combinations at at least 90% coverage | Separate familiar lemmas in new combinations from held-out lemma/root families |
| Comparative advantage | At least 20% relative error reduction over strongest eligible baseline on both primary tasks | Include abstentions as failures for answerable items; paired 95% confidence interval for improvement must exclude zero |
| Robustness | No major predeclared slice more than two percentage points below strongest baseline | Compare at matched coverage; uncertainty intervals must support any non-inferiority claim |
| Latency | p95 at most 150 ms for warm local morphology and at most 1 second for end-to-end contextual answers | Fixed reference hardware and load; measure cold start, cache hits/misses, fallbacks and failures separately |
| Cost | At most half baseline serving cost at matched quality and coverage | Include retrieval, compute, fallback calls and amortized preprocessing; disclose curation and engineering costs separately |
| Repairability | A reviewed correction produces a versioned fix within one working day in a staged exercise | Replay prior cases, verify the target fix, check protected regression sets |

Some gates may conflict or prove unrealistic. Change them only through a documented revision and evaluate against a new untouched holdout. Do not silently weaken targets after seeing results.

## The comparison that earns the claim

Evaluate four systems with the same context and answer schema: a strong LLM alone, a strong LLM with the same dictionary and retrieval evidence, an established specialist analyzer plus contextual disambiguation, and Lexama. Include a matched-resource hybrid baseline wherever feasible. Pin model versions, prompts, tool access, budgets, hardware and decoding settings.

The dictionary-enabled LLM comparison is essential. It distinguishes a better architecture from an advantage due solely to extra evidence.

Begin with an independently annotated pilot for feasibility and sample-size planning. Aim initially for at least 6,000 adjudicated occurrences across MSA, declared Levantine varieties, historical text, ambiguous forms, unseen compositions, and noisy or mixed-language input. Allocate at least 500 examples to each primary slice, with the final size determined by uncertainty and power requirements. Overlapping slices must be labeled.

Use two independent qualified annotators and adjudicate disagreements. For genuinely unresolved cases, annotate acceptable sets rather than force one answer. Split by document/source and near-duplicate group. Add explicit held-out lemma/root-family tests. Use a second independently sourced test collection for replication. Freshly collected or commissioned examples reduce some contamination risk, but cannot prove what an external LLM has previously seen.

Keep the final test labels out of development, prompts, retrieval, tuning and correction workflows. Once inspected for development, a test set becomes development material. Bootstrap or otherwise estimate uncertainty at the document/source level to account for correlated occurrences.

Publish failures, coverage, slice results and operating costs alongside average scores. Averages cannot authorize a claim for a dialect that failed its own gate. Security and integration gates also require tenant isolation, bounded processing, server-side credentials, and treating retrieved text as data rather than instructions.

## Mapping success and teaching success

Passing the mapping gates permits a scoped claim about linguistic analysis. It does not establish improved learning.

For a learning claim, conduct a separately preregistered randomized study comparing Nabu assistance with and without Lexama under matched exposure time and interface conditions. Measure delayed comprehension, recall and productive transfer, including unseen examples. Specify a practically meaningful minimum effect and power the study before recruitment. Report attrition, uncertainty and assistance dependence.

The interface gate is equally concrete. A reader should obtain a useful contextual answer in one interaction, with optional expansion for morphology and evidence. Validate this with representative users and measure comprehension, completion time and unnecessary interruptions.

## First implementation tranche

1. Freeze the occurrence, analysis, sense and evidence schemas.
2. Build a permitted dictionary adapter and a small inspected lexical sample.
3. Create a speaker-reviewed pilot across morphology and sense ambiguity.
4. Establish all four baselines and a reproducible evaluation harness.
5. Add constrained retrieval and contextual ranking to the isolated morphology lab.
6. Measure the gain from each component by removing it in turn.
7. Expand the data and qualify each scope before production integration.

This document proposes architecture and acceptance criteria. It does not establish that the current prototype meets these gates, that Doha data has been integrated, or that any superiority benchmark has been passed.

## Sources

[1] Arab Center for Research and Policy Studies. “معجم الدّوحة التّاريخيّ للّغة العربيّة، نهضة لُغويّة شاملة، ومِنصّة مفتوحة للباحثين والدارسين والمهتمّين.”
https://www.dohainstitute.org/ar/ResearchAndStudies/Pages/doha-historical-dictionary-open-to-researchers-scholars-and-interested-parties.aspx

[2] Khairallah et al. (2024). Camel Morph MSA: A Large-Scale Open-Source Morphological Analyzer for Modern Standard Arabic.
https://aclanthology.org/2024.lrec-main.240/

