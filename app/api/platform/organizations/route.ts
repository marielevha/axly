import { getAccess } from '@/lib/authz';
import { getIdentityPool } from '@/lib/db';
import { ensureWorkspaces, plans, readWorkspaceInput, workspaceFailure, WorkspaceError, validPlan } from '@/lib/workspaces';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
async function guard(req: Request) { const user = await getAccess(req); if (user?.role !== 'Administrateur') throw new WorkspaceError('Administration globale requise.', 403); await ensureWorkspaces(); return user; }
export async function GET(req: Request) {
  try {
    await guard(req);
    const organizations = await getIdentityPool().query(`SELECT o.id,o.name,o.slug,o.status,o.created_at,s.plan_key,s.status AS subscription_status,s.billing_interval,s.current_period_end,s.trial_end,(SELECT count(*) FROM organization_memberships m WHERE m.organization_id=o.id AND m.status='active') AS seats FROM organizations o JOIN subscriptions s ON s.organization_id=o.id ORDER BY o.created_at DESC`);
    return Response.json({ organizations: organizations.rows, plans: await plans() }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) { return workspaceFailure(error); }
}
export async function PATCH(req: Request) {
  try {
    await guard(req);
    const body = await readWorkspaceInput(req);
    if (body.action === 'organization-status') {
      if (typeof body.id !== 'string' || !['active','suspended'].includes(String(body.status))) throw new WorkspaceError('Statut invalide.');
      await getIdentityPool().query('UPDATE organizations SET status=$1 WHERE id=$2', [body.status, body.id]);
    } else if (body.action === 'plan') {
      if (!validPlan(body.key) || !Number.isInteger(body.monthlyAmount) || Number(body.monthlyAmount) < 1 || Number(body.monthlyAmount) > 10000000 || typeof body.currency !== 'string' || !/^[A-Z]{3}$/.test(body.currency)) throw new WorkspaceError('Tarif ou devise invalide.');
      for (const field of ['seatLimit','trialDays']) if (body[field] !== null && (!Number.isInteger(body[field]) || Number(body[field]) < 1 || Number(body[field]) > (field === 'trialDays' ? 90 : 1000000))) throw new WorkspaceError('Quota ou durée d’essai invalide.');
      for (const field of ['monthlyPriceId','yearlyPriceId']) if (body[field] !== null && (typeof body[field] !== 'string' || !/^price_[a-z0-9]+$/i.test(String(body[field])))) throw new WorkspaceError('Identifiant de tarif du prestataire invalide.');
      const existing = (await plans()).find(plan => plan.key === body.key)!;
      const amountChanged = existing.monthly_amount !== body.monthlyAmount || existing.currency !== body.currency;
      if (amountChanged) {
        const live = await getIdentityPool().query("SELECT organization_id FROM subscriptions WHERE plan_key=$1 AND status IN ('active','trialing','past_due') LIMIT 1", [body.key]);
        if (live.rows.length) throw new WorkspaceError('Créez une stratégie de migration tarifaire avant de modifier le prix d’une offre ayant des abonnements actifs.', 409);
      }
      const planKey = String(body.key);
      function* operation(): Generator<IdentityQuery, void, IdentityResult> {
        if (body.seatLimit !== null) {
          const consumed = (yield { sql: `SELECT o.id FROM organizations o JOIN subscriptions s ON s.organization_id=o.id WHERE s.plan_key=$1 AND ((SELECT count(*) FROM organization_memberships m WHERE m.organization_id=o.id AND m.status='active')+(SELECT count(*) FROM organization_invitations i WHERE i.organization_id=o.id AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>$2)) > $3 LIMIT 1`, params: [planKey, new Date().toISOString(), body.seatLimit] }).rows[0];
          if (consumed) throw new WorkspaceError('Ce quota est inférieur aux sièges utilisés ou réservés par une organisation.', 409);
        }
        yield { sql: 'UPDATE subscription_plans SET monthly_amount=$1,currency=$2,seat_limit=$3,trial_days=$4,monthly_price_id=$5,yearly_price_id=$6 WHERE key=$7', params: [body.monthlyAmount, body.currency, body.seatLimit, body.trialDays, body.monthlyPriceId, body.yearlyPriceId, planKey] };
      }
      await identityTransaction(operation());
    } else throw new WorkspaceError('Action invalide.');
    return Response.json({ updated: true });
  } catch (error) { return workspaceFailure(error); }
}
