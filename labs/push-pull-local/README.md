# Nabu local push/pull workspace

This review component connects contextual reading, optional saving, a multi-item practice queue, an evidence ledger and exact passage return. It is a standalone browser build, with 24 fixed reading cases across the 12 currently registered production languages.

The production application, extension, native assets, dependencies and entry points are unchanged by this addition. Integration and installed-client acceptance remain separate work.

## Run

Open `dist/index.html` in a modern browser. The HTML contains its styles and JavaScript; the component needs no package installation or server.

To rebuild from this directory:

```sh
node build.mjs
```

Run the component regression suites and the production-registry contract:

```sh
node --test engine/progression.test.mjs engine/session.test.mjs engine/catalog.test.mjs registry-contract.test.mjs review/controller-recovery.test.mjs review/controller-focus.test.mjs
```

The registry contract imports the repository's actual `public/nabu-core.js`. It explicitly maps production `zh-CN` to the standalone catalog's `zh`; it does not silently map unknown language codes. A newly supported language without fixtures must fail coverage.

## Implemented behavior

- Read and search two cases per language, with contextual help and right-to-left Arabic text.
- Save a passage independently of adding a check to practice.
- Choose the next due item, revisit one manually, remove it, and return to its exact source revision and occurrence.
- Preserve correct and incorrect responses, help during a check, earlier source help, repeated exposure, uncertainty and unfinished attempts.
- Export and restore an event record against the exact catalog. Imports do not supply trusted evidence arrays or derived counts.
- Record an interrupted check as unfinished, retain export capacity at the event-count boundary, and detect competing-tab changes before overwriting a saved session.
- Opt into invitations within the open page, with quiet hours, snooze, dismissal and cooldown.

## Verification and provenance

The November 27, 2026 frozen-source run passed 102 regression tests: engine 38, session 25 and catalog 39. Separate independent suites passed 26 engine checks and 51 session/catalog checks. These suites overlap and their counts are not combined.

Browser checks covered Arabic and Japanese flows, a queue across sources, prior versus in-check help, export/reset/import, interruption recovery, competing tabs and a compact Arabic exercise dialog. The compact check used a browser frame, not an installed phone client.

The production-registry gate was added for the November 28 GitHub review handoff. `VERIFICATION.json` preserves that historical baseline. The subsequent Pages rounds and their exact build identities are recorded under `verification/`.

Three defects were reproduced and repaired in the verified source: a generic return could leave an attempt open; reading navigation could retain an old return target; and recovery at the event limit could make a session unexportable. The original execution archive retains the failed runs separately. This directory includes the independent review runners for further inspection.

The original verified HTML was `967e2361d6dd37597dc6407cab59394f00b3d62920893481689a106aa46c9e83`. Each Pages build now writes `dist/release.json` with its own HTML SHA-256 and build-input fingerprint. The footer identifies the round.

Keep `ui-template-v1.html`: the catalog tests use it to verify that the original Russian source and item identities remain unchanged. `engine/SESSION-API.md` records the replay contract; its earlier absolute runtime command examples are historical, while the commands above are portable.

## Evidence limits

Twenty-three passages are authored examples; one is the attributed *Poor Folk* excerpt. All questions and explanations are authored and independent language review remains open. The fixtures establish software behavior, not learner outcomes or native-speaker approval.

Journey levels describe actions. Reading responses do not establish listening, speaking, writing, proficiency or elapsed retention. Imported records are internally replayable logs, not proof that historical human actions occurred. No background device notification, social delivery, other-app block, backend connection or client installation is claimed.

The user subsequently authorized public Pages publication and three verification/improvement rounds. The standalone browser build is published separately; the production application and main branches remain unchanged. No human experiment is activated.

## Pages round 1

A reproduced storage-conflict defect prevented Close, Skip, Escape and completed return from leaving the exercise dialog. A blocked record now permits a UI-only exit while retaining the exact event/attempt state and exposing recovery or export. The four controller regression cases verify zero storage writes and unchanged evidence on that escape. The clean build also creates its own logs directory. Both original failures are retained in the dated execution record.


## Pages round 2

Live round-one checks reproduced lost focus on case selection, sidebar navigation and background row refresh; an offscreen Arabic occurrence after Keep reading; overflow at a 320-pixel frame; and destructive initial Reset focus. Round two preserves keyed row actions, moves focus out of hidden panels, returns the selected occurrence to view, makes narrow containers shrink and wrap, and initially focuses Keep this session. Dialog instructions now have explicit live/description semantics, and a shown clue remains keyboard reachable without creating another help event. These are bounded repairs to the existing interface. Screen-reader acceptance is still unverified.

## Pages round 3 — 28 November 2026

This round makes large exports compact and re-importable, retries ownership reads after storage failures, and qualifies action feedback when work exists only in memory. The viewport inspection page pins its app URL to the generated release identity after a stale cached frame was observed in round 2. Exact round records are under verification/. The historical VERIFICATION.json remains the earlier baseline, not today’s result.
