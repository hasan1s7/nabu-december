export type PlanningOwner = "Hasan" | "Patrick" | "Together" | "Unassigned";
export type PlanningTaskStatus = "planned" | "in-progress" | "blocked" | "done";
export type PlanningTask = {
  id: string;
  title: string;
  owner: PlanningOwner;
  status: PlanningTaskStatus;
  estimateMinutes: number;
  lane: string;
  doneWhen: string;
  notes: string;
  blocker?: string;
  dependsOn: string[];
  suggested: boolean;
};
export type PlanningDay = {
  date: string;
  title: string;
  kind: "work" | "buffer" | "review";
  notes: string;
  tasks: PlanningTask[];
};
export type PlanningWeek = {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  goal: string;
  acceptanceCriteria: string[];
  days: PlanningDay[];
};
export type PlanningDecision = {
  id: string;
  title: string;
  status: "open" | "decided";
  owner: PlanningOwner;
  notes: string;
  targetDate: string;
};
export type PlanningPlan = {
  schemaVersion: 1;
  title: string;
  status: "suggested-draft" | "active";
  notice: string;
  timezone: string;
  startDate: string;
  endDate: string;
  owners: PlanningOwner[];
  taskStatuses: PlanningTaskStatus[];
  weeks: PlanningWeek[];
  decisions: PlanningDecision[];
  backlog: PlanningTask[];
  context: {
    source: string;
    verifiedBaseline: string;
    currentScope: string[];
    planningAssumptions: string[];
  };
};
export type Actor = { id: string; name: "Hasan" | "Patrick" };
export type PlanningHistoryEntry = {
  revision: number;
  at: string;
  actor: Actor;
  summary: string;
};
export type PlanningEnvelope = {
  plan: PlanningPlan;
  revision: number;
  updatedAt: string | null;
  updatedBy: Actor | null;
  actor: Actor;
  history: PlanningHistoryEntry[];
};
export type PlanningWrite = { plan: PlanningPlan; revision: number; summary: string };
// Short aliases for the client editor. Runtime validation is server-side.
export type Task = PlanningTask;
export type Day = PlanningDay;
export type Week = PlanningWeek;
export type Decision = PlanningDecision;
export type Plan = PlanningPlan;
