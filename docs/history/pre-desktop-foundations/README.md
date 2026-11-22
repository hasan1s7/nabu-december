# Nabu 1.18 · Everywhere Capture

## Connected Lexa reader

The additive `integration/lexa-reader` branch serves Patrick's recovered Lexa
draft 0.12 interface at **http://127.0.0.1:8000/lexa** through the existing full
server. Start with `python3 start_local.py --no-browser` (or the existing platform
launcher). `/learn` remains available. The shipped reader assets are already
built; a supported Node runtime is still needed by the existing research and
practice services.

Sign in with the existing Nabu account, choose **Account & data**, and explicitly
preview/import a Lexa JSON export. Guest content is not uploaded by signing in.
Dictionary/Text/Scribe, notes, layouts and manual Study/Known organization remain
available when generation is disabled. Requested help uses a bounded server-only
provider; `.env.local.example` documents its disabled default and configuration.
Manual marks and generated annotations do not create assessment success.

The [integration guide](docs/lexa-integration/API_AND_OPERATIONS.md),
[migration and recovery guide](docs/lexa-integration/MIGRATION_AND_RECOVERY.md),
[security boundaries](docs/lexa-integration/SECURITY.md) and
[acceptance record](docs/lexa-integration/ACCEPTANCE.md) give exact contracts,
verification and remaining gates. To rebuild after editing, run `npm ci` and
`python3 tools/build_lexa.py`; `--check` checks shipped assets and
`--reference-check` verifies byte-identical reconstruction of the supplied input.
No hosted deployment, live-provider acceptance or installed-device acceptance is
implied by these local software checks.

## Backend research integration — 20 November 2026

The additive continuation of the Day Four release is documented in
[the research integration guide](docs/research-integration/API_AND_OPERATIONS.md).
It adds account-scoped typed language graphs, a multi-node ladder, bounded joint
inference, prepare/evaluate/deliver/cancel contracts and reproducible synthetic
research. The existing learner interface and original evidence remain the
integration foundation. See [baseline provenance](docs/research-integration/BASELINE_AND_PROVENANCE.md)
and [the research agenda](docs/research-integration/RESEARCH_AGENDA.md) for the
distinction between implemented software, authored fixtures and unverified
learning claims. The original release records below remain historical records.

Open a line in a scene, ask what it means there, keep the passage, and come back to it in another context. The website opens in **Explore**. The top **New user** tab offers a complete first-use path in every supported language: English, Arabic, Chinese, French, Russian, Spanish, German, Italian, Japanese, Korean, Portuguese and Turkish. It also accepts a learner's own passage through the existing reader.

**Release 1.18.0** · build `nabu-pages-1.18.0-new-user-r2`. The runnable walkthrough and the scrolling Capture demo are both available on Explore. The French example lets you challenge an unfair answer key and replay the evidence. See [the release guide](docs/NABU_1.18.md) for the review path and provisional assumptions.

Run `npm run demo:moments` for a fictional 23-hour/25-hour return through the shipping code. Run `npm run demo:support` to examine the underlying support-aware model. The full backend uses the existing private event and saved-word stores.

## GitHub Pages and colours

The website address is **https://hasan1s7.github.io/NA/**. GitHub Pages publishes the generated entry files from `main` / repository root. Editable application modules remain in `public/`; run `python3 tools/build_pages.py` after editing them and commit both source and generated entry files. The optional `.github/workflows/nabu-pages.yml` deployment is manual only; the active publisher is branch Pages. On Pages, reading, the offline word bank, guest saving, notes, review, local media and colour palettes run in the browser. Accounts, departmental workspaces, sync and server-backed providers require the full Python application; Pages does not run that backend.

The original green theme is the default. Open **Settings & data → Colour palette** to choose Original green, Lapis, Clay or Plum. The preference saves on this device. Palette templates are defined in `public/nabu-palette.js` and `public/nabu-palette.css`; they use shared semantic colour tokens and ship locally.

The earlier 1.17 green build passed live Chromium checks for lookup, saving, notes, reader/mode restoration and palette persistence after refresh. Local verification passed 872 JavaScript tests, 106 DOM tests and 14 launcher/HTTP checks. See [Pages release report](docs/PAGES_AND_PALETTES_1.17.md) for exact limits.

## Start

1. Extract the entire ZIP into a writable folder. Install Python 3.11 or newer.
2. Windows: double-click **Start-Nabu.cmd**. macOS: open **Start-Nabu.command**, or run `bash start-local.sh` in Terminal. Linux: run `bash start-local.sh`.
3. Keep the terminal open. Visit **http://127.0.0.1:8000/explore** in your usual browser.

