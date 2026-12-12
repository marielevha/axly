-- Additive migration: unknown historical dates remain NULL; defaults apply to new rows.
CREATE OR REPLACE FUNCTION public.axly_try_timestamptz(value text) RETURNS timestamptz
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RETURN value::timestamptz; EXCEPTION WHEN OTHERS THEN RETURN NULL; END $fn$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.axly_set_entity_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 IF NEW IS DISTINCT FROM OLD THEN
  NEW.updated_at := to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 END IF;
 RETURN NEW;
END $fn$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.axly_install_entity_timestamps(schema_name text,table_name text,created_source text,updated_sources text[],mutable boolean) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE relation regclass; had_created boolean; had_updated boolean; forced boolean; expression text;
BEGIN
 relation:=to_regclass(format('%I.%I',schema_name,table_name));
 IF relation IS NULL THEN RETURN; END IF;
 SELECT relforcerowsecurity INTO forced FROM pg_class WHERE oid=relation;
 SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=relation AND attname='created_at' AND NOT attisdropped),
        EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=relation AND attname='updated_at' AND NOT attisdropped)
 INTO had_created,had_updated;
 -- Existing forced-RLS workspaces are migrated under the table owner's normal DDL rights.
 -- DDL is transactional and keeps its lock until FORCE is restored/transaction commits.
 IF forced AND (NOT had_created OR (mutable AND NOT had_updated)) THEN EXECUTE format('ALTER TABLE %s NO FORCE ROW LEVEL SECURITY',relation); END IF;
 IF NOT had_created THEN
  EXECUTE format('ALTER TABLE %s ADD COLUMN created_at timestamptz',relation);
  IF created_source IS NOT NULL THEN EXECUTE format('UPDATE %s t SET created_at=public.axly_try_timestamptz(to_jsonb(t)->>%L)',relation,created_source); END IF;
  EXECUTE format('ALTER TABLE %s ALTER COLUMN created_at SET DEFAULT now()',relation);
 END IF;
 IF mutable AND NOT had_updated THEN
  EXECUTE format('ALTER TABLE %s ADD COLUMN updated_at timestamptz',relation);
  SELECT string_agg(format('public.axly_try_timestamptz(to_jsonb(t)->>%L)',source),',') INTO expression FROM unnest(updated_sources) AS source;
  EXECUTE format('UPDATE %s t SET updated_at=COALESCE(%s,NULL)',relation,expression);
  EXECUTE format('ALTER TABLE %s ALTER COLUMN updated_at SET DEFAULT now()',relation);
 END IF;
 IF forced AND (NOT had_created OR (mutable AND NOT had_updated)) THEN EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',relation); END IF;
 IF mutable THEN
  EXECUTE format('DROP TRIGGER IF EXISTS axly_entity_updated_at ON %s',relation);
  EXECUTE format('CREATE TRIGGER axly_entity_updated_at BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION public.axly_set_entity_updated_at()',relation);
 END IF;
END $fn$;

--> statement-breakpoint
DO $migration$
DECLARE ns text; entity record;
BEGIN
 FOR ns IN SELECT nspname FROM pg_namespace WHERE nspname='public' OR nspname ~ '^workspace_[a-f0-9]{32}$' LOOP
  FOR entity IN SELECT * FROM (VALUES
('profiles',NULL,ARRAY['created_at'],true),
('internal_users',NULL,ARRAY['created_at'],true),
('internal_user_state',NULL,ARRAY['created_at'],true),
('internal_user_security',NULL,ARRAY['created_at'],true),
('categories',NULL,ARRAY['created_at'],true),
('ai_models',NULL,ARRAY['created_at'],true),
('prompts',NULL,ARRAY['created_at'],true),
('reviews',NULL,ARRAY['created_at'],true),
('comments',NULL,ARRAY['edited_at','created_at'],true),
('collections',NULL,ARRAY['created_at'],true),
('challenges',NULL,ARRAY['created_at'],true),
('notifications',NULL,ARRAY['created_at'],true),
('collection_prompts','added_at',ARRAY['created_at'],false),
('badges','earned_at',ARRAY['created_at'],false),
('badge_definitions',NULL,ARRAY['created_at'],true),
('badge_designs',NULL,ARRAY['created_at'],true),
('badge_rule_sets',NULL,ARRAY['created_at'],true),
('badge_rule_conditions',NULL,ARRAY['created_at'],true),
('badge_assignments','awarded_at',ARRAY['revoked_at','awarded_at'],true),
('organizations',NULL,ARRAY['created_at'],true),
('teams',NULL,ARRAY['created_at'],true),
('organization_memberships','joined_at',ARRAY['created_at'],true),
('team_memberships',NULL,ARRAY['created_at'],false),
('subscription_plans',NULL,ARRAY['created_at'],true),
('subscriptions',NULL,ARRAY['created_at'],true),
('prompt_reuse_permissions',NULL,ARRAY['created_at'],true),
('prompt_provenance','imported_at',ARRAY['created_at'],false),
('support_settings',NULL,ARRAY['created_at'],true),
('support_contributions',NULL,ARRAY['created_at'],true),
('support_refunds',NULL,ARRAY['created_at'],false),
('internal_mail_preferences',NULL,ARRAY['created_at'],true),
('internal_mail_outbox',NULL,ARRAY['created_at'],true)
) AS config(name,created_source,updated_sources,mutable) LOOP
   PERFORM public.axly_install_entity_timestamps(ns,entity.name,entity.created_source,entity.updated_sources,entity.mutable);
  END LOOP;
 END LOOP;
END $migration$;
