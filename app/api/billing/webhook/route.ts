import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { verifyStripeSignature, consumeStripeEvent } from '@/lib/workspace-billing';
import { ensureWorkspaces, workspaceFailure, WorkspaceError } from '@/lib/workspaces';
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: translate(mcpLanguage(req), "api.billing.missing") }, { status: 503 });
  if (Number(req.headers.get('content-length') ?? 0) > 1000000) return new Response(null, { status: 413 });
  try {
    const reader = req.body?.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    if (!reader) throw new WorkspaceError(translate('fr', "server.messages.empty.event"), 400, "server.messages.empty.event");
    while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 1000000) { await reader.cancel(); throw new WorkspaceError(translate('fr', "server.messages.event.too.large"), 413, "server.messages.event.too.large"); } chunks.push(part.value); }
    const raw = Buffer.concat(chunks);
    if (!verifyStripeSignature(raw, req.headers.get('stripe-signature'), secret)) return Response.json({ error: translate(mcpLanguage(req), "api.signatureInvalid") }, { status: 400 });
    let event; try { event = JSON.parse(raw.toString('utf8')); } catch { throw new WorkspaceError(translate('fr', "server.messages.invalid.json"), 400, "server.messages.invalid.json"); }
    if (!event || typeof event !== 'object' || Array.isArray(event)) throw new WorkspaceError(translate('fr', "api.eventInvalid"), 400, "api.eventInvalid");
    await ensureWorkspaces(); await consumeStripeEvent(event); return Response.json({ received: true });
  }
  catch (error) { return workspaceFailure(error, req); }
}
