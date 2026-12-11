import { oauthUser, oauthOrigin, OAuthError } from '@/lib/mcp-oauth';
import { previewAction, decideAction } from '@/lib/mcp-actions';
import { McpToolError } from '@/lib/mcp-tool-types';
import { mcpLanguage, mcpText, oauthDescription, localizeMcpFeedback } from '@/lib/mcp-localization';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
async function handle(req: Request, context: Context) {
  const lang = mcpLanguage(req);
  const headers = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };
  try {
    const user = await oauthUser(req), { id } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'Action introuvable.' }, { status: 404, headers });
    if (req.method === 'GET') return Response.json(localizeMcpFeedback(await previewAction(id, user.sub), lang), { headers });
    if (req.headers.get('origin') !== oauthOrigin()) return Response.json({ error: 'Origine refusée.' }, { status: 403, headers });
    const reader = req.body?.getReader(); if (!reader) return Response.json({ error: 'Requête invalide.' }, { status: 400, headers });
    const parts: Uint8Array[] = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength; if (size > 1000) { await reader.cancel(); return Response.json({ error: 'Requête invalide.' }, { status: 413, headers }); }
      parts.push(value);
    }
    const text = Buffer.concat(parts).toString('utf8');
    let body; try { body = JSON.parse(text); } catch { return Response.json({ error: 'Requête invalide.' }, { status: 400, headers }); }
    return Response.json(await decideAction(id, user.sub, String(body?.decision)), { headers });
  } catch (e) { return Response.json({ error: e instanceof McpToolError ? mcpText(e.message, lang) : e instanceof OAuthError ? oauthDescription(e.code, lang) : lang === 'fr' ? 'Opération indisponible. Vérifiez le résultat dans Axly avant toute nouvelle action.' : 'Operation unavailable. Check the result in Axly before preparing another action.' }, { status: e instanceof OAuthError ? e.status : e instanceof McpToolError ? 409 : 503, headers }); }
}
export const GET = handle;
export const POST = handle;
