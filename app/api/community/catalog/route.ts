import { publicIdentityJson } from '@/lib/public-identity';
import { applyDisplayNames } from '@/lib/display-names';
import { getIdentityPool } from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth/session';
import { ensureWorkspaces, workspaceFailure } from '@/lib/workspaces';
import { ensureSeeded } from '@/lib/seed';
export async function GET(req: Request) {
  try {
    await ensureWorkspaces(); await ensureSeeded();
    const search = new URL(req.url).searchParams.get('search')?.trim().slice(0, 200) ?? '';
    const user = await getSessionFromRequest(req);
    const result = await getIdentityPool().query(`SELECT p.id,p.title,p.description,p.author_name,p.author_email,p.status,p.visibility,COALESCE(r.reuse_allowed,0) AS reuse_allowed
      FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p LEFT JOIN prompt_reuse_permissions r ON r.prompt_id=p.id
      WHERE p.status='published' AND p.visibility='team' AND (lower(p.title) LIKE $1 OR lower(p.description) LIKE $1)
      ORDER BY p.created_at DESC LIMIT 60`, [`%${search.toLowerCase()}%`]);
    return publicIdentityJson(req, { prompts: (await applyDisplayNames(result.rows, 'author_email', 'author_name')).map(row => ({ id: row.id, title: row.title, description: row.description, authorName: row.author_name, authorEmail: row.author_email, status: row.status, visibility: row.visibility, reuseAllowed: Boolean(row.reuse_allowed) || user?.email === row.author_email })) }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) { return workspaceFailure(error, req); }
}
