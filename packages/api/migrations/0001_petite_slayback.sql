CREATE TABLE `reactions` (
	`id` text PRIMARY KEY NOT NULL,
	`comment_id` text NOT NULL,
	`author_id` text NOT NULL,
	`emoji` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reactions_comment` ON `reactions` (`comment_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `reactions_comment_author_emoji` ON `reactions` (`comment_id`,`author_id`,`emoji`);