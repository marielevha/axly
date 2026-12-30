import { supportInput, createSupportCheckout, supportFailure } from '@/lib/support';
export async function POST(req: Request) {
  try { return Response.json(await createSupportCheckout(req, await supportInput(req))); }
  catch (error) { return supportFailure(error, req); }
}
