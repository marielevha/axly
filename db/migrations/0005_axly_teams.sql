-- Additive only: existing Community tables and rows stay unchanged.

    CREATE TABLE IF NOT EXISTS internal_users (id text PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL, password_hash text NOT NULL, role text NOT NULL, created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS internal_sessions (token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES internal_users(id) ON DELETE CASCADE, expires_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS internal_login_attempts (email text PRIMARY KEY, attempts integer NOT NULL, reset_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS internal_user_state (user_id text PRIMARY KEY REFERENCES internal_users(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'active', last_login_at text);
    CREATE TABLE IF NOT EXISTS internal_account_events (id text PRIMARY KEY, actor_email text NOT NULL, target_email text NOT NULL, action text NOT NULL, detail text NOT NULL, created_at text NOT NULL);


    CREATE TABLE IF NOT EXISTS organizations (id text PRIMARY KEY,name text NOT NULL,slug text UNIQUE NOT NULL,logo text,accent text NOT NULL DEFAULT '#EB6739',status text NOT NULL DEFAULT 'active',allow_public_sharing integer NOT NULL DEFAULT 0,created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS organization_memberships (organization_id text NOT NULL REFERENCES organizations(id),user_id text NOT NULL REFERENCES internal_users(id),role text NOT NULL,status text NOT NULL DEFAULT 'active',joined_at text NOT NULL,PRIMARY KEY(organization_id,user_id));
    CREATE TABLE IF NOT EXISTS teams (id text PRIMARY KEY,organization_id text NOT NULL REFERENCES organizations(id),name text NOT NULL,description text NOT NULL DEFAULT '',created_at text NOT NULL,UNIQUE(organization_id,name));
    CREATE TABLE IF NOT EXISTS team_memberships (organization_id text NOT NULL REFERENCES organizations(id),team_id text NOT NULL REFERENCES teams(id),user_id text NOT NULL REFERENCES internal_users(id),PRIMARY KEY(team_id,user_id));
    CREATE TABLE IF NOT EXISTS organization_invitations (id text PRIMARY KEY,organization_id text NOT NULL REFERENCES organizations(id),email text NOT NULL,role text NOT NULL,token_hash text UNIQUE NOT NULL,expires_at text NOT NULL,accepted_at text,revoked_at text,created_by text NOT NULL,created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS subscription_plans (key text PRIMARY KEY,name text NOT NULL,monthly_amount integer NOT NULL,currency text NOT NULL DEFAULT 'USD',seat_limit integer,trial_days integer,monthly_price_id text,yearly_price_id text);
    CREATE TABLE IF NOT EXISTS subscriptions (organization_id text PRIMARY KEY REFERENCES organizations(id),plan_key text NOT NULL REFERENCES subscription_plans(key),status text NOT NULL DEFAULT 'configuration_pending',billing_interval text NOT NULL DEFAULT 'month',provider_customer_id text,provider_subscription_id text,current_period_end text,trial_end text,updated_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS workspace_audit_logs (id text PRIMARY KEY,organization_id text NOT NULL REFERENCES organizations(id),actor_email text NOT NULL,action text NOT NULL,detail text NOT NULL DEFAULT '',created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS billing_checkout_intents (organization_id text PRIMARY KEY REFERENCES organizations(id),idempotency_key text NOT NULL,plan_key text NOT NULL,billing_interval text NOT NULL,session_id text,url text,created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS billing_events (id text PRIMARY KEY,received_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS prompt_reuse_permissions (prompt_id text PRIMARY KEY,reuse_allowed integer NOT NULL DEFAULT 0,updated_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS workspace_publications (id text PRIMARY KEY,organization_id text NOT NULL REFERENCES organizations(id),source_prompt_id text NOT NULL,public_prompt_id text NOT NULL,actor_id text NOT NULL,review_note text NOT NULL,created_at text NOT NULL);
    CREATE INDEX IF NOT EXISTS organization_memberships_user_idx ON organization_memberships(user_id,status);
    CREATE INDEX IF NOT EXISTS workspace_audit_org_idx ON workspace_audit_logs(organization_id,created_at);

INSERT INTO subscription_plans (key,name,monthly_amount,currency) VALUES ('starter','Starter',499,'USD'),('team','Team',999,'USD'),('business','Business',1499,'USD') ON CONFLICT(key) DO NOTHING;
