"""Build only the reviewed frontend assets for the isolated founder preview."""
import base64
import json
import sys
import re
from pathlib import Path
desk=Path(__file__).resolve().parents[1]
card=desk/'word-card'
manifest=json.loads((card/'control-build.json').read_text())
paths={ (card/path).resolve() for path in manifest['assets'] }
paths.update(card/x for x in ('control-build.json','instructor.mjs'))
paths.update(desk/'motif'/x for x in ('scenes.mjs','retrieve.mjs','score.mjs','audition.json'))
mime={'.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json'}
assets = {}
for path in sorted(paths):
    name = '/' + path.relative_to(desk).as_posix()
    if path.suffix == '.mp3':
        assets[name] = ['audio/mpeg', base64.b64encode(path.read_bytes()).decode('ascii'), 'base64']
    else:
        assets[name] = [mime[path.suffix] + '; charset=utf-8', path.read_text()]
# Reuse the reader's offline PDF.js bundle and its complete upstream license.
book=(desk/'reading-help/Nabu-Reading-Help.html').read_text()
license=re.search(r'<!-- (PDF.js by Mozilla.*?)-->',book,re.S).group(1)
runtime=re.search(r'<script type="module">(const PDF_CORE=.*?)</script>',book,re.S).group(1)
# In the chapter reader, keep PDF text line breaks for citations to notes and headings.
runtime=runtime.replace("items.items.map(x=>x.str??'').join(' ')", "items.items.map(x=>(x.str??'')+(x.hasEOL?'\\n':' ')).join('')")
assets['/chapter/pdf-runtime.mjs']=['text/javascript; charset=utf-8','/*'+license.replace('*/','* /')+'*/\n'+runtime]
sources=['chapter/edition.mjs','founder-preview/chapter-api.mjs','founder-preview/access.mjs']
worker='\n'.join(re.sub(r'^import [^\n]+;\n','',(desk/p).read_text(),flags=re.M) for p in sources)
target=Path(sys.argv[1]);target.parent.mkdir(parents=True,exist_ok=True)
target.write_text(worker+'\nconst assets='+json.dumps(assets,ensure_ascii=False)+';\nexport default {fetch:(req,env)=>serve(req,env,assets)};\n')
