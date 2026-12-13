-- Case-insensitive; NULL nicknames remain optional. Fail safely on existing duplicates.
CREATE UNIQUE INDEX "profiles_nickname_unique_idx" ON "profiles" (lower(trim("nickname")));
