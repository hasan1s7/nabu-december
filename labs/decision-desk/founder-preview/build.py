"""Build only the reviewed frontend assets for the isolated founder preview."""
import json
import sys
from pathlib import Path
desk=Path(__file__).resolve().parents[1]
card=desk/'word-card'
manifest=json.loads((card/'control-build.json').read_text())
paths={ (card/path).resolve() for path in manifest['assets'] }
paths.update(card/x for x in ('control-build.json','instructor.mjs'))
paths.update(desk/'motif'/x for x in ('scenes.mjs','retrieve.mjs','score.mjs','audition.json'))
mime={'.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json'}
assets={'/'+p.relative_to(desk).as_posix():[mime[p.suffix]+'; charset=utf-8',p.read_text()] for p in sorted(paths)}
target=Path(sys.argv[1]);target.parent.mkdir(parents=True,exist_ok=True)
target.write_text((desk/'founder-preview/access.mjs').read_text()+'\nconst assets='+json.dumps(assets,ensure_ascii=False)+';\nexport default {fetch:(req,env)=>serve(req,env,assets)};\n')
