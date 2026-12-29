import { getIdentityPool } from '@/lib/db';
import { ensureInternalAuth } from '@/lib/auth/internal';
export const promptImportPreferencesSchema = `CREATE TABLE IF NOT EXISTS internal_prompt_import_preferences (
  user_id text PRIMARY KEY REFERENCES internal_users(id) ON DELETE CASCADE,
  enabled integer NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);`;
let ready: Promise<unknown> | undefined;
async function ensure() {
  ready ??= ensureInternalAuth().then(() => getIdentityPool().query(promptImportPreferencesSchema)).catch(error => { ready = undefined; throw error; });
  await ready;
}
export async function promptImportEnabled(userId: string) {
  await ensure();
  return Number((await getIdentityPool().query('SELECT enabled FROM internal_prompt_import_preferences WHERE user_id=$1', [userId])).rows[0]?.enabled ?? 0) === 1;
}
export async function setPromptImportEnabled(userId: string, enabled: boolean) {
  await ensure();
  await getIdentityPool().query('INSERT INTO internal_prompt_import_preferences (user_id,enabled) VALUES ($1,$2) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,updated_at=excluded.created_at', [userId, enabled ? 1 : 0]);
}
