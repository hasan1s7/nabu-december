import "server-only";
import { env } from "cloudflare:workers";
import seed from "./planning-seed.json";
import { BOARD_ID, PlanningError, SQL, validatePlan, writeBindings } from "./planning-model.mjs";
import type { Actor, PlanningEnvelope, PlanningHistoryEntry, PlanningWrite } from "./planning-types";

type BoardRow = {
  id: string; plan_json: string; revision: number; updated_at: string;
  actor_id: string; actor_name: "Hasan" | "Patrick"; mutation_id: string;
};
type HistoryRow = {
  revision: number; at: string; actor_id: string; actor_name: "Hasan" | "Patrick"; summary: string;
};

function database() {
  if (!env.DB) throw new PlanningError(503, "storage_unavailable", "The shared planning database is unavailable. Your changes have not been saved.");
  // A primary-first session prevents a stale replica from presenting a newly
  // persisted board as the seed or immediately hiding a successful write.
  return env.DB.withSession("first-primary");
}

function envelope(board: BoardRow | undefined, history: HistoryRow[], actor: Actor): PlanningEnvelope {
  if (!board) return {
    plan: validatePlan(structuredClone(seed)), revision: 0, updatedAt: null,
    updatedBy: null, actor, history: [],
  };
  if (!Number.isSafeInteger(board.revision) || board.revision < 1 ||
      !["Hasan", "Patrick"].includes(board.actor_name)) {
    throw new Error("Invalid saved planning metadata.");
  }
  return {
    plan: validatePlan(JSON.parse(board.plan_json)), revision: board.revision,
    updatedAt: board.updated_at, updatedBy: { id: board.actor_id, name: board.actor_name }, actor,
    history: history.map((row): PlanningHistoryEntry => ({
      revision: row.revision, at: row.at, actor: { id: row.actor_id, name: row.actor_name }, summary: row.summary,
    })),
  };
}

export async function readPlanning(actor: Actor): Promise<PlanningEnvelope> {
  const db = database();
  const results = await db.batch([
    db.prepare(SQL.read).bind(BOARD_ID),
    db.prepare(SQL.history).bind(BOARD_ID),
  ]);
  return envelope(results[0].results[0] as BoardRow | undefined, results[1].results as unknown as HistoryRow[], actor);
}

export async function savePlanning(command: PlanningWrite, actor: Actor): Promise<PlanningEnvelope> {
  const db = database();
  const at = new Date().toISOString(), mutationId = crypto.randomUUID();
  const results = await db.batch([
    db.prepare(SQL.write).bind(...writeBindings(command, actor, at, mutationId)),
    db.prepare(SQL.audit).bind(command.summary, BOARD_ID, mutationId),
    db.prepare(SQL.read).bind(BOARD_ID),
    db.prepare(SQL.history).bind(BOARD_ID),
  ]);
  const board = results[2].results[0] as BoardRow | undefined;
  if (!board || board.mutation_id !== mutationId) {
    throw new PlanningError(409, "revision_conflict", "The plan changed while you were editing. Your draft is still on screen; reload the shared version before saving again.", board?.revision ?? 0);
  }
  return envelope(board, results[3].results as unknown as HistoryRow[], actor);
}
