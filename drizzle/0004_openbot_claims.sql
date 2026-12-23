CREATE TABLE IF NOT EXISTS `openbot_claims` (
  `agent` text PRIMARY KEY NOT NULL,
  `request_id` text NOT NULL,
  `delivery_id` text,
  `created_at` integer NOT NULL
);
