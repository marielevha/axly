import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { paddleClient, processPaddleInbox } from '@/lib/paddle-billing';
import { workspaceFailure, ensureWorkspaces } from '@/lib/workspaces';
import { paddleConfiguration } from '@/lib/paddle-config';
import { getIdentityPool } from '@/lib/db';
import { after } from 'next/server';
export const runtime = 'nodejs';
export async function POST(req: Request) {
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!secret) return Response.json({error:translate(mcpLanguage(req), "api.paddle.webhookMissing")},{status:503});
  const reader = req.body?.getReader();
  if (!reader) return new Response(null,{status:400});
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 1000000) { await reader.cancel(); return new Response(null,{status:413}); } chunks.push(part.value); }
  let event;
  try { event = await paddleClient().webhooks.unmarshal(Buffer.concat(chunks).toString('utf8'),secret,req.headers.get('paddle-signature') ?? ''); }
  catch { return Response.json({error:translate(mcpLanguage(req), "api.paddle.signatureInvalid")},{status:400}); }
  // SDK verifies the raw body. Keep Paddle's snake_case payload for the REST-based handlers.
  try {
    const payload = Buffer.concat(chunks).toString('utf8'), raw = JSON.parse(payload);
    if (!/^evt_[a-z0-9]+$/.test(raw.event_id ?? '')) return new Response(null,{status:400});
    await ensureWorkspaces(); const at = new Date().toISOString();
    // Keep only delivery identifiers. Customer/payment details are fetched server-side when needed.
    const minimal = JSON.stringify({event_id:raw.event_id,event_type:raw.event_type,occurred_at:raw.occurred_at,data:{id:raw.data?.id}});
    await getIdentityPool().query("INSERT INTO paddle_webhook_inbox(id,environment,payload,status,created_at,updated_at) VALUES ($1,$2,$3,'pending',$4,$4) ON CONFLICT(id) DO NOTHING",[raw.event_id,paddleConfiguration().environment,minimal,at]);
    after(async () => { await processPaddleInbox(); });
    return Response.json({received:true});
  }
  catch (error) { return workspaceFailure(error, req); }
}
