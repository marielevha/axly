CREATE TABLE "reserved_nicknames" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "nickname" text NOT NULL CHECK (char_length(trim(nickname)) BETWEEN 2 AND 40),
  "is_system" boolean NOT NULL DEFAULT false,
  "created_by" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX "reserved_nicknames_unique_idx" ON "reserved_nicknames" (lower(trim(nickname)));
--> statement-breakpoint
CREATE FUNCTION guard_reserved_nickname() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('axly:nickname-policy'));
  IF NEW.nickname IS NOT NULL AND EXISTS (SELECT 1 FROM reserved_nicknames WHERE lower(trim(nickname))=lower(trim(NEW.nickname))) THEN
    RAISE EXCEPTION 'Nickname is reserved' USING ERRCODE='23514', CONSTRAINT='profiles_nickname_reserved';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER profiles_reserved_nickname BEFORE INSERT OR UPDATE OF nickname ON profiles FOR EACH ROW EXECUTE FUNCTION guard_reserved_nickname();
--> statement-breakpoint
CREATE FUNCTION guard_used_nickname_reservation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('axly:nickname-policy'));
  IF EXISTS (SELECT 1 FROM profiles WHERE lower(trim(nickname))=lower(trim(NEW.nickname))) THEN
    RAISE EXCEPTION 'Nickname already in use' USING ERRCODE='23514', CONSTRAINT='reserved_nickname_in_use';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reserved_nicknames_used BEFORE INSERT OR UPDATE OF nickname ON reserved_nicknames FOR EACH ROW EXECUTE FUNCTION guard_used_nickname_reservation();
--> statement-breakpoint
INSERT INTO reserved_nicknames(nickname,is_system) VALUES ('Anonyme',true),('Anonymous',true),('Visiteur',true),('Visitor',true);
