# Lexa Arabic morphology lab

Paste a word that is missing from Lexa’s example list. The lab proposes compatible analyses, highlights pieces in the original spelling, and lets you switch between readings. Each analysis is provisional. This branch adds an independent local program under `labs/arabic_morphology/`.

## Run it

Extract the whole archive. On Windows open **Morphology-Lab/Start-Morphology.cmd**. On macOS open **Morphology-Lab/Start-Morphology.command**. On Linux run `python3 lab.py serve` in that folder. Python 3.11 or newer is sufficient. The preview opens on a local address, selects a free port, and accepts a passage of up to 128 words and 4,096 UTF-16 units. Close the launcher to stop it. The program uses the Python standard library, reads its own word index, and keeps each submitted passage in memory only for that request.

| Try | What to inspect |
| --- | --- |
| **فسيكتبونها** | The connector, future marker, subject prefix, writing stem, agreement ending and object. Both subject pieces participate in the same reading. |
| **فسيستخدمونها** | The same outer grammar around a Form X verb learned from the corpus. Neither full spelling occurs in the stored observations. |
| **كَتَبَ** and **كُتُب** | Written vowels distinguish the active perfect verb from the plural ‘books’. Removing the marks allows additional readings. |
| **وبمدرستهم** | The same visible pieces can give ‘their school’ or ‘their female teacher’. Select each candidate to compare the lemmas. |
| **فكلمتُ لكيهم** | The space creates two selections. Under the MSA rules the first word has a first-person suffix. The second spelling remains unresolved. |
| **فرسمتلكياهن** | Switch to the experimental Levantine profile. The speaker and addressee readings share five visible pieces. The same rule accepts other declared verbs and object forms. |

## How the automation works

1. The compiler reads the pinned Arabic PUD corpus, reserves 66 documents for evaluation, and derives a reusable lexical index from the other 331. It can be rebuilt byte for byte from the bundled source.
2. The MSA engine indexes stem paradigms once. During a lookup it tries only matching prefix and suffix orders. It checks lexical compatibility, agreement, attachment, specified vowels, and the orthographic changes the grammar supports. Active/passive forms, broken plurals, duals, article contraction and attached pronouns have distinct rules. An attested spelling can also supply a lemma while leaving the interior of the word unresolved.
3. The resolver returns all compatible candidates in its inventory. Written tashkīl can remove a candidate. Context ranking is open. The displayed root comes from a declared lexeme or a corpus-supported template. Where radical letters overlap an affix or disappear in writing, the projection gives exact radical ranges only when the underlying alignment licenses them.
4. The renderer slices the original source using UTF-16 offsets. Vowels, shadda, elongation marks, punctuation and repeated occurrences keep their places. Showing a possible analysis creates no learner evidence and makes zero provider calls.

This lab’s implementation and paradigms are local. The separation of lexical stems from compatible affixes follows a tradition represented by CAMeL Morph. Its data and software are independent of this preview. [CAMeL Morph MSA](https://aclanthology.org/2024.lrec-main.240/) · [CAMeL morphology guidelines](https://camel-guidelines.readthedocs.io/en/latest/morphology/)

## Coverage and limits

The compiled inventory includes 1,652 singular nominal lemma/POS entries, 610 observed plural stem/lemma/POS entries, 279 verb paradigm specifications and 4,793 observed spelling/lemma/POS triples. The categories overlap. Original Nabu entries supply selected English glosses and additional rules. The corpus citation, license and transformations are in [the data notice](data/NOTICE.md).

The Levantine profile supports a small unvocalized nominal and possessive inventory and six verbs in the experimental beneficiary/object construction. The indirect-object surface group in this version is **لك**. Qualified speakers have yet to review these candidates. Additional varieties, unmodeled weak-verb alternations, spoken vowel patterns, grammatical moods and cross-word clitic attachment can remain unresolved. Corpus-only entries can identify a lemma or an inflection with no English gloss. English glosses in the other entries describe lemmas; they are not sentence translations.

## Reproduce the checks

From the lab folder, run the commands below. The tests include 120 independently assembled affix combinations absent from the observed-form table, competing word senses, case and person constraints, known gaps, two Arabic orthographies, astral characters, exact radical highlighting and an actual loopback request.

```sh
python3 test_morphology.py
python3 corpus.py check
python3 corpus.py evaluate
python3 corpus.py benchmark
python3 lab.py analyze --profile msa "فسيكتبونها"
python3 lab.py analyze --profile levantine "فرسمتلكياهن"
```

The evaluation counts a match when the candidate set contains the annotated unvocalized lemma and part of speech. It reports results for all target noun, adjective and verb occurrences, and separately for spellings absent from the training documents. The units are treebank syntactic words, some already stripped of clitics. Candidate inclusion does not measure segmentation accuracy, ranking accuracy, dialect validity or learning. The development run informed which paths to expand. The default report is reproducible against this pinned corpus. The benchmark reports local wall time and depends on the machine.

## Morning merge

The branch is **work/arabic-morphology-lab**. Its parent is the Council reader at **6eefc87cd63b7640f95eab45aec9a781ccd4c1ef**. No application router, account storage, reader asset or product mode is changed on this branch. The archive includes a Git bundle for that parent and an additive patch for other checkouts. In a checkout of the Council reader, the following prepares the review branch.

```sh
git bundle verify /path/to/Arabic-morphology.bundle
git fetch /path/to/Arabic-morphology.bundle refs/heads/work/arabic-morphology-lab:refs/heads/work/arabic-morphology-lab
git diff --stat feat/lexa-occurrence-reader...work/arabic-morphology-lab
```

Run `node labs/arabic_morphology/check_reader.mjs` in the Council checkout to exercise the actual reader validator and renderer. From an extracted lab, the same script takes the absolute path to the Nabu application as its first argument.

The integration point is `lexa_adapter.as_lexa_structure(document, start, end, profile, choice)`. It returns a view for the existing source-range validator. An unresolved selection returns `None`; an ambiguous selection initially shows the alternatives, and an explicit choice yields that candidate’s pieces. The connected route owns account, revision and source-hash validation. Its existing authored analysis can keep precedence with the lab consulted on the Arabic fallback. Before exposing this in the reader, add the generated/attested labels and candidate selector to its existing panel and decide the offline path. The lab preview already runs offline with its local Python process.
