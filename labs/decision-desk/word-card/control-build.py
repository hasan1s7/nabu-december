"""Stamp the local reader, policy, replay contract and view as one reproducible build."""
from hashlib import sha256
from pathlib import Path
import json
root = Path(__file__).resolve().parent
files = sorted([
    'control-contract.mjs','control-runner.mjs','control-tape.mjs','control-room.mjs','control.css',
    'content.mjs','engine.mjs','reader.mjs','histories.mjs','journal.mjs','index.html','card.css',
    'alignment.mjs','aligned-reader-ui.mjs','aligned-exercises.mjs','aligned-simulator-ui.mjs','simulator-response.mjs',
    'journal-sync.mjs','simulator-media.mjs','review.html','review.css','review-page.mjs','review-client.mjs','review-route.mjs',
    *(p.relative_to(root).as_posix() for p in (root/'audio').glob('*.mp3')),
    '../motif/exercise-landscape.mjs','../packs.json',
    *(p.relative_to(root).as_posix() for p in (root/'alignment-packs').glob('*.mjs')),
    '../motif/receipt.mjs','../motif/receipt-view.mjs','../motif/display.css','../motif/desk.css',
    '../motif/scenes.mjs','../motif/retrieve.mjs','../motif/score.mjs','../motif/move-map.mjs',
    'instructor.html','instructor.css','../core.mjs','../kernel.mjs','../source-anchor.mjs',
    '../chapter/index.html','../chapter/reader.mjs','../chapter/chapter.css','../chapter/edition.mjs',
    '../chapter/app-capture.mjs','../chapter/capture-examples.mjs','../chapter/evidence.mjs','../reading-help/book-model.mjs',
    '../reading-help/lookup.mjs','../reading-help/ui.mjs','../reading-help/index.html',
])
assets = {name: sha256((root / name).read_bytes()).hexdigest() for name in files}
build = sha256(json.dumps(assets, sort_keys=True).encode()).hexdigest()
(root / 'control-build.json').write_text(json.dumps({'build': 'desk-' + build[:16], 'assets': assets}, indent=2) + '\n')
