CREATE TABLE IF NOT EXISTS "badge_assignment_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid,
	"badge_id" uuid NOT NULL,
	"user_email" text NOT NULL,
	"action" text NOT NULL,
	"actor" text DEFAULT 'system' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "badge_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"badge_id" uuid NOT NULL,
	"user_email" text NOT NULL,
	"period_key" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'auto' NOT NULL,
	"awarded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"awarded_by" text,
	"reason" text DEFAULT '' NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"rule_version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	"revoke_reason" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "badge_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"name_en" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"description_en" text DEFAULT '' NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"message_en" text DEFAULT '' NOT NULL,
	"rarity" text DEFAULT 'common' NOT NULL,
	"category" text DEFAULT 'contribution' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"visible_on_profile" boolean DEFAULT true NOT NULL,
	"repeatable" boolean DEFAULT false NOT NULL,
	"repeat_period" text DEFAULT 'none' NOT NULL,
	"temporary" boolean DEFAULT false NOT NULL,
	"rule_version" integer DEFAULT 1 NOT NULL,
	"created_by" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "badge_designs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"badge_id" uuid NOT NULL,
	"shape" text DEFAULT 'circle' NOT NULL,
	"primary_color" text DEFAULT '#EB6739' NOT NULL,
	"secondary_color" text DEFAULT '#FED7AA' NOT NULL,
	"style" text DEFAULT 'solid' NOT NULL,
	"icon_type" text DEFAULT 'icon' NOT NULL,
	"icon_value" text DEFAULT 'Award' NOT NULL,
	"image_data" text,
	"show_mascot" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "badge_evaluation_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger" text NOT NULL,
	"user_email" text,
	"result" text DEFAULT 'ok' NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "badge_rule_conditions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_set_id" uuid NOT NULL,
	"group_path" text DEFAULT '' NOT NULL,
	"metric" text NOT NULL,
	"operator" text NOT NULL,
	"value" double precision DEFAULT 0 NOT NULL,
	"value2" double precision,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "badge_rule_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"badge_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"tree" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "badge_rule_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"badge_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"tree" jsonb NOT NULL,
	"design" jsonb,
	"apply_mode" text DEFAULT 'future' NOT NULL,
	"changed_by" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "badge_id" uuid;--> statement-breakpoint
ALTER TABLE "prompts" ADD COLUMN IF NOT EXISTS "challenge_id" uuid;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "badge_assignments" ADD CONSTRAINT "badge_assignments_badge_id_badge_definitions_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badge_definitions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "badge_designs" ADD CONSTRAINT "badge_designs_badge_id_badge_definitions_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badge_definitions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "badge_rule_conditions" ADD CONSTRAINT "badge_rule_conditions_rule_set_id_badge_rule_sets_id_fk" FOREIGN KEY ("rule_set_id") REFERENCES "public"."badge_rule_sets"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "badge_rule_sets" ADD CONSTRAINT "badge_rule_sets_badge_id_badge_definitions_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badge_definitions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "badge_rule_versions" ADD CONSTRAINT "badge_rule_versions_badge_id_badge_definitions_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badge_definitions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "badge_assignment_history_created_idx" ON "badge_assignment_history" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "badge_assignments_unique_idx" ON "badge_assignments" USING btree ("badge_id","user_email","period_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "badge_assignments_user_idx" ON "badge_assignments" USING btree ("user_email");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "badge_definitions_key_idx" ON "badge_definitions" USING btree ("key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "badge_definitions_status_idx" ON "badge_definitions" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "badge_designs_badge_idx" ON "badge_designs" USING btree ("badge_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "badge_evaluation_logs_created_idx" ON "badge_evaluation_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "badge_rule_conditions_set_idx" ON "badge_rule_conditions" USING btree ("rule_set_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "badge_rule_sets_badge_idx" ON "badge_rule_sets" USING btree ("badge_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "badge_rule_versions_badge_idx" ON "badge_rule_versions" USING btree ("badge_id");
--> statement-breakpoint
-- DigiCraft: columns of tables that may already exist (created by the app at runtime)
ALTER TABLE "badge_assignment_history" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignment_history" ADD COLUMN IF NOT EXISTS "assignment_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_assignment_history" ADD COLUMN IF NOT EXISTS "badge_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_assignment_history" ADD COLUMN IF NOT EXISTS "user_email" text;--> statement-breakpoint
ALTER TABLE "badge_assignment_history" ADD COLUMN IF NOT EXISTS "action" text;--> statement-breakpoint
ALTER TABLE "badge_assignment_history" ADD COLUMN IF NOT EXISTS "actor" text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignment_history" ADD COLUMN IF NOT EXISTS "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignment_history" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "badge_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "user_email" text;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "period_key" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "awarded_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "awarded_by" text;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "evidence" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "rule_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "revoked_by" text;--> statement-breakpoint
ALTER TABLE "badge_assignments" ADD COLUMN IF NOT EXISTS "revoke_reason" text;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "key" text;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "name" text;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "name_en" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "description_en" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "message" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "message_en" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "rarity" text DEFAULT 'common' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "category" text DEFAULT 'contribution' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "visible_on_profile" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "repeatable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "repeat_period" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "temporary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "rule_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "created_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "badge_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "shape" text DEFAULT 'circle' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "primary_color" text DEFAULT '#EB6739' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "secondary_color" text DEFAULT '#FED7AA' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "style" text DEFAULT 'solid' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "icon_type" text DEFAULT 'icon' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "icon_value" text DEFAULT 'Award' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "image_data" text;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "show_mascot" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_designs" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_evaluation_logs" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_evaluation_logs" ADD COLUMN IF NOT EXISTS "trigger" text;--> statement-breakpoint
ALTER TABLE "badge_evaluation_logs" ADD COLUMN IF NOT EXISTS "user_email" text;--> statement-breakpoint
ALTER TABLE "badge_evaluation_logs" ADD COLUMN IF NOT EXISTS "result" text DEFAULT 'ok' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_evaluation_logs" ADD COLUMN IF NOT EXISTS "details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_evaluation_logs" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_conditions" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_conditions" ADD COLUMN IF NOT EXISTS "rule_set_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_rule_conditions" ADD COLUMN IF NOT EXISTS "group_path" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_conditions" ADD COLUMN IF NOT EXISTS "metric" text;--> statement-breakpoint
ALTER TABLE "badge_rule_conditions" ADD COLUMN IF NOT EXISTS "operator" text;--> statement-breakpoint
ALTER TABLE "badge_rule_conditions" ADD COLUMN IF NOT EXISTS "value" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_conditions" ADD COLUMN IF NOT EXISTS "value2" double precision;--> statement-breakpoint
ALTER TABLE "badge_rule_conditions" ADD COLUMN IF NOT EXISTS "params" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_sets" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_sets" ADD COLUMN IF NOT EXISTS "badge_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_rule_sets" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_sets" ADD COLUMN IF NOT EXISTS "tree" jsonb;--> statement-breakpoint
ALTER TABLE "badge_rule_sets" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "badge_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "version" integer;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "tree" jsonb;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "design" jsonb;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "apply_mode" text DEFAULT 'future' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "changed_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_rule_versions" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "title" text;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "category_id" uuid;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "created_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
