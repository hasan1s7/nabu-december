# Patrick’s sandbox

[Open a sandbox from the current branch](https://codespaces.new/hasan1s7/nabu-december/tree/sandbox/patrick-whiteboard). Open **Patrick’s whiteboard** on port 8787 if the drawing tab does not open automatically. To upgrade an older codespace, pull this branch and run **Codespaces: Rebuild Container**. Keep the same codespace to resume its drafts.

Draw freehand or choose an arrow, rectangle, or ellipse. Write the brief and add screen, interaction, question, or task cards. Cards retain their order and status. **Draft saved** means this codespace has stored the workspace. It survives closing the tab and restarting the server.

At the bottom, **Download PDF** gives Patrick a copy. **Make it real, Hasan** saves the current edit, generates the same PDF, and opens a private draft pull request mentioning Hasan. The receipt links to the committed PDF. Retrying the same version reuses its report. A deliberate edit produces a new version. Each PDF contains the visible drawing, title, full brief, and ordered cards as well as an embedded workspace.json with the editable source. Deleting a draft item removes it from the next PDF.

## Run locally

From the repository root in an environment with Python 3.10+ and system fonts for the scripts you use:

```sh
python -m pip install -r .devcontainer/requirements.txt
python -m playwright install --with-deps --only-shell chromium
python apps/whiteboard/server.py
```

Open http://127.0.0.1:8787. Local drafting and PDF downloads work offline once the renderer is installed. A GitHub handoff uses server-side GitHub CLI credentials, GH_TOKEN, or GITHUB_TOKEN with contents and pull-request write access to the private repository. Keep the forwarded port private. The dev container installs the renderer and fonts during its build.

## Verify

```sh
python -m unittest discover -s apps/whiteboard -v
python apps/whiteboard/browser_check.py
```

Set NABU_PDF_CHROMIUM to use an existing Chromium executable for PDF generation and pass the same path via --chromium for the UI test. The tests create their own SQLite databases. The browser walkthrough generates a real PDF, compares its bytes with the copy sent to a simulated GitHub repository, and tests reload, touch, retry, and conflicting edits.
