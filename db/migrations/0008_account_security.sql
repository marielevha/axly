CREATE TABLE IF NOT EXISTS internal_user_security (user_id text PRIMARY KEY REFERENCES internal_users(id) ON DELETE CASCADE,email_verified_at text);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS internal_auth_tokens (token_hash text PRIMARY KEY,user_id text NOT NULL REFERENCES internal_users(id) ON DELETE CASCADE,purpose text NOT NULL CHECK(purpose IN ('reset','verify')),email text NOT NULL,credential_hash text NOT NULL,expires_at text NOT NULL,created_at text NOT NULL,used_at text);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS internal_auth_tokens_user_idx ON internal_auth_tokens(user_id,purpose);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS internal_auth_limits (key_hash text PRIMARY KEY,attempts integer NOT NULL,window_end text NOT NULL);
