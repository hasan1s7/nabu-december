# Current hosted integration

This directory now contains the private founder planner and the existing 3D vocabulary-map demonstration in one Vinext Worker application. Use `public/` for authored map assets; `dist/` is generated. The planner reads and writes shared D1 records through authenticated `/api/planning` routes. It is separate from the FastAPI learner backend.

Run `npm test` for all 90 checks, `npm run test:map` for the 68 map checks, `npm run test:planning` for the 22 planner checks, and `npm run typecheck`. Build with `npm run build`. See `README.md` and `docs/PLANNING-INTEGRATION.md` for current setup and access boundaries.

## Original map integration notes

The following notes record the earlier standalone map handoff; references to static publishing or `dist/` describe that earlier delivery, not this Worker's current deployment.

# Integrating the 3D vocabulary view

The complete Nabu integration package retains the same-origin account view, authentication adapter, Python API, optional local encoder, import/export contracts, and tests. Its source commit is `9c8a13a1ce2a75ba83720341016006b5bfaf5580`; this Site repository carries the standalone view and its public source fixtures.

## Entry points

The Site's `dist/index.html` is copied from `public/vocabulary-map/demo.html` in the integration source. It uses three fictional profiles and fetches the catalog metadata and binary vectors from its own origin. It dynamically avoids loading the Nabu account adapter.

For Nabu integration, use `public/vocabulary-map/index.html` from the full source package at `/vocabulary-map/` on the existing Nabu origin. That entry point uses the cookie session and the authenticated vocabulary endpoint. Do not substitute the Site demonstration for that account entry point. Copying only this Site's index will keep the app in fictional mode.

Keep the worker, renderer, engine, import parser and catalog assets alongside the view. The standalone Site has no runtime npm dependencies. A model is not downloaded or inferred in the browser; predictions are the integrity-checked binary catalog. Real account embeddings use the optional server-side encoder documented in the full package.

## Capacity and account handling

The view/API/CLI support up to 5,000 entries, 64 MiB input, 2.2 million JSON values, depth 24, 4,096 dimensions and 100,000 events. These are independent caps, not a promise that every maximum matrix fits. The shipped 4,320×384 catalog and history passes the complete import contract. Encoder input is chunked into at most 500 labels.

Account snapshots stay in memory. A session change synchronously clears labels, canvas contents, picking records and pending requests, even when requestAnimationFrame is paused. Browser-local persistence belongs to fictional/imported profiles. No production backend rollout is part of this Site publication.

## Provenance and geometry

Vocabulary is selected deterministically from `data/wordgraph-source.json` across all 44 categories. Original labels and sense notes are preserved. Source human review remains pending. `source/vocabulary_catalog_legacy.json` retains all original fictional events.

Vectors use intfloat/multilingual-e5-small revision `614241f622f53c4eeff9890bdc4f31cfecc418b3`, exact label input with query prefix, mean pooling and L2 normalization. Source IDs, English glosses and history are not model inputs. Similarity is not a translation guarantee or mastery evidence.

The geometry is a three-dimensional approximation. Exact scores displayed for a selected word come from the stored 384D vectors. Background neighbor candidates are approximate. The current model/catalog, measurements and verification limits are recorded in VALIDATION.json.

## Checks

Run `npm run test:map` for the 68 dependency-free map checks. The full integration source contains the additional authenticated API, client, UI and actual-model checks. The current verification scope is 143 distinct focused JavaScript tests and 93 focused Python tests, plus managed browser observations. The account-browser harness was adapted but not executed for this revision.

## Per-node learner evidence upgrade

See `docs/LEARNER-NODE-PROFILES.md`. The current app adds evidence rings, skill lenses and filters, a per-word inspector, and schedule-aware import/account adapters. Exact-baseline backend and authenticated frontend patches are under `integration/node-profile/`; they are not a production backend deployment. The newer learner-profile test and browser-check record is documented separately from the earlier geometry report below.
