ALTER TABLE `invites` ADD `for_workspace_id` text;--> statement-breakpoint
ALTER TABLE `invites` ADD `token_id` text;--> statement-breakpoint
ALTER TABLE `workspaces` ADD `paused_at` integer;