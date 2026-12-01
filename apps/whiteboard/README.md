# Patrick’s whiteboard

[Open or resume the whiteboard in GitHub Codespaces](https://codespaces.new/hasan1s7/nabu-december/tree/sandbox/patrick-whiteboard?quickstart=1). Choose the Patrick’s whiteboard port (8787) if the drawing tab does not open automatically. Use the same private codespace to resume a draft.

Draw with a finger, pen or mouse. Add a working title or a note. **Draft saved** means the codespace has stored the drawing and text. A draft survives browser and server restarts while the codespace exists. Download drawing saves a PNG.

**Make it real, Hasan** opens a private draft pull request with the note, a permanent link to this version of the drawing, and a mention of @hasan1s7. The report number appears once GitHub acknowledges the request. Retrying an identical submission returns its original receipt. Edit to send a revision or choose **Start a new sketch** after a successful handoff. Submitted reports survive deletion of a codespace.

## Local use

Run the following from the repository root, then open http://127.0.0.1:8787. Drawing and saving require only Python 3.10 or later. Submitting a report uses the server’s authenticated GitHub CLI session or its GH_TOKEN/GITHUB_TOKEN. The signed-in account needs repository contents and pull-request write access. Keep the forwarded port private.

```sh
python apps/whiteboard/server.py
```

## Verification

```sh
python -m unittest discover -s apps/whiteboard -v
python apps/whiteboard/browser_check.py --chromium /path/to/chromium
```

The second command uses Python Playwright. Both suites use a disposable SQLite database and a simulated GitHub transport. They create no live pull requests.
