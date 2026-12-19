CREATE TABLE IF NOT EXISTS creem_checkout_intents (
 id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organizations(id), environment text NOT NULL,
 plan_key text NOT NULL, product_id text NOT NULL, checkout_id text UNIQUE, checkout_url text,
 status text NOT NULL DEFAULT 'creating', created_at text NOT NULL, updated_at text NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS creem_checkout_open_idx ON creem_checkout_intents(organization_id,environment) WHERE status IN ('creating','pending');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS creem_events (
 id text NOT NULL, environment text NOT NULL, event_type text NOT NULL, occurred_at bigint NOT NULL,
 processed_at text NOT NULL, PRIMARY KEY(environment,id));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS creem_webhook_inbox (
 id text NOT NULL, environment text NOT NULL, payload text NOT NULL, status text NOT NULL DEFAULT 'pending',
 attempts integer NOT NULL DEFAULT 0, next_attempt_at text NOT NULL, created_at text NOT NULL, updated_at text NOT NULL,
 PRIMARY KEY(environment,id));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS creem_inbox_pending_idx ON creem_webhook_inbox(environment,status,next_attempt_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS creem_plan_changes (
 id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organizations(id), environment text NOT NULL,
 subscription_id text NOT NULL, product_id text NOT NULL, status text NOT NULL DEFAULT 'pending',
 created_at text NOT NULL, updated_at text NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS creem_plan_change_pending_idx ON creem_plan_changes(organization_id,environment) WHERE status='pending';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS creem_subscription_binding_idx ON subscriptions(provider_mode,provider_subscription_id) WHERE provider_mode LIKE 'creem:%' AND provider_subscription_id IS NOT NULL;
