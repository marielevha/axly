
CREATE TABLE IF NOT EXISTS paddle_checkout_intents (
 id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organizations(id), environment text NOT NULL,
 plan_key text NOT NULL, price_id text NOT NULL, transaction_id text UNIQUE, status text NOT NULL DEFAULT 'creating',
 created_at text NOT NULL, updated_at text NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS paddle_checkout_org_idx ON paddle_checkout_intents(organization_id,environment,status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS paddle_events (id text PRIMARY KEY,environment text NOT NULL,event_type text NOT NULL,occurred_at text NOT NULL,processed_at text NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS paddle_webhook_inbox (id text PRIMARY KEY,environment text NOT NULL,payload text NOT NULL,status text NOT NULL DEFAULT 'pending',attempts integer NOT NULL DEFAULT 0,created_at text NOT NULL,updated_at text NOT NULL);
--> statement-breakpoint
