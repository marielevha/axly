import { createWorkspace, identity, plans, listWorkspaces, readWorkspaceInput, workspaceFailure } from '@/lib/workspaces';
import type { PlanKey } from '@/lib/workspace-types';
import { mcpLanguage } from '@/lib/mcp-localization';
import { isWorkspaceSlugConflict } from '@/lib/workspace-slug-availability';
import { translate } from '@/lib/translations';
export async function GET(req: Request) {
  try { const user = await identity(req); return Response.json({ workspaces: await listWorkspaces(user.id), plans: await plans() }, { headers: { 'cache-control': 'no-store' } }); }
  catch (error) { return workspaceFailure(error, req); }
}
export async function POST(req: Request) {
  try {
    const user = await identity(req), body = await readWorkspaceInput(req);
    const workspace = await createWorkspace({ id: user.id, email: user.email }, { name: String(body.name ?? ''), slug: String(body.slug ?? ''), plan: body.plan as PlanKey, logo: typeof body.logo === 'string' ? body.logo : null, accent: typeof body.accent === 'string' ? body.accent : undefined }, mcpLanguage(req));
    return Response.json({ workspace }, { status: 201 });
  } catch (error) {
    if (isWorkspaceSlugConflict(error)) return Response.json({ error: translate(mcpLanguage(req), 'workspace.slug.taken'), code: 'workspace_slug_taken' }, { status: 409, headers: { 'cache-control': 'no-store' } });
    return workspaceFailure(error, req);
  }
}
