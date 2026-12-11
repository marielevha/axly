CREATE TABLE IF NOT EXISTS internal_oauth_code_workspaces (code_hash text NOT NULL REFERENCES internal_oauth_codes(code_hash) ON DELETE CASCADE,organization_id text NOT NULL,PRIMARY KEY(code_hash,organization_id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS internal_oauth_grant_workspaces (grant_id text NOT NULL REFERENCES internal_oauth_grants(id) ON DELETE CASCADE,organization_id text NOT NULL,PRIMARY KEY(grant_id,organization_id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS internal_mcp_actions (id text PRIMARY KEY,user_id text NOT NULL,grant_id text NOT NULL REFERENCES internal_oauth_grants(id) ON DELETE CASCADE,payload text NOT NULL,status text NOT NULL CHECK(status IN ('pending','executing','completed','rejected','failed')),result text,created_at text NOT NULL,expires_at text NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS internal_mcp_actions_actor_idx ON internal_mcp_actions(user_id,created_at);
--> statement-breakpoint
ALTER TABLE internal_mcp_actions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE internal_mcp_actions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS mcp_actor ON internal_mcp_actions;
--> statement-breakpoint
CREATE POLICY mcp_actor ON internal_mcp_actions USING (user_id=current_setting('axly.user_id',true)) WITH CHECK (user_id=current_setting('axly.user_id',true));
