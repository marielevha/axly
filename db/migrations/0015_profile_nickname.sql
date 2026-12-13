ALTER TABLE "profiles" ADD COLUMN "nickname" text;
--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_nickname_length" CHECK ("nickname" IS NULL OR (char_length(trim("nickname")) BETWEEN 2 AND 40));
