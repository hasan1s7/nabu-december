# Nabu vocabulary map — 3D

Standalone private demonstration of the Nabu vocabulary map, expanded from 288 to 4,320 entries (15×), with 360 entries for each of 12 languages.

The current app combines the vocabulary map with a private shared planning page at `/plan`. It runs as a Vinext/Cloudflare Worker with a D1 database. Map source assets live in `public/`; `npm run build` emits the Worker and browser assets under `dist/`. The complete automated suite contains 129 tests, including the map, learner-profile, renderer, and planner checks.

## Run and verify

Use Node.js 22.13 or newer. From this directory:

```bash
npm ci
npm test
npm run typecheck
npm run build
```

Local development uses `npm run dev`; local D1 migrations and the Sites-managed preview workflow are documented in `docs/SITES-RUNTIME.md`. The protected planner requires authenticated identity headers supplied by Sites and the server-side `NABU_PLANNING_MEMBERS` setting. Without that configuration it fails closed. Do not add real members, credentials, or database files to source control.

Publishing this GitHub directory does not itself deploy the Worker or grant anyone access. The hosting manifest retains the existing Site identity for an intentional Sites update.

## Per-word learner profiles

Every vocabulary node now has separate recognition, recall, and production evidence. Use learning lenses and filters, inspect Evidence and History, or open Connections for exact cosine comparisons. Review clocks use saved schedules; unassessed words remain unknown. All sample assessment records are explicitly fictional.

See [LEARNER-NODE-PROFILES.md](docs/LEARNER-NODE-PROFILES.md) for the visual meaning, data contract, integration patches, and verification limits.

## Controls

Drag to orbit; shift-drag or right-drag to pan; wheel or the plus/minus buttons to zoom. Touch handling supports one-pointer orbit and two-pointer pan/pinch. Arrow keys rotate, shift-arrow keys pan, bracket keys choose entries, and Home resets the view. Search and the paginated word list provide access to every entry.

Use Full catalog to see all 4,320 words or My vocabulary to follow the active fictional learner. Each sample profile has 3,600 encountered words and 720 candidates at Day 30. Profile-local saves persist separately in this browser. Growth playback and timeline scrubbing leave world coordinates stable.

## Data and verification

The catalog contains real 384-dimensional predictions from pinned intfloat/multilingual-e5-small weights; all learner histories are explicitly fictional. The authored vocabulary has not received native-speaker review. There are 4,295 distinct normalized language/label pairs; identical spellings for separate senses retain separate stable IDs.

Selected-word similarities are exhaustive cosine comparisons. Overview connections use bounded approximate candidates. The three-dimensional projection is lossy and does not promise exact geometric distance for every pair. The shipped projection retains the PCA reference when sparse refinement worsens local structure.

The full integration source commit is `9c8a13a1ce2a75ba83720341016006b5bfaf5580`. See INTEGRATION.md and VALIDATION.json. Browser verification used the perspective Canvas fallback, not an observed WebGL execution. Phone-width verification used a 393px iframe; physical multi-touch was not tested.

This Site publishes the fictional standalone view. It does not deploy the authenticated Nabu backend or connect production learner histories.


## Private founder planning

The existing map remains at `/index.html` and `/demo.html`. `Plan together` opens `/plan`, a shared authenticated day-by-day workspace for Hasan and Patrick. Planning records are stored in D1 and protected by the Sites access policy plus a server-side two-person allowlist. The static map assets now live in `public/`; the Vinext Worker build emits `dist/`.

See `docs/PLANNING-INTEGRATION.md` for the page and API boundaries and `docs/SITES-RUNTIME.md` for local runtime commands. Run `node --test tests/*.test.mjs` for the map and planning checks. Run the Sites build helper for publishing.
