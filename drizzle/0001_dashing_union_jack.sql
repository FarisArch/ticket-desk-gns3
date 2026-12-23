ALTER TABLE `tickets` ADD `live_request` text;--> statement-breakpoint
ALTER TABLE `tickets` ADD `live_run_id` text;--> statement-breakpoint
ALTER TABLE `tickets` ADD `live_chat_url` text;--> statement-breakpoint
ALTER TABLE `tickets` ADD `live_status` text;--> statement-breakpoint
CREATE UNIQUE INDEX `tickets_live_request_unique` ON `tickets` (`live_request`);