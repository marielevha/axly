import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { identity, requireAvailableSeats, workspaceFor, WorkspaceError, workspaceFailure } from '@/lib/workspaces';
import { isSameOrigin } from '@/lib/request-origin';
import { getIdentityPool, getDatabasePool } from '@/lib/db';
import { workspacePool } from '@/lib/workspace-pools';
import { inWorkspace } from '@/lib/workspace-context';
import { scopedRoutes } from '@/lib/workspace-route-map';
import { canExportWorkspaceCsv } from '@/lib/workspace-plans';
import { promptWriteRevision } from '@/lib/prompt-write';

export async function dispatchWorkspace(req: Request, slug: string, path: string[]): Promise<Response> {
  try {
    const user = await identity(req), workspace = await workspaceFor(slug, user.id);
    if (!['GET','HEAD'].includes(req.method) && !isSameOrigin(req)) throw new WorkspaceError(translate('fr', "auth.errors.origin"), 403, "auth.errors.origin");
    if (workspace.role === 'viewer' && !['GET','HEAD'].includes(req.method)) throw new WorkspaceError(translate('fr', "server.messages.the.viewer.role.is.limited.to.read.only.access"), 403, "server.messages.the.viewer.role.is.limited.to.read.only.access");
    if (!['GET','HEAD'].includes(req.method)) await requireAvailableSeats(workspace.id);
    const commercialAccess = ['active','trialing'].includes(workspace.subscription_status) || (billingProvider() === 'stripe' && workspace.subscription_status === 'configuration_pending' && process.env.NODE_ENV !== 'production');
    if (!commercialAccess && !['GET','HEAD'].includes(req.method)) throw new WorkspaceError(translate('fr', "server.messages.activate.a.teams.subscription.to.publish.in.this.workspace"), 402, "server.messages.activate.a.teams.subscription.to.publish.in.this.workspace");
    if (workspace.plan_key === 'starter' && ['studio','analytics','collections'].includes(path[0])) throw new WorkspaceError(translate('fr', "server.messages.this.feature.requires.a.team.plan"), 402, "server.messages.this.feature.requires.a.team.plan");
    if (path[0] === 'studio' && !['owner','admin'].includes(workspace.role)) throw new WorkspaceError(translate('fr', "server.messages.private.badge.studio.is.restricted.to.workspace.administrators"), 403, "server.messages.private.badge.studio.is.restricted.to.workspace.administrators");
    if (new URL(req.url).searchParams.get('format') === 'csv' && !canExportWorkspaceCsv(workspace.plan_key)) throw new WorkspaceError(translate('fr', "server.messages.exports.require.a.team.plan"), 402, "server.messages.exports.require.a.team.plan");
    const route = scopedRoutes.find(route => route.parts.length === path.length && route.parts.every((part, index) => part.startsWith(':') || part === path[index]));
    if (!route) throw new WorkspaceError(translate('fr', "server.messages.resource.not.found"), 404, "server.messages.resource.not.found");
    const params = Object.fromEntries(route.parts.flatMap((part, index) => part.startsWith(':') ? [[part.slice(1), path[index]]] : []));
    const teamRows = await getIdentityPool().query('SELECT team_id FROM team_memberships WHERE organization_id=$1 AND user_id=$2', [workspace.id, user.id]);
    const teamIds = teamRows.rows.map(row => String(row.team_id));
    const rankingTeamId = new URL(req.url).searchParams.get('teamId');
    if (rankingTeamId && !teamIds.includes(rankingTeamId)) throw new WorkspaceError(translate('fr', "server.messages.this.team.is.not.accessible.to.you"), 403, "server.messages.this.team.is.not.accessible.to.you");
    const pool = await workspacePool(workspace.id);
    return await inWorkspace({ id: workspace.id, slug, name: workspace.name, role: workspace.role, userId: user.id, email: user.email, teamIds, pool, rankingTeamId }, async () => {
      const resourceId = params.id;
      if (resourceId && path[0] === 'prompts') {
        const prompt = await getDatabasePool().query('SELECT id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id=$1', [resourceId]);
        if (!prompt.rows.length) throw new WorkspaceError(translate('fr', "prompts.id.copy.prompt.not.found"), 404, "prompts.id.copy.prompt.not.found");
      }
      if (resourceId && path[0] === 'comments') {
        const comment = await getDatabasePool().query('SELECT id FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) comments WHERE id=$1', [resourceId]);
        if (!comment.rows.length) throw new WorkspaceError(translate('fr', "comments.id.comment.not.found"), 404, "comments.id.comment.not.found");
      }
      let body: Record<string, unknown> | undefined;
      if (['POST','PATCH','PUT'].includes(req.method)) {
        try { const value: unknown = await req.clone().json(); if (value && typeof value === 'object' && !Array.isArray(value)) body = value as Record<string, unknown>; } catch { /* Existing handlers validate malformed bodies. */ }
      }
      if (path[0] === 'trash' && body?.kind === 'collection' && workspace.plan_key === 'starter') throw new WorkspaceError(translate('fr', "server.messages.this.feature.requires.a.team.plan"), 402, "server.messages.this.feature.requires.a.team.plan");
      const targetTeam = body?.accessTeamId;
      if (targetTeam && (typeof targetTeam !== 'string' || !teamIds.includes(targetTeam))) throw new WorkspaceError(translate('fr', "lib.mcplocalization.you.must.belong.to.the.selected.team"), 403, "lib.mcplocalization.you.must.belong.to.the.selected.team");
      if (body && resourceId && path[0] === 'prompts' && Object.prototype.hasOwnProperty.call(body, 'accessTeamId')) {
        const owner = (await getDatabasePool().query('SELECT author_email FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id=$1', [resourceId])).rows[0];
        if (owner?.author_email !== user.email) throw new WorkspaceError(translate('fr', "server.messages.only.the.author.can.change.the.sharing.scope"), 403, "server.messages.only.the.author.can.change.the.sharing.scope");
      }
      if (body?.userEmail && path[0] === 'studio') {
        const member = await getIdentityPool().query("SELECT u.id FROM organization_memberships m JOIN internal_users u ON u.id=m.user_id WHERE m.organization_id=$1 AND u.email=$2 AND m.status='active'", [workspace.id, body.userEmail]);
        if (!member.rows.length) throw new WorkspaceError(translate('fr', "server.messages.this.recipient.does.not.belong.to.the.workspace"), 403, "server.messages.this.recipient.does.not.belong.to.the.workspace");
      }
      if (body && path[0] === 'collections') {
        const ids = [...(Array.isArray(body.promptIds) ? body.promptIds : []), ...(body.promptId ? [body.promptId] : [])];
        for (const id of ids) if (typeof id !== 'string' || !(await getDatabasePool().query('SELECT id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id=$1', [id])).rows.length) throw new WorkspaceError(translate('fr', "server.messages.prompt.inaccessible"), 404, "server.messages.prompt.inaccessible");
      }
      const module = await route.load();
      const handler = (module as Record<string, unknown>)[req.method] as ((req: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>) | undefined;
      if (!handler) return Response.json({ error: translate(mcpLanguage(req), 'api.methodNotAllowed') }, { status: 405 });
      const createWithTeam = Boolean(targetTeam && path.length === 1 && path[0] === 'prompts' && req.method === 'POST');
      const handlerRequest = createWithTeam ? new Request(req.url, { method: req.method, headers: req.headers, body: JSON.stringify({ ...body, status: 'draft' }) }) : req;
      const response = await handler(handlerRequest, { params: Promise.resolve(params) });
      if (response.ok && req.method === 'POST' && path.length === 1 && path[0] === 'prompts' && body && Object.prototype.hasOwnProperty.call(body, 'accessTeamId')) {
        const id = resourceId ?? (await response.clone().json()).id;
        const existing = (await getDatabasePool().query('SELECT author_email FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id=$1', [id])).rows[0];
        if (existing?.author_email !== user.email) throw new WorkspaceError(translate('fr', "server.messages.only.the.author.can.change.the.sharing.scope"), 403, "server.messages.only.the.author.can.change.the.sharing.scope");
        await getDatabasePool().query('UPDATE prompts SET access_team_id=$1 WHERE id=$2 AND deleted_at IS NULL', [targetTeam || null, id]);
        if (createWithTeam && body.status === 'published') {
          const promptRoute = scopedRoutes.find(r => r.parts.join('/') === 'prompts/:id')!;
          const edit = await promptRoute.load() as { PATCH: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response> };
          const current = (await getDatabasePool().query('SELECT * FROM prompts WHERE id=$1 AND deleted_at IS NULL', [id])).rows[0];
          const published = await edit.PATCH(new Request(req.url, { method: 'PATCH', headers: req.headers, body: JSON.stringify({ status: 'published', revision: promptWriteRevision(current) }) }), { params: Promise.resolve({ id }) });
          if (!published.ok) return published;
        }
      }
      return response;
    });
  } catch (error) { return workspaceFailure(error, req); }
}
import { billingProvider } from '@/lib/billing-provider';
