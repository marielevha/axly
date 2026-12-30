import { identity, workspaceFor, readWorkspaceInput, workspaceFailure } from '@/lib/workspaces';
import { openBilling } from '@/lib/workspace-billing';
export async function POST(req: Request, { params }: { params: Promise<{ workspace: string }> }) {
  try { const user = await identity(req), { workspace: slug } = await params; return Response.json(await openBilling(req, await workspaceFor(slug, user.id), { id: user.id, email: user.email, name: user.name }, await readWorkspaceInput(req))); }
  catch (error) { return workspaceFailure(error, req); }
}
