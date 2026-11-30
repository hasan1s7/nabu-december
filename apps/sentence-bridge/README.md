# Why this word next?

Start Patrick’s Chinese Pilot 0.8 from the repository root with Python 3.10 or later.

```sh
python apps/sentence-bridge/run.py --open
```

On the **Sentences** card, Susan has recognized 老师 in an earlier reading check. The card offers 谢谢 in **谢谢老师。** because Susan has one demonstrated neighbour and one unconfirmed target. Open contextual help, return to the highlighted 谢谢 at UTF-16 range [0, 2), and try the meaning check in **谢谢你的帮助。**. Refresh at any step to resume. Selecting another starting state creates a fresh fictional history.

| Starting evidence | Suggestion in s4 |
| --- | --- |
| 老师 recognized | 谢谢, with its exact occurrence and supporting response |
| Neither demonstrated | None. There is no demonstrated neighbour. |
| Both demonstrated | None. Both senses already have a correct contextual reading response. |

Training help and each check’s assistance are recorded separately. A correct response supports contextual recognition of the highlighted sense. A mistake remains in the history. Recall and production stay **not assessed**. The decision uses the learner, typed node, sense, direction, pack and exact source revision. Co-occurrence supplies the sentence context. It adds no edge and changes no graph coordinates. All evidence in this local replay is synthetic.

## Try another direction

Choose **Sentence packs** on the card to switch languages in the same browser. Pick a listed pair or enter the exact source and answer language tags. If a pair has no authored material, the reader shows **No suggestion**. Returning to a pair resumes its own fictional history. A custom pack may include a `prompt` in its answer language.

```sh
cd apps/sentence-bridge
python run.py --list-languages
python run.py --language sw --open
python run.py --pack my-pack.json --open
```

The Chinese fixture opens Patrick’s pinned view. Other directions use the same sentence-card adapter in a minimal reader with English controls. Each object in [examples.json](examples.json) is a complete pack. Save one object as a UTF-8 JSON file to edit it. Set the source and help language tags, two distinct senses, the sentence translation and three answer choices per sense. Put the correct gloss first in the pack. The server randomizes the presented choices and generates opaque choice IDs.

Mark the exact forms in the bridge sentence with `[[a|…]]` and `[[b|…]]`. Supply separate baseline sentences for each sense and a fresh sentence for the second sense. Authored spans preserve punctuation, whitespace, script and inflection. A supplied pack can introduce a new language or direction without registry changes. The command-line launcher reports a missing pack before it starts. The bundled directions are executable examples. Linguistic review of new content remains a separate step.

## Verify locally

From this directory, run the following. Only the browser suite needs Python Playwright and Chromium.

```sh
python -m unittest discover -s tests -v
node tools/extract.mjs --check
python replay.py
python tests/browser.py --chromium /path/to/chromium
```

The Python suite checks the complete registry, additional authored directions, a custom tag pair, separate fictional accounts, stale commands, immutable answers, and the distinct senses of 面 in 面条 and 见面. The Chromium suite runs the help, reload, exact return and fresh-check path in every bundled direction. The one-screen [Patrick walkthrough](Patrick-Walkthrough.html) shows the Chinese case.

The server binds to loopback, validates Host and Origin on writes, stores only session-token digests, and uses a disposable SQLite database. The browser receives no scoring key with an open check. The served pilot uses local scripts and fonts supplied by the system. Running the command creates no hosted service.

## Provenance

Patrick’s original HTML is pinned at SHA-256 `9f3d4858743b70874c1e794ee598dee6b4690d61d8c053bd36f4843dbf7580ff`. The extractor reproduces its term IDs and revision-bound occurrences. The isolated reading ledger derives from the verified local backend snapshot `1a1e5f035a699aa29ac76359dd73bbcf39151fe6`. Its bridge copy accepts authored language tags at the three language-validation points. It reuses the repository’s original UTF-16 contracts. The root application and the Russian occurrence acceptance slice are outside this local runner.

**Patrick’s decision:** Is one demonstrated neighbour enough to offer the one unconfirmed term on the sentence card?
