CREATE TABLE IF NOT EXISTS moderation_reports (
 id text PRIMARY KEY, reporter_id text NOT NULL REFERENCES internal_users(id),
 target_kind text NOT NULL CHECK(target_kind IN ('prompt','comment')),target_id text NOT NULL,prompt_id text NOT NULL,
 reason text NOT NULL CHECK(reason IN ('spam','harassment','dangerous','rights','confidential','other')),details text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','dismissed','removed')),
 created_at text NOT NULL,resolved_at text,resolved_by text,decision_note text NOT NULL DEFAULT '',
 UNIQUE(reporter_id,target_kind,target_id));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS moderation_reports_queue_idx ON moderation_reports(status,created_at,id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS moderation_reports_reporter_idx ON moderation_reports(reporter_id,created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS moderation_report_events (
 id text PRIMARY KEY,report_id text NOT NULL REFERENCES moderation_reports(id),moderator_id text NOT NULL,
 action text NOT NULL CHECK(action IN ('dismissed','removed')),note text NOT NULL,created_at text NOT NULL);
