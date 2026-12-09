"""Open the private word-card rehearsal. The shared journal uses Node with node:sqlite."""
import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
import subprocess
from threading import Timer
from urllib.parse import unquote, urlsplit
import webbrowser


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--control-room", action="store_true", help="Open the synthetic founder console")
    parser.add_argument("--offline", action="store_true", help="Serve the static reader with device-local history")
    parser.add_argument("--db", help="SQLite path for the shared journal")
    args = parser.parse_args()
    card = Path(__file__).resolve().parent
    suffix = "instructor.html?view=control" if args.control_room else ""

    def open_reader(url):
        if not args.no_browser:
            Timer(0.15, webbrowser.open, args=(url + suffix,)).start()

    node = which("node")
    ready = node and subprocess.run(
        [node, "--input-type=module", "-e", "import 'node:sqlite'; import fs from 'node:fs'"],
        capture_output=True, check=False
    ).returncode == 0
    if not args.offline and ready:
        command = [node, str(card / "journal-server.mjs"), "--port", str(args.port)]
        if args.db:
            command.extend(["--db", args.db])
        with subprocess.Popen(command, stdout=subprocess.PIPE, text=True) as proc:
            try:
                line = proc.stdout.readline()
                print(line.rstrip(), flush=True)
                if line.startswith("Open "):
                    open_reader(line.split()[1])
                for line in proc.stdout:
                    print(line.rstrip(), flush=True)
                return proc.wait()
            except KeyboardInterrupt:
                proc.terminate()
                return 0
    if args.db:
        parser.error("The requested journal database requires Node with node:sqlite.")
    manifest = json.loads((card / "control-build.json").read_text())
    paths = [*manifest["assets"], "control-build.json", "instructor.mjs", "../motif/audition.json",
             "journal-sync.mjs", "simulator-media.mjs", "Evidence.pdf", "Nabu-Word-Card.zip"]
    public_files = {(card / name).resolve() for name in paths}

    class OfflineReader(SimpleHTTPRequestHandler):
        def send_head(self):
            path = unquote(urlsplit(self.path).path)
            if path == "/":
                self.send_response(302)
                self.send_header("Location", "/word-card/")
                self.end_headers()
                return None
            target = (card.parent / path.lstrip("/")).resolve()
            if path.endswith("/"):
                target = (target / "index.html").resolve()
            if target not in public_files or card.parent not in target.parents:
                self.send_error(404)
                return None
            return super().send_head()

    handler = partial(OfflineReader, directory=str(card.parent))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/word-card/"
        print(f"Open {url}{suffix} (device-local history)", flush=True)
        open_reader(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
