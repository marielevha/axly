import { identity, readWorkspaceInput, workspaceFailure } from '@/lib/workspaces';
import { importCommunityPrompt } from '@/lib/workspace-transfer';
export async function POST(req: Request, { params }: { params: Promise<{ workspace: string }> }) { try { const user = await identity(req), { workspace } = await params; return Response.json(await importCommunityPrompt(workspace, user, await readWorkspaceInput(req)), { status: 201 }); } catch (error) { return workspaceFailure(error, req); } }
