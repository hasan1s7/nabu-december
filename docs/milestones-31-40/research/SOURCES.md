# Primary sources and limits

Sources were checked on 21 November 2026. The papers below also appear on
[Yiqiao Zhong's official publication list](https://pages.stat.wisc.edu/~zhong35/publications.html).
No author is claimed to have participated in, reviewed or endorsed Nabu.

## Posterior representations and task geometry

Hao Yan, Haolin Yang and Yiqiao Zhong, **Task Vector Geometry Underlies Dual
Modes of Task Inference in Transformers**, arXiv:2605.03780v2, 7 November 2026.
[Versioned primary text](https://arxiv.org/html/2605.03780v2).

The paper studies latent-task sequences and posterior-aligned task vectors.
Its expressivity result assumes specified representation and architectural
conditions; it does not prove training must find that solution. Its dimensional
obstruction uses regularity and predictive-dimension assumptions. It does not
prove orthogonality; near-orthogonality is empirical. The authors describe
Markov-data assumptions, an adverse long-context boundary, and limitations of
the observational pretrained-model analysis. Nabu's four-state experiment
borrows the question of decision-preserving state, not a claim that a learner
posterior and transformer activation are the same object.

## Counting and evolving state

Liang Twist Shan, Tianyu Hu, Hao Yan and Yiqiao Zhong, **Targeted Retrieval,
Compact Representations: How CoT Reasoning Improves Long-Context Counting**,
arXiv:2609.38958v1, 30 September 2026.
[Versioned primary text](https://arxiv.org/html/2609.38958v1).

The paper connects enumeration traces, targeted retrieval and counter-state
interventions in a counting task. It does not establish a general human-learning
effect or a universal reasoning mechanism. The authors note that transferred
states also carry record content and leave a more direct update-circuit account
open. Nabu's proposed explicit-state/ledger comparison remains a separate,
unexecuted experiment. The present numerical results contain no new transformer
activation measurements or hidden reasoning traces.

## Permitted natural Arabic data

[Universal Dependencies Arabic PUD documentation](https://universaldependencies.org/treebanks/ar_pud/index.html)
and [the upstream repository README](https://github.com/UniversalDependencies/UD_Arabic-PUD/blob/master/README.md)
identify the corpus as 1,000 parallel news/Wikipedia sentences with professional
Arabic translation, and specify CC BY-SA 3.0. They recommend ten-fold
cross-validation if the test-labelled corpus is used for training. This
assignment retains the original data, complete attribution and license; the
compression benchmark uses document-disjoint folds and the exact original-text
field. Corpus annotations do not establish a qualified review of Nabu's tasks.

The bundled [provenance record](../../../research/milestones31_40/data/arabic-pud/PROVENANCE.json)
contains exact Git blob identities, byte counts and SHA-256 digests. The original
license applies to the natural text and its derived selections/archives.
Synthetic posterior and planning numbers remain distinct from that natural text.
