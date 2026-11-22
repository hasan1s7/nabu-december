#!/usr/bin/env python3
"""Run the isolated morphology preview or emit analysis JSON on stdout."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
import webbrowser
from urllib.parse import urlsplit

from analyzer import PROFILES, analyze_text

HERE = Path(__file__).resolve().parent
ASSETS = {"/":("index.html","text/html; charset=utf-8"),"/preview.js":("preview.js","text/javascript; charset=utf-8"),
          "/preview.css":("preview.css","text/css; charset=utf-8")}


class Preview(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,status,content_type,body):
        self.send_response(status)
        self.send_header("Content-Type",content_type)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def json(self,status,data):
        self.reply(status,"application/json; charset=utf-8",json.dumps(data,ensure_ascii=False,separators=(",",":")).encode())

    def local_request(self):
        host=f"127.0.0.1:{self.server.server_port}"
        origin=self.headers.get("Origin")
        if self.headers.get("Host")!=host or origin not in (None,"http://"+host):
            self.json(403,{"error":"Open the address printed by the launcher."})
            return False
        return True

    def do_GET(self):
        if not self.local_request():
            return
        asset=ASSETS.get(urlsplit(self.path).path)
        if not asset:
            self.json(404,{"error":"Unknown path"})
            return
        name,mime=asset
        self.reply(200,mime,(HERE/name).read_bytes())

    def do_POST(self):
        if not self.local_request():
            return
        if self.path!="/analyze":
            self.json(404,{"error":"Unknown path"})
            return
        if self.headers.get_content_type()!="application/json":
            self.json(415,{"error":"Supply JSON"})
            return
        try:
            size=int(self.headers.get("Content-Length","0"))
            if size<0 or size>32768:
                self.json(413,{"error":"Passage is too long"})
                return
            data=json.loads(self.rfile.read(size))
            if not isinstance(data,dict):
                raise ValueError("Expected text and profile")
            result=analyze_text(data.get("text"),data.get("profile","msa"))
        except (ValueError,UnicodeError,RecursionError):
            self.json(422,{"error":"Use valid text of at most 128 words and 4,096 UTF-16 units with one of the two profiles."})
            return
        self.json(200,result)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    cmds=p.add_subparsers(dest="cmd",required=True)
    analyze=cmds.add_parser("analyze",help="Print source-anchored JSON")
    analyze.add_argument("text",nargs="?",help="If omitted, read UTF-8 from stdin")
    analyze.add_argument("--profile",choices=PROFILES,default="msa")
    serve=cmds.add_parser("serve",help="Open the private browser preview")
    serve.add_argument("--no-browser",action="store_true")
    serve.add_argument("--port",type=int,default=0,help="Default selects an unused loopback port")
    args=p.parse_args()
    if args.cmd=="analyze":
        try:
            text=args.text if args.text is not None else sys.stdin.buffer.read(32769).decode("utf8")
            result=analyze_text(text,args.profile)
        except ValueError as exc:
            p.error(str(exc))
        sys.stdout.buffer.write((json.dumps(result,ensure_ascii=False,indent=2)+"\n").encode("utf8"))
        return
    if not 0<=args.port<=65535:
        p.error("Expected port 0–65535")
    with ThreadingHTTPServer(("127.0.0.1",args.port),Preview) as server:
        url=f"http://127.0.0.1:{server.server_port}/"
        print(url,flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__=="__main__":
    main()
