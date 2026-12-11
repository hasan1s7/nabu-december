# Editing the engagement map

This snapshot contains 84 variants in 47 exercise families from the Life Cycle Exercise Simulator. Thirteen variants have term-specific implementations. Each stable ID identifies one Bank variant. Its row describes a concrete language turn, a documented example of a variable format, or a support action. A simulator's sample answer or scripted turn does not establish what a person has done.

## Two views of each turn

The plane identifies the language channels involved. Reading is upper left, listening lower left, writing upper right and speaking lower right. The horizontal direction separates receptive and expressive channels. The vertical direction separates written and oral channels. Cue and response roles remain in the row even when two exercises land on the same point. Each nonempty role map sums to one and describes the relative shares of channels on that side. Reading a supplied answer among options is a receptive response. A picture prompt, a tap and a private thought use none of the four language channels on their own. Unspecified roles can stay empty and a neutral plane point at (50, 50) keeps the record available for editing.

The ladder orders turns by how much of the target-language wording and communicative intent the learner supplies. Read or listen at 0, choose from supplied alternatives at 15, assemble a sentence from supplied pieces at 35, reproduce a model at 45, supply a requested word at 65, express a supplied message at 85, and compose an original message at 100. Points between those examples are editorial decisions. Differences of a few points have no measured magnitude. Transcription and echo share a rung and use different response channels. A fluent reader and a new reader can encounter the same turn at the same position.

A format may support different actions. A gap with supplied answers and a gap with free text can occupy different points. The row gives the example's position and the plausible span for the documented configurations. A range describes alternatives in the implementation. For a multi-part interaction, record the actions in sequence. Looking up a word and then using it in an original sentence creates two observations. The lookup stays visible even if the later utterance uses correct grammar.

Eight workflow markers represent actions such as choosing a deck size. Their origin coordinate is a display convention. One unresolved marker represents a speed round whose child task is unspecified. It sits at the neutral coordinate with the full 0–100 span. Both kinds appear after language turns in the default reading order. An editor can resolve an unknown by entering the actual task, range, roles and rationale.

## Files and commands

The repository includes the source Bank descriptors, role annotations and plane coordinates in source-bank.json. The tableSHA256 value identifies the upstream simulator table used for the extraction. build_catalog.py adds the V1 editorial positions and the reference anchors. Run the following from this directory using Python 3.8 or later.

    python build_catalog.py --out catalog.json
    python axis_model.py validate catalog.json
    python -m unittest discover -s . -p 'test_axis_model.py' -v
    python axis_model.py apply catalog.json my-edits.json edited-catalog.json

A different seed can be passed with --source. Add both a seed row and its reviewed placement when introducing a new exercise. The builder rejects duplicate or unmatched IDs. Update the revision when publishing changes to the defaults. The Python validator and parent application can load the resulting JSON directly.

## Author edit contract

An edit file carries schemaVersion equal to nabu.consume-produce.overrides.v1, the baseRevision of the catalogue being edited, and an edits array. Each edit references exactly one stable id and supplies only changed fields. For example, an editor who has confirmed that the missing-word exercise always offers choices could submit the following file.

    {
      "schemaVersion": "nabu.consume-produce.overrides.v1",
      "baseRevision": "1.0.0",
      "edits": [{
        "id": "cloze_na",
        "position": 15,
        "range": [15, 15],
        "status": "defined",
        "positionKind": "task",
        "cueRoles": {"reading": 1},
        "responseRoles": {},
        "x": 24,
        "y": 24,
        "reason": "The learner chooses one complete word from supplied alternatives."
      }]
    }

| Field | Values and interpretation |
| --- | --- |
| position, range | Integer point and inclusive integer pair from 0 to 100. The range contains the point. |
| x, y | Independent, finite plane coordinates from 0 to 100. Defaults preserve original Bank placements when available. |
| cueRoles, responseRoles | Objects keyed by reading, listening, writing and speaking with finite shares in [0, 1]. Omit unused keys. An empty object is permitted. |
| status, positionKind | defined + task, conditional + task or example, format-dependent + example or unresolved-marker, support + workflow-marker. |
| reason | A nonempty rationale of at most 2,000 characters. |
| order | Positive integer. Across the whole catalogue these values form a permutation. Swap both affected orders in the same edit file to reorder ties. |

The catalogue keeps imported labels and implementation provenance fixed. Applying edits copies and validates all rows before replacing the output file. Unknown IDs, repeated IDs, invalid combinations and stale base revisions fail the entire operation. A changed catalogue receives a derived revision based on its rows. Save the original edit file to replay it against its base revision. The stable display order is by marker group, then position, editorial order and ID.
