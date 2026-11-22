# Lexama 0.2: Council decisions

This review covers `public/lexama-puzzles.json`, `lexama/composition.py`, and the browser source-reassembly implementation in `public/lexama-composition.js`. The Council is a set of engineering and linguistic review perspectives, not independent human linguistic certification.

## Scope accepted for this release

The versioned catalog `lexama-pieces/1` contains exactly **25 recipes across all 12 registered languages**: three Arabic recipes and two for each other language. Every pack is `authored-unreviewed`. These are finite pedagogical demonstrations, not productive grammars, comprehensive language coverage, or a benchmark against language models.

The backend indexes declared piece-ID sequences and returns their authored realization. It does not infer a grammar from the operation labels. A matching recipe is accepted; a prefix is `incomplete`; the same pieces in another order are `order-needed`; other combinations are `outside-scope`. Unknown or duplicate piece IDs are rejected. **Outside scope means this inventory cannot validate the combination, not that the language forbids it.**

| Language | Declared outputs | Decision and boundary |
| --- | --- | --- |
| English | helpful; unhelpful | Join declared bases and affixes; do not generalize attachment to arbitrary words. |
| Arabic | كَتَبَ; دَرَسَ; كَاتِب | Root and pattern jointly realize a stem. Root-consonant and pattern-vowel alignments are analytical overlays, not extra adjacent surface pieces. |
| Chinese | 学生; 学校 | Present fixed lexical compounds. Characters, morphemes and words must not be treated as interchangeable units. |
| French | du livre; au marché | Preposition and definite article fuse; spaces remain before the noun. The declared reading of `du` does not resolve its analyses in other contexts. |
| Russian | домик; домики | Show the diminutive and a plural form. The isolated plural does not establish its case. |
| Spanish | dame; dámelo | Attached pronouns change the spelling requirements of the complete word. `da` maps to `dá` in the second output; output alignment is distinct from input-tile spelling. |
| German | aufstehen; ich stehe auf | Show joined infinitive versus separated particle in a finite clause. The catalog explains their relationship; it does not implement a general discontinuous-syntax parser. |
| Italian | rileggere; riscrivere | Admit the two declared repeat readings; do not infer every prefixed word's meaning from its pieces. |
| Japanese | 食べます; 食べました | Combine the declared stem 食べ with teaching chunks. This is not a universal rule for removing る or identifying atomic morphemes. |
| Korean | 먹어요; 먹었어요 | Show written stem, tense and politeness chunks. This is not pronunciation prediction or arbitrary Hangul/jamo splitting. |
| Portuguese | do livro; no livro | Preserve both grammatical contributions in a shared fused output span. |
| Turkish | evlerimizden; okullarımızdan | Accept the two explicit allomorph sequences. The `harmony` label illustrates these forms; it is not an implemented universal harmony engine. |

## Keep composition separate from the source

The catalog workshop realizes authored recipes. Source reassembly instead builds pieces from the selected view's exact source substrings, including intervening spaces, punctuation and context. It validates the selection text and unit spans against the current supplied source and recognizes only the original sequence as `source-match`. This checks reconstruction, not whether the selected analysis is linguistically correct.

Keep the existing document, owner, revision and analysis checks around that browser operation. The reassembly helper's substring checks alone are not an authorization or revision-binding mechanism. Root/pattern overlays must never be added again to the source's surface pieces. Save an assembled result through the existing new-reading flow, preserving the original document.

All alignments use UTF-16 offsets. Preserve original Unicode and spelling; do not silently normalize, reverse RTL strings, or reuse source offsets for rewritten output. Arabic consonant/vowel analytical spans may lie inside a displayed grapheme: they are annotations, not independently movable grapheme-safe source tiles. Rendering should preserve their combined shaping. Future editable segmentation needs explicit combining-mark, surrogate and grapheme-boundary tests.

## Simplicity, performance and evidence

- Keep a small piece tray, visible result, short explanation, and keyboard-accessible reorder controls. Put realization constraints and recipe validation behind this interface.
- Index the finite recipes rather than enumerate all possible combinations. Cache immutable catalog data; do not globally cache private source text or contextual learner results.
- Reuse a validated analysis during rearrangement. The performance changes and their measured limits are documented separately in `PERFORMANCE.md`.
- Matching a recipe, reconstructing visible text, showing an example, or moving tiles creates **no mastery, recall, assessment or production-success evidence**. Both composition implementations explicitly return false for learning and assessment evidence creation.
- The available pieces include affixes, stems, words, roots, patterns and teaching chunks. Call them “pieces” or “chunks”; do not label every tile an atomic morpheme.

## Verification and next expansion gate

Check catalog coverage against the language registry, every declared output and alignment, browser/backend status agreement, invalid identities, reorder behavior and explicit version changes. Check source reconstruction with punctuation, repeated text, whitespace, diacritics, emoji and RTL text. Distinguish deterministic fixture success from independent linguistic validity.

Before adding productive generation, require language/variety-specific realization rules, licensed lexical entries, explicit ambiguity and abstention, reviewer attribution, and independently held-out examples. Preserve alternative analyses and do not turn a single authored answer into a claim that all other forms are wrong. Learning claims require a separate assessment design that records assistance and independent responses.

## Primary reference material

These references support the design constraints; they do not certify this catalog or establish measured learning improvements.

- [Unicode UAX #29: text segmentation](https://www.unicode.org/reports/tr29/) — grapheme and word boundaries; these are not morphological analyses.
- [Turkish Language Association: major vowel harmony](https://tdk.gov.tr/icerik/yazim-kurallari/buyuk-unlu-uyumu/) and [minor vowel harmony](https://tdk.gov.tr/icerik/yazim-kurallari/kucuk-unlu-uyumu/) — harmony patterns and exceptions.
- [Leibniz Institute for the German Language: verb particles](https://grammis.ids-mannheim.de/progr@mm/6922) — joined and separated verb-particle forms.
- [Universal Dependencies: Chinese tokenization](https://universaldependencies.org/zh/tokenization.html) — differing annotation policies caution against equating characters with words.
- [RAE/ASALE: verb forms with clitic pronouns](https://temporalweb.asale.org/ortograf%C3%ADa/formas-verbales-con-pronombres-cl%C3%ADticos) — joined spelling and accentuation.
- [Académie Française: de, seventh edition](https://www.dictionnaire-academie.fr/article/A7D0086) — historical dictionary documentation of `de + le → du`; this is not a modern review of our exercises.
- [Treccani: rileggere](https://www.treccani.it/vocabolario/rileggere/) and [ri-](https://www.treccani.it/vocabolario/ri/) — lexical composition and variation in prefixed meanings.
- [Porto Editora, Infopédia: do](https://www.infopedia.pt/dicionarios/lingua-portuguesa/DO) — Portuguese contraction.
- [Gramota dictionaries: домик](https://gramota.ru/meta/domik) — diminutive entry and inflected forms.
- [National Institute of Korean Language: 먹었어요 pronunciation](https://www.korean.go.kr/front/onlineQna/onlineQnaView.do?mn_id=216&pageIndex=1&qna_seq=324097&searchCondition=&searchKeyword=) — written form versus pronunciation.

Arabic, English and Japanese recipes remain authored demonstrations pending explicit language-specialist review, as do the other packs. The links above should not be represented as endorsements of particular generated analyses.
