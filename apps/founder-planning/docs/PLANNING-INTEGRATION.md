# Verification and access status — 2026-11-29

The application is implemented and published on the existing private Nabu Site. All 90 automated checks and the TypeScript check passed. The live D1 binding contains the planning board and history tables, and the production sign-in gate was observed. Signed-in desktop/phone browser verification remains unverified because the checking browser did not have an authenticated user session.

Hosted access currently remains owner-only. Adding Patrick through Sites was rejected because his verified correspondence account was not an active workspace member. The server-only two-person configuration is present, but it does not override the platform access gate. Resolve the correct active workspace account before claiming shared access is complete. No live database records or member email values are included in this directory.

The initial 21 days, 37 tasks and five decisions are proposed planning content. Subsequent shared edits live in D1, not in Git.

---

# Nabu planning integration

Status: implemented; 90 automated checks and TypeScript verification passed. See the current access and signed-in browser-verification limits above.

## Entry points

| Path | Purpose |
| --- | --- |
| `/` | Application entry; redirects to the existing map at `/index.html`. |
| `/index.html` | Existing interactive 3D vocabulary map. |
| `/demo.html` | Existing map demonstration. |
| `/plan` | Shared day-by-day planning page for Hasan and Patrick. |
| `GET /api/planning` | Read the authorized shared planning board and its current revision. |
| `PUT /api/planning` | Save an authorized edit using the expected board revision. |

Both map headers link to `/plan` using the existing quiet-link styling. Existing relative asset paths remain unchanged: styles, modules, catalogue files and the layout worker still resolve from the site root.

## Boundaries

The map's 17 source assets now live under `public/`; `dist/` is generated deployment output. The original map tests import their modules and catalogue files from `public/`. Map rendering, trained catalogue vectors, fictional demonstration histories, local profile behavior and import/export contracts remain separate from shared planning data.

The Vinext application owns the planning page and its server routes. The hosted Sites access policy is the outer access boundary. Each planning data operation also needs authenticated, server-side authorization. A hidden link or a client-side visibility check is not an access control. Do not place private planning records in a public JSON file or the map's browser profile store.

The planner uses one server-owned shared board in the Sites D1 `DB` binding so Hasan and Patrick see the same plan. Server-side allowlisting restricts operations to those two authorized people. Revision checks reject stale writes rather than silently overwriting another edit, and the server retains board history. Planning records are not persisted in browser storage. The vocabulary map does not read those records, derive learner progress from them, or write to the connected FastAPI/SQLite Nabu backend. This Sites deployment remains separate from that backend integration candidate.

## Starting dates and task meaning

The initial plan spans Monday, November 30 through Sunday, December 20, 2026, using `America/New_York` for calendar dates. These three weeks are an editable starting point. Suggested owners, 30–45 minute work blocks, review slots and weekend buffers are planning proposals, not agreed commitments or scheduled calendar events.

The three initial weekly goals are:

1. Connect one complete media-to-return journey.
2. Make learner progress and next-step suggestions understandable.
3. Prepare a controlled private trial candidate.

No reminder, external invitation, production deployment or learner-evidence update is created by adding or completing a planning task. The existing 12-language map catalogue and the narrower authored exercise catalogue retain their separate meanings.

## Verification

Run the existing map regression suite with:

```sh
node --test tests/demo-data.test.mjs tests/graph-engine.test.mjs tests/graph-engine-3d.test.mjs tests/renderer-3d.test.mjs tests/graph-state.test.mjs
```

All 68 existing map tests passed after the import-path migration, with no failures or skips. Planning authorization, persistence and concurrent-edit checks are separate from this map suite. Publication should verify the actual access policy and both authenticated identities, along with the planning page's desktop and phone layouts.
