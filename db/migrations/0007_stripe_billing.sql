ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider_mode text;
--> statement-breakpoint
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS cancel_at_period_end integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider_event_created bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE billing_checkout_intents ADD COLUMN IF NOT EXISTS provider_mode text;
--> statement-breakpoint
ALTER TABLE billing_checkout_intents ADD COLUMN IF NOT EXISTS request_body text;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS billing_retired_subscriptions (
  provider_mode text NOT NULL,
  subscription_id text NOT NULL,
  organization_id text NOT NULL REFERENCES organizations(id),
  retired_at text NOT NULL,
  PRIMARY KEY(provider_mode, subscription_id)
);
