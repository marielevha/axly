import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { after } from 'next/server';
import { verifyCreemSignature, minimalCreemEvent, processCreemInbox } from '@/lib/creem-billing';
import { creemConfiguration } from '@/lib/creem-config';
import { ensureWorkspaces, workspaceFailure } from '@/lib/workspaces';
import { getIdentityPool } from '@/lib/db';
export const runtime = 'nodejs';
export async function POST(req: Request) {
  const secret = process.env.CREEM_WEBHOOK_SECRET;
  if (!secret) return Response.json({error:translate(mcpLanguage(req), "api.creem.webhookMissing")},{status:503});
  const reader = req.body?.getReader(); if (!reader) return new Response(null,{status:400});
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const part = await reader.read(); if (part.done) break;
    size += part.value.byteLength;
    if (size > 1000000) { await reader.cancel(); return new Response(null,{status:413}); }
    chunks.push(part.value);
  }
  const body = Buffer.concat(chunks);
  if (!verifyCreemSignature(body,req.headers.get('creem-signature'),secret)) return Response.json({error:translate(mcpLanguage(req), "api.signatureInvalid")},{status:400});
  let event;
  try { event = minimalCreemEvent(JSON.parse(body.toString('utf8'))); }
  catch { return Response.json({error:translate(mcpLanguage(req), "api.eventInvalid")},{status:400}); }
  if (!event) return Response.json({received:true});
  try {
    await ensureWorkspaces(); const c = creemConfiguration(), at = new Date().toISOString();
    await getIdentityPool().query("INSERT INTO creem_webhook_inbox(id,environment,payload,next_attempt_at,created_at,updated_at) VALUES ($1,$2,$3,$4,$4,$4) ON CONFLICT(environment,id) DO NOTHING",[event.id,c.environment,JSON.stringify(event),at]);
    after(async()=>{await processCreemInbox();});
    return Response.json({received:true});
  } catch (error) { return workspaceFailure(error, req); }
}
