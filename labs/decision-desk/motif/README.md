# Score the graph

Open **Score the graph** in the founder control room. The learner reads a passage, taps a word and returns to its exact occurrence. The inspector reads the same retrieval object used by the card. This rehearsal uses authored scenes, an in-memory learner history and a deterministic answerer. All times below are local retrieval and answer times.

## Two scenes

| Work, revision 1 | Neighboring line | Tapped line | What supports the reading |
|---|---|---|---|
| el-timbre | —¿Dónde está Inés ahora? Nadie la ha visto salir. | Estará en el estudio. | A question about her present whereabouts and the absence of direct observation support a conjecture. |
| la-cita | —¿Dónde trabajará Inés mañana? Le reservaron una mesa. | Estará en el estudio. | Tomorrow’s work assignment and the reservation support a future location. |

In each work the sentence is tap[0,21) and the verb is tap[0,6). The cited neighbors are el-timbre/cue[0,49) and la-cita/cue[0,54). Offsets count Unicode scalars within the line. The isolated sentence preserves both candidates. Reuse of an answer requires the frozen edition object plus policy, work, revision, line, offsets and language.

```mermaid
flowchart TD
  O["Tap in a specific edition"] -->|realizes| F["estará · future indicative"]
  F -->|licenses| P["Present conjecture"]
  F -->|licenses| T["Future prediction"]
  O -->|neighbor or verified entry| C["Exact contextual span"]
  C -->|supports one or leaves both open| R["Reading and citation"]
  R -->|gloss or return| U["Reader"]
  N["Credited note pinned to the passage"] -->|optional annotation| U
  H["Goal and prior independent response"] -->|detail or optional practice| U
```

## Patrick’s walkthrough

1. Open el-timbre and tap **Estará**. With English help the clue is “probably there now.” Choose Arabic for the same interpretation in Arabic. Luz’s credited fictional note is available under the explanation.
2. Select **Practice the distinction** to request a fresh passage. *Nadie localiza al conserje en este momento. Tendrá el móvil apagado.* The speaker is conjecturing about the phone now. The other fixture uses a future work shift. Each first answer is evidence on that written recognition prompt. A skip records an unobserved answer. Opening the clue writes no skill evidence.
3. **Keep reading** returns keyboard focus and scroll to the original occurrence. The reverse lookup accepts an authored meaning in the selected help language and retrieves occurrences with that supported interpretation.

## Hasan’s trace

On el-indice v1, tap Estará at tap[0,6). The surface licenses present conjecture and future prediction. Admit lead[0,29), “Leyó la entrada A-17 de Inés.” This identifies the agenda entry while leaving its time open. Reject the nearby radio-studio clue as entry B-02. Follow A-17 within the same edition and admit cue[0,33), “A-17 · Mañana, sesión confirmada.” Cite that span for the future reading and stop. The packet contains the target and two extra lines, 16 word tokens. The stored trace in audition.json gives the measured duration, both branch decisions and the exact return pin.

Direct taps first try a validated occurrence cache. Cold retrieval licenses interpretations from the form, then reads the adjacent window. When that remains undecided, it may traverse an authored entry edge with matching entity/entry and revision. The walk is capped at two hops, two extra lines and 36 admitted tokens including the target. Conflicting cues and absent evidence preserve uncertainty. Friend notes carry credit and a pin. The reader decides whether to open them. A reader’s history controls explanatory detail. Neither notes nor history vote on the interpretation.

## Audition

Run `node labs/decision-desk/motif/audition.mjs` to regenerate audition.json. Eleven frozen cases cover Spanish temporal reference and Arabic lexical ambiguity. Gold labels and required support lines are held in the scoring script. Every retriever receives the same authored passage, tap, evidence cap and frozen lexical answerer. The direct baseline reads the form in isolation. The window gets adjacent lines. The vector baseline ranks lines using cosine TF–IDF vectors of centered three-line windows and passes the selected lines to the answerer. Graph entries require manual authoring; these timings exclude that labor. The lexical answerer recognizes known cue expressions. It has no general model of negation, quotation or discourse.

| Method | Correct / 11 | Correct with required citations / 11 | Correct abstentions / 4 | Median µs |
|---|---:|---:|---:|---:|
| Direct, cold | 4 | 3 | 4 | 5.2 |
| Plain window | 10 | 10 | 4 | 13.3 |
| Context-vector cosine | 9 | 9 | 3 | 23.1 |
| Typed retrieval | 11 | 11 | 4 | 13.7 |
| Remove form-to-candidates | 4 | 3 | 4 | 9.9 |
| Remove neighboring line | 5 | 4 | 4 | 5.7 |
| Remove distant entry | 10 | 10 | 4 | 12.9 |
| Remove entry/revision guard | 9 | 9 | 3 | 14.0 |
| Remove credited note | 11 | 11 | 4 | 13.3 |
| Remove practice bridge | 11 | 11 | 4 | 12.9 |
| Dense multilingual embeddings / shared LLM | Unrun | Unrun | Unrun | Unrun |
| Blind human reading / return time | Unrun | Unrun | Unrun | Unrun |

Correct abstentions count the four intended unresolved items; a method that abstains everywhere can get 4/4. The conflicting-cue case needs both citations for a grounded abstention. Removing form licensing disables the candidate set supplied to this answerer. That ablation does not establish the need for a morphology graph over a lookup table. Removing note and practice edges affects zero semantic decisions. The former removes two inspectable annotations, the latter removes optional practice from all eleven practice-goal replays. They belong to presentation and practice.

The source and help selectors, Unicode pins, gloss-to-occurrence path and reading/practice controls run in the rehearsal. Each of the 12 registered languages has two authored examples. The contract test exercises every one of the 144 source/help pairs in both lookup directions. The additional language fixtures test routing and context sensitivity. They are outside the eleven-item score. Audio and spontaneous speaking, dense retrieval, and general-purpose multilingual generation remain unrun.

## Next experiment

Freeze twelve unseen passages, six each from two authors working in different languages. Include four with decisive adjacent evidence, four with a distant cited reference and four with a misleading or obsolete link. Before retrieval, have a second reader mark acceptable interpretations and the smallest sufficient spans. Compare the best window, dense vector retrieval and typed retrieval with the same answerer and budget. Charge every minute spent authoring and checking links. Keep a distant edge only if it recovers at least two additional grounded long-range decisions, introduces zero extra false resolutions, and the review time is acceptable to the two authors. Record reader resume time separately.
