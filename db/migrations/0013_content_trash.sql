-- Only recoverable content belongs in trash. Children are retained with their parent.
DO $migration$
DECLARE ns text; entity text; owner_column text;
BEGIN
 FOR ns IN SELECT nspname FROM pg_namespace WHERE nspname='public' OR nspname ~ '^workspace_[a-f0-9]{32}$' LOOP
  FOREACH entity IN ARRAY ARRAY['prompts','collections'] LOOP
   IF to_regclass(format('%I.%I',ns,entity)) IS NULL THEN CONTINUE; END IF;
   EXECUTE format('ALTER TABLE %I.%I ADD COLUMN IF NOT EXISTS deleted_at timestamptz, ADD COLUMN IF NOT EXISTS deleted_by text',ns,entity);
   IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass(format('%I.%I',ns,entity)) AND conname=entity||'_trash_pair') THEN
    EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK ((deleted_at IS NULL)=(deleted_by IS NULL))',ns,entity,entity||'_trash_pair');
   END IF;
   owner_column:=CASE WHEN entity='prompts' THEN 'author_email' ELSE 'owner_email' END;
   EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I.%I (%I,deleted_at DESC) WHERE deleted_at IS NOT NULL',entity||'_trash_owner_idx',ns,entity,owner_column);
   IF ns <> 'public' THEN
    EXECUTE format('DROP POLICY IF EXISTS live_content ON %I.%I',ns,entity);
    EXECUTE format('CREATE POLICY live_content ON %I.%I AS RESTRICTIVE FOR SELECT USING (deleted_at IS NULL OR (current_setting(''axly.trash_mode'',true)=''1'' AND (%I=current_setting(''axly.user_email'',true)%s)))',ns,entity,owner_column,
      CASE WHEN entity='prompts' THEN ' OR (current_setting(''axly.role'',true) IN (''owner'',''admin'',''manager'') AND status=''published'' AND visibility=''team'')' ELSE '' END);
   END IF;
  END LOOP;
 END LOOP;
END $migration$;
--> statement-breakpoint
DO $migration$
DECLARE ns text; forced_activity boolean; forced_collection boolean;
BEGIN
 FOR ns IN SELECT nspname FROM pg_namespace WHERE nspname='public' OR nspname ~ '^workspace_[a-f0-9]{32}$' LOOP
  IF to_regclass(format('%I.activities',ns)) IS NULL OR to_regclass(format('%I.collections',ns)) IS NULL THEN CONTINUE; END IF;
  EXECUTE format('ALTER TABLE %I.activities ADD COLUMN IF NOT EXISTS collection_id uuid',ns);
  SELECT relforcerowsecurity INTO forced_activity FROM pg_class WHERE oid=to_regclass(format('%I.activities',ns));
  SELECT relforcerowsecurity INTO forced_collection FROM pg_class WHERE oid=to_regclass(format('%I.collections',ns));
  IF forced_activity THEN EXECUTE format('ALTER TABLE %I.activities NO FORCE ROW LEVEL SECURITY',ns); END IF;
  IF forced_collection THEN EXECUTE format('ALTER TABLE %I.collections NO FORCE ROW LEVEL SECURITY',ns); END IF;
  EXECUTE format('UPDATE %I.activities a SET collection_id=(SELECT min(c.id::text)::uuid FROM %I.collections c WHERE c.owner_email=a.actor_email AND c.name=a.prompt_title HAVING count(*)=1) WHERE a.type=''collection'' AND a.collection_id IS NULL',ns,ns);
  IF forced_activity THEN EXECUTE format('ALTER TABLE %I.activities FORCE ROW LEVEL SECURITY',ns); END IF;
  IF forced_collection THEN EXECUTE format('ALTER TABLE %I.collections FORCE ROW LEVEL SECURITY',ns); END IF;
  IF ns <> 'public' THEN
   EXECUTE format('DROP POLICY IF EXISTS live_collection_activity ON %I.activities',ns);
   EXECUTE format('CREATE POLICY live_collection_activity ON %I.activities AS RESTRICTIVE FOR SELECT USING (type<>''collection'' OR collection_id IN (SELECT id FROM %I.collections WHERE deleted_at IS NULL))',ns,ns);
  END IF;
 END LOOP;
END $migration$;

--> statement-breakpoint
DO $migration$
DECLARE ns text;
BEGIN
 FOR ns IN SELECT nspname FROM pg_namespace WHERE nspname ~ '^workspace_[a-f0-9]{32}$' LOOP
  IF to_regclass(format('%I.prompts',ns)) IS NULL THEN CONTINUE; END IF;
  EXECUTE format('DROP POLICY IF EXISTS restore_content ON %I.prompts',ns);
  EXECUTE format('CREATE POLICY restore_content ON %I.prompts FOR SELECT USING (id::text=current_setting(''axly.restore_prompt_id'',true)
 AND current_setting(''axly.trash_mode'',true)=''1''
 AND current_setting(''axly.role'',true) IN (''owner'',''admin'',''manager'')
 AND organization_id=current_setting(''axly.organization_id'',true)
 AND EXISTS (SELECT 1 FROM public.organization_memberships m JOIN public.organizations o ON o.id=m.organization_id
 LEFT JOIN public.internal_user_state s ON s.user_id=m.user_id
 WHERE m.organization_id=current_setting(''axly.organization_id'',true) AND m.user_id=current_setting(''axly.user_id'',true)
 AND m.role=current_setting(''axly.role'',true) AND m.status=''active'' AND o.status=''active'' AND COALESCE(s.status,''active'')=''active''))',ns);
 END LOOP;
END $migration$;
