import { identity, workspaceFor, workspaceFailure, WorkspaceError } from '@/lib/workspaces';
import { getIdentityPool } from '@/lib/db';
import { paddleConfiguration } from '@/lib/paddle-config';
export async function GET(req: Request) {
  try {
    const user = await identity(req), id = new URL(req.url).searchParams.get('transaction_id');
    if (!/^txn_[a-z0-9]+$/.test(id ?? '')) throw new WorkspaceError('Invalid transaction.');
    const row = (await getIdentityPool().query('SELECT o.slug FROM paddle_checkout_intents i JOIN organizations o ON o.id=i.organization_id WHERE i.transaction_id=$1 AND i.environment=$2',[id,paddleConfiguration().environment])).rows[0];
    if (!row) throw new WorkspaceError('Checkout not found.',404);
    const workspace = await workspaceFor(row.slug,user.id);
    if (workspace.role !== 'owner') throw new WorkspaceError('Only the workspace owner can manage billing.',403);
    const outcome = new URL(req.url).searchParams.get('outcome') === 'canceled' ? 'canceled' : 'complete';
    return Response.redirect(new URL(`/w/${workspace.slug}/billing?checkout=${outcome}`,paddleConfiguration().appUrl));
  } catch(error) { return workspaceFailure(error); }
}
