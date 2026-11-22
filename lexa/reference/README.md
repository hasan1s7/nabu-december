# Lexa, draft 0.12

A UX prototype of the Lexa reader: bring a text, tap a term, get its card; the Scribe explains a term, a line, a verse or a passage; Study runs flashcards over the text.

This is the same page as the published artifact (21 Nov 2026). `index.html` is the whole app in one file.

## Open it

Double-click `index.html`. It runs in any browser, with no server and no install.

Opened this way, the interface works in full: library, text, card layout, tables, study, tutorial, the German switch. What does **not** work outside claude.ai is anything Claude writes: cards, Scribe answers and line translations. The page says so where it applies. Those calls only exist inside the published artifact.

Your texts and marks are kept in the browser's own storage, under the key `clickable-reader-v0`. They do not travel with this folder.

## What is in the folder

| File | What it holds |
|---|---|
| `index.html` | The built page. Nothing else is needed to run it. |
| `build.py` | Rebuilds `index.html` from `src/`: `python3 build.py` |
| `src/00-page-head.html`, `02-page-body.html` | The page frame: fonts, the fixed rows, the empty places the views render into |
| `src/01-styles.css` | All styling, grouped by draft |
| `src/10-core.js` | Splitting a text into lines and terms, per script (Latin, Arabic, Chinese) |
| `src/20-state-and-library.js` | Saved state, the built-in texts, card layout defaults and their migrations, the library, settings |
| `src/30-views.js` | The three views (Text, Dictionary, Scribe), the card, the layout editor, the tables, study |
| `src/40-claude.js` | Every instruction sent to Claude: the card pass, the Scribe analysis, the Scribe question, line translations |
| `src/50-tutorial.js` | The eight tutorial steps |
| `src/60-system-language.js` | The German switch (a phrase swap over the page, a simulation) |
| `src/70-events.js` | Taps, keys, drag, swipe, and the start-up that connects to Claude |

## For whoever builds on it

- **Claude is reached in one place.** `src/70-events.js` asks the artifact for `claude.use("sample")` and stores it as `sampleFn`. Replace that one function with a call to your own backend and cards, the Scribe and translations work anywhere.
- **The card is table-shaped on purpose.** From 0.12 a card shows only fields a table can hold: term, sound, lemma and tag, translation, forms, pieces. The explanation (grammar in a phrase, context) is shown by the Scribe. The card pass still writes both; see `buildPrompt` in `src/40-claude.js`.
- **Sound is a stand-in.** The icon reads the term as written, using the device's voice (`sayTerm` in `src/30-views.js`). Recorded audio would replace that function.
- **The two built-in anthems are public domain** (Mameli 1847, Rouget de Lisle 1792). No other lyrics or poems ship in the page; the learner pastes their own.

The reasoning behind each choice is in the Lexa Workshop document; the interface map is the UX diagram.
