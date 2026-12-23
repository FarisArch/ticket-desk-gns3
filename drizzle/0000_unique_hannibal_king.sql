CREATE TABLE `tickets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner_id` text NOT NULL,
	`mode` text NOT NULL,
	`topic` text NOT NULL,
	`difficulty` text NOT NULL,
	`title` text NOT NULL,
	`location` text NOT NULL,
	`symptoms` text NOT NULL,
	`verification` text NOT NULL,
	`solution` text NOT NULL,
	`created_at` text NOT NULL,
	`archived_at` text
);
--> statement-breakpoint
CREATE INDEX `ticket_owner_status` ON `tickets` (`owner_id`,`archived_at`,`id`);