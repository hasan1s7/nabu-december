# Lens and Lexa · connected reader review

Patrick can replay the demo with a disposable account. It selects the second occurrence in **Эти книги читает студент. Книги лежат на столе.** Lens uses the nominative-plural clue. Lexa opens the same passage, saves that occurrence, reloads a fresh check, records an unaided response as unscored for the draft item, and returns keyboard focus to **Книги**. A deliberate second tap still opens the full card.

The product decision is whether returning from help or practice should land directly on the selected word. This build does so for the saved occurrence. Patrick can compare that with the deliberate second-tap gesture in his reader.

## Run the demo

Use the private **Nabu-Connected-Backend.zip** dated November 29 and the files in this directory. The verified archive SHA-256 is `34caf68bd70c74ea8f45fe8711a4c13a3058c063a7f40e7eddad6d6ed27eaec6`. The public Pages repository contains a separate static reader.

From the root of this review branch on Linux, point `ARCHIVE` and `CHROMIUM` at the archive and Chromium executable. The following commands unpack into a new directory.

```sh
PATCH_DIR="$PWD/review/lens-lexa"
RUN_DIR="$(mktemp -d)"
echo "34caf68bd70c74ea8f45fe8711a4c13a3058c063a7f40e7eddad6d6ed27eaec6  $ARCHIVE" | sha256sum -c - &&
unzip -q "$ARCHIVE" -d "$RUN_DIR" &&
cd "$RUN_DIR/Nabu-Connected-Backend/Nabu" &&
gzip -dc "$PATCH_DIR/verified-base.patch.gz" | git apply - &&
git apply "$PATCH_DIR/01-backend.patch" &&
git apply "$PATCH_DIR/02-reader.patch"
```

The base patch reconstructs the previously reviewed node-profile and saved-occurrence work. Apply only 01 and 02 to the existing local source commit `1a1e5f035a699aa29ac76359dd73bbcf39151fe6`. Applying all three patches to a fresh extraction reproduced all 58 changed paths byte for byte.

Use Python 3.12 with the repository's server dependencies and Playwright. The demo starts a loopback server on a free port, uses an isolated browser profile and removes its SQLite database on exit.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-dev.txt -r requirements-lens-ocr.txt
PYTHONPATH=. python tests/lens_lexa_chromium.py --chromium "$CHROMIUM"
```

The default demo runs the production selection and Lens request code in Chromium against the real server. It drives Lexa's rendered controls. The installed variant additionally loads the unpacked extension, pairs a short-lived token through its options form and uses its side-panel handlers.

```sh
PYTHONPATH=. python tests/lens_lexa_chromium.py --chromium "$CHROMIUM" --installed
```

## Verification

| Check | Local result |
| --- | --- |
| Python Lens, Lexa, dictionary and contextual grammar | 340 passed, including a real loopback HTTPS server and two isolated accounts |
| JavaScript and DOM suites | 314 passed, including actual worker handlers, account switching and revocation |
| OCR | 12 of 12 synthetic crops matched the source exactly, including spaces and punctuation. Tesseract, its 12 language packs and script-appropriate fonts were present |
| Dictionary | Missing optional shards produced the labeled bundled pilot. A complete synthetic 17-file SQLite dictionary exercised the verified database path. A corrupt installed shard was rejected |
| Russian occurrence and inspector acceptance | 35 checks passed, including bare ambiguity, both occurrences saved, reverse return, reload, historical inspection and account isolation |
| Bundle parity | All 20 packaged shared Chrome modules and the generated Lexa page, CSS and JavaScript verified |
| Pages companion PR | 17 Chromium session tests and 35 reader walkthrough checks passed on local files, including all 31 passages across 14 languages |

The browser pass used Chromium headless shell. Full Chromium 156 in this environment stopped before loading the extension because the host refused its process-singleton socket. The installed Chrome gesture, physical mobile hosts, hosted account backend, and the distributor's full production dictionary remain separate acceptance gates. OCR here measures one clean crop per language.

## Reproduce the checks

Use `npm ci` for the repository's development dependencies. The platform-suite preflight needs the version-matched original files named and hashed in `tools/v1_contract_walkthrough.py`, under `reference/patrick/` or the documented ancestor `patrick-artifacts/originals/`. The app and the Chromium demo run independently of those originals. For complete OCR coverage, Tesseract needs eng, ara, chi_sim, fra, rus, spa, deu, ita, jpn, kor, por and tur traineddata. The tests select fonts through fontconfig.

```sh
npm ci
node tools/prepare_mobile.mjs
python tools/build_circuit_extension.py --check
python tools/build_lexa.py --check
python -m pytest -q tests/test_lens*.py tests/test_lexa_*.py tests/test_lexama_dictionary_availability.py tests/test_lexama_distribution.py tests/test_contextual_grammar.py
node --test --test-concurrency=3 tests/lens*.test.mjs tests/lexa-*.test.mjs tests/lexa*.dom.mjs tests/fenced-assistant.test.mjs tests/*extension*.test.mjs tests/milestone-platforms.dom.mjs tests/release-platform-closure.test.mjs
PYTHONPATH=. python tests/occurrence_slice.py --output "$RUN_DIR/russian"
node tests/occurrence_inspector.mjs "$RUN_DIR/russian"
```

The two code patches contain the reviewed changes. Patch 01 covers the analyzer, dictionary and API contracts. Patch 02 covers the extension, reader and executable browser walkthrough.
