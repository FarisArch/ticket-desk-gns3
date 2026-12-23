CREATE TABLE `ticket_assessments` (
	`id` text PRIMARY KEY NOT NULL,
	`ticket_id` integer NOT NULL,
	`answer` text NOT NULL,
	`created_at` text NOT NULL,
	`status` text NOT NULL,
	`run_id` text,
	`chat_url` text,
	`verdict` text,
	`feedback` text,
	FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `assessment_ticket_created` ON `ticket_assessments` (`ticket_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `assessment_ticket_pending` ON `ticket_assessments` (`ticket_id`) WHERE status IN ('starting', 'running', 'waiting');--> statement-breakpoint
ALTER TABLE `tickets` ADD `live_conversation_id` text;--> statement-breakpoint
ALTER TABLE `tickets` ADD `lab_details` text;--> statement-breakpoint
ALTER TABLE `tickets` ADD `lab_block_reason` text;