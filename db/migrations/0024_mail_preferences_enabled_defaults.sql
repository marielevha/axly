-- Defaults only: preserve all existing saved choices and unsubscribe decisions.
ALTER TABLE public.internal_mail_preferences ALTER COLUMN community SET DEFAULT 1;
--> statement-breakpoint
ALTER TABLE public.internal_mail_preferences ALTER COLUMN teams SET DEFAULT 1;
