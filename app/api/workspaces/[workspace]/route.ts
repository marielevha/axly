import { identity, workspaceFor, readWorkspaceInput, workspaceFailure } from '@/lib/workspaces';
import { workspaceOverview, mutateWorkspace } from '@/lib/workspace-actions';
type Context = { params: Promise<{ workspace: string }> };
export async function GET(req: Request, { params }: Context) {
  try { const user = await identity(req), { workspace: slug } = await params; const workspace = await workspaceFor(slug, user.id); return Response.json(await workspaceOverview(workspace,user.id), { headers: { 'cache-control': 'no-store' } }); }
  catch (error) { return workspaceFailure(error, req); }
}
export async function POST(req: Request, { params }: Context) {
  try { const user = await identity(req), { workspace: slug } = await params; const workspace = await workspaceFor(slug, user.id); return Response.json(await mutateWorkspace(req, { id: user.id, email: user.email }, workspace, await readWorkspaceInput(req))); }
  catch (error) { return workspaceFailure(error, req); }
}
