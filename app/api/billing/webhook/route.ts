import { verifyStripeSignature, consumeStripeEvent } from '@/lib/workspace-billing';
import { ensureWorkspaces, workspaceFailure } from '@/lib/workspaces';
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: 'Facturation non configurée.' }, { status: 503 });
  if (Number(req.headers.get('content-length') ?? 0) > 1000000) return new Response(null, { status: 413 });
  const raw = Buffer.from(await req.arrayBuffer());
  if (!verifyStripeSignature(raw, req.headers.get('stripe-signature'), secret)) return Response.json({ error: 'Signature invalide.' }, { status: 400 });
  try { await ensureWorkspaces(); await consumeStripeEvent(JSON.parse(raw.toString('utf8'))); return Response.json({ received: true }); }
  catch (error) { return workspaceFailure(error); }
}