The launcher creates a local Python environment and installs the unchanged pinned dependencies on first use, so that setup needs internet. The rebuilt application is bundled: Node/npm, API keys and deployment are not needed to read, use the offline bank or save words. Press Ctrl+C to stop.

If double-click launching is unavailable, run `py -3 start_local.py` on Windows or `python3 start_local.py` on macOS/Linux. To suppress browser opening, add `--no-browser`. If port 8000 is occupied, add `--port 8001`; changing the port creates a different browser storage origin, so preserve/export guest work first.

See [START_HERE.md](START_HERE.md) for exact upgrade instructions, [the Moments guide](docs/NABU_3_MOMENTS.md) for current changes and reproducible checks, and [the support-cycle guide](docs/SUPPORT_CYCLE.md) for the model and correction contracts.

## UX Circuit backend

This feature branch adds an authenticated decision service and a connected **Read / Saved / Practice** experience. The backend reuses the existing evidence, learner model and Moments schedule, rechecks evidence and permission before delivery, and stores replayable receipts. Requested practice can now use conditional response forecasts to choose among eligible tasks, with the original ladder rule retained as a recorded comparator and fallback. The authored challenge target and forgetting assumptions are provisional; they are not estimated learning gains. Unsolicited help defaults to off.

With the full Python server running, open **http://127.0.0.1:8000/learn**, or choose **Try the reading beta** in the app, then sign in. **Classic view** switches back without migrating or erasing existing local words and drafts. The internal diagnostic inspector remains at `/circuit-lab.html`. This service additionally requires a supported Node runtime on the server; the Dockerfile includes it. GitHub Pages cannot host these APIs.

The Chrome extension packages the same reader, card and client. Highlight selectable webpage text and choose **Understand selection in Nabu** from its context menu; the selected text and surrounding excerpt enter the connected reader. No screenshot is required. Capture remains available separately, and existing notes are not overwritten. See [the extension guide](chrome-extension/README.md) for connection, permissions and installation details.

Run `.venv/bin/python tools/demo_circuit_backend.py` for a disposable synthetic learner demonstration using the actual HTTP application and SQLite. See [the frontend guide](docs/CIRCUIT_FRONTEND.md) for the learner flow, [the backend guide](docs/CIRCUIT_BACKEND.md) for API contracts, and [the frontend verification report](docs/CIRCUIT_FRONTEND_VERIFICATION.md) for actual checks and remaining limits. Suggestions require opt-in and an explicit stopping point; no background intervention daemon is enabled.

### Release repair and beta programme — 20 November 2026

Continue the same `release/2026-11-23-day-one` branch. The current
[release state](docs/release-2026-11-23/RELEASE_STATE.md) records the integrated
candidate and its open installed-client gates. The follow-up closes credential
reset races, practice lifecycle and uncertain-answer errors, stale extension
captures, malformed response evidence, HTTPS media policy and packaged startup.
Earlier feedback, keyboard, deadline, remaining-time and recovery repairs remain.
The complete dependency lock supports `npm ci`; native framework core/CLI/platform
packages are updated together. Exact install/advisory and regression evidence is
retained with the release records.

Run the final software gates with
`.venv/bin/python tools/release_verify.py --output /tmp/nabu-release-verification`.
Use a new output directory for each run. It records actual logs and source
hashes and rejects a source change during verification. It does not certify
installed clients or close human acceptance gates. Its packaged-runtime gate
starts an isolated copy of the Dockerfile's supported declared inputs using host
Python/Node; it does not build an OCI image. GitHub publication and workflow
execution are deferred at the owner's request.

The [Days Five–Month Two programme](docs/beta-program/README.md) contains the
grounded fictional council, all-registry adversarial runner and staged human
protocol. Names are authored review lenses; no named person is represented as a
participant. See [recovery operations](docs/release-2026-11-23/DAY4_RECOVERY.md)
for verified snapshot, restore, rollback and credential semantics.

### Day One foundation retained

The continuous release branch is `release/2026-11-23-day-one`. Start with
[the current release state](docs/release-2026-11-23/RELEASE_STATE.md).
The shared reader now saves an account-scoped source/position pointer and an
optional purpose through the existing intent store. Imported passages support
unscored rehearsal without invented answers or mastery. The exact three global
product-mode names remain unresolved; Read/Saved/Practice are preserved spaces,
not a newly imposed mode taxonomy.

Run `.venv/bin/python tools/day_one_acceptance.py --output /tmp/nabu-day-one.json`
for three explicitly synthetic, isolated acceptance identities and an actual
HTTP startup/save/restart check. No real account, paid provider request, or human
learning result is created. [Capabilities](docs/release-2026-11-23/CAPABILITIES.md)
separates executable checks from installed Chrome, Android and iOS acceptance.

## Workspaces & assignments

