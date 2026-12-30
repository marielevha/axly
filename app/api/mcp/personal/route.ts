import { translate } from '@/lib/translations';
import { handleMcp } from '@/lib/mcp-http';
import { bearerIdentity, oauthOrigin } from '@/lib/mcp-oauth';
import { callAuthorizedTool, authorizedToolAllowed, authorizedTools } from '@/lib/mcp-authorized';
import { mcpLanguage, mcpText, oauthDescription } from '@/lib/mcp-localization';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function handle(req: Request) {
  const lang = mcpLanguage(req);
  try {
    const origin = oauthOrigin();
    if (req.headers.has('origin') && req.headers.get('origin') !== origin) return Response.json({ error: mcpText(translate('en', "lib.mailhttp.origin.refused"), lang) }, { status: 403 });
    const identity = await bearerIdentity(req);
    if (!identity) return Response.json({ error: 'invalid_token', error_description: oauthDescription('invalid_token', lang) }, { status: 401, headers: {
      'cache-control': 'no-store', 'WWW-Authenticate': `Bearer error="invalid_token", resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp/personal"`,
    } });
    const response = await handleMcp(req, (name, args) => callAuthorizedTool(name, args, identity), { tools: authorizedTools, allowed: name => authorizedToolAllowed(name, identity), serverName: 'axly-authorized' });
    if (response.status === 403) response.headers.set('WWW-Authenticate', 'Bearer error="insufficient_scope"');
    return response;
  } catch { return Response.json({ error: mcpText(translate('en', "lib.mcplocalization.service.temporarily.unavailable"), lang) }, { status: 503, headers: { 'cache-control': 'no-store' } }); }
}
export const POST = handle;
export const GET = handle;
export const DELETE = handle;
