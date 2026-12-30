import { listUsableCategories } from '@/lib/category-proposals';
import { translate } from '@/lib/translations';
import { getIdentityPool, getDatabasePool } from '@/lib/db';
import { inCommunity, inWorkspace, type WorkspaceContext } from '@/lib/workspace-context';
import { listWorkspaces, workspaceFor, requireAvailableSeats } from '@/lib/workspaces';
import { workspacePool } from '@/lib/workspace-pools';
import { communityOnlyEnabled } from '@/lib/app-features';
import type { OAuthIdentity } from '@/lib/mcp-oauth';
import { McpToolError, type McpTool } from '@/lib/mcp-tool-types';
import { promptRevision } from '@/lib/mcp-revision';

const text = { type: 'string', minLength: 2, maxLength: 63, pattern: '^[a-z0-9][a-z0-9-]{1,62}$' };
const uuid = { type: 'string', format: 'uuid' };
const page = { limit: { type: 'integer', minimum: 1, maximum: 20 }, cursor: uuid };
export const teamsTools: McpTool[] = [
  { name: 'list_workspaces', description: translate('en', "mcp.tools.list_workspaces.description"), inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  ...[
    { name: 'list_workspace_prompts', description: translate('en', "mcp.tools.list_workspace_prompts.description"), properties: { workspace: text, ...page } },
    { name: 'get_workspace_prompt', description: translate('en', "mcp.tools.get_workspace_prompt.description"), properties: { workspace: text, id: uuid }, required: ['workspace', 'id'] },
    { name: 'list_workspace_teams', description: translate('en', "mcp.tools.list_workspace_teams.description"), properties: { workspace: text } },
    { name: 'list_workspace_categories', description: translate('en', 'McpCategories.teamsListDescription'), properties: { workspace: text, ...page } },
  ].map(t => ({ name: t.name, description: t.description, inputSchema: { type: 'object', properties: t.properties as Record<string, Record<string, unknown>>, required: t.required ?? ['workspace'], additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } })),
];
export async function inMcpWorkspace<T>(identity: OAuthIdentity, slug: string, write: boolean, callback: (context: WorkspaceContext) => Promise<T>): Promise<T> {
  if (communityOnlyEnabled() || !identity.scopes.includes('teams:read')) throw new McpToolError(translate('en', "lib.mcplocalization.teams.access.is.not.authorized"), "lib.mcplocalization.teams.access.is.not.authorized");
  const workspace = await workspaceFor(slug, identity.userId);
  if (!identity.workspaceIds.includes(workspace.id)) throw new McpToolError(translate('en', "lib.mcplocalization.this.workspace.was.not.authorized.for.this.connection"), "lib.mcplocalization.this.workspace.was.not.authorized.for.this.connection");
  if (write) {
    if (workspace.role === 'viewer') throw new McpToolError(translate('en', "lib.mcplocalization.viewer.access.is.read.only"), "lib.mcplocalization.viewer.access.is.read.only");
    if (!['active','trialing'].includes(workspace.subscription_status) && !(workspace.subscription_status === 'configuration_pending' && process.env.NODE_ENV !== 'production')) throw new McpToolError(translate('en', "lib.mcplocalization.an.active.teams.subscription.is.required"), "lib.mcplocalization.an.active.teams.subscription.is.required");
    await requireAvailableSeats(workspace.id);
  }
  const teams = await getIdentityPool().query('SELECT team_id FROM team_memberships WHERE organization_id=$1 AND user_id=$2', [workspace.id, identity.userId]);
  const context: WorkspaceContext = { id: workspace.id, slug, name: workspace.name, role: workspace.role, userId: identity.userId, email: identity.email,
    teamIds: teams.rows.map(r => String(r.team_id)), pool: await workspacePool(workspace.id) };
  return inWorkspace(context, () => callback(context));
}
export async function callTeamsTool(name: string, args: Record<string, unknown>, identity: OAuthIdentity) {
  if (communityOnlyEnabled() || !identity.scopes.includes('teams:read')) throw new McpToolError(translate('en', "lib.mcplocalization.teams.access.is.not.authorized"), "lib.mcplocalization.teams.access.is.not.authorized");
  if (name === 'list_workspaces') return inCommunity(async () => ({ workspaces: (await listWorkspaces(identity.userId))
    .filter(w => w.status === 'active' && identity.workspaceIds.includes(w.id)).map(w => ({ id: w.id, name: w.name, slug: w.slug, role: w.role })) }));
  return inMcpWorkspace(identity, String(args.workspace), false, async context => {
    const pool = getDatabasePool();
    if (name === 'list_workspace_teams') return { teams: (await getIdentityPool().query('SELECT t.id,t.name FROM teams t JOIN team_memberships m ON m.team_id=t.id AND m.organization_id=t.organization_id WHERE t.organization_id=$1 AND m.user_id=$2', [context.id, identity.userId])).rows };
    if (name === 'list_workspace_categories') return listUsableCategories(identity.email, Number(args.limit ?? 20), typeof args.cursor === 'string' ? args.cursor.toLowerCase() : null);
    const readable = `(p.status='published' AND p.visibility='team' OR (p.author_email=$1 AND $2=true AND p.status IN ('draft','published') AND p.visibility IN ('team','private')))`;
    const columns = 'p.id,p.title,p.description,p.body,p.author_name,p.status,p.visibility,p.access_team_id,p.category_id,p.ai_model,p.updated_at,p.variables,p.variable_types,p.variable_options';
    if (name === 'get_workspace_prompt') {
      const r = await pool.query(`SELECT ${columns} FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE p.id=$3 AND ${readable}`, [identity.email, identity.scopes.includes('private:read'), args.id]);
      return r.rows[0] ? { found: true, workspace: context.slug, prompt: { ...r.rows[0], revision: promptRevision(r.rows[0]) } } : { found: false };
    }
    const limit = Number(args.limit ?? 10);
    const r = await pool.query(`SELECT ${columns} FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p WHERE ${readable} AND ($3::text IS NULL OR CAST(p.id AS text)<$3) ORDER BY p.id DESC LIMIT $4`,
      [identity.email, identity.scopes.includes('private:read'), args.cursor ?? null, limit + 1]);
    return { workspace: context.slug, prompts: r.rows.slice(0, limit), nextCursor: r.rows.length > limit ? r.rows[limit - 1].id : null };
  });
}
