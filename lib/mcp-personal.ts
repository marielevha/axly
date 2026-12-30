import { listUsableCategories } from '@/lib/category-proposals';
import { translate } from '@/lib/translations';
import { getIdentityPool } from '@/lib/db';
import { inCommunity } from '@/lib/workspace-context';
import type { OAuthIdentity } from '@/lib/mcp-oauth';
import { communityTools } from '@/lib/mcp-community';
import { promptRevision } from '@/lib/mcp-revision';

const bounded = { type: 'integer', minimum: 1, maximum: 20 };
const id = { type: 'string', format: 'uuid' };
const paging = { limit: bounded, cursor: id };
export const personalTools = [
  { name: 'list_categories', description: translate('en', 'McpCategories.listDescription'), scope: 'prompts:read', properties: paging },
  { name: 'list_my_prompts', description: translate('en', "mcp.tools.list_my_prompts.description"), scope: 'prompts:read', properties: paging },
  { name: 'get_my_prompt', description: translate('en', "mcp.tools.get_my_prompt.description"), scope: 'prompts:read', properties: { id }, required: ['id'] },
  { name: 'list_my_favorites', description: translate('en', "mcp.tools.list_my_favorites.description"), scope: 'favorites:read', properties: paging },
  { name: 'list_my_collections', description: translate('en', "mcp.tools.list_my_collections.description"), scope: 'collections:read', properties: paging },
  { name: 'get_my_collection', description: translate('en', "mcp.tools.get_my_collection.description"), scope: 'collections:read', properties: { id, ...paging }, required: ['id'] },
];
export const personalToolDefinitions = personalTools.map(t => ({ name: t.name, description: t.description,
  inputSchema: { type: 'object', properties: t.properties, required: t.required ?? [], additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
})) as typeof communityTools;
export function personalToolAllowed(name: string, identity: OAuthIdentity): boolean {
  if (name === 'list_categories') return identity.scopes.some(scope => ['prompts:read','prompts:write','categories:propose'].includes(scope));
  const tool = personalTools.find(t => t.name === name);
  return !!tool && identity.scopes.includes(tool.scope);
}
export async function callPersonalTool(name: string, args: Record<string, unknown>, identity: OAuthIdentity) {
  if (!personalToolAllowed(name, identity)) throw new Error(translate('en', "lib.mcplocalization.insufficient.scope"));
  return inCommunity(async () => {
    const pool = getIdentityPool();
    if (name === 'list_categories') return listUsableCategories(identity.email, Number(args.limit ?? 20), typeof args.cursor === 'string' ? args.cursor.toLowerCase() : null);
    const email = identity.email, privateAllowed = identity.scopes.includes('private:read');
    const limit = Number(args.limit ?? 10);
    const cursor = typeof args.cursor === 'string' ? args.cursor.toLowerCase() : null;
    const page = (rows: Record<string, unknown>[]) => ({ items: rows.slice(0, limit), nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null });
    const readable = `(p.status='published' AND p.visibility='team' OR (p.author_email=$1 AND $2=true AND p.status IN ('published','draft') AND p.visibility IN ('team','private')))`;
    const columns = 'p.id,p.title,p.description,p.body,p.author_name,p.variables,p.variable_types,p.variable_options,p.status,p.visibility,p.updated_at,p.category_id,p.ai_model';
    if (name === 'list_my_collections') {
      const r = await pool.query('SELECT id,name,description,is_shared FROM (SELECT * FROM collections WHERE deleted_at IS NULL) collections WHERE owner_email=$1 AND ($3::text IS NULL OR CAST(id AS text)<$3) ORDER BY id DESC LIMIT $2', [email, limit + 1, cursor]);
      const result = page(r.rows); return { collections: result.items, nextCursor: result.nextCursor };
    }
    if (name === 'get_my_collection') {
      const c = await pool.query('SELECT id,name,description,is_shared FROM (SELECT * FROM collections WHERE deleted_at IS NULL) collections WHERE owner_email=$1 AND id=$2', [email, args.id]);
      if (!c.rows[0]) return { found: false };
      const r = await pool.query(`SELECT ${columns} FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p JOIN (SELECT * FROM collection_prompts WHERE collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL) AND prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) cp ON cp.prompt_id=p.id JOIN (SELECT * FROM collections WHERE deleted_at IS NULL) c ON c.id=cp.collection_id
        WHERE c.owner_email=$1 AND c.id=$3 AND ${readable} AND ($5::text IS NULL OR CAST(p.id AS text)<$5) ORDER BY p.id DESC LIMIT $4`, [email, privateAllowed, args.id, limit + 1, cursor]);
      const result = page(r.rows); return { found: true, collection: c.rows[0], prompts: result.items, nextCursor: result.nextCursor };
    }
    if (name === 'get_my_prompt') {
      const r = await pool.query(`SELECT ${columns} FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.author_email=$1 AND ${readable} AND p.id=$3`, [email, privateAllowed, args.id]);
      return r.rows[0] ? { found: true, prompt: { ...r.rows[0], revision: promptRevision(r.rows[0]) } } : { found: false };
    }
    const r = name === 'list_my_favorites'
      ? await pool.query(`SELECT ${columns} FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p JOIN (SELECT * FROM favorites WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) f ON f.prompt_id=p.id WHERE f.user_email=$1 AND ${readable} AND ($4::text IS NULL OR CAST(p.id AS text)<$4) ORDER BY p.id DESC LIMIT $3`, [email, privateAllowed, limit + 1, cursor])
      : await pool.query(`SELECT ${columns} FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.author_email=$1 AND ${readable} AND ($4::text IS NULL OR CAST(p.id AS text)<$4) ORDER BY p.id DESC LIMIT $3`, [email, privateAllowed, limit + 1, cursor]);
    const result = page(r.rows); return { prompts: result.items, nextCursor: result.nextCursor };
  });
}
