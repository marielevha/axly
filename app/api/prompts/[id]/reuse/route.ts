import { getIdentityPool } from '@/lib/db';
import { identity, ensureWorkspaces, readWorkspaceInput, WorkspaceError, workspaceFailure } from '@/lib/workspaces';
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { await ensureWorkspaces(); const { id } = await params; const result = await getIdentityPool().query("SELECT p.id,COALESCE(r.reuse_allowed,0) AS allowed FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p LEFT JOIN prompt_reuse_permissions r ON r.prompt_id=p.id WHERE p.id=$1 AND p.status='published' AND p.visibility='team'", [id]); if (!result.rows.length) throw new WorkspaceError('Prompt public introuvable.', 404); return Response.json({ allowed: Boolean(result.rows[0].allowed) }, { headers: { 'cache-control': 'no-store' } }); }
  catch (error) { return workspaceFailure(error); }
}
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await identity(req), body = await readWorkspaceInput(req), { id } = await params;
    await ensureWorkspaces();
    const prompt = (await getIdentityPool().query("SELECT author_email FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id=$1 AND status='published' AND visibility='team'", [id])).rows[0];
    if (!prompt || prompt.author_email !== user.email) throw new WorkspaceError('Seul l’auteur d’un prompt public peut autoriser sa réutilisation.', 403);
    if (typeof body.allowed !== 'boolean') throw new WorkspaceError('Autorisation invalide.');
    await getIdentityPool().query('INSERT INTO prompt_reuse_permissions (prompt_id,reuse_allowed,updated_at) VALUES ($1,$2,$3) ON CONFLICT(prompt_id) DO UPDATE SET reuse_allowed=excluded.reuse_allowed,updated_at=excluded.updated_at', [id, body.allowed ? 1 : 0, new Date().toISOString()]);
    return Response.json({ allowed: body.allowed });
  } catch (error) { return workspaceFailure(error); }
}
