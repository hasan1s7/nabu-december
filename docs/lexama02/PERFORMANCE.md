# Lexama 0.2 performance review

The engineering council prioritized removing duplicated work while preserving every linguistic candidate. The implementation makes no candidate-pruning or morphology-coverage change.

## Changes

1. The engine analyzes an occurrence once and passes the request-local result into the structure adapter. Previously the adapter scanned and analyzed the same occurrence again.
2. A selected UTF-16 range is checked directly against the original source. The previous implementation visited every token preceding the selection, making late-document selections much slower. The replacement preserves token-start, combining-mark, surrogate, and ZWJ/ZWNJ rules. A leading orphan joiner differs from a joiner that continues an existing token.
3. Dictionary lemma vowel signatures and normalized context cues are prepared once when the licensed dictionary pack is loaded. These indexes contain dictionary data only.
4. Context words are prepared once per request. Repeated lemma/POS/profile lookups within the same request share their result. No document, contextual reading, or learner data is cached globally.

The existing inventory cache remains intact. First-request inventory construction is not represented by the warm timings below.

## Measured before and after

The baseline is source commit `a8ae623fbf61bde950fd9a607fd8f8967bdcfb8d`. The harness extracts those exact engine files into a temporary directory and runs them in separate Python processes. Baseline/optimized execution order alternates across three rounds. Each row contains 540 samples per implementation across six authored word forms, including ambiguous and unresolved cases.

| Selection scenario | Baseline median | Optimized median | Median speedup | Baseline p95 | Optimized p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Single word | 0.294 ms | 0.180 ms | 1.63× | 0.543 ms | 0.328 ms |
| After 17,500 ASCII prefix characters | 13.272 ms | 0.398 ms | 33.32× | 15.626 ms | 0.596 ms |
| After 14,000 UTF-16 units of mixed Arabic/emoji | 10.744 ms | 0.430 ms | 24.97× | 12.453 ms | 0.624 ms |

These are warm, single-process Python projection measurements on this machine. They exclude HTTP, authentication/database overhead, browser rendering, concurrency and cold index construction. They are not production latency guarantees or evidence of improved linguistic accuracy. Raw samples, the Python version and timestamps are in `performance.json`.

## Preserved outputs

The before/after comparison passed for all 1,510 previously used Arabic PUD evaluation occurrences, plus the authored short/long-document scenarios and their selectable alternatives. The comparison hashes full projection values, excluding release-specific artifact IDs and the engine version. It includes candidate order, senses, boundaries, provenance and uncertainty.

The differential test also compares the direct selection path with the retained pre-optimization token-scanning algorithm on more than 3,200 randomized valid-Unicode ranges and exhaustive boundary cases covering emoji, diacritics and orphan/internal joiners. Neither the corpus nor these authored cases establish a new blind linguistic benchmark.

Focused verification completed with 16 tests passing across `tests/test_lexama_performance.py` and `tests/test_lexama.py`.

```sh
python -m pytest -q tests/test_lexama_performance.py tests/test_lexama.py
python tools/benchmark_lexama02.py
```

The benchmark requires the recorded baseline commit in the local Git object database. It refuses to report speedups when the semantic comparison fails.

## Puzzle integration recommendations

- Maintain the document/owner/revision/hash binding when opening a puzzle. A puzzle arrangement belongs to a particular analysis and source occurrence.
- Reuse the already validated selected analysis. Do not request a fresh server analysis on every pointer movement.
- Preserve whitespace and punctuation between source spans. A list of word pieces alone cannot reconstruct a multiword source losslessly.
- Treat root/pattern highlights as an overlapping analytical layer. Adding those highlights to the stem as extra surface pieces would duplicate letters.
- Keyboard placement and explicit reorder controls must accompany dragging. Pointer interaction is an optional shortcut.
- Validate the whole assembled result with a declared realization rule. Matching a set of pieces does not prove that their order, allomorphs, or grammatical combination is valid.
- Reconstruction after showing the answer is assisted exploration. It must not create an independent recall/production success or mastery update.

The present speedup intentionally avoids global source-text caches, shared cross-account contextual results, and candidate truncation. These would introduce authority, invalidation, or linguistic-recall risks for limited benefit after the duplicated scanning was removed.
