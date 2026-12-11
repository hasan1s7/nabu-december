## Reading a turn

A Bank dot answers “What does this exercise ask the learner to do?” An encounter answers “What did this learner do with this term?” The same dictation card may produce no observations, a listening encounter at 0, or listening at 0 followed by copying at 45. Preserve that order. An earlier point stays visible when a learner moves back down the ladder.

`projectTurn(catalog, turn)` accepts a turn ID, target language, term or sense ID, optional Bank ID, and an ordered list of actions. Give each action a stable ID and a basis (`recorded`, `self-report`, `witness-report`, or `authored-example`). The learner's chosen subject controls the whole-message anchor. The origin of the target wording is tracked separately through `termSource`. A learner can therefore say something original using a word their partner just supplied.

| Recorded act | V1 position | Modality on this act |
| --- | ---: | --- |
| `access` relevant material | 0 | Reading or listening |
| `choose` an offered answer | 15 | Record known input in a separate access action |
| `assemble` supplied pieces | 35 | Record known input in a separate access action |
| `reproduce-model` | 45 | Writing or speaking |
| `supply-word` in an exercise | 65 | Writing or speaking |
| `rephrase-message` with supplied meaning | 85 | Writing or speaking |
| `create-message` with learner-chosen meaning | 100 | Writing or speaking |

The `actions` array keeps all observed languages and contextual events. `targetPoints` requires an explicit language and aligned term. A translation into a different language stays attached to the encounter with its own language. `byChannel` lists the matching action IDs for each of the four modalities. A presented card, a silent interval, intent to speak, a lookup request, a skip, or unavailable input carries a null position unless an accompanying language action can be described. For example, an English lookup question can be recorded as a separate English speaking action.

The registry test exercises multilingual IDs and channel bookkeeping for the twelve languages currently in the product registry. The examples are synthetic. Pedagogical validation and content coverage for each language require separate work.

The design block retains the catalogue revision and `positionKind`. Workflow entries have a null position and null range. An unspecified format has a null position and retains its possible configuration range. A concrete encounter can still carry observed points. Repeated action IDs are deduplicated after standard BCP 47 language-tag normalization. A change of evidence basis or conflicting observation under an existing ID raises an error.
