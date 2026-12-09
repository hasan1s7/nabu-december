# Nabu founder walkthrough

## Take a friend into a book

**This week’s bet.** Patrick brings two short excerpts from *Crime and Punishment*. Hasan can keep a note Patrick wrote about one line, use it when he needs it, and return with his own reading of the scene. The author supplies the words. A contributor supplies a signed observation. Nabu keeps the exact edition, place and evidence of what each reader tried. The exchange works by explicitly copying a source-bound note between readers. A clay-colored wedge seal and lapis ink give the reader a Mesopotamian identity while leaving the author’s paragraph in the foreground.

| Screen | What Patrick does | What Hasan can see |
|---|---|---|
| Before | Open **Books** and choose Dostoyevsky. Read the first excerpt aloud. | The author, the Russian text and a link to the edition. Voltaire and a local text PDF are other choices. |
| After | Tap *каморки*. Write “Look how little space he starts with,” save the note, add a contributor credit and prepare it for copying. | A contextual meaning, an optional link to the next occurrence and a note he can paste at this exact place in his own profile. |
| Return | Follow the link to *Каморка*, then the comparison with *шкаф*. Close help and keep reading. | The first link explains a grammatical form. The second explains the image of a room like a cupboard. A goal-specific lesson is available on demand. |

**Patrick’s 60 seconds, with the reader open.** “Here’s the room Dostoyevsky gives his character. He steps out of his *каморки*. Tap that word and you can finish the sentence. Now I’ll leave Hasan a note: watch what happens to the room in the next line. He can take my note into his copy at this same word. Here’s *Каморка* again, this time as the subject. Follow one more link and there’s the cupboard the author compares it to. If Hasan came to read the story, we can stop right here. If he wants to retell it in Russian on Friday, he can try his own sentence. The attempt is saved for a human to read. Tomorrow we can come back to the place that made us want to say something in Russian.”

**Shared acceptance.** Patrick owns the three screens and credited note exchange in [book-ui.mjs](book-ui.mjs) and [lesson-ui.mjs](lesson-ui.mjs). Hasan owns the work/edition/span pin, relation types and skill-specific answer contract in [literature.mjs](literature.mjs). Run [market-check.mjs](market-check.mjs) through `accept.mjs <browser> --books`. A second reader must recover the contributor’s note at the right occurrence, refuse it at a different one, and reach both bridge targets. An original sentence must await review. It grants no recall credit. Personal PDFs, notes, optional lessons and reading position are local to this browser profile. The portable note carries only the credited text and source pin.

**First human check.** Patrick and Hasan each pick a book they already want to read, exchange one note and close the reader. On Wednesday record whether each returned voluntarily by the following day and could find the original line. On Sunday record the denominator, what stopped either founder and which behavior to remove or repair. Two returns can justify a friends-and-family rehearsal. They establish no learning effect. Per-page first-looked-up spellings, repeat taps and explicit saves can show friction. Only a separately observed answer supports a skill claim.

## Before opening the archive

**Hasan’s question:** When did you last stop reading something in another language because you couldn’t get the right kind of help? Name the text, the thing you tried and the next thing you wanted to do.

**Patrick’s question, answered independently:** When did you last stop reading something in another language because you couldn’t get the right kind of help? Name the text, the thing you tried and the next thing you wanted to do.

**Invented example for Hasan.** A reader gets “let up” for *amaine* from a dictionary, then stares at *hasta que*. They want to know whether the speakers are leaving now or waiting for the wind. The word meaning helped; the plan in the sentence is still unclear.

**Invented example for Patrick.** A reader taps *aguantaremos*, switches apps for a translation and returns to another *aguantaremos* a paragraph lower. They want to resume the promise about waiting, but the second line is about holding a door. Neither example is founder testimony.

### Three products at the same interruption

| Direction | Before the tap | After the tap | The return |
|---|---|---|---|
| A · A reading line with no cards | Read the Spanish sentence intact. | Tap the troublesome phrase and a short paraphrase appears immediately beneath it. The surrounding clause stays visible. | Tap the phrase again or press Escape. The line folds away and focus lands on that occurrence. |
| B · Help for a passage with gaps in coverage | Read the same page. A term can be useful before anyone builds a dictionary card for it. | A known form opens its contextual card. A real word without a card can borrow a reviewed clue attached to this occurrence. Earlier independent recognition can fold the sentence explanation and reveal the earlier example on request. | Keep reading, or save this precise place first. The underlying links stay off the reading surface. |
| C · Practice by request | The same sentence has only a help action. | Answer the reading question. With a tap or a save alone, the session ends here. In an opted-in practice view, a proposed exercise must identify an observation that would withdraw it. | No intervention follows dismissal. If an independent fresh response already resolves the proposed check, suppress the offer. |

