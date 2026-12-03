"""Build one offline HTML file. Python standard library only."""
import base64
import json
import re
import sys
from pathlib import Path
root = Path(__file__).resolve().parent
def read(name):
    return (root / name).read_text(encoding="utf-8")
def data_url(path, mime):
    return "data:" + mime + ";base64," + base64.b64encode(path.read_bytes()).decode("ascii")
def js_module(name, global_name):
    text = read(name)
    names = re.findall(r"^export (?:const|function) (\w+)", text, re.M)
    compat = "const structuredClone = window.structuredClone ? x => window.structuredClone(x) : x => JSON.parse(JSON.stringify(x));\n" if global_name == "NabuGraph" else ""
    return "window."+global_name+"=(()=>{\n"+compat+re.sub(r"^export ", "", text, flags=re.M)+"\nreturn {"+",".join(names)+"};})();\n"
def data_block(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("<","\\u003c")
html = read("page.html")
css = re.sub(r"@font-face\{[^}]+\}", "", read("style.css")).replace("__PHOTO__", data_url(root/"cover.webp", "image/webp"))
audio = {p.stem:data_url(p, "audio/mpeg") for p in sorted((root/"audio").glob("*.mp3"))}
values = {
    "__CSS__":css, "__CATALOGUE__":data_block(json.loads(read("catalogue-excerpt.json"))), "__PACKS__":data_block(json.loads(read("packs.json"))),
    "__UI__":data_block(json.loads(read("ui.json"))), "__CASES__":data_block(json.loads(read("sectors.json"))),
    "__SOUNDS__":data_block(audio),
    "__ENGINE__":"/*\n"+read("LICENSE-kernel.txt")+"*/\n"+js_module("kernel.mjs","NabuGraph")+js_module("core.mjs","KeyCore")+js_module("source-anchor.mjs","NabuAnchor"),
    "__APP__":read("app.js")+read("catalogue-ui.js")+read("extra.js")
}
for k,v in values.items():
    if html.count(k)!=1:
        raise RuntimeError(k+" missing or duplicated")
    html=html.replace(k,v)
out=Path(sys.argv[1]) if len(sys.argv)>1 else root/"Nabu-Decision-Desk.html"
out.write_text(html, encoding="utf-8")
print(out, out.stat().st_size)
