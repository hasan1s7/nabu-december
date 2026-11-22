# Lexama 0.2.0 — pieces and performance

Lexama is the language-mapping component inside Nabu's reader. Version 0.2 adds **Build with pieces**: 25 declared construction recipes across all 12 supported languages, exact-source reassembly, and faster morphology projection with compared readings preserved. See `docs/lexama02/RELEASE.md` and `docs/lexama02/COUNCIL-DECISIONS.md` for the implementation and its finite scope. This build connects the previously isolated Arabic morphology engine to the authenticated reader and adds a versioned lexical pilot, exact root highlights, alternative-reading controls, dictionary-pack validation, and an offline comparison harness.

## Run

Extract the entire package. Use `Start-Nabu.cmd` on Windows, `Start-Nabu.command` on macOS, or `python3 start_local.py` on Linux. Keep the existing browser profile and data configuration. Open `/lexa` on the local address printed by the launcher. The page now displays **Lexama**; existing `/lexa` URLs and stored state remain compatible.

Sign in to your existing local Nabu account. Add an Arabic text, select a complete word, and press **Lexama · See the pieces**. The connected local Python server runs the analyzer without a paid language provider. A static-only page or unsigned-in guest retains the previous authored examples and exact-source fallback; it does not execute the Python morphology engine.

Try `فسيكتبونها`, `فسيستخدمونها`, `وبمدرستهم`, and `فاستسلمتُ`. For `فرسمتلكياهن`, declare the text's variety as Lebanese or select the experimental Levantine profile. Unsupported spellings remain unresolved. The original `فكلمتلكياهم` keeps its authored, unreviewed analysis.

The local results page is `/lexama-results.html`. Its figures are recorded results from the supplied build, not a test execution triggered by opening the page. Current logs, XML results and screenshots are in `docs/lexama02/`. The prior 0.1 evidence remains in `docs/lexama/` as a historical record.

## What meshes with Nabu

- The existing document route verifies account, tenant scope, document revision, source hash and original UTF-16 selection before running Lexama. No new authentication system or database schema was introduced.
- The optional structure dialog presents morphology, root alignment, lexical senses and source metadata. Multiple readings remain explorable; a context cue is not a calibrated probability.
- Showing help uses Nabu's existing assistance receipts. It creates no assessed success or automatic mastery update. Save, practice, return and `productMode: null` remain governed by the existing application.
- All 12 registered languages retain their existing reader/help/save/practice paths. Expanded productive analysis is explicitly an Arabic preview. Other languages retain their authored examples or exact-source unavailable result.
- Lexical identity is lemma + part of speech + variety. A shared root never automatically merges word meanings or learner evidence.
- Source inspection has no paid provider calls and does not transmit text to Doha or another dictionary service.

## Lexical data

The build contains 12 original, unreviewed pilot senses with constructed examples. **Doha Dictionary is not connected.** No Doha entries were scraped, copied, or used for training. The compiled morphology inventory is derived from the separately attributed Arabic PUD corpus. See `labs/arabic_morphology/data/NOTICE.md` and the included license.

An operator can validate an authorized JSON dictionary pack with:

```sh
python -m lexama.import_dictionary authorized-source.json normalized-source-v1.json
```

The pack follows `lexama/pilot-lexicon.json`, with source identity/version/license/permission metadata, unique sense IDs, lemma, POS, variety, definition, review status, and example provenance. Metadata validation does not independently establish data rights or linguistic accuracy. Point `NABU_LEXAMA_DICTIONARY` to the normalized pack before starting the server. Restart for a new version. External pack text is rendered as escaped content and never fetched as a URL or executed as an instruction.

This adapter accepts an already authorized structured export. It is not a Doha-specific API client. A source-specific converter and the actual access agreement remain dependencies for a future Doha integration.

## Research and reproducibility

`docs/lexama/SPECIFICATION.md` preserves the proposed supremacy gates under the Lexama name. The current release does not meet or claim those gates. The corpus report measures candidate inclusion of lemma/POS. Its holdout has been inspected during development and is not a fresh blind test.

```sh
python -m pytest -q tests/test_lexama.py tests/test_lexa_structure.py
node --test tests/lexama.dom.mjs tests/lexa-structure.dom.mjs tests/lexa.dom.mjs
python labs/arabic_morphology/test_morphology.py
python labs/arabic_morphology/corpus.py check
python labs/arabic_morphology/corpus.py evaluate
python tools/build_lexa.py --check
python tools/build_identity.py --check
```

Install the repository's declared development dependencies to run tests. The optional `tools/capture_lexama.mjs` requires Playwright and its Chromium browser or `CHROMIUM_PATH`. This environment's delivered screenshots were captured through native Chromium UI interaction because the headless launcher was unavailable.

The comparison harness takes JSONL files:

```sh
python -m lexama.evaluate gold.jsonl lexama-predictions.jsonl baseline-predictions.jsonl --output comparison.json
```

Each gold row has `id`, `documentId`, `task` (`morphology` or `sense`), `accepted` (a nonempty list of canonical answer labels) and optional `slices`. Each prediction has the same `id` and an `answer` label or `null` for abstention. IDs must match exactly. Labels and equivalence rules must be defined before evaluation. The harness reports coverage, conditional and overall accuracy, errors including abstentions, slices, and paired document-bootstrap intervals. Input file hashes are recorded. It cannot verify annotation quality, independence, model contamination, matched resources or research review.

No LLM benchmark, calibrated confidence study, independent dialect review or human-learning trial has been completed in this build. These are concrete remaining research dependencies.

## Package status

This is an isolated review candidate on `work/lexama-puzzles`, based on Lexama 0.1. It has not been merged or deployed. Existing release history is retained. Desktop Alpha acceptance is unchanged. The archive contains application source and evidence, with no preview account database, credentials, virtual environment, or dependency cache. Run through the normal launchers so account data remains outside the extracted application folder.
