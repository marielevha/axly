ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "proposed_by_email" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "proposed_by_name" text;--> statement-breakpoint
ALTER TABLE "prompts" ADD COLUMN IF NOT EXISTS "variable_types" jsonb DEFAULT '{}'::jsonb NOT NULL;