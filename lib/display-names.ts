import { getIdentityPool } from '@/lib/db';

/** Resolve presentation names after resource access checks, without changing attribution. */
export async function applyDisplayNames<T extends object>(rows: T[], emailKey: keyof T, nameKey: keyof T): Promise<T[]> {
  const emails = [...new Set(rows.map(row => row[emailKey]).filter((value): value is T[keyof T] & string => typeof value === 'string' && value.length > 0))];
  if (!emails.length) return rows;
  const placeholders = emails.map((_, index) => `$${index + 1}`).join(',');
  const result = await getIdentityPool().query<{ email: string; display_name: string }>(
    `SELECT email,CASE WHEN hide_identity THEN 'Anonymous' ELSE COALESCE(NULLIF(trim(nickname),''),name) END AS display_name FROM profiles WHERE email IN (${placeholders})`, emails,
  );
  const names = new Map(result.rows.map(row => [row.email, row.display_name]));
  return rows.map(row => ({ ...row, [nameKey]: names.get(String(row[emailKey])) ?? row[nameKey] }));
}
