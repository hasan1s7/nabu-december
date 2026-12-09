# Who gets the key?

The [word-card rehearsal](../word-card/README.md) pairs a Spanish reading passage with the instructor’s three-way comparison. Its Arabic example transfers this role-tracking exercise to a loaned book.

**Patrick, run the rehearsal before reading the answer key or opening the replay.** You have five minutes of class time to spend. A marked worksheet says one answer was correct. Choose what to teach on that basis first. The program saves your choice before revealing the evidence behind that answer.

## Run independently

Use a local copy of the private rehearsal branch and Python 3.9+ with a desktop browser. From the repository root on macOS or Linux, run the following. For Windows, use `py -3` and a new output path outside the repository. The second command creates a new local file in your home directory. Choose another filename for a repeat.

```sh
cd labs/decision-desk/instructor-rehearsal
python3 rehearse.py --check
python3 rehearse.py --out "$HOME/nabu-founder-decision-01.jsonl"
```

Keep the terminal visible. It prompts you to open the bundled **Nabu-Decision-Desk.html** one directory above the script. The existing interface works offline. The rehearsal needs no installation, account or server. Leave the Desk’s optional event journal off. The command line records only your two teaching choices, elapsed time and whether you felt the evidence made the choice faster. It refuses to replace an existing record. Closing it after your first choice leaves just that first line. Keep completed forms private.

## Five-minute demonstration

| When | What Patrick does | What the instructor sees |
| --- | --- | --- |
| Opening minute | Show the ordinary worksheet in the terminal. Choose **review the verb**, **review who did what** or **keep reading**. Record the first choice before proceeding. | The target passage, question, learner’s one-word reply and the ordinary correct mark. |
| Minutes 1–3 | Follow the terminal instructions in the existing Desk. Start in a fresh tab with Lebanese Arabic practice and English menus. On the initial note click the verb, save, return and choose the recipient. | The selected occurrence opens Lens. The meaning line reveals the complete handoff. After returning, the correct-response receipt says “with help.” |
| Minutes 3–4 | Return to the terminal and reveal the **synthetic +48 h replay**. Inspect both unseen-at-practice notes and the two scripted first responses. | The fresh pair separates recognizing the original event in a retelling from tracking a reversal. These are authored cards and simulated timestamps. |
| Minute 5 | Record the second teaching choice and the speed judgment. Discuss the decision only after submitting both. | The output distinguishes a changed choice, perceived speed and no change. The structured record preserves an uncertain speed judgment. |

**Timing.** The ordinary duration begins when the ordinary materials appear. The full second duration includes the Desk demonstration. A separate clock covers the delayed reveal through the choice. Repeated exposure and fixed order limit interpretation. A self-reported faster decision with these materials leaves measured classroom time savings open.

## Facilitator and instructor review

Read this section after recording both choices. `assignment.json` holds the complete passages, precise practice span, translations, keys, accepted name variants and instructions for uncertainty. `replay.json` is a normalized illustration, with simulated clock and fictional responses. Its separate DOM receipt contains a projection of events that the pinned interface actually emitted for scripted input. `founder_response` and `student_outcomes` are intentionally empty.

| Material | Correct interpretation and cue |
| --- | --- |
| Assigned note **مايا عطت نورا المفتاح.** | Nora received the key. Selecting **عطت** at UTF-16 offsets [5, 8) also reveals “Maya gave Nora the key.” The eventual correct click therefore carries help. Saving supplies no additional correctness evidence. |
| Same event recast **بعد اللقاء، أخدت نورا المفتاح من مايا.** | Nora took the key from Maya. The names occur in a different order and the verb describes taking. A reply naming Nora is correct. |
| Same words, roles exchanged **نورا عطت مايا المفتاح.** | Maya received the key. The fictional reply still names Nora. The replay supports spending the next five minutes on **who did what**. Ask for the giver and recipient in another unseen note before drawing a broader inference. |
| Ambiguity reserve **مايا ونورا التقوا. وحدة منّن عطت التانية المفتاح.** | One woman gave the other the key. The text does not identify the recipient. Accept a request for clarification or an explicit account of both possibilities. |

**Observed today.** The pinned Decision Desk came from `feat/decision-desk` at `77303a5fed13cac5b19a3f16a7574957fc8da231`. Its HTML SHA-256 is `6c3e9b31c0d6bd16da000cb8b2e8af2b11c7b3052610db5bb8fcaf8c983876a8`. From `labs/decision-desk`, `node ui-test.mjs Nabu-Decision-Desk.html` passed 12 existing DOM interaction sequences. A separate scripted practice check selected the verb, saved, returned and submitted Nora. The emitted first response was `assisted_match`; clicking Nora without opening Lens in a fresh session displayed “first unaided response.” The delayed rows are authored. Layout, Patrick’s decision, a live delayed return and effects on learners require direct observation.

**An actual delayed check.** A language instructor should first verify Lebanese wording, curriculum fit and plausible alternative readings. A second reviewer should independently key the passages and resolve disagreements. Provide only the assigned note during practice. Keep both contrast cards, translations, keys and sample responses away from the learner. Avoid **Another note**, **Word map** previews and pack exports, which can expose a held-out variant. Use the section’s approved collection process and record actual practice end and actual return. Schedule roughly 48 hours later and report the actual interval for each offered card. For comparable timing across learners, put the two reserved cards in counterbalanced order, withhold feedback and help until both first responses are locked and keep one fixed time budget. An exposed or helped item loses eligibility for a fresh unaided score. Record an explicit skip, a displayed unanswered item and a missed visit separately. Mark the genuinely ambiguous reserve for review. Keep raw answers under the program’s local controls. A founder rehearsal measures one teaching decision with synthetic evidence; a learning comparison would need independent students and a comparison condition.
