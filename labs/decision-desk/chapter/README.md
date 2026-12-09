# Reading a chapter together

Open **Bring your own text** from the Decision Desk. Paste an excerpt or open a text file, text-bearing PDF or Nabu selection file. Choose the source language, select a word, and inspect the lines Nabu can justify showing. Sharing is an explicit action. The recipient sees the sender, the note in its own language, and the archived text with the original selection.

## Bringing a selection from another app

The reader offers the same passage in two forms under **Try an example from another app**. A page sends its context and a selected word. A message sends just the reply. Both examples run locally in the selected reading language.

| Input | What the reader can use | What can be reopened |
| --- | --- | --- |
| Browser selection exported by the Chrome side panel | Selected words, available surrounding text, declared language or page-language hint, and range when known | A validated occurrence in the reviewed copy |
| Native share or selected text exported by Nabu’s mobile review | The text explicitly supplied by the other app; the reader chooses a language when missing | The copy; mobile share supplies no verified originating app position |
| Paste from messages, documents or captions | Only the pasted characters | The reader selects an occurrence in that copy |
| PDF or document capture | Extracted PDF text, or an excerpt with an optional supplied page number | Text in the archived edition; a page number describes provenance |
| Timed caption capture | Supplied caption text and optional cue times | Text in the captured edition; the time label does not start a media player |

The shared input schema is `nabu.app-capture/1`. New adapters should pass only the excerpt and the provenance they can substantiate. Text is required. Selection ranges are half-open offsets in the producer’s raw text, declared as UTF-16 units or Unicode scalars. A quoted selection without offsets must match exactly once. A stale explicit range cannot be rescued by guessing another occurrence. Normalization preserves original spelling, converts line endings, and computes the edition digest before producing reader offsets.

Unknown schemas and unsupported kinds give a paste fallback. A bare link supplies no passage. Supplied page URLs are optional and opened only by the reader. Message links, credentials, query strings and fragments are excluded from source navigation. The Chrome and mobile exports omit original page URLs. A founder share archives the reviewed text, title, selected span and note through the existing account-checked shelf. Capture origin metadata stays in the importing tab.

## Which problem comes first?

The handoff needs three things to work together. A participant must be able to find the same line again. A suggested source must explain how it was found. The reader must be able to decide what is worth passing on. A semantic ranking model cannot repair an edition mismatch or a note credited to the wrong person. That dependency determined what we built first.

| Decision | Reason | Observation that would change it |
| --- | --- | --- |
| Archive the extracted chapter with a shared note | Two readers can reopen identical text even when the PDF or original file changes. | Readers regularly need the PDF layout to interpret a line. Then capture page and bounding-box provenance. |
| Try explicit identifiers and keyed definitions first | An exact pointer can recover a distant line without a pre-authored graph. A person can inspect the match. | On unprepared chapters, a reader consistently locates decisive passages this rule misses. Evaluate additional retrieval on those cases. |
| Label repeated spelling and nearby text as unresolved | The same form can have two meanings. Showing a second occurrence is evidence that the spelling recurs. | A blinded reviewer can identify a stronger relation and cite its supporting text. Add that relation as a separately evaluated candidate. |
| Share only when the founder chooses the recipient-visible packet | Opening a chapter, tapping, or considering a line needs no server write. | A reader loses meaningful unshared work despite the visible draft warning. Consider account-scoped draft recovery. |

## Contract

The edition digest covers the schema, source language and entire extracted text after newline normalization. Both pins include the digest, half-open UTF-16 offsets, unit and exact quote. The server recomputes the digest and verifies both pins. A share archives one immutable edition, signed-in author, configured partner, note language and observation in one database row. Retrying an unchanged request is idempotent. Submitted identities have no authority. Received notes are attributed observations. Neither their contents nor sharing them updates learner evidence.

Text extraction happens in the tab. The chapter-size limit is 90,000 UTF-16 units and the PDF upload limit is 16 MB. PDF lines are in extracted reading order. The handoff archives text, without the original PDF or page coordinates. Shared notes persist in the private preview database. An unshared draft lasts for the tab session. The supported language list controls segmentation and labeling. It does not imply translation or semantic retrieval in every language.

## Acceptance

Patrick imports a previously unseen chapter and shares a note. Hasan signs in with his own account, opens it from the shelf, follows its supporting line and reloads the permalink. The same edition and marked occurrence must reopen. Repeat with ambiguous references and allow the reader to share a note without choosing evidence. The product question is whether the recipient can explain what the sender noticed and resume reading without asking for a page number. Synthetic acceptance only establishes the mechanics.

From the private repository root with Node 24 and Python 3:

```sh
cd labs/decision-desk
python founder-preview/build.py /tmp/nabu-chapter-worker.mjs
node --test chapter/*.test.mjs founder-preview/*.test.mjs word-card/*.test.mjs motif/*.test.mjs
node founder-preview/chapter-browser.mjs /tmp/nabu-chapter-worker.mjs /path/to/browser
```

The browser acceptance uses two local synthetic sessions, an in-memory SQLite database and a generated two-line PDF. The packaged app contains no identity-switching or acceptance routes. The private preview needs its founder identity gate, existing secrets, D1 binding named DB and the ordered migration in founder-preview/drizzle.
