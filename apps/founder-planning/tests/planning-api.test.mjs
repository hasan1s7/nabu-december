import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  BOARD_ID, MAX_BODY_BYTES, PRIVATE_HEADERS, PlanningError, SQL,
  getPlanningActor, parseMembers, readPlanningBody, requirePlanningMutation,
  validatePlan, validateWrite, writeBindings,
} from "../lib/planning-model.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const seed = JSON.parse(readFileSync(join(root, "lib/planning-seed.json"), "utf8"));
const members = JSON.stringify({ "hasan@example.test": "Hasan", "patrick@example.test": "Patrick" });
const hasan = { id: "site-user-hasan", name: "Hasan" };
const patrick = { id: "site-user-patrick", name: "Patrick" };
const at = "2026-11-29T16:00:00.000Z";
const copy = () => structuredClone(seed);
const identity = (email = "hasan@example.test", id = "site-user-hasan") => new Headers({
  "oai-authenticated-user-id": id, "oai-authenticated-user-email": email,
});
const command = (plan = copy(), revision = 0, summary = "Agree the first shared draft") => validateWrite({ plan, revision, summary });
function fails(fn, status, code) {
  assert.throws(fn, error => error instanceof PlanningError && error.status === status && (!code || error.code === code));
}
function request(overrides = {}) {
  const headers = new Headers({
    "origin": "https://nabu.example.test", "content-type": "application/json", "x-nabu-planning": "1",
    ...overrides,
  });
  return new Request("https://nabu.example.test/api/planning", { method: "PUT", headers, body: "{}" });
}

test("seed remains an explicitly suggested 21-day plan with no completed tasks", () => {
  const plan = validatePlan(copy());
  assert.equal(plan.schemaVersion, 1);
  assert.equal(plan.status, "suggested-draft");
  assert.equal(plan.weeks.length, 3);
  assert.equal(plan.weeks.flatMap(w => w.days).length, 21);
  const tasks = plan.weeks.flatMap(w => w.days.flatMap(d => d.tasks));
  assert.equal(tasks.length, 37);
  assert.ok(tasks.every(t => t.suggested && t.status === "planned" && t.blocker === ""));
  assert.equal(plan.decisions.length, 5);
  assert.equal(plan.startDate, "2026-11-30");
  assert.equal(plan.endDate, "2026-12-20");
});

test("both authorized founders receive stable injected IDs, never email storage IDs", () => {
  assert.deepEqual(getPlanningActor(identity(), members), hasan);
  assert.deepEqual(getPlanningActor(identity("PATRICK@example.test", patrick.id), members), patrick);
  assert.deepEqual(getPlanningActor(identity("hasan@example.test", "a-new-stable-site-id"), members), { id: "a-new-stable-site-id", name: "Hasan" });
});

test("missing or malformed trusted identity is 401 even when configuration is absent", () => {
  fails(() => getPlanningActor(new Headers(), undefined), 401, "sign_in_required");
  fails(() => getPlanningActor(new Headers({ "oai-authenticated-user-email": "hasan@example.test" }), members), 401);
  fails(() => getPlanningActor(identity("hasan@example.test", "not a stable id"), members), 401);
  fails(() => getPlanningActor(identity("not-an-email"), members), 401);
});

test("a third signed-in identity cannot open the board", () => {
  fails(() => getPlanningActor(identity("other@example.test", "third-site-user"), members), 403, "access_denied");
});

test("member configuration fails closed unless exactly the two unique founder names and emails are present", () => {
  for (const invalid of [undefined, "", "not json", "[]", "{}", "null",
    JSON.stringify({ "hasan@example.test": "Hasan" }),
    JSON.stringify({ "hasan@example.test": "Hasan", "patrick@example.test": "Patrick", "other@example.test": "Other" }),
    JSON.stringify({ "hasan@example.test": "Hasan", "patrick@example.test": "Hasan" }),
    JSON.stringify({ "Hasan@example.test": "Hasan", "hasan@example.test": "Patrick" }),
    JSON.stringify({ "bad email": "Hasan", "patrick@example.test": "Patrick" }),
  ]) fails(() => parseMembers(invalid), 503, "access_not_configured");
});

