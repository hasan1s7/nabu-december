import type { Actor, PlanningPlan, PlanningWrite } from "./planning-types";
export const MAX_BODY_BYTES: number;
export const BOARD_ID: string;
export const OWNERS: readonly string[];
export const TASK_STATUSES: readonly string[];
export const PRIVATE_HEADERS: Readonly<Record<string, string>>;
export class PlanningError extends Error {
  status: number;
  code: string;
  currentRevision?: number;
  constructor(status: number, code: string, message: string, currentRevision?: number);
}
export function validatePlan(input: unknown): PlanningPlan;
export function validateWrite(input: unknown): PlanningWrite;
export function parseMembers(raw: unknown): Map<string, "Hasan" | "Patrick">;
export function authorizePlanning(headers: Pick<Headers, "get">, memberConfig: unknown): Actor;
export const getPlanningActor: typeof authorizePlanning;
export function requirePlanningMutation(request: Request): void;
export function readPlanningBody(request: Request): Promise<unknown>;
export const SQL: Readonly<{ read: string; history: string; write: string; audit: string }>;
export function writeBindings(command: PlanningWrite, actor: Actor, at: string, mutationId: string): (string | number)[];
