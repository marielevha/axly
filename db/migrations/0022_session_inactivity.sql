ALTER TABLE internal_sessions ADD COLUMN IF NOT EXISTS last_activity_at text;
--> statement-breakpoint
ALTER TABLE internal_sessions ADD COLUMN IF NOT EXISTS remembered integer NOT NULL DEFAULT 0;
