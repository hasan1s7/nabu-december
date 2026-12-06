"""Serve authored reading material at stable URLs, with selectable v1 or v2 content."""
import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
from html import escape

# In V2 the repeated phrase is inserted earlier and removed from the old target.
PASSAGES = {
    "spanish": ("es", "ltr", [
        "En el vestíbulo, Ana pidió el libro a Luis.",
        "En el jardín, Elena prestó el libro a Nora.",
        "Más tarde, sonó el teléfono.",
    ], "En la estación, Luis dejó el libro en una mesa.",
       "En el jardín, Elena prestó una revista a Nora."),
    "mixed": ("ar", "rtl", [
        "في المحطة، فحصت ليلى كتاب Q7 صباحًا.",
        "في المكتبة، أعارت مريم كتاب Q7 إلى سلمى يوم الاثنين.",
        "ثم انطفأ المصباح.",
    ], "في السوق، عرضت نور كتاب Q7 عند الظهر.",
       "في المكتبة، أعارت مريم مجلة R8 إلى سلمى يوم الاثنين."),
}


def document(name, version):
    lang, direction, original, prepend, replacement = PASSAGES[name]
    lines = original if version == 1 else [prepend, original[0], replacement, original[2]]
    body = "".join("<p>" + escape(text) + "</p>" for text in lines)
    return (f'<!doctype html><html lang="{lang}" dir="{direction}"><meta charset="utf-8">'
            f'<title>Nabu QA {name}</title><main>{body}</main></html>').encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", type=int, choices=(1, 2), required=True)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            name = self.path.removeprefix("/")
            if name not in PASSAGES:
                self.send_error(404)
                return
            data = document(name, args.version)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

    print(f"Serving v{args.version} at http://127.0.0.1:{args.port}/spanish and /mixed", flush=True)
    HTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
