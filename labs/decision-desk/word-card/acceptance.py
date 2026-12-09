"""Run the founders' shared browser test on a fresh local origin. Python 3.9+."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from queue import Empty, Queue
import subprocess
import sys
from threading import Thread
import webbrowser


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", help="Browser executable to launch instead of the default browser")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--control-room", action="store_true")
    mode.add_argument("--aligned", action="store_true", help="Exercise four handheld reader round trips and the legacy Desk")
    mode.add_argument("--media", action="store_true",
                      help="Exercise authored audio and a mock microphone in native WebKitGTK (Linux, DISPLAY required)")
    args = parser.parse_args()
    if args.media and args.browser:
        parser.error("--media uses its own isolated browser with a simulated microphone")
    result = Queue(maxsize=1)
    desk = Path(__file__).resolve().parents[1]
    tests = desk.parents[1] / "tests"
    browser_fixture = "aligned-media-browser.mjs" if args.media else "aligned-reader-browser.mjs" if args.aligned else None
    module = "/__fixture.mjs" if browser_fixture else "/word-card/control-acceptance.mjs" if args.control_room else "/word-card/acceptance.mjs"

    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if browser_fixture and self.path == "/__fixture.mjs":
                self.send_response(200)
                self.send_header("Content-Type", "application/javascript; charset=utf-8")
                self.end_headers()
                self.wfile.write((tests / browser_fixture).read_bytes())
                return
            if self.path != "/__acceptance":
                return super().do_GET()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"""<!doctype html><meta charset=utf-8><title>Nabu acceptance</title>
              <style>iframe{width:390px;height:740px;border:1px solid #999}</style>
              <h1>Word card acceptance</h1><pre id="report">Running...</pre>
              <iframe id="app" title="Synthetic reader"></iframe>
              <script type="module" src="/word-card/acceptance.mjs"></script>""".replace(b"/word-card/acceptance.mjs", module.encode()))

        def do_POST(self):
            if self.path != "/__result":
                return self.send_error(404)
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 32000:
                return self.send_error(400)
            outcome = json.loads(self.rfile.read(length))
            self.send_response(204)
            self.end_headers()
            if result.empty():
                result.put_nowait(outcome)

    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(desk))) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        url = f"http://127.0.0.1:{server.server_port}/__acceptance"
        print(f"Opening {url}", flush=True)
        browser = None
        try:
            if args.media:
                browser = subprocess.Popen([sys.executable, str(tests / "mock-media-webkit.py"), url])
            elif args.browser:
                browser = subprocess.Popen([args.browser, url])
            elif not webbrowser.open(url):
                print("Open the URL above in a browser on this machine.", flush=True)
            try:
                outcome = result.get(timeout=90)
            except Empty:
                raise SystemExit("No browser result after 90 seconds.")
            print(json.dumps(outcome, ensure_ascii=False, indent=2))
            return 0 if outcome.get("passed") else 1
        finally:
            server.shutdown()
            if browser and browser.poll() is None:
                browser.terminate()
                browser.wait(timeout=5)


if __name__ == "__main__":
    raise SystemExit(main())
