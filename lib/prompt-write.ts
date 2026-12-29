import { createHash } from 'node:crypto';
import { dateToIso } from './dates';
import { databaseProvider } from './database-config';
import { activeWorkspace } from './workspace-context';
import { identityTransaction, type IdentityQuery, type IdentityResult } from './identity-transaction';
import { workspaceTransaction } from './workspace-transaction';

const columns: Record<string, string> = {
  title: 'title', description: 'description', body: 'body', categoryId: 'category_id', challengeId: 'challenge_id',
  tags: 'tags', aiModel: 'ai_model', difficulty: 'difficulty', variables: 'variables', variableTypes: 'variable_types',
  variableOptions: 'variable_options', status: 'status', visibility: 'visibility', publishedAt: 'published_at',
  accessTeamId: 'access_team_id', updatedAt: 'updated_at', authorEmail: 'author_email', authorName: 'author_name',
};
const jsonFields = new Set(['tags', 'variables', 'variableTypes', 'variableOptions']);
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object' && !(value instanceof Date)) return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, canonical(v)]));
  return value;
}
/** Fingerprint editable fields, independent of rankings, copies and display-name redaction. */
export function promptWriteRevision(row: Record<string, unknown>): string {
  const values = Object.entries(columns).filter(([key]) => !['authorEmail','authorName','publishedAt'].includes(key)).map(([key, column]) => {
    const v = Object.prototype.hasOwnProperty.call(row, column) ? row[column] : row[key];
    return key === 'updatedAt' ? dateToIso(v) : canonical(v ?? (jsonFields.has(key) ? ['tags','variables'].includes(key) ? [] : {} : null));
  });
  return createHash('sha256').update(JSON.stringify([row.id, ...values])).digest('hex');
}
export class PromptWriteError extends Error {
  constructor(readonly reason: 'conflict' | 'missing') { super(reason); }
}
function fields(values: Record<string, unknown>) {
  return Object.entries(values).map(([key, value]) => {
    if (!columns[key]) throw new Error('Unsupported prompt field');
    return { column: columns[key], value: jsonFields.has(key) ? JSON.stringify(value) : value };
  });
}
const transaction = <T>(operation: Generator<IdentityQuery, T, IdentityResult>) => activeWorkspace() ? workspaceTransaction(operation) : identityTransaction(operation);

export async function updatePromptAtomically(input: { id: string; revision: string; baseRevision: string; updates: Record<string, unknown>; authorEmail: string; note?: string }) {
  return transaction((function* (): Generator<IdentityQuery, { revision: string; versionCreated: boolean }, IdentityResult> {
    const current = (yield { sql: `SELECT * FROM prompts WHERE id=$1 AND deleted_at IS NULL${databaseProvider === 'postgres' ? ' FOR UPDATE' : ''}`, params: [input.id] }).rows[0];
    if (!current) throw new PromptWriteError('missing');
    const revision = promptWriteRevision(current);
    if (revision !== input.revision || revision !== input.baseRevision) throw new PromptWriteError('conflict');
    const updatedAt = new Date(Math.max(Date.now(), (Date.parse(dateToIso(current.updated_at) ?? '') || 0) + 1)).toISOString();
    const changes = fields({ ...input.updates, updatedAt });
    const bodyChanged = input.updates.body !== undefined && input.updates.body !== current.body;
    const changed = yield { sql: `UPDATE prompts SET ${changes.map((field, i) => `"${field.column}"=$${i + 1}`).join(',')} WHERE id=$${changes.length + 1} AND deleted_at IS NULL RETURNING *`, params: [...changes.map(field => field.value), input.id] };
    if (!changed.rows.length) throw new PromptWriteError('missing');
    if (bodyChanged) yield { sql: 'INSERT INTO prompt_versions (prompt_id,version_number,body,note,author_email) SELECT $1,COALESCE(max(version_number),0)+1,$2,$3,$4 FROM prompt_versions WHERE prompt_id=$1', params: [input.id, input.updates.body, input.note || 'Updated content', input.authorEmail] };
    return { revision: promptWriteRevision(changed.rows[0]), versionCreated: bodyChanged };
  })());
}

export async function createPromptAtomically(values: Record<string, unknown>, authorEmail: string) {
  return (await createPromptsAtomically([values], authorEmail))[0];
}

export async function createPromptsAtomically(items: Record<string, unknown>[], authorEmail: string) {
  return transaction((function* (): Generator<IdentityQuery, { id: string }[], IdentityResult> {
    const result: { id: string }[] = [];
    for (const values of items) {
      const data = fields(values);
      const row = (yield { sql: `INSERT INTO prompts (${data.map(field => `"${field.column}"`).join(',')}) VALUES (${data.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, params: data.map(field => field.value) }).rows[0];
      const id = String(row.id);
      yield { sql: 'INSERT INTO prompt_versions (prompt_id,version_number,body,note,author_email) VALUES ($1,1,$2,$3,$4)', params: [id, values.body, 'Initial version', authorEmail] };
      if (values.status === 'published') yield { sql: "INSERT INTO activities (type,actor_email,actor_name,prompt_id,prompt_title,detail) VALUES ('publish',$1,$2,$3,$4,'published a new prompt')", params: [authorEmail, values.authorName, id, values.title] };
      result.push({ id });
    }
    return result;
  })());
}