| Direction | What survives the session | Strongest reason to build it | Fastest reason to drop it |
|---|---|---|---|
| A | An explicitly saved source, edition, span and support-language preference. | Removing the card removes a navigation decision on every lookup. | Give six readers matched passages in counterbalanced order against an ordinary closable gloss. If the inline version yields no more correct same-line resumptions and takes at least as long, keep the simpler existing control. |
| B | Explicit bookmark, lookup outcome and its source revision. A personal example also needs a dated, first independent response on this sense. | Card coverage can be incomplete and the reader can still finish today's passage. A dictionary supplies a definition; a one-off LLM explanation can supply a paraphrase. Both need extra state to recover the reviewed line, its edition and the learner’s actual prior answer. | Hide the personal-history variation in half the sessions. If the static occurrence note supports the same correct reading and resumes just as quickly, ship the static note. |
| C | Goal if declared, offered action if any, rule, cutoff and evidence IDs. No profile update from dismissal. | A reader can finish a paragraph without negotiating a practice invitation. | Compare against one plain “practice later” control. If the recommendation changes no accepted teaching decision or delayed comprehension under equal practice time, delete its default affordance. |

## The choice after opening the material

Use **B with an occurrence lookup table**. Keep A’s in-place return and C’s quiet exit. Patrick’s existing card already solves the familiar-term case. The December reader’s source resolver already distinguishes repeated spellings. The prior instructor replay already distinguishes recognition, retrieval and production. The missing piece was what happens when a real term has no card, or the lookup fails before it can say whether there is a card.

### Three rows for Patrick’s existing Product Roadmap

| Row | One owner | Visible result | Exact artifact |
|---|---|---|---|
| USE TODAY | Patrick | Exchange a credited reading note at one Dostoyevsky occurrence. Follow its two different bridges. Use the Spanish storm passage to check coverage and failure recovery. | Product Roadmap → read a book with a friend. Walk through [Nabu-Reading-Help.html](Nabu-Reading-Help.html) with the script below. |
| TEST NEXT | Hasan | In a preview, A's acknowledged save survives reload and process restart. B cannot read or write it. A rejected save is visibly retryable. A reader can return after failure. | Product Roadmap → save/reload and account separation; [shared acceptance](accept.mjs) and [SQLite/HTTP contract](contract.test.mjs). |
| RESEARCH SEPARATELY | Hasan | Keep a graph only if it beats a flat sense-and-construction index on previously unseen passages with equal authoring effort and acceptable error. | Product Roadmap → evidence for graph-based clue reuse; [graph-replay.mjs](graph-replay.mjs) and the test below. |

**Canonical sentence.** We’re doing one book and one shareable note next because a friend’s observation can give a reader a reason to return. We’ll know it works for the founders when both reopen their chosen book the next day without a reminder, recover the exact line and explain what the note helped them see.

## One authored passage under pressure

Use *Hasta que amaine*, preserved at `es/refugio` revision 1. Choose a synthetic reader under **Rehearse this passage**. The local server persists receipts and saves in SQLite. The portable HTML uses per-profile browser storage. A recognition record is seeded only for the returning reader.

| Tap and prior evidence | What appears | What the engine stores | Inference it declines |
|---|---|---|---|
| *aguantaremos*, existing card | “We’ll hold out here until the storm lets up.” Optional construction. The second occurrence means holding the door. | Card outcome, exact source/revision/segment/span and request ID. Explicit save is separate. | Looking up a familiar word does not establish failure. |
| *amaine*, no card, no record | “Until the wind lets up.” The sentence explanation is open: they plan to stay until the gusts ease. | Source-note outcome; empty supporting evidence IDs. | No record leaves recognition unknown. |
| *amaine*, no card, prior independent weather-sense recognition | Same immediate clue. The sentence explanation is folded and still available. **Earlier example** reveals *Al anochecer amainó el viento* and the prior answer “It eased.” | Same source-note outcome plus the specific prior receipt ID. | Recognizing *amainó* once does not prove recall, production or mastery of *amaine*. |
| *ráfaga*, first lookup fails | “Help didn’t load. Your place is here.” **Retry lookup** or **Keep reading**. Retry returns “A sudden gust of wind.” | Failure receipt; a new request records the recovered lookup. A retried transport request with the original ID returns the same original receipt. | A failed lookup says nothing about coverage or proficiency. |

A save becomes visible after persistence acknowledges it. The browser test deliberately rejects the first save. It verifies the button becomes usable again and the count stays zero, then saves, reloads and restores the word. Failure/retry is deterministic for a synthetic reader’s first gust lookup in a fresh store.

## Spanish walkthrough for the missing-card case

1. **Before.** A reader encounters *«Si viene otra ráfaga, aguantaremos aquí hasta que amaine»*. The paragraph remains visible.
2. **After.** Tap *amaine*. Read “Until the wind lets up.” With no prior record the explanation is open. Save this place. Repeat as the returning reader to inspect the earlier independent example.
3. **Return.** Keep reading at *amaine*. Tap *ráfaga*, retry the temporary failure, and dismiss back to *ráfaga*. Reopen the first reader’s saved place after reload.

**Say this while doing it** (about one minute):