test("mutation requires the exact origin, custom header, and JSON", () => {
  assert.doesNotThrow(() => requirePlanningMutation(request()));
  assert.doesNotThrow(() => requirePlanningMutation(request({ "content-type": "application/json; charset=utf-8" })));
  fails(() => requirePlanningMutation(request({ origin: "https://evil.example.test" })), 403);
  fails(() => requirePlanningMutation(request({ origin: "null" })), 403);
  fails(() => requirePlanningMutation(request({ "sec-fetch-site": "cross-site" })), 403);
  fails(() => requirePlanningMutation(request({ "sec-fetch-site": "same-site" })), 403);
  fails(() => requirePlanningMutation(request({ "x-nabu-planning": "0" })), 403);
  fails(() => requirePlanningMutation(request({ "content-type": "text/plain" })), 415);
  const noOrigin = request(); noOrigin.headers.delete("origin");
  fails(() => requirePlanningMutation(noOrigin), 403);
});

test("every API response header contract prevents private caching", () => {
  assert.match(PRIVATE_HEADERS["Cache-Control"], /no-store/);
  assert.match(PRIVATE_HEADERS["Cache-Control"], /private/);
  assert.equal(PRIVATE_HEADERS.Vary, "Cookie");
  assert.match(PRIVATE_HEADERS["X-Robots-Tag"], /noindex/);
  assert.equal(PRIVATE_HEADERS["X-Content-Type-Options"], "nosniff");
});

test("normal JSON body is read with UTF-8 and never returns a partially parsed plan", async () => {
  const body = JSON.stringify(command());
  const req = new Request("https://nabu.example.test/api/planning", { method: "PUT", body });
  assert.deepEqual(await readPlanningBody(req), JSON.parse(body));
  for (const bad of ["{", "", new Uint8Array([0xff, 0xfe])]) {
    await assert.rejects(readPlanningBody(new Request(req.url, { method: "PUT", body: bad })), error => error.status === 400);
  }
});

test("oversized declared or streamed bodies are rejected before persistence", async () => {
  const declared = new Request("https://nabu.example.test/api/planning", {
    method: "PUT", body: "{}", headers: { "content-length": String(MAX_BODY_BYTES + 1) },
  });
  await assert.rejects(readPlanningBody(declared), error => error.status === 413);
  let cancelled = false;
  const streamed = new Request(declared.url, {
    method: "PUT", duplex: "half", body: new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(MAX_BODY_BYTES)); controller.enqueue(new Uint8Array(1)); },
      cancel() { cancelled = true; },
    }),
  });
  await assert.rejects(readPlanningBody(streamed), error => error.status === 413);
  assert.equal(cancelled, true);
});

test("strict write envelope rejects unsupported keys and non-integer revisions", () => {
  fails(() => validateWrite({ ...command(), admin: true }), 422);
  for (const revision of [-1, 0.5, "0", null, true, 1000000001]) fails(() => validateWrite({ plan: copy(), revision, summary: "Edit" }), 422);
  for (const summary of ["", " ", "x".repeat(241)]) fails(() => validateWrite({ plan: copy(), revision: 0, summary }), 422);
});

test("task field types and bounds cannot bypass validation", () => {
  for (const [key, value] of [["owner", "Everyone"], ["status", "published"], ["suggested", 1], ["estimateMinutes", -1], ["estimateMinutes", 1441], ["notes", "x".repeat(8001)], ["blocker", null], ["title", ""]]) {
    const plan = copy(); plan.weeks[0].days[0].tasks[0][key] = value;
    fails(() => validatePlan(plan), 422);
  }
  const missingOptional = copy(); delete missingOptional.weeks[0].days[0].tasks[0].blocker;
  assert.equal(validatePlan(missingOptional).weeks[0].days[0].tasks[0].blocker, "");
});

test("schema is strict at every nested record boundary", () => {
  const paths = [p => p, p => p.weeks[0], p => p.weeks[0].days[0], p => p.weeks[0].days[0].tasks[0], p => p.decisions[0], p => p.context];
  for (const path of paths) {
    const plan = copy(); path(plan).unexpected = "not persisted";
    fails(() => validatePlan(plan), 422);
  }
});