Open **Settings & data → Workspaces & assignments → Open workspaces**. Sign in using the existing account controls first. Owners can create a workspace, add existing account handles, author a source and task, and offer an assignment with named reviewers. Learners accept the reporting terms before submitting. A named reviewer can inspect and export the permitted record, replay its scoring, and append a reassessment after a corrected rubric is published.

A person can belong to several organizations while retaining a separate private library and intentions. Organization records do not automatically enter the personal learner model. Offline pending-answer storage is off by default and requires both workspace permission and learner opt-in. The ordinary reader remains available.

See [the workspace guide and API contracts](docs/INSTITUTION_BACKEND_1.17.md). Run `.venv/bin/python tools/demo_institutions.py` on macOS/Linux, or `.venv\Scripts\python.exe tools\demo_institutions.py` on Windows, for the isolated one-learner/two-organization HTTP demonstration. It uses fictional accounts and a temporary database, and makes no external provider calls.

## Try the main flow

- Choose **Bring your own text**, or open a curated piece. Returning readers can **Resume your text**.
- For a quick offline example, use English → Spanish and paste `There is water on the table. I open a book.` Select **water**.
- **At a glance** shows the meaning, original highlighted sentence, uncertainty, pronunciation availability and Save.
- **In depth** adds available usage evidence, literal wording, separately labeled examples, sources, reading aids, notes, corrections and the relevant council pair.
- Switch modes without replacing the source, media player or explanation subtrees. New users start at a glance; the preference is remembered.
- Choose **Save word**. An actual successful write produces the saved state. **Edit context & note** preserves notes and reading aids; **Correct saved meaning** is in depth.
- Optional local audio/video plays alongside your pasted transcript. Files stay on your device. The last playback time is remembered; reselect the same file after refresh to resume. There is no automatic media import or transcription in this new file player.

## Honest boundaries

The Council roster and on-request controls are implemented, with an explicit unavailable response. The supplied app has DeepL and ElevenLabs adapters but **no authorized conversational AI adapter or credential**. This release does not generate council conversations or fabricate them. Provider setup is a separate dependency; no new paid service was introduced.

The offline word bank has 1,026 meanings across all twelve existing languages. A dictionary match is not automatic contextual disambiguation. Curated editorial notes are labeled drafts. In-depth sections show available evidence; unsupported grammatical or regional claims are not invented.

The interface remains English. Learning and meaning languages are separate. The existing twelve language codes, transliteration behavior, DeepL locale settings and ElevenLabs language/voice handling are preserved.

Nabu is an original small vector scribe, with clay, lapis, a tablet and reed stylus. Expand him for status or a concrete failure assessment. Settings supports small, quiet and hidden modes. “Listening” means waiting for a selection, not recording audio.

## Data and integrations

Keep your existing `.data`, `.env.local`, browser profile and exact origin when upgrading. Startup adds tables with CREATE TABLE IF NOT EXISTS; it does not rewrite existing records or clear browser stores. Classic own-text resume remains local to the browser and scoped to the current account. The connected Circuit adds an account/scope-specific workspace pointer to its immutable private source snapshots. Saved vocabulary, notes and reading aids retain the existing guest/account persistence and export paths.

DeepL, ElevenLabs, optional speech/transcription, extension connections, accounts, reviews, graph/learner tools, friends and sharing remain in the existing architecture. Credentials stay on the server. The original private configuration is never bundled in the release.

## Development

Python dependencies: first run `python -m pip install --upgrade pip==26.2`, then
`python -m pip install -r requirements.txt -r requirements-dev.txt -c requirements-lock.txt`.
The constraints retain the exact tested application and development versions;
production installs can omit `requirements-dev.txt` while keeping the same constraints.
Node development dependencies: `npm ci` (the committed lockfile; normal users do not need this).

- Rebuild: `npm run build`
- JavaScript domain tests: `npm test`
- Shipping-bundle DOM acceptance: `npm run test:dom`
- Workspace API/outbox/DOM acceptance: `npm run test:institutions`
- Reader/modes preservation: `npm run test:scribe`
- API/database tests: `python -m pytest -q`
- Circuit API and shared policy: `npm run test:circuit`
- Circuit inspector DOM acceptance: `npm run test:circuit-ui`
- Connected learner UI and real-backend DOM flow: `npm run test:circuit-frontend`
- Chrome Circuit transport, panel and API checks: `npm run test:circuit-extension`
- Repackage shared Chrome modules: `npm run build:extension`
- Actual launcher/HTTP/restart smoke: `python tests/local_http_smoke.py`
- Optional native web bundle: `npm run mobile:prepare`

DOM fixtures do not certify browser layout, disk durability, speech output or assistive technology. Native applications and live providers require separate testing. Earlier release documents and test evidence remain historical context; this README and the Circuit frontend verification report describe this preview.
