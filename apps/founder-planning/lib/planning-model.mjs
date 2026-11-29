/** Pure planning boundary. No seed, private identity configuration, or browser storage. */
export const MAX_BODY_BYTES = 256 * 1024;
export const BOARD_ID = "nabu-founders";
export const OWNERS = Object.freeze(["Hasan", "Patrick", "Together", "Unassigned"]);
export const TASK_STATUSES = Object.freeze(["planned", "in-progress", "blocked", "done"]);
export const PRIVATE_HEADERS = Object.freeze({
  "Cache-Control": "private, no-store, max-age=0",
  "Vary": "Cookie",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
});

export class PlanningError extends Error {
  constructor(status, code, message, currentRevision) {
    super(message);
    this.name = "PlanningError";
    this.status = status;
    this.code = code;
    if (currentRevision !== undefined) this.currentRevision = currentRevision;
  }
}

function invalid(message = "The plan contains an invalid field.") {
  throw new PlanningError(422, "invalid_plan", message);
}
function record(value, path, required, optional = []) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) invalid(`${path} must be an object.`);
  const allowed = new Set([...required, ...optional]);
  if (Object.keys(value).some(key => !allowed.has(key)) || required.some(key => !Object.hasOwn(value, key))) {
    invalid(`${path} has missing or unsupported fields.`);
  }
  return value;
}
function string(value, path, max, min = 0) {
  if (typeof value !== "string" || value.length > max || value.trim().length < min ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value)) invalid(`${path} has invalid text or length.`);
  return value;
}
function enumeration(value, choices, path) {
  if (!choices.includes(value)) invalid(`${path} is not supported.`);
  return value;
}
function array(value, path, max, min = 0) {
  if (!Array.isArray(value) || value.length < min || value.length > max) invalid(`${path} has too many or too few entries.`);
  return value;
}
function integer(value, path, max, min = 0) {
  if (!Number.isSafeInteger(value) || value < min || value > max) invalid(`${path} must be a bounded whole number.`);
  return value;
}
function id(value, path) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(value)) invalid(`${path} must be a short stable ID.`);
  return value;
}
function date(value, path) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "2020-01-01" || value > "2100-12-31") {
    invalid(`${path} must be a date between 2020 and 2100.`);
  }
  const timestamp = Date.parse(`${value}T12:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) invalid(`${path} is not a real calendar date.`);
  return value;
}
function unique(values, path) {
  if (new Set(values).size !== values.length) invalid(`${path} contains duplicate identifiers or dates.`);
}
function period(start, end, path, maxDays) {
  if (start > end || (Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000 >= maxDays) {
    invalid(`${path} has an invalid or overly long date range.`);
  }
}
function textArray(value, path, max, textMax) {
  return array(value, path, max).map((text, i) => string(text, `${path}[${i}]`, textMax, 1));
}

export function validatePlan(input) {
  const plan = record(input, "Plan", ["schemaVersion", "title", "status", "notice", "timezone", "startDate", "endDate", "owners", "taskStatuses", "weeks", "decisions", "backlog", "context"]);
  if (plan.schemaVersion !== 1) invalid("The plan schema version is unsupported.");
  const startDate = date(plan.startDate, "Plan start"), endDate = date(plan.endDate, "Plan end");
  period(startDate, endDate, "Plan", 366);
  string(plan.timezone, "Timezone", 80, 1);
  try { new Intl.DateTimeFormat("en-US", { timeZone: plan.timezone }).format(0); }
  catch { invalid("Timezone must be a supported IANA timezone."); }
  for (const [key, expected] of [["owners", OWNERS], ["taskStatuses", TASK_STATUSES]]) {
    if (!Array.isArray(plan[key]) || plan[key].length !== expected.length || expected.some((item, i) => item !== plan[key][i])) {
      invalid(`${key} must retain the supported values.`);
    }
  }
  const allTasks = [];
  function task(inputTask, path) {
    const t = record(inputTask, path, ["id", "title", "owner", "status", "estimateMinutes", "lane", "doneWhen", "notes", "dependsOn", "suggested"], ["blocker"]);
    const dependencies = array(t.dependsOn, `${path} dependencies`, 30).map(v => id(v, `${path} dependency`));
    unique(dependencies, `${path} dependencies`);
    if (typeof t.suggested !== "boolean") invalid(`${path} suggested must be true or false.`);
    const result = {
      id: id(t.id, `${path} ID`), title: string(t.title, `${path} title`, 240, 1),
      owner: enumeration(t.owner, OWNERS, `${path} owner`), status: enumeration(t.status, TASK_STATUSES, `${path} status`),
      estimateMinutes: integer(t.estimateMinutes, `${path} estimate`, 1440),
      lane: string(t.lane, `${path} lane`, 80, 1), doneWhen: string(t.doneWhen, `${path} completion criteria`, 4000),
      notes: string(t.notes, `${path} notes`, 8000), blocker: string(t.blocker === undefined ? "" : t.blocker, `${path} blocker`, 2000),
      dependsOn: dependencies, suggested: t.suggested,
    };
    allTasks.push(result);
    if (allTasks.length > 1000) invalid("A plan can contain at most 1,000 tasks.");
    return result;
  }
  const dates = [];
  const weeks = array(plan.weeks, "Weeks", 12, 1).map((inputWeek, index) => {
    const path = `Week ${index + 1}`;
    const w = record(inputWeek, path, ["id", "title", "startDate", "endDate", "goal", "acceptanceCriteria", "days"]);
    const ws = date(w.startDate, `${path} start`), we = date(w.endDate, `${path} end`);
    period(ws, we, path, 7);
    if (ws < startDate || we > endDate) invalid(`${path} must fit within the plan dates.`);
    const days = array(w.days, `${path} days`, 7, 1).map((inputDay, dayIndex) => {
      const dp = `${path} day ${dayIndex + 1}`;
      const d = record(inputDay, dp, ["date", "title", "kind", "notes", "tasks"]);
      const actualDate = date(d.date, `${dp} date`);
      if (actualDate < ws || actualDate > we) invalid(`${dp} must fit within its week.`);
      dates.push(actualDate);
      return {
        date: actualDate, title: string(d.title, `${dp} title`, 160, 1),
        kind: enumeration(d.kind, ["work", "buffer", "review"], `${dp} kind`),
        notes: string(d.notes, `${dp} notes`, 8000),
        tasks: array(d.tasks, `${dp} tasks`, 100).map((v, i) => task(v, `${dp} task ${i + 1}`)),
      };
    });
    if (days.some((d, i) => i > 0 && d.date <= days[i - 1].date)) invalid(`${path} days must be in calendar order.`);
    return {
      id: id(w.id, `${path} ID`), title: string(w.title, `${path} title`, 160, 1),
      startDate: ws, endDate: we, goal: string(w.goal, `${path} goal`, 4000),
      acceptanceCriteria: textArray(w.acceptanceCriteria, `${path} acceptance criteria`, 20, 2000), days,
    };
  });
  unique(weeks.map(w => w.id), "Weeks");
  if (weeks.some((w, i) => i > 0 && w.startDate <= weeks[i - 1].endDate)) invalid("Weeks must be ordered and must not overlap.");
  unique(dates, "Days");
  const backlog = array(plan.backlog, "Backlog", 500).map((t, i) => task(t, `Backlog task ${i + 1}`));
  unique(allTasks.map(t => t.id), "Tasks");
  const byId = new Map(allTasks.map(t => [t.id, t]));
  for (const t of allTasks) {
    if (t.dependsOn.some(dependency => dependency === t.id || !byId.has(dependency))) {
      invalid("Task dependencies must refer to other tasks in this plan or backlog.");
    }
  }
  // Reject cycles so the UI can always explain what is blocking a task.
  const visited = new Set(), visiting = new Set();
  function visit(taskId) {
    if (visiting.has(taskId)) invalid("Task dependencies cannot form a cycle.");
    if (visited.has(taskId)) return;
    visiting.add(taskId);
    for (const dependency of byId.get(taskId).dependsOn) visit(dependency);
    visiting.delete(taskId); visited.add(taskId);
  }
  for (const t of allTasks) visit(t.id);
  const decisions = array(plan.decisions, "Decisions", 200).map((inputDecision, index) => {
    const path = `Decision ${index + 1}`;
    const d = record(inputDecision, path, ["id", "title", "status", "owner", "notes", "targetDate"]);
    return {
      id: id(d.id, `${path} ID`), title: string(d.title, `${path} title`, 400, 1),
      status: enumeration(d.status, ["open", "decided"], `${path} status`),
      owner: enumeration(d.owner, OWNERS, `${path} owner`), notes: string(d.notes, `${path} notes`, 8000),
      targetDate: date(d.targetDate, `${path} target date`),
    };
  });
  unique(decisions.map(d => d.id), "Decisions");
  const context = record(plan.context, "Context", ["source", "verifiedBaseline", "currentScope", "planningAssumptions"]);
  return {
    schemaVersion: 1, title: string(plan.title, "Plan title", 160, 1),
    status: enumeration(plan.status, ["suggested-draft", "active"], "Plan status"),
    notice: string(plan.notice, "Plan notice", 2000), timezone: plan.timezone, startDate, endDate,
    owners: [...OWNERS], taskStatuses: [...TASK_STATUSES], weeks, decisions, backlog,
    context: {
      source: string(context.source, "Context source", 2000), verifiedBaseline: string(context.verifiedBaseline, "Context baseline", 2000),
      currentScope: textArray(context.currentScope, "Current scope", 30, 2000),
      planningAssumptions: textArray(context.planningAssumptions, "Planning assumptions", 30, 2000),
    },
  };
}

export function validateWrite(input) {
  const body = record(input, "Save request", ["plan", "revision", "summary"]);
  return {
    revision: integer(body.revision, "Revision", 1000000000),
    summary: string(body.summary, "Change summary", 240, 1).trim(),
    plan: validatePlan(body.plan),
  };
}

const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
export function parseMembers(raw) {
  const unavailable = () => { throw new PlanningError(503, "access_not_configured", "Private planning access is not configured."); };
  if (typeof raw !== "string" || raw.length > 2048) return unavailable();
  let value;
  try { value = JSON.parse(raw); } catch { return unavailable(); }
  if (!value || typeof value !== "object" || Array.isArray(value)) return unavailable();
  const entries = Object.entries(value);
  if (entries.length !== 2) return unavailable();
  const members = new Map();
  for (const [email, name] of entries) {
    if (email.length > 254 || !EMAIL.test(email) || !["Hasan", "Patrick"].includes(name) || members.has(email.toLowerCase())) return unavailable();
    members.set(email.toLowerCase(), name);
  }
  if (new Set(members.values()).size !== 2) return unavailable();
  return members;
}

export function authorizePlanning(headers, memberConfig) {
  const userId = headers.get("oai-authenticated-user-id");
  const email = headers.get("oai-authenticated-user-email");
  if (!userId || userId.length > 256 || /\s|[\u0000-\u001F\u007F]/u.test(userId) ||
      !email || email.length > 254 || !EMAIL.test(email)) {
    throw new PlanningError(401, "sign_in_required", "Sign in with your authorized ChatGPT account to open the plan.");
  }
  const members = parseMembers(memberConfig);
  const name = members.get(email.toLowerCase());
  if (!name) throw new PlanningError(403, "access_denied", "This planning page is private to Hasan and Patrick.");
  return { id: userId, name };
}

export const getPlanningActor = authorizePlanning;

export function requirePlanningMutation(request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      ["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site"))) {
    throw new PlanningError(403, "origin_denied", "Open the plan on this Nabu site before saving.");
  }
  if (request.headers.get("x-nabu-planning") !== "1") {
    throw new PlanningError(403, "planning_header_required", "Reload the planning page before saving.");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new PlanningError(415, "json_required", "Send a JSON planning request.");
  }
}

export async function readPlanningBody(request) {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) {
    throw new PlanningError(413, "request_too_large", "A planning save must be no larger than 256 KiB.");
  }
  if (!request.body) throw new PlanningError(400, "invalid_json", "A JSON request body is required.");
  const reader = request.body.getReader(), chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new PlanningError(413, "request_too_large", "A planning save must be no larger than 256 KiB.");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new PlanningError(400, "invalid_json", "The planning request is not valid UTF-8 JSON."); }
}

// Each statement is separately prepared; D1 batch executes this as one transaction.
// The random mutation ID ties audit insertion to this exact successful CAS write.
export const SQL = Object.freeze({
  read: "SELECT id, plan_json, revision, updated_at, actor_id, actor_name, mutation_id FROM nabu_planning_boards WHERE id = ?",
  history: "SELECT revision, at, actor_id, actor_name, summary FROM nabu_planning_history WHERE board_id = ? ORDER BY revision DESC LIMIT 40",
  write: `INSERT INTO nabu_planning_boards (id, plan_json, revision, updated_at, actor_id, actor_name, mutation_id)
    SELECT ?, ?, 1, ?, ?, ?, ? WHERE ? = 0 OR EXISTS (SELECT 1 FROM nabu_planning_boards WHERE id = ?)
    ON CONFLICT(id) DO UPDATE SET plan_json = excluded.plan_json, revision = nabu_planning_boards.revision + 1,
      updated_at = excluded.updated_at, actor_id = excluded.actor_id, actor_name = excluded.actor_name, mutation_id = excluded.mutation_id
    WHERE nabu_planning_boards.revision = ?`,
  audit: `INSERT INTO nabu_planning_history (board_id, revision, at, actor_id, actor_name, summary, mutation_id)
    SELECT id, revision, updated_at, actor_id, actor_name, ?, mutation_id FROM nabu_planning_boards
    WHERE id = ? AND mutation_id = ?`,
});

export function writeBindings(command, actor, at, mutationId) {
  return [BOARD_ID, JSON.stringify(command.plan), at, actor.id, actor.name, mutationId, command.revision, BOARD_ID, command.revision];
}
