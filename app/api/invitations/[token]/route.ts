import { ensureWorkspaces, identity, readWorkspaceInput, workspaceFailure } from '@/lib/workspaces';
import { acceptInvitation, invitationInfo } from '@/lib/workspace-actions';
type Context = { params: Promise<{ token: string }> };
export async function GET(req: Request, { params }: Context) {
  try { await ensureWorkspaces(); const { token } = await params; const info = await invitationInfo(token); return Response.json({ name: info.name, expiresAt: info.expires_at, emailHint: String(info.email).replace(/^(.).*(@.*)$/, '$1***$2') }, { headers: { 'cache-control': 'no-store' } }); }
  catch (error) { return workspaceFailure(error, req); }
}
export async function POST(req: Request, { params }: Context) {
  try { await readWorkspaceInput(req); await ensureWorkspaces(); const user = await identity(req), { token } = await params; return Response.json({ workspace: await acceptInvitation(token, { id: user.id, email: user.email }) }); }
  catch (error) { return workspaceFailure(error, req); }
}
