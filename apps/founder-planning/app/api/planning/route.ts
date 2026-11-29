import { env } from "cloudflare:workers";
import {
  getPlanningActor, PlanningError, PRIVATE_HEADERS, readPlanningBody,
  requirePlanningMutation, validateWrite,
} from "../../../lib/planning-model.mjs";
import { readPlanning, savePlanning } from "../../../lib/planning-store";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: PRIVATE_HEADERS });
}

function failure(error: unknown) {
  if (error instanceof PlanningError) {
    return json({
      error: { code: error.code, message: error.message },
      ...(error.currentRevision !== undefined ? { currentRevision: error.currentRevision } : {}),
    }, error.status);
  }
  // Never include incoming bodies, identity headers, secret configuration,
  // database errors or stored plan contents in logs or response diagnostics.
  return json({ error: { code: "planning_unavailable", message: "The shared plan could not be loaded or saved. Keep your draft and try again." } }, 503);
}

export async function GET(request: Request) {
  try {
    const actor = getPlanningActor(request.headers, env.NABU_PLANNING_MEMBERS);
    return json(await readPlanning(actor));
  } catch (error) { return failure(error); }
}

export async function PUT(request: Request) {
  try {
    const actor = getPlanningActor(request.headers, env.NABU_PLANNING_MEMBERS);
    requirePlanningMutation(request);
    const command = validateWrite(await readPlanningBody(request));
    return json(await savePlanning(command, actor));
  } catch (error) { return failure(error); }
}