test("calendar dates are real, ordered, bounded, unique and inside their week", () => {
  for (const invalidDate of ["2026-02-30", "2026-11-31", "2026-12-00", "2026-1-01", "2019-12-31"]) {
    const plan = copy(); plan.weeks[0].days[0].date = invalidDate;
    fails(() => validatePlan(plan), 422);
  }
  const outside = copy(); outside.weeks[0].days[0].date = "2026-12-07";
  fails(() => validatePlan(outside), 422);
  const duplicate = copy(); duplicate.weeks[0].days[1].date = duplicate.weeks[0].days[0].date;
  fails(() => validatePlan(duplicate), 422);
  const unordered = copy(); unordered.weeks[0].days.reverse();
  fails(() => validatePlan(unordered), 422);
  const broad = copy(); broad.endDate = "2029-12-20";
  fails(() => validatePlan(broad), 422);
});

test("plan configuration, timezone, decision types and metadata bounds are validated", () => {
  const changes = [p => { p.schemaVersion = 2; }, p => { p.timezone = "MadeUp/Timezone"; }, p => { p.owners = ["Hasan"]; },
    p => { p.taskStatuses.push("unknown"); }, p => { p.decisions[0].status = "done"; }, p => { p.decisions[0].targetDate = "2026-02-29"; },
    p => { p.context.currentScope = ["x".repeat(2001)]; }, p => { p.weeks[0].goal = "x".repeat(4001); }];
  for (const change of changes) { const plan = copy(); change(plan); fails(() => validatePlan(plan), 422); }
});

test("dependency references are unique, existing, non-self and acyclic across day/backlog moves", () => {
  const good = copy(), moving = good.weeks[0].days[0].tasks.pop();
  good.backlog.push(moving);
  assert.equal(validatePlan(good).backlog[0].id, moving.id);
  for (const dependencies of [["missing-task"], ["w1-mon-h"], ["w1-mon-p", "w1-mon-p"]]) {
    const bad = copy(); bad.weeks[0].days[0].tasks[0].dependsOn = dependencies;
    fails(() => validatePlan(bad), 422);
  }
  const cycle = copy();
  cycle.weeks[0].days[0].tasks[0].dependsOn = ["w1-mon-p"];
  cycle.weeks[0].days[0].tasks[1].dependsOn = ["w1-mon-h"];
  fails(() => validatePlan(cycle), 422);
  const dup = copy(); dup.backlog.push(structuredClone(dup.weeks[0].days[0].tasks[0]));
  fails(() => validatePlan(dup), 422);
});

function migratedDb(t, path = ":memory:") {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1000;");
  const files = readdirSync(join(root, "drizzle")).filter(f => f.endsWith(".sql")).sort();
  assert.ok(files.length, "Generate schema migrations before running planning SQL tests.");
  for (const file of files) db.exec(readFileSync(join(root, "drizzle", file), "utf8"));
  t.after(() => db.close());
  return db;
}
function save(db, input, actor, nonce) {
  const cmd = validateWrite(input);
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = db.prepare(SQL.write).run(...writeBindings(cmd, actor, at, nonce));
    const audit = db.prepare(SQL.audit).run(cmd.summary, BOARD_ID, nonce);
    const board = db.prepare(SQL.read).get(BOARD_ID);
    const history = db.prepare(SQL.history).all(BOARD_ID);
    db.exec("COMMIT");
    return { changes: Number(result.changes), audits: Number(audit.changes), board, history };
  } catch (error) { db.exec("ROLLBACK"); throw error; }
}

test("schema migrations create no seeded board or history", t => {
  const db = migratedDb(t);
  assert.equal(db.prepare(SQL.read).get(BOARD_ID), undefined);
  assert.deepEqual(db.prepare(SQL.history).all(BOARD_ID), []);
});

