ALTER TABLE `projects` ADD `slack_url` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `slack_sent_at` integer;--> statement-breakpoint
ALTER TABLE `projects` ADD `slack_waiting_since` integer;--> statement-breakpoint
ALTER TABLE `projects` ADD `slack_error` text;