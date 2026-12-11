# Offline browser regression

Start Chrome, Chromium or Edge with a disposable profile, a remote debugging port and an empty tab. On Linux, for example:

```sh
chromium --headless --remote-debugging-port=9222 --user-data-dir="$(mktemp -d)" about:blank
```

With the repository's supported Node version, run the test from the repo root in a second terminal:

```sh
node labs/engagement-map/tests/browser/run.mjs
```

To test another standalone HTML file, pass its path as the first argument. Set `BROWSER_DEBUG_URL` to use a different debugging endpoint. The runner uses Node's built-in WebSocket and fetch APIs. It navigates an empty tab to the local file and returns the tab to blank on completion.

The assertions cover reading and authoring at four viewport widths, catalogue identity and order, graph labels and clipping, drag, draft protection, export/import, rollback, repeat visits and a concentrated-rung regression. A successful run prints the file's SHA-256, Chromium version and passed assertions. Failures exit with a nonzero status.
