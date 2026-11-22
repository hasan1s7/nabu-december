"""Rebuilds index.html from the files in src/. Run:  python3 build.py"""
import os
here = os.path.dirname(os.path.abspath(__file__))
def rd(n): return open(os.path.join(here, "src", n), encoding="utf-8").read()
js = ["20-state-and-library.js", "30-views.js", "40-claude.js", "50-tutorial.js", "60-system-language.js", "70-events.js"]
page = rd("00-page-head.html") + rd("01-styles.css") + rd("02-page-body.html") + rd("10-core.js")
page += "\n" + "".join(rd(n) + "\n" for n in js) + "</script>\n</body>\n</html>\n"
open(os.path.join(here, "index.html"), "w", encoding="utf-8").write(page)
print("index.html written,", len(page), "characters")
