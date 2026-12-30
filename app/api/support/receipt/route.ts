import { supportReceipt, supportFailure } from '@/lib/support';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1] ?? '';
    const row = await supportReceipt(token);
    return Response.json({ paymentStatus: row.status, amount: Number(row.amount), currency: row.currency, refundedAmount: Number(row.refunded), receiptUrl: row.receiptUrl, confirmedAt: row.confirmedAt, successMessage: row.successMessage }, { headers: { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' } });
  } catch (error) { return supportFailure(error, req); }
}
