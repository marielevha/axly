import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { identity, workspaceFailure } from '@/lib/workspaces';
import { transferContext } from '@/lib/workspace-transfer';
import { inWorkspace } from '@/lib/workspace-context';
import { getDatabasePool } from '@/lib/db';
export async function GET(req: Request, { params }: { params: Promise<{ workspace: string; id: string }> }) {
  try { const user = await identity(req), value = await params, { context } = await transferContext(value.workspace, user, true); return await inWorkspace(context, async () => { const prompt = await getDatabasePool().query('SELECT id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id=$1', [value.id]); if (!prompt.rows.length) return Response.json({ error: translate(mcpLanguage(req), "server.messages.prompt.inaccessible") }, { status: 404 }); try { const result = await getDatabasePool().query('SELECT source_prompt_id,source_author_name,source_author_email,imported_at FROM prompt_provenance WHERE prompt_id=$1', [value.id]); return Response.json({ provenance: result.rows[0] ?? null }, { headers: { 'cache-control': 'no-store' } }); } catch { return Response.json({ provenance: null }); } }); }
  catch (error) { return workspaceFailure(error, req); }
}
