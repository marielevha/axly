CREATE TABLE IF NOT EXISTS public.internal_prompt_import_preferences (
  user_id text PRIMARY KEY REFERENCES public.internal_users(id) ON DELETE CASCADE,
  enabled integer NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
