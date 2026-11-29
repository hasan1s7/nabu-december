CREATE TABLE `nabu_planning_boards` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_json` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`mutation_id` text NOT NULL,
	CONSTRAINT "planning_board_revision_positive" CHECK("nabu_planning_boards"."revision" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `planning_board_mutation_unique` ON `nabu_planning_boards` (`mutation_id`);--> statement-breakpoint
CREATE TABLE `nabu_planning_history` (
	`mutation_id` text PRIMARY KEY NOT NULL,
	`board_id` text NOT NULL,
	`revision` integer NOT NULL,
	`at` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`summary` text NOT NULL,
	FOREIGN KEY (`board_id`) REFERENCES `nabu_planning_boards`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "planning_history_revision_positive" CHECK("nabu_planning_history"."revision" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `planning_history_board_revision_unique` ON `nabu_planning_history` (`board_id`,`revision`);