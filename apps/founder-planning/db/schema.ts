import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// Shared founder board. No learner records or email-based record identities.
export const planningBoards = sqliteTable("nabu_planning_boards", {
  id: text("id").primaryKey(),
  planJson: text("plan_json").notNull(),
  revision: integer("revision").notNull(),
  updatedAt: text("updated_at").notNull(),
  actorId: text("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  mutationId: text("mutation_id").notNull(),
}, table => [
  check("planning_board_revision_positive", sql`${table.revision} > 0`),
  uniqueIndex("planning_board_mutation_unique").on(table.mutationId),
]);

export const planningHistory = sqliteTable("nabu_planning_history", {
  mutationId: text("mutation_id").primaryKey(),
  boardId: text("board_id").notNull().references(() => planningBoards.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  at: text("at").notNull(),
  actorId: text("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  summary: text("summary").notNull(),
}, table => [
  uniqueIndex("planning_history_board_revision_unique").on(table.boardId, table.revision),
  check("planning_history_revision_positive", sql`${table.revision} > 0`),
]);
