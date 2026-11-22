# Lexama 0.2.0 — pieces and performance

An isolated review branch, `work/lexama-puzzles`, based on Lexama 0.1 source commit a8ae623. It has not been merged or deployed.

## Try it

Launch Nabu using its existing launcher, open `/lexa`, then choose **Build with pieces**. Select a language, tap or drag pieces into the row, move them earlier/later, and inspect the realized output. Tap an assembled piece to see its contribution. **Show an example** cycles through the declared recipes. **Save as a new reading** preserves the original and sends the result through Nabu's existing reading, help, save and practice flow.

To reconstruct an analyzed source, open **Lexama · See the pieces**, select an analysis if required, then **Reassemble these pieces**. The original فكلمتلكياهم example supports this path. Every original character, including gaps, is retained. This is exact-source reconstruction, not a claim that the chosen analysis is certain.

The workshop runs without provider calls. Signed-in catalog saves additionally validate the recipe with the authenticated backend; guest assembly remains local. Contextual generated help still requires an independently configured provider.

## Implemented

- 25 authored construction recipes covering all 12 registered languages, with finite result validation in browser and Python from one versioned catalog.
- Direct joining, fusion, spelling changes, Arabic root/pattern interleaving, German separated forms, and declared Turkish harmony sequences.
- Pointer, keyboard and explicit earlier/later controls; RTL order follows the language, without reversing stored text.
- Input/output alignments kept separate when spelling changes or multiple pieces share a fused output span. Arabic within-grapheme overlays preserve joined shaping; a separate contribution strip makes the exact letters and marks legible.
- The original source and its offsets stay intact. Saved results receive a new document identity and retain an assisted-composition record. No assembly result updates mastery or creates an assessment event.
- Owner/account/tenant guards on both web and extension composition routes, CSRF and origin checks, version and payload limits, output escaping, and stale-dialog guards.
- One analysis per occurrence, direct UTF-16 occurrence extraction, dictionary-only precomputation, and request-local lexical reuse. No private-text cache or candidate pruning was added.

## Evidence and limits

`verification.json` and the XML/log files record the executed engineering suites. `/lexama-results.html` displays the same results. `PERFORMANCE.md` and `performance.json` give the before/after benchmark and its scope: warm local Python projection, excluding HTTP, rendering, concurrency and cold start.

The optimized projection matched the baseline on all 1,510 existing PUD evaluation occurrences and authored scenarios, excluding release-specific engine and artifact identity. This preserves observed behavior; it does not prove that the linguistic analyses are correct. The prior corpus score remains a development candidate-inclusion result, not a new accuracy result.

These are finite, unreviewed pedagogical recipes, not productive grammars for 12 languages. An unsupported combination means “outside this inventory,” not “ungrammatical.” German relations are illustrated and aligned but are not a general discontinuous-syntax parser. The catalog chunks are not all atomic morphemes. No Doha Dictionary data was imported. No independent LLM superiority or human-learning result is claimed.

The council's cross-language decisions and next expansion gates are in `COUNCIL-DECISIONS.md`. Expand through reviewed language packs and explicit realization tests before adding unrestricted generation. Keep dictionary senses, morphological possibilities, contextual interpretation and learner evidence distinct.

## Reproduce

Use the project's declared Python environment and installed Node dependencies. Run `python tools/build_lexa.py`, the tests recorded in the verification XML, and `python tools/report_lexama02.py`. `python tools/benchmark_lexama02.py` needs the recorded baseline Git commit; the included incremental Git bundle retains that history when applied to the 0.1 repository. `python tools/build_identity.py --check` verifies packaged source hashes; `--require-clean` additionally needs a Git checkout.

Private SQLite databases, sessions, browser profiles and node_modules are excluded from the release archive. This release does not claim to fix every authentication or infrastructure issue mentioned in earlier discussions.
