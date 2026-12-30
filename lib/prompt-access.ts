import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { getDatabasePool } from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth/session';
/** Shared by direct Community routes and the Teams dispatcher: children inherit parent visibility. */
export async function promptAccessResponse(req: Request, id: string, comment = false): Promise<Response | null> {
  const user = await getSessionFromRequest(req);
  const sql = `SELECT p.id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p ${comment ? 'JOIN (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c ON c.prompt_id=p.id' : ''}
    WHERE ${comment ? 'c.id' : 'p.id'}=$1 AND (p.author_email=$2 OR (p.status='published' AND p.visibility='team'))`;
  const result = await getDatabasePool().query(sql, [id, user?.email ?? '']);
  return result.rows.length ? null : Response.json({ error: translate(mcpLanguage(req), 'server.messages.resource.not.found') }, { status: 404 });
}
