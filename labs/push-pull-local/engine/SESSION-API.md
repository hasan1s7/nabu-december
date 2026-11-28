# Local session export and validated replay

`session.mjs` is a dependency-free browser/Node module. It imports only the adjacent `progression.mjs`. It does not read files, use storage, access the network, send notifications, or adopt a UI state.

```js
const envelope = createSessionEnvelope({
  events: state.eventLog,
  catalogVersion: CATALOG_VERSION,
  config: {...state.config, now: originalSessionStart},
  sessionId: 'local-session-id',
  exportedAt: Date.now()
});

const preview = restoreSessionEnvelope(jsonStringOrPlainObject, {
  catalog: {
    version: CATALOG_VERSION,
    sources: [{binding: SOURCE, text: AUTHORED_SOURCE_TEXT}],
    items: [AUTHORED_ITEM]
  },
  now: Date.now(),
  maxBytes: 1_000_000
});
// Adopt preview.state only after checking preview.ok and the user's restore action.
```

The exporter returns a JSON-safe object and throws on invalid export inputs or capacity. The restorer returns `{ok,state,events,report,error?}`. Failure returns `state:null` and `events:[]`; the host should retain its existing state. A successful `events` array is the restored engine event log, including any recorded recovery event. `report.originalConfig` preserves the original replay clock/configuration.

## Format and boundaries

The envelope contains only `format:'nabu-local-session'`, `version:1`, `catalogVersion`, `sessionId`, `exportedAt`, `config`, and `events:[{event,status,reason}]`. Derived state, evidence, counters, journey levels and purported correctness fields are not accepted. Every record is replayed against the current engine; its applied/rejected outcome and reason must reproduce exactly.

The caller supplies the authored catalog. Import never accepts replacement source text, prompt text, choices, answer keys or a replacement catalog. Applied events must match exact catalog item/source IDs, revisions, modality, anchor and content. The caller must change catalog/item/source version identities when their content changes. This local format is not a cryptographic proof of historical actions: `report.authenticity` is `not_verified`. Imported event replay is distinct from newly observed interaction or consented study data.

Recognized, structurally safe rejected events remain in the log when their rejection reproduces. This includes truthful rejected out-of-order actions and historical rejected item-binding/content mismatches. They remain rejected and cannot add state or evidence. Unsupported event types, unknown fields, prototype-related keys, accessors, custom object prototypes, nonfinite data, duplicate event IDs, forged outcomes and non-resolving applied source bindings fail the whole import. A later failure never exposes a partial state for adoption.

Observation timestamps and export/session-start timestamps must be finite nonnegative integer milliseconds and cannot exceed the supplied restore time. An event cannot occur after its export. Future due/snooze times are scheduling preferences rather than observations and are allowed within the bounded one-year scheduling horizon. Valid prior out-of-order rejections remain replayable.

## Interrupted attempts and capacity

An interrupted active attempt is closed only through an appended `practice_abandoned` event. The report identifies its ID, attempt and timestamp. The event records missing response, retains the exact return source and adds no scored evidence or practice milestone. Import does not pretend the user already returned; the UI resolves the source and performs the actual return.

The format allows 1,000 ordinary event records, plus one final recorded recovery abandonment. This permits a full active export to recover and be exported/restored again. Export reserves 2,048 bytes while an attempt is active, keeping recovery within the default 1,000,000-byte file limit. Restore also checks that the recovered result is exportable. The host can preflight its next state through the exporter to prevent reaching an unexportable state.

The parser additionally bounds nesting, array length, string length, node count, source/item catalog size, event field sets, IDs and timing. No framework or parser dependency is used.

## Engine changes in this isolated upgrade

The verified predecessor engine was `b4492e079d8b438899f639c6e396e1e89277120a5494ac5576ac9c6d631b3620`. Independent review reproduced two navigation defects before edits: a generic return left an attempt active, and normal navigation after a completed return retained the old target. Generic return now abandons the active attempt with missing response; normal source navigation refreshes its return target when no departure or pending return remains.

The authorized `priorContextHelp` addition records source help seen before opening practice as an array of `{eventId,at,kind,phase,attemptId}` on attempts and narrow evidence records. It uses the exact source binding. It stays separate from `helpBeforeResponse` and the response's `assistance` classification. A later help event does not rewrite that prior-context snapshot.

## Verification

Run with the bundled Node runtime:

```sh
/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node --test progression.test.mjs
/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node --test session.test.mjs
```

Final local runs: 38 engine tests and 25 session tests pass. Independent review separately passes 26 engine cases and 51 session/catalog cases against frozen files. These suites overlap and must not be combined as a unique-case count.

The initial session log retains one assertion-ordering mistake in the test. The next log reproduces the real 1,000-event recovery/export capacity defect. The repaired run passes the recovery round trip. Failed source snapshots and independent reports remain under `../review/`. These are software tests, not installed-client or human learning observations.
