CREATE TABLE `auth_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`state_hash` text NOT NULL,
	`cookie_hash` text NOT NULL,
	`project_id` text NOT NULL,
	`origin` text NOT NULL,
	`challenge` text NOT NULL,
	`nonce` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`user_id` text,
	`code_hash` text,
	`code_expires_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_requests_state` ON `auth_requests` (`state_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `auth_requests_code` ON `auth_requests` (`code_hash`);--> statement-breakpoint
CREATE INDEX `auth_requests_expires` ON `auth_requests` (`expires_at`);--> statement-breakpoint
CREATE TABLE `blocks` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`blocked_by` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `blocks_workspace_user` ON `blocks` (`workspace_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `identities` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`subject` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `identities_provider_subject` ON `identities` (`provider`,`subject`);--> statement-breakpoint
CREATE TABLE `members` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `members_workspace_user` ON `members` (`workspace_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`hash` text NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`origin` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_hash` ON `sessions` (`hash`);--> statement-breakpoint
CREATE INDEX `sessions_expires` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`picture` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `authors` ADD `picture` text;--> statement-breakpoint
CREATE UNIQUE INDEX `authors_user_project` ON `authors` (`user_id`,`project_id`);