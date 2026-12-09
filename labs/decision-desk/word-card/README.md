# A word card for reading through the storm

Tap the first *aguantaremos* in **Hasta que amaine**. Its meaning in the story appears first. Close the card and keep reading from the word you tapped. The second *aguantaremos* holds a door in place. It has the same spelling and a different card.

## Multilingual aligned reading

Run `python3 labs/decision-desk/word-card/run.py` from the repository root and choose **Aligned reading** in the reader. The original, optional named transliteration, literal gloss and natural translation all resolve through the same edition-bound relations. Tap a marked piece. The card explains it first. Green pieces carry the reading, and dashed amber pieces supply contextual evidence. Several analyses can share a range. Tap an unmarked piece to see that its alignment is unavailable.

| Start on a clean local profile | Click through the shared Simulator |
| --- | --- |
| [French](http://127.0.0.1:8765/word-card/?aligned=fr) | Tap **does not** in Translation. Only **ne** and **pas** light in the original. Choose **Focused contrast**, then **Show a hint**, answer and **Revise answer**. **Keep reading** restores the translation span. The first answer and hint stay on record. |
| [Mandarin](http://127.0.0.1:8765/word-card/?aligned=zh) | Tap **yì bēi** in Transliteration. **一杯** and **a glass of** light together. Choose **Use it**, write the serving order and select **Check answer → Keep reading**. A fresh unaided accepted response schedules that written ability. |
| [Russian](http://127.0.0.1:8765/word-card/?aligned=ru) | Tap **книги**. Inspect **ни одной** as a cue, and compare the listed case/number readings. Choose **Fresh check**, answer, then **Keep reading**. The calendar opens the same ability when due. |
| [Arabic](http://127.0.0.1:8765/word-card/?aligned=ar) | Tap **سلمى** or **Salma**. Inspect the recipient, lender and verb. Choose **Fresh check**, answer who received the item, then **Keep reading**. Alternatively, **In-context reveal** records exposure and leaves the calendar waiting for an independent observation. |

Changing **Help language** preserves the source and active attempt. **Response language** filters available answer contracts. A choice written in English can measure comprehension of a Russian stimulus. A written Arabic response requires a separately authored task. The five target families and twelve skill/modality combinations are represented in the contract. The bank includes reading, writing, listening and recorded speaking. Each activity declares its own dimensions and the evidence its first response can supply.

**Entry from the existing graph and cards.** Open the [Visual Decision Desk](http://127.0.0.1:8765/word-card/instructor.html?view=score), expand **Exercise Simulator**, choose a target family and ability, and open a move. Goal, skill and modality filter the graph-backed offers. The Desk uses an isolated rehearsal stream. In the original Spanish reader, tap the **second aguantaremos → Explore the aligned expression** to inspect the door sense. Returning from the aligned card restores the native occurrence in that edition.

### Coverage and provenance

The registry contains 82 source editions and 179 exercise contracts. These include 28 distinct synthetic speech recordings for listening and 28 authored rubrics for spoken production. A reveal counts as an activity and has no scored answer. Run the commands below from the repository root to inspect the current bank. The detailed listing gives every source, edition, relation, explanation language and linked exercise ID. A relation marked **explanation only** keeps the reader available.

```sh
node labs/decision-desk/word-card/alignment-coverage.mjs
node labs/decision-desk/word-card/alignment-coverage.mjs --varieties
node labs/decision-desk/word-card/alignment-coverage.mjs --relations
```

| Source | Editions | Reveal | Contrast | Fresh | Use it | Listening | Speaking | Explanation-only relations |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| English | 5 | 0 | 2 | 6 | 2 | 2 | 2 | 8 |
| Arabic | 9 | 1 | 4 | 8 | 4 | 2 | 2 | 21 |
| Mandarin | 10 | 1 | 8 | 9 | 4 | 2 | 2 | 24 |
| French | 5 | 1 | 3 | 9 | 4 | 2 | 2 | 10 |
| Russian | 5 | 1 | 3 | 9 | 4 | 2 | 2 | 9 |
| Turkish | 5 | 0 | 2 | 6 | 2 | 2 | 2 | 8 |
| German | 5 | 0 | 1 | 7 | 2 | 2 | 2 | 11 |
| Korean | 5 | 0 | 2 | 6 | 2 | 2 | 2 | 9 |
| Japanese | 5 | 0 | 2 | 6 | 2 | 2 | 2 | 9 |
| Italian | 5 | 0 | 1 | 7 | 2 | 2 | 2 | 6 |
| Portuguese | 5 | 0 | 1 | 7 | 2 | 2 | 2 | 8 |
| Spanish | 16 | 5 | 6 | 11 | 4 | 2 | 2 | 16 |
| Hebrew (archive) | 1 | 0 | 1 | 2 | 2 | 2 | 2 | 4 |
| Swahili (archive) | 1 | 0 | 1 | 2 | 2 | 2 | 2 | 3 |

Listening and speaking are included in the Fresh and Use it columns respectively. Each exact media language has two listening contexts and two speaking situations for one graph ability. Arabic recordings use Modern Standard Arabic. The separate Lebanese Arabic (`ar-LB`), Brazilian Portuguese (`pt-BR`) and Simplified Chinese Key Room (`zh-Hans`) editions each have two authored reading choices and four explanation-only relations. Their media counts are zero. The parent-language edition totals above include these varieties.

- **Authored examples.** The recovered Aligned Reader supplies edition-bound text, multi-piece translation groups and keyed checks. The four starter packs add explanations, contrasts and production contracts. The original word-card prompt bank, the motif scenes and the twelve Key Room packs retain their own IDs or provenance. The original Exercise Simulator’s per-item choice and typed response interactions run in both the card and Desk.
- **Language rules.** The archived Arabic morphology lab enumerates candidates using a finite lexicon and MSA rules. The spaced example **فكلمتُ لكيهم** retains its diacritic, space, active/passive ambiguity and unresolved second word. The joined **فكلمتلكياهم** preserves the Aligned Reader’s separately authored, provisional Levantine interpretation. Each has its own provenance and edition.
- **General analysis.** The shared engine validates declared ranges, resolves relations in either direction, traverses Nabu’s incidence graph, ranks exercises and projects reviews. A passage with missing linguistic evidence stays unresolved. Original text can be opened in the chapter reader with its existing source-bound help.

### Evidence and review

The immutable graph contains linguistic relationships. The separate learner journal captures rendered offers, prompts and options, source pins, help language and timing, first answers, revisions, skips and feedback. The due queue groups by source language, target, skill and modality. A date in the calendar is a scheduled observation. An unassessed reveal can make a first check due now. A first fresh unaided match schedules a check in two days, and subsequent qualifying matches double the interval up to 32 days. An independent miss schedules the next check in one day. Assisted, repeated, revised, or unreviewed responses cannot extend the interval.

Eligibility checks the graph link, language, answer contract, task context and requested measurement before scoring. Ranking adds goal relevance, due urgency and observation value, subtracts recent format repetitions, and awards a bonus only for an authored combination. Due review retains the previous stimulus and response languages and rejects seen contexts. Exhaustion is visible when a finite bank runs out. The hint fork keeps the response fixed and compares what Nabu’s rule does. The shared selector also runs in Node. The selector and due queue run without a retrieval service.

### Listening, speaking and paired history

On a starter card, choose **Modality → listening → Fresh check → Play audio**, listen through the end, then select an answer. **Show transcript as a hint** logs assistance. Playback verifies the file digest before decoding. Returning to a partially played clip counts as another exposure. The player and scorer use the same rules in the Desk and reader.

Choose **Modality → speaking → Use it → Record my answer → Stop recording**. Play the take back and select **Use this recording**. A guest can download the take. For a linked account, the journal syncs the receipt and digest. Checking the separate sharing consent and selecting **Send recording for review** sends the audio. An authorized reviewer must open the exact clip and score the frozen rubric for speaking evidence to enter the calendar.

With Node 24 and Python 3 installed, run `python3 labs/decision-desk/word-card/run.py`. Open **Learning history → Create synced history**. On a second browser pointed at the same server, enter the device key under **Learning history → Link this device**. An offline answer stays queued until its receipt is acknowledged. Sign out to return to the guest history. Use `--db PATH` for a specific SQLite file or `--offline` for a standalone reader.

For two devices on a private network, run the journal host with a certificate trusted by both devices. Substitute your hostname and certificate paths.

```sh
node labs/decision-desk/word-card/journal-server.mjs --host 0.0.0.0 --port 8765 \
  --origin https://nabu.example:8765 --cert server.pem --key server-key.pem
```

**Review and follow-up** opens personal recordings and the delayed reading check. French, Mandarin, Russian and Arabic each have one server-held fresh passage. Answer a practice item for the study target, select the language, consent and enroll. The server opens the passage after 48 hours and records the first answer, reported assistance, prior exposure and intervening practice. The learner can withdraw. For blind content review, the operator sets `NABU_REVIEWERS` to a comma-separated list of authorized account IDs from that page and restarts the host. The reviewer records their interpretation before seeing the authored key or alignment, then appends an edition-specific decision. A reviewed item and a human learner outcome each require a participant.

### Reproduce the simulations

Run from the repository root. The event replays use isolated synthetic histories and a controlled clock. The media simulation decodes every published clip with FFmpeg. The browser checks use a temporary journal or replay stream and a WebKitGTK display. The microphone check uses WebKit's mock device with the browser's native encoding and playback.

```sh
node labs/decision-desk/word-card/simulate-aligned.mjs
node labs/decision-desk/word-card/simulate-media.mjs
node --test labs/decision-desk/word-card/*.test.mjs
python3 labs/decision-desk/word-card/acceptance.py --aligned --browser /path/to/MiniBrowser
python3 labs/decision-desk/word-card/acceptance.py --media
python3 tests/journal_browser.py --browser /path/to/MiniBrowser
node tests/review-browser.mjs
```

The 60 reading histories produced 60 fresh reviews. Across 98 listening histories the first due review had a fresh clip in every case. At the following due date 14 still had an unused clip and 84 had heard both. Those 84 received no fresh listening offer. The checks exercise the scheduler and the browser. Acoustic intelligibility for a human listener and retention after 48 hours require separate observations.

## Founder control room

Open the Decision Desk instructor rehearsal and select **Founder control room**, or run `python3 labs/decision-desk/word-card/run.py --control-room` from this branch. The loopback launcher needs Python 3.9+ and a current browser. For the two founders to share a hosted URL, the same build needs an approved, access-controlled preview. Both can run this private branch locally and exchange a redacted trace file now.

**Drive the reader** executes the existing card and check handlers against a fresh in-memory synthetic journal. Select a timeline row to reopen its captured screen. **Fork session** runs the same action sequence on the baseline and a one-input variant. Initial read criteria come from the existing Friday retrieval fixture. The no-card lookup uses the reading-help resolver and its separately scoped weather evidence. The comparison reports the earliest changed observation, selected task and UI display separately. At the source gate, an edited revision preserves the word’s offsets while changing its sentence.

The [trace contract](control-contract.mjs) versions the build, policy, initial fixture, operation, source pin, displayed result, receipts and policy state. The [runner](control-runner.mjs) preserves the real frontend screen in memory. The exported file contains the recipe and redacted receipt fields. Import verifies the build and re-executes the recipe before comparing every event. Only an explicitly named scenario persists locally. Run `python3 labs/decision-desk/word-card/control-build.py` after changing a runtime asset to update the build fingerprint. Run the founder browser gate with `python3 labs/decision-desk/word-card/acceptance.py --control-room`.

## Run it

From the repository root, use Python 3.9+ and a modern browser. Node with built-in SQLite enables paired history and review.

```sh
python3 labs/decision-desk/word-card/run.py
```

The launcher opens [the reader](http://127.0.0.1:8765/word-card/). Keep the terminal open during the demo. Use the same browser and port to revisit your local rehearsal. If that port is occupied, pass `--port 8766`. Guest reading works without an account. The founder rehearsal uses synthetic learners. The aligned reader records actual input to the active guest or linked account.

| During the demo | Open locally |
| --- | --- |
| Begin in the storm with the meaning-first card | [Spanish reader](http://127.0.0.1:8765/word-card/) |
| Try the same occurrence with the retrieval profile and Friday goal | [Reader B](http://127.0.0.1:8765/word-card/?lang=es&learner=retrieval&goal=friday) |
| Make three teaching decisions before seeing the comparison | [Blinded instructor rehearsal](http://127.0.0.1:8765/word-card/instructor.html?lang=es&learner=retrieval&goal=friday) |
| Inspect all four paths, their raw answers and the evidence used | [Evidence sheet](http://127.0.0.1:8765/word-card/instructor.html?view=evidence&lang=es) · [Printable PDF](Evidence.pdf) |
| Change the cue to who received a loaned book | [Arabic rehearsal](http://127.0.0.1:8765/word-card/instructor.html?lang=ar&learner=retrieval&goal=friday) |

## Patrick’s five minutes

Keep the evidence sheet closed until the instructor has picked a lesson. The instructor makes the choices. Patrick reads the prompts below and lets a tie stand.

| Time | Patrick’s move | What to observe |
| --- | --- | --- |
| 0:00–0:45 | Open the Spanish reader. Say “You’re waiting out a storm with Inés. Tap the first *aguantaremos*. Did you get enough to keep reading?” Invite the reader to close it. Then tap the second occurrence. | The first card means “we’ll hold out here.” The second means “we’ll hold the door in place.” **Keep reading** returns to the chosen occurrence. Neither exit starts a quiz. |
| 0:45–1:30 | Choose **Understands, cannot retrieve** in Reader replay (Reader B), with the Friday goal. Open the first word again. Expand **How it’s built**. Say “*aguantar* + *-emos* gives us ‘we will’ in this form.” Show the optional retrieval invitation, then go straight back to reading. | The meaning stays the same. The learner chooses whether to retrieve the form. In **Reader replay**, changing the same learner’s goal to pleasure reading removes that invitation. |
| 1:30–3:10 | Open the blinded instructor rehearsal for Reader B. Ask “What would you do with tomorrow’s five minutes?” Have the instructor commit once after the translation, again after the worksheet, and again after the source-linked answers. | The worksheet shows “hold out,” correct. Open the fresh *Llegaremos con el último tren* response. The reader answered **we** and **past**. On the separate recall prompt they typed *aguantamos*. Ask which part of the lesson they would spend time on. The final screen preserves all three choices and their times. |
| 3:10–4:10 | Open the four-reader sheet. Ask “Who should get an invitation to write a new form? Who should just keep reading?” If time allows, expand **Why this fresh example?** on the instructor case. | Reader C interpreted the cue independently. Reader D also supplied *hornearemos* for a different verb. C can try production. D gets a quiet exit. The morphosyntactic connection justifies checking *Abriremos la puerta* for person and time, each with its own first answer. |
| 4:10–5:00 | Switch the evidence sheet to Arabic. Read the library loan **أعارت مريمُ سلمى الكتابَ** aloud. Then swap the names aloud: **أعارت سلمى مريمَ الكتابَ**. Ask who has the book now. Finish with “Which of your decisions actually changed, and what answer changed it?” | Salma received the original book. Maryam received it after the reversal. Trace the named recipient in the sentence. Record “not enough evidence” or a tie whenever it fits. An instructor who keeps their first decision has supplied an outcome worth recording. |

**Facilitator key.** The translation-only rule defers because it has no learner response. The fixed worksheet rule moves on for Reader B. Nabu’s rule recommends rehearsing who and when, with the specific miss on **when**. On the frozen examples the worksheet and Nabu agree for A (reteach), C (move on) and D (move on). Distinguish these scripted rule comparisons from the instructor’s actual choices. Teaching the whole class and offering one learner an optional activity are different decisions.

## Three source checks to try

- In [Los dos turnos](http://127.0.0.1:8765/word-card/?occurrence=es-present&revision=1), tap each *aguantamos*. *Cada noche* supports the habitual present and *anoche* fixes the second event in the past. The spelling alone resolves neither.
- Save the first storm occurrence. Compare its [archived line](http://127.0.0.1:8765/word-card/?occurrence=es-storm&revision=1) with [the edited passage](http://127.0.0.1:8765/word-card/?occurrence=es-hold-v2&revision=2). This [unavailable original occurrence](http://127.0.0.1:8765/word-card/?occurrence=es-storm&revision=2) has an explicit unavailable state. A saved card stays pinned to its own edition.
- From Reader replay, choose **Try an unaided check**. Spanish asks who and when on *Abriremos la puerta* and collects both answers before feedback. Arabic asks who received the book after the named roles change. Use the instructor link in that reader’s replay to include your browser’s actual rehearsal events. The evidence sheet always uses the frozen synthetic cases.

## Founders’ acceptance gate

Patrick owns the card, keyboard/touch dismissal and exact return. Hasan owns the immutable encounter receipt and selection rule. Use the same browser interaction to accept both pieces. From the repository root:

```sh
node --test labs/decision-desk/word-card/*.test.mjs
python3 labs/decision-desk/word-card/acceptance.py
```

The second command opens a fresh local origin, walks the actual reader and instructor screens, and reports each checkpoint. On the December 8 build, 22 engine/content tests and 58 shared browser assertions passed in WebKitGTK at 390 px. Native Escape dismissal also restored focus to the second occurrence. The existing Decision Desk passed its 12 DOM sequences, all 12 registry flows, source-anchor checks, pinned rehearsal, replay and handoff checks. Optional `--browser /path/to/browser` selects a browser executable. [CLASSROOM.md](CLASSROOM.md) specifies the paired founder tickets, 48-hour classroom outcome, instructor timing comparison and feature-removal decision.

## What this build establishes

The reader adapts Patrick’s Spanish target chip, paper-and-green card, sense-specific example and optional language selector from the December 8 term card. The source adapter calls the existing Decision Desk [occurrence resolver](../source-anchor.mjs). The engine uses its [scoring and ledger functions](../core.mjs). Spanish is the complete authored reading case. The Modern Standard Arabic loan is a second test of the evidence contract.

The engine records the source and revision, exact Unicode span, prompt and skill, exposure, help timing and raw response. A save, a skip and an opened gloss carry no skill credit. Every opened card stores the exact offer shown, its rule, goal, evidence cutoff and supporting receipt IDs. Accepting its optional activity and requesting a manual check have distinct receipts. This is a local rehearsal with authored prompts and a finite pool. Human judgments about the language items, classroom transfer and instructor decision time still need the evaluation.
