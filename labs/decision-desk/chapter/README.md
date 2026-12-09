# Reading a chapter together

Open **Read a chapter together** from the founder Control Room. Bring a text file, pasted chapter, or text-bearing PDF. Choose the source language, select a word, and inspect the lines Nabu can justify showing. Sharing is an explicit action. The recipient sees the sender, the note in its own language, and the archived text with the original selection.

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
node --test founder-preview/*.test.mjs word-card/*.test.mjs motif/*.test.mjs
node founder-preview/chapter-browser.mjs /tmp/nabu-chapter-worker.mjs /path/to/browser
```

The browser acceptance uses two local synthetic sessions, an in-memory SQLite database and a generated two-line PDF. The packaged app contains no identity-switching or acceptance routes. The private preview needs its founder identity gate, existing secrets, D1 binding named DB and the ordered migration in founder-preview/drizzle.
