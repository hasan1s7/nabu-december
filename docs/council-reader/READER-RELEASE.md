# Nabu · Lexa Council reader

This candidate integrates Lexa draft 0.18’s two-panel reader with the Nabu 1.18.0 backend. Its release channel is `council-lexa-reader-candidate`. Desktop Alpha 1.18.1 remains a target. The main Nabu app, Classic, Read, Saved and Practice retain their existing entry points.

## Three passages to try

Open **Lexa.html** from the outer delivery folder. Choose **Try a reading example**. The same examples are available in the connected app at **/lexa**.

| Passage | Try this | What to look for |
| --- | --- | --- |
| فكلمتلكياهم | Choose **See the pieces**, then **كلم**, **Memory aid** and **ت**. | Five proposed surface groups. Root and candidate pattern share the stem. English alignments can overlap. The person suffix offers two readings and explains what context might settle them. |
| She looked the word up. | Tap **up**, then **See the pieces**. | The reader keeps the exact tap and underlines **looked**. The explanation shows why the two words work together around the intervening object. |
| I waited on the river bank until the bank opened. | Tap each **bank**. Tap the second one again to open its full card and write a note. | Each occurrence has its own sense and note. Both use the same lexical entry. Study a repeated form and choose **Next occurrence** to rehearse it in a different context. |

The catalog contains authored examples for all 12 registered source languages. Their explanatory prose is English. Open text outside those examples to inspect its exact surface or request connected help when a provider is configured. The examples carry an unreviewed label. Device speech depends on the browser’s available voices.

## What the 17 decisions changed

| Council decision | Delivered behavior or remaining test |
| --- | --- |
| 1. Keep the tap | Original UTF-16 range and source revision travel with the selection. The view displays additional context and a reason when an authored construction spans multiple words. |
| 2. Share lexical facts | Lemmas and dictionary forms can be shared within their scope. Generated glosses and notes stay bound to the source occurrence. A repeated form’s old unbound gloss stays in the export. |
| 3. Lead with two writing systems | Arabic and the discontinuous English example come first in the chooser. Both work in the offline reader. |
| 4. Explain the five pieces | The Arabic illustration separates proposed surface groups from the overlapping root and pattern and the English alignment. |
| 5. Offer the root as a memory aid | The stem opens a short mnemonic with related examples. Its usefulness for retention is an empirical question. |
| 6. Allow different analyses | A common structure response carries whole spans, overlapping relationships, alternative interpretations or an unresolved surface. |
| 7. Give ambiguity a consequence | The Arabic key card identifies the speaker question immediately. The person tile explains both readings. |
| 8. Bound Scribe’s context | Selection, line and nearby scopes name the actual text that may be sent. The provider records UTF-16 bounds and omitted ranges. A nearby request is capped at 8,000 UTF-16 units. |
| 9. State the scope of Known | Study and Known organize all occurrences of a form in this text. The reader can undo the last mark. Flashcards retain their rehearsal controls. |
| 10. Count what is marked | The reading bar names its numerator and denominator in word occurrences. Its interpretation by an unfamiliar reader remains to be tested. |
| 11. Preserve honest practice | Revealing a flashcard is rehearsal. The existing Circuit eligibility, task rubric, modality and assistance rules govern scored attempts. |
| 12. Name the kind of answer | Scribe can explain a source or discuss the selection as a general topic. The thread labels the answer’s scope. |
| 13. Record displayed help | The account receipt identifies the source, span, reusable explanation, view and revealed part. Dictionary, Scribe, structure, device speech, translations and Study can describe different assistance. The retry path preserves the original request ID after an uncertain acknowledgement. |
| 14. Prepare locally | Reading, tokenization and authored examples run locally. The examples are indexed by language and selection. Opening an example or a second-tap card makes zero paid calls. Connected generation uses the existing server policy and budgets. |
| 15. Preserve continuity | Existing session renewal, revocation, persistent data location and account-epoch checks apply to this reader. A saved excerpt links back to the exact original source revision. The account can carry overlapping help into that excerpt’s history. |
| 16. Keep the reading surface small | Two panels, one full card on a second tap, an optional **Why this answer?**, and separate history and generation inspection. Practice retains `productMode: null`. |
| 17. Separate the evidence | Automated engineering checks, the desktop browser check, qualified linguistic review, reader usability and later unaided performance are reported separately. |

## Human evaluation still to run

1. Give the Arabic example to independent speakers of the intended variety. Record how they parse the segments, which readings they accept, and what context changes their judgment. Preserve disagreements with their conditions.
2. Give unfamiliar readers the same contextual gloss with or without the optional diagram. Record whether they can identify who might have spoken, what the green count measures, how often they reopen help, and how readily they resume reading.
3. On a later, fresh occurrence, present an unaided question with an agreed rubric. Record assistance actually displayed and distinguish recognition, recall and production. A return visit, a Known mark or a view of the diagram supplies a different kind of observation.

For the connected app, use the launcher in the **Nabu** folder, then open **/lexa** on the same address and browser profile each time. First-time dependency installation needs internet. Optional provider generation needs a configured permitted policy and budget. The standalone HTML stores work in its own browser context. Use its export control to keep a copy or explicitly import it into the connected app.
