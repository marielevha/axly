-- Restore the former schema defaults without modifying saved preferences.
ALTER TABLE public.internal_mail_preferences ALTER COLUMN community SET DEFAULT 0;
ALTER TABLE public.internal_mail_preferences ALTER COLUMN teams SET DEFAULT 0;
