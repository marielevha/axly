import { createHash } from 'node:crypto';
export function promptRevision(row: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify([
    row.id, row.title, row.description, row.body, row.status, row.visibility,
    row.category_id ?? null, row.ai_model, row.access_team_id ?? null, row.updated_at,
  ])).digest('hex');
}
