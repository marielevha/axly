import { translate } from '@/lib/translations';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { getPromptById, getRandomPrompt, getTopPrompts, listPrompts } from '@/lib/queries';
import { inCommunity } from '@/lib/workspace-context';
import type { Prompt } from '@/lib/types';
import type { McpTool } from '@/lib/mcp-tool-types';

const string = { type: 'string', minLength: 1, maxLength: 200 };
const filters = { category: string, model: string };
const limit = { type: 'integer', minimum: 1, maximum: 20, default: 10 };
export const communityTools = [
  ['search_prompts', translate('en', "mcp.tools.search_prompts.description"), { query: string, ...filters, limit }],
  ['get_prompt', translate('en', "mcp.tools.get_prompt.description"), { id: { type: 'string', format: 'uuid' } }, ['id']],
  ['list_categories', translate('en', 'McpCategories.listDescription'), {}],
  ['get_top_prompts', translate('en', "mcp.tools.get_top_prompts.description"), { scope: { type: 'string', enum: ['all', 'month', "copies"] }, category: string, limit }],
  ['get_random_prompt', translate('en', "mcp.tools.get_random_prompt.description"), {}],
].map(([name, description, properties, required]) => ({
  name, description, inputSchema: { type: 'object', properties, required: required ?? [], additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: name !== 'get_random_prompt', openWorldHint: false },
})) as McpTool[];

export class McpArgumentsError extends Error {}
export function validateTool(name: string, args: unknown, tools: McpTool[] = communityTools): Record<string, unknown> {
  const tool = tools.find(t => t.name === name);
  if (!tool) throw new McpArgumentsError(translate('en', "lib.mcplocalization.unknown.tool"));
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new McpArgumentsError(translate('en', "lib.mcplocalization.arguments.must.be.an.object"));
  const a = args as Record<string, unknown>;
  const properties = tool.inputSchema.properties as Record<string, Record<string, unknown>>;
  for (const key of Object.keys(a)) {
    const schema = properties[key]; const value = a[key];
    if (!Object.hasOwn(properties, key)) throw new McpArgumentsError(translate('en', "lib.mcplocalization.unsupported.argument"));
    if (schema.type === 'integer') {
      if (!Number.isInteger(value) || Number(value) < Number(schema.minimum ?? 1) || Number(value) > Number(schema.maximum ?? 20)) throw new McpArgumentsError(translate('en', "lib.mcplocalization.invalid.integer.argument"));
    } else if (typeof value !== 'string' || !value.trim() || value.length > Number(schema.maxLength ?? 200) ||
      (Array.isArray(schema.enum) && !schema.enum.includes(value)) ||
      (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) ||
      (schema.format === 'uuid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))) {
      throw new McpArgumentsError(translate('en', "lib.mcplocalization.invalid.argument"));
    }
  }
  for (const key of tool.inputSchema.required as string[]) if (!(key in a)) throw new McpArgumentsError(translate('en', "lib.mcplocalization.missing.required.argument"));
  return a;
}

function publicPrompt(p: Prompt | null): p is Prompt {
  return !!p && p.contentScope === 'community' && !p.organizationId && p.visibility === 'team' && p.status === 'published';
}
function present(p: Prompt, detail = false) {
  // Explicit allowlist: never serialize email addresses or personal viewer state.
  return { id: p.id, title: p.title, description: p.description, author: { name: p.authorName },
    category: p.categorySlug, model: p.aiModel, tags: p.tags, score: p.score,
    reviewCount: p.reviewCount, copyCount: p.copyCount, path: `/prompts/${p.id}`,
    ...(detail ? { body: p.body, variables: p.variables, variableTypes: p.variableTypes, variableOptions: p.variableOptions } : {}) };
}

export async function callCommunityTool(name: string, a: Record<string, unknown>): Promise<unknown> {
  // Never inherit a Teams context or use the caller's cookies, role or identity.
  return inCommunity(async () => {
    if (name === 'list_categories') {
      const result = await db.execute(sql`SELECT id, name, slug, description, icon FROM categories WHERE status='approved' ORDER BY name LIMIT 500`);
      return { categories: result.rows };
    }
    if (name === 'get_prompt') {
      const p = await getPromptById(String(a.id), null);
      if (!publicPrompt(p)) return { found: false };
      const versions = await db.execute<{ version_number: number }>(sql`SELECT v.version_number FROM (SELECT * FROM prompt_versions WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) v JOIN (SELECT * FROM prompts WHERE deleted_at IS NULL) p ON p.id=v.prompt_id WHERE p.id=${p.id} AND p.status='published' AND p.visibility='team' ORDER BY v.version_number DESC LIMIT 1`);
      return { found: true, prompt: { ...present(p, true), version: versions.rows[0]?.version_number ?? null } };
    }
    if (name === 'get_random_prompt') {
      const p = await getRandomPrompt(null);
      return { prompt: publicPrompt(p) ? present(p, true) : null };
    }
    const items = name === 'get_top_prompts'
      ? await getTopPrompts((a.scope ?? 'all') as 'all' | 'month' | 'copies', a.category as string ?? null, null, Number(a.limit ?? 10))
      : await listPrompts({ search: a.query as string | undefined, categorySlug: a.category as string | undefined,
        aiModel: a.model as string | undefined, limit: Number(a.limit ?? 10), viewerEmail: null });
    return { prompts: items.filter(publicPrompt).map(p => present(p)) };
  });
}