> Inés and her friend are in a shelter. They have one blanket. Are they leaving now, or waiting? Tap *amaine*. We haven’t built a card for that word. We did review this line, so Nabu can tell you “until the wind lets up.” On a first encounter it also explains that they’re staying put. Save the line. Now try the same tap as someone who previously read *amainó el viento* and independently answered “it eased.” The clue is still there. The longer explanation folds away, and you can inspect that earlier example. Close help and your finger is back on the same word. Even when the gust lookup fails, you can retry or keep reading. Tomorrow, the saved place opens on this sentence. Did you get enough to follow what Inés does next?

## Hasan’s frontend/backend pair

| Owner of piece | Deliverable | Shared acceptance |
|---|---|---|
| Patrick · reader interaction | [index.html](index.html) and [ui.mjs](ui.mjs). Keep the sentence, annotate in place, acknowledge saved state after commit and restore the exact focus/scroll position. | Open a no-card term, reject a write, retry, reload, reopen its pinned span, switch synthetic readers and repeat the lookup. |
| Hasan · resolver and persistence | [lookup.mjs](lookup.mjs) and [server.mjs](server.mjs). Return card, reviewed source note, or failure independently of learner evidence. Key every attempt and save to the server-selected reader. | The same walkthrough asserts the stored scope, receipt type, different secondary affordance, exact return and honest failure. The HTTP test also restarts the database connection and tries cross-reader access. |

## Two implementations and the first hosted check

**Run now.** Open [Nabu-Reading-Help.html](Nabu-Reading-Help.html) in a browser allowing local file storage. Or run `node labs/decision-desk/reading-help/server.mjs` with Node 24 and open the printed localhost URL. Only the latter runs the SQLite backend. The two named readers are freely switchable synthetic fixtures. Their chooser is for rehearsal.

**Prototype → Vercel preview → Supabase staging.** Serve the reader assets from Vercel. Put `/api/state`, `/api/lookup` and `/api/save` behind a preview API using the same pure resolver. Replace the synthetic session chooser with Supabase Auth. Derive the owner from the verified session and query as that user with row-level security. For the first preview, passages, span-keyed cards, notes and learner histories can stay versioned fixtures. Load any synthetic recognition fixture by a server-controlled test-account mapping. Keep the existing reviewed edition available when its replacement ships.

| Essential operation | Minimal durable contract |
|---|---|
| Open/reload | Read the authored passage and current user’s saved anchors. An individual lookup needs the exact edition/span and matching independent recognition, when available. Raw attempt history is necessary only in the rehearsal inspector. |
| Lookup | Insert or read an idempotent attempt keyed by `(user_id, request_id)`, storing the source pin, outcome, evidence IDs and response snapshot. A retry with a new ID can recover from a transient failure. |
| Save | After a successful lookup, obtain its source anchor server-side. Insert with a unique key on `(user_id, source_id, revision, span_id)`. Return success after commit. A timeout can be retried without making a duplicate. |
| Access | Require authenticated writes and reads. Constrain selection with `auth.uid() = user_id` and insertion with the same `WITH CHECK` condition. Reject a save referencing an attempt owned by another user. Keep service credentials out of browser code. |

Use a separate preview configuration and staging project. Sign into two disposable accounts in separate browser profiles. A saves, refreshes, signs out and back in, then follows the bookmark. B reads its list and attempts A’s lookup ID directly; both must reveal zero A records. Drop a save response after the commit, retry, and expect exactly one save. Simulate an unavailable write before commit, reload, and expect zero new saves. Repeat with a changed passage revision. Record observed API statuses, revision and counts. Local synthetic isolation is verified here. Hosted identity, cross-device reload and RLS remain staging checks. [Vercel environments](https://vercel.com/docs/deployments/environments) · [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

**Research implementation.** [graph-replay.mjs](graph-replay.mjs) follows an authored sense and construction to an attested donor clue. Its hypothesis is that independently reviewed links let authors cover unfamiliar passages with less review per correct clue. On four synthetic probes, exact occurrence lookup serves one of two eligible sentences. The graph and an equal-information flat composite index each serve both. Both abstain on anger subsiding and wind that has *already* eased. The target sense and construction are hand-labeled inputs. This tie supplies no graph advantage.

For a falsification test, hold out six new passages by different authors. Freeze a simple direct table and a flat sense/construction index alongside the graph. Give authors equal minutes, the same candidate notes and the same access to source texts. Charge for assigning target sense, construction and reviewing every donor link. Two blind instructors score each offered clue for preserving the sentence-level inference; count false clues and abstentions separately. Counterbalance reader order on matched passages. Record correct fresh comprehension, correct same-line returns and time from tap to resume. If flat lookup matches or exceeds correct safe coverage with equal or fewer false clues and no more review time, keep the flat index and drop the graph from the product path.

**Human gate for the roadmap sentence.** Give six first-time readers a matched no-card passage, the normal controls and no coaching. A complete success requires explaining the consequence correctly, returning to the original marked occurrence and reopening their own save after reload. Set the first usability gate at five of six complete successes, report all three counts separately, and require zero leaked or silently lost saves in the two-account preview. These are proposed gates. The software run uses synthetic readers.
