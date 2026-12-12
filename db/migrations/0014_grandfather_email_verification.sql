-- Email verification now gates public Community actions (publish, comment, react,
-- review, badges). Accounts that exist when this migration runs are considered
-- confirmed; only accounts created afterwards must confirm their address.
DO $migration$
BEGIN
 IF to_regclass('public.internal_users') IS NULL OR to_regclass('public.internal_user_security') IS NULL THEN RETURN; END IF;
 INSERT INTO internal_user_security (user_id, email_verified_at)
 SELECT u.id, to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') FROM internal_users u
 ON CONFLICT (user_id) DO UPDATE SET email_verified_at = COALESCE(internal_user_security.email_verified_at, excluded.email_verified_at);
END
$migration$;