test("first explicit save creates one shared board and one matching audit revision", t => {
  const db = migratedDb(t);
  const result = save(db, command(), hasan, "mutation-first");
  assert.equal(result.changes, 1); assert.equal(result.audits, 1);
  assert.equal(result.board.revision, 1);
  assert.equal(result.board.actor_id, hasan.id);
  assert.equal(result.history[0].actor_id, hasan.id);
  assert.equal(result.history[0].revision, 1);
  assert.deepEqual(JSON.parse(result.board.plan_json), validatePlan(copy()));
});

test("an absent board cannot be created using a claimed nonzero revision", t => {
  const db = migratedDb(t);
  const result = save(db, command(copy(), 5), patrick, "wrong-first-revision");
  assert.equal(result.changes, 0); assert.equal(result.audits, 0);
  assert.equal(result.board, undefined); assert.equal(result.history.length, 0);
});

test("two independent connections editing the same revision cannot silently overwrite", t => {
  const dir = mkdtempSync(join(tmpdir(), "nabu-plan-test-"));
  // Cleanup after both connections have closed.
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const db1 = migratedDb(t, join(dir, "planning.sqlite"));
  const db2 = new DatabaseSync(join(dir, "planning.sqlite")); t.after(() => db2.close());
  db2.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1000;");
  const first = save(db1, command(), hasan, "initial");
  const hasanRevision = first.board.revision;
  const patrickRevision = db2.prepare(SQL.read).get(BOARD_ID).revision;
  const hasanPlan = copy(); hasanPlan.weeks[0].days[0].notes = "Hasan saved this";
  const patrickPlan = copy(); patrickPlan.weeks[0].days[0].notes = "Patrick stale draft";
  const won = save(db1, command(hasanPlan, hasanRevision, "Hasan changed Monday"), hasan, "hasan-edit");
  const lost = save(db2, command(patrickPlan, patrickRevision, "Patrick stale edit"), patrick, "patrick-stale");
  assert.equal(won.changes, 1); assert.equal(won.board.revision, 2);
  assert.equal(lost.changes, 0); assert.equal(lost.audits, 0); assert.equal(lost.board.revision, 2);
  assert.equal(lost.history.length, 2);
  assert.equal(JSON.parse(lost.board.plan_json).weeks[0].days[0].notes, "Hasan saved this");
  const refreshed = save(db2, command(patrickPlan, lost.board.revision, "Patrick rebased the edit"), patrick, "patrick-refresh");
  assert.equal(refreshed.board.revision, 3);
  assert.equal(refreshed.board.actor_id, patrick.id);
  assert.equal(refreshed.history[0].actor_id, patrick.id);
});

test("first-save race and exact replay do not add duplicate history", t => {
  const db = migratedDb(t);
  const original = command();
  save(db, original, hasan, "first-save");
  for (const nonce of ["concurrent-first", "retry-first"]) {
    const stale = save(db, original, patrick, nonce);
    assert.equal(stale.changes, 0); assert.equal(stale.audits, 0);
    assert.equal(stale.history.length, 1); assert.equal(stale.board.actor_id, hasan.id);
  }
});

test("audit failure rolls back the board mutation in the same transaction", t => {
  const db = migratedDb(t);
  save(db, command(), hasan, "good-initial");
  db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON nabu_planning_history BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END;");
  const changed = copy(); changed.title = "Must never commit";
  assert.throws(() => save(db, command(changed, 1, "Would fail audit"), patrick, "failed-audit"), /audit unavailable/);
  const board = db.prepare(SQL.read).get(BOARD_ID);
  assert.equal(board.revision, 1);
  assert.equal(JSON.parse(board.plan_json).title, seed.title);
  assert.equal(db.prepare(SQL.history).all(BOARD_ID).length, 1);
});

test("recent history is bounded and ordered while the original rows remain intact", t => {
  const db = migratedDb(t);
  for (let revision = 0; revision < 45; revision++) save(db, command(copy(), revision, `Save ${revision + 1}`), revision % 2 ? patrick : hasan, `save-${revision}`);
  const recent = db.prepare(SQL.history).all(BOARD_ID);
  assert.equal(recent.length, 40); assert.equal(recent[0].revision, 45); assert.equal(recent[39].revision, 6);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM nabu_planning_history").get().n, 45);
});
