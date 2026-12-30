import { supportInput, captureSupport, supportFailure } from '@/lib/support';
export async function POST(req: Request) {
  try { const body = await supportInput(req); await captureSupport(String(body.receiptToken ?? '')); return Response.json({ pendingConfirmation: true }); }
  catch (error) { return supportFailure(error, req); }
}
