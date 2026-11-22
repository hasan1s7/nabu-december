# Lexama 0.3 — open dictionaries across Nabu

This review candidate adds actual Wiktionary evidence to all 12 languages registered
in Nabu: English, Arabic, Chinese, French, Russian, Spanish, German, Italian,
Japanese, Korean, Portuguese and Turkish. It is isolated on
`work/lexama-open-dictionary`; no merge, deployment or GitHub push is implied.

Open a saved reading, select a word or expression, and open **Lexama / See the
pieces**. Dictionary meanings now include source links, contributor histories,
license, language/variety labels and sense identities. More than eight senses are
collapsed behind a disclosure. Unknown selections remain explicit gaps. Arabic
still offers multiple morphological candidates; selecting one does not establish
its correctness. The original فكلمتلكياهم diagram and existing piece workshop remain.
For other languages, dictionary lookup does not invent a morphological segmentation.

The complete included public data pack runs offline. Reader lookups make no external
requests, send no private text to a dictionary service, and create no learning or
assessment event. Owner isolation and document-revision checks use existing routes.
Glosses are English. Existing language-specific reading, help, save, practice and
return paths remain subject to the all-language tests. The existing provider-based
help flow still has its independent configuration requirements.

## Source and quality

Source: English-edition Wiktionary via the official Kaikki/Wiktextract bulk download,
not Almaany or Doha. Almaany's published terms prohibit automated access/copying;
Doha was not imported. The source page identifies a 2026-10-01 dump. The included
manifest contains the fetched bytes' SHA-256 and actual per-language counts.
`lexama/data/NOTICE.md` documents attribution and transformations; the adapted data
is CC BY-SA 4.0. Quotes, media and translations are excluded from this adaptation.
Entries without structured glosses remain gaps unless the source supplies a resolvable redirect. Inflected forms and form-of links are retained; indexes cover headwords, canonical
forms and explicit alternatives, not every possible generated inflection.

Community dictionary entries have extraction errors, uneven coverage and editorial
variation. Arabic ar does not establish MSA or Lebanese usage; apc/ajp remain distinct.
Chinese zh spans varieties: a match in Nabu's zh-CN view is not Mandarin certification
or automatic script conversion. Source-declared spelling links resolve simplified/traditional variants, preserve all declared targets, and retain their source pages. Accents, case and Turkish dotted/dotless I are
preserved. Specified Arabic vowels constrain lookup. Senses are not automatically
selected from context and no statistical confidence is invented.

This release supplies lexical evidence. It does not train a language model, establish
Doha-level historical attestation, or prove superiority over LLMs. Engineering tests
and sample lookup timing are not independent linguistic or human-learning evidence.

## Reproduce and update

The release ZIP includes the indexed data assets. Git stores code, source metadata,
licenses and exact data hashes; multi-gigabyte downloaded data is kept out of Git.
The source build identity includes the data manifest. Each immutable read-only data
shard is size/SHA-256 verified before its first use in a process. No private-text
cache is introduced. First access includes verification cost; warm queries decompress
only matching entries. Missing or altered assets fail rather than substituting pilot
definitions.

For a fresh checkout, download the matching published data pack or rebuild into a
new directory using the current source page's dump date:

```sh
python -m lexama.fetch_open_dictionary /tmp/lexama-source --dump-date 2026-10-01
python -m lexama.build_open_dictionary /tmp/lexama-source/nabu-raw.jsonl.gz /tmp/lexama-source/download.json /tmp/lexama-pack
```

The live bulk URL changes over time. Check the date before refreshing; a future
download is a new snapshot, not a reproduction of the included bytes. Review counts,
differences and tests before replacing an installed pack. Preserve the existing pack
for rollback. The importer refuses to overwrite a populated destination.

Verification is recorded in `verification.json`, `COVERAGE.md`, test XML and screenshots.
The 0.1 and 0.2 reports remain historical evidence. `NABU_LEXAMA_DICTIONARY` still accepts
an explicit JSON dictionary override; the old cue-ranking tests use that original
pilot fixture explicitly, while new integration tests use the real default pack.

The final `dictionary.xml` run supersedes that module’s cases in `python.xml`. One test initially assumed Chinese references had only one hop; it was corrected to allow additional explicitly declared targets. The earlier log remains included. Test totals use each case once.
