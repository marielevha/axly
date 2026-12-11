CREATE TABLE IF NOT EXISTS internal_oauth_clients (id text PRIMARY KEY,name text NOT NULL,redirect_uris text NOT NULL,created_at text NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS internal_oauth_requests (id_hash text PRIMARY KEY,user_id text NOT NULL,session_hash text NOT NULL,parameters text NOT NULL,expires_at text NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS internal_oauth_codes (code_hash text PRIMARY KEY,user_id text NOT NULL,client_id text NOT NULL,redirect_uri text NOT NULL,challenge text NOT NULL,scope text NOT NULL,resource text NOT NULL,credential_hash text NOT NULL,expires_at text NOT NULL,used_grant_id text);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS internal_oauth_grants (id text PRIMARY KEY,user_id text NOT NULL,client_id text NOT NULL,scope text NOT NULL,resource text NOT NULL,credential_hash text NOT NULL,created_at text NOT NULL,expires_at text NOT NULL,revoked_at text);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS internal_oauth_tokens (token_hash text PRIMARY KEY,grant_id text NOT NULL REFERENCES internal_oauth_grants(id) ON DELETE CASCADE,kind text NOT NULL CHECK(kind IN ('access','refresh')),expires_at text NOT NULL,used_at text);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS internal_oauth_grants_user_idx ON internal_oauth_grants(user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS internal_oauth_tokens_grant_idx ON internal_oauth_tokens(grant_id);
