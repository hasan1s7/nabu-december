# Nabu engagement map

**[Open the live exercise atlas](https://hasan1s7.github.io/nabu-december-pages/engagement-map/)** · [Field notes, exercise bank and editor](https://hasan1s7.github.io/nabu-december-pages/engagement-map/notes.html) · [Atlas source and build](atlas/README.md)

Open **[Nabu-Consume-Produce.html](Nabu-Consume-Produce.html)** in a browser. In GitHub, download the HTML file first. It works offline. Patrick can read straight through the examples and both graphs without choosing a language, a learner or an exercise.

V1 answers two questions about an exercise. **Which language channels does it use?** The plane shows reading, listening, writing and speaking. **How much language does the learner supply?** The line runs from consuming supplied language at 0 to communicating a self-chosen message in the learner’s own words at 100. Both views refer to the same stable exercise IDs. The numbers give an editable order. A ten-point difference carries no unit of difficulty, memory or learning.

| Encounter | What the learner contributed | Where it goes |
| --- | --- | --- |
| Listen to a podcast | The speaker supplies the material. A listener can simply continue. | Listening at 0 when there is evidence of listening. An offer alone leaves the learner’s history open. |
| Take dictation | The speaker supplies the sentence. The learner writes it down. | Listening and writing on the plane. Transcription at 45 on the line. |
| Use “pride” in a FIFA joke | Patrick decides what he wants to say, asks Hasan for a word and uses it in his own Arabic sentence. | Received wording and a self-authored message appear as successive acts. The word retains its source. |
| Read a familiar French word years later | Past experience may let the learner go straight from a sign to writing a message. | Record the observed acts for that word in order. A person can enter anywhere, skip formats and return toward consumption. |

## What the Bank contains

The source simulator contains **84 variants in 47 families**. There are 75 positions for specified turns or concrete examples. Eight workflow entries and one unspecified timed format sit beside the language scale. In the simulator, 13 variants render a prompt specific to the term. The others run a generic demonstration. A row can describe a well-defined exercise even when its implementation only shows a demo. [Catalogue and conventions](data/MODEL.md) · [What happened in the simulator](source/observed-renderers.md)

The edited line and plane belong to exercise designs. For actual encounters, `projectTurn` preserves the language, term, action order, channel, source of wording and basis for recording each act. Playback offers, skips and silence can stay in the history without adding language points. A term history can contain several different points from a single exchange. [Turn model and examples](turns.md)

## When to answer the open questions

The [question register](research/questions.md) starts with the five decisions needed to draw v1. The next phase concerns the target and the evidence a response supplies. A picture of a cat, the initial letter of its name and the written word *cat* reveal different information. Record which cue appeared before deciding how to interpret the response. Only after a usable rubric exists does v2 evaluate which next exercise, if any, helps enough to interrupt consumption.

Every question has an ID, a dependency or starting point, a condition for revisiting it and a check. A decision can be reopened with a dated reason. The register includes the literature, a six-case visual-hint example, the consumption feedback loop and a comparison to continuing the source activity. [Question history and maintenance](research/questions.md) · [Progression studies and scheduler replay](research/replays/README.md)

## Rebuild and verify

Run these from this directory with Python 3.10+ and a Node version supported by the repository.

```sh
python data/build_catalog.py
python data/axis_model.py validate data/catalog.json
python research/register.py check
python build_reader.py
python -m unittest discover -s data -p 'test_*.py'
python -m unittest discover -s research -p 'test_*.py'
node --test tests/turns.test.mjs
python tools/verify_reader.py
```

For layout, editing and concentrated-rung regression checks, run the [offline browser suite](tests/browser/README.md).

Use **Revise a placement** at the end of the reader to change the working copy. Export its JSON and reopen it in the editor, or apply it to the same published revision with `python data/axis_model.py apply data/catalog.json edits.json revised-catalog.json`. To preview the result, run `python build_reader.py --catalog revised-catalog.json --out revised-reader.html`. Commit a reviewed catalogue change together with its rebuild inputs and regenerated reader.
