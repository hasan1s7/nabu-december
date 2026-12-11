# Nabu exercise atlas on Pages

[Open the atlas](https://hasan1s7.github.io/nabu-december-pages/engagement-map/) · [Field notes](https://hasan1s7.github.io/nabu-december-pages/engagement-map/notes.html)

The atlas reads the parent lab’s versioned exercise catalogue. It gives each exercise the same identity across the four-channel map and the consumption–production ladder. The dark-matter lens represents the question of silent recall. Its size and brightness have no learner-specific meaning. The field notes carry the editable catalogue, question register and evidence summaries.

From the engagement-map directory:

```sh
python -m unittest discover -s atlas -p 'test_public.py'
python atlas/build.py --catalog data/catalog.json --out /tmp/nabu-atlas/engagement-map/index.html
python atlas/build_notes.py --lab . --out /tmp/nabu-atlas/engagement-map/notes.html
```

The output consists of two self-contained HTML files. The public reader lives in the `engagement-map/` directory of the active Pages source in `hasan1s7/nabu-december-pages`. The Nabu homepage links to the atlas. To check a deployment, open the directory URL, zoom into an exercise, follow Field notes, and use the Nabu home link. Final HTTP responses should carry the same contents as the generated files.
