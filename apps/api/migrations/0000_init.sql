CREATE TABLE `performance_singers` (
	`performance_id` integer NOT NULL,
	`singer_id` integer NOT NULL,
	PRIMARY KEY(`performance_id`, `singer_id`),
	FOREIGN KEY (`performance_id`) REFERENCES `performances`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`singer_id`) REFERENCES `singers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `performance_singers_singer_id` ON `performance_singers` (`singer_id`);--> statement-breakpoint
CREATE TABLE `performances` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`video_id` text NOT NULL,
	`song_id` integer NOT NULL,
	`start_sec` integer NOT NULL,
	`end_sec` integer NOT NULL,
	`note` text,
	`is_collab` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`song_id`) REFERENCES `songs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "performances_range" CHECK("performances"."start_sec" < "performances"."end_sec")
);
--> statement-breakpoint
CREATE INDEX `performances_song_id` ON `performances` (`song_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `performances_video_start` ON `performances` (`video_id`,`start_sec`);--> statement-breakpoint
CREATE TABLE `playlist_items` (
	`playlist_id` integer NOT NULL,
	`position` integer NOT NULL,
	`performance_id` integer NOT NULL,
	PRIMARY KEY(`playlist_id`, `position`),
	FOREIGN KEY (`playlist_id`) REFERENCES `playlists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`performance_id`) REFERENCES `performances`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `playlist_items_performance_id` ON `playlist_items` (`performance_id`);--> statement-breakpoint
CREATE TABLE `playlists` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`public_id` text NOT NULL,
	`user_id` integer NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `playlists_public_id_unique` ON `playlists` (`public_id`);--> statement-breakpoint
CREATE INDEX `playlists_user_id` ON `playlists` (`user_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_id` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_expires_at` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `singers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`is_main` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`name_kana` text,
	`youtube_channel_id` text,
	`icon_url` text,
	`theme_color` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `singers_slug_unique` ON `singers` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `singers_youtube_channel_id_unique` ON `singers` (`youtube_channel_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `singers_single_main` ON `singers` (`is_main`) WHERE is_main = 1;--> statement-breakpoint
CREATE TABLE `song_tags` (
	`song_id` integer NOT NULL,
	`tag_id` integer NOT NULL,
	PRIMARY KEY(`song_id`, `tag_id`),
	FOREIGN KEY (`song_id`) REFERENCES `songs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `song_tags_tag_id` ON `song_tags` (`tag_id`);--> statement-breakpoint
CREATE TABLE `songs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`title_kana` text,
	`artist` text DEFAULT '' NOT NULL,
	`artist_kana` text,
	`search_text` text NOT NULL,
	`sort_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `songs_sort_key` ON `songs` (`sort_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `songs_title_artist` ON `songs` (`title`,`artist`);--> statement-breakpoint
CREATE TABLE `tags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_name_unique` ON `tags` (`name`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`google_sub` text NOT NULL,
	`display_name` text,
	`avatar_url` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_google_sub_unique` ON `users` (`google_sub`);--> statement-breakpoint
CREATE TABLE `videos` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`search_text` text DEFAULT '' NOT NULL,
	`channel_id` text NOT NULL,
	`channel_title` text DEFAULT '' NOT NULL,
	`is_own_channel` integer DEFAULT false NOT NULL,
	`owner_singer_id` integer,
	`published_at` text NOT NULL,
	`duration_sec` integer DEFAULT 0 NOT NULL,
	`thumbnail_url` text,
	`status` text DEFAULT 'available' NOT NULL,
	`last_checked_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`owner_singer_id`) REFERENCES `singers`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `videos_published_at` ON `videos` (`published_at`,`id`);--> statement-breakpoint
CREATE INDEX `videos_status` ON `videos` (`status`);--> statement-breakpoint
CREATE INDEX `videos_last_checked_at` ON `videos` (`last_checked_at`);--> statement-breakpoint
CREATE INDEX `videos_channel_id` ON `videos` (`channel_id`);