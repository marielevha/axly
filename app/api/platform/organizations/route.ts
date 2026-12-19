import { getAccess } from '@/lib/authz';
import { getIdentityPool } from '@/lib/db';
import { ensureWorkspaces, plans, readWorkspaceInput, workspaceFailure, WorkspaceError, validPlan } from '@/lib/workspaces';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { stripeBillingConfiguration, validateStripePlanPrice } from '@/lib/stripe-billing';
import { paddleSelected, paddleConfiguration } from '@/lib/paddle-config';
import { validatePaddlePrice } from '@/lib/paddle-billing';
import { creemSelected, billingProvider } from '@/lib/billing-provider';
import { creemConfiguration } from '@/lib/creem-config';
import { validateCreemProduct, CreemError } from '@/lib/creem-billing';
import { translate, type MessageKey } from '@/lib/translations';
import { mcpLanguage } from '@/lib/mcp-localization';
async function guard(req: Request) { const user = await getAccess(req); if (user?.role !== 'Administrateur') throw new WorkspaceError('Administration globale requise.', 403); await ensureWorkspaces(); return user; }
export async function GET(req: Request) {
  try {
    await guard(req);
    const organizations = await getIdentityPool().query(`SELECT o.id,o.name,o.slug,o.status,o.created_at,s.plan_key,s.status AS subscription_status,s.billing_interval,s.current_period_end,s.trial_end,(SELECT count(*) FROM organization_memberships m WHERE m.organization_id=o.id AND m.status='active') AS seats FROM organizations o JOIN subscriptions s ON s.organization_id=o.id ORDER BY o.created_at DESC`);
    const configuration = creemSelected() ? creemConfiguration() : paddleSelected() ? paddleConfiguration() : stripeBillingConfiguration();
    return Response.json({ organizations: organizations.rows, plans: await plans(), billing: { provider: billingProvider(), mode: configuration.mode, ready: configuration.ready, issues: 'issues' in configuration ? configuration.issues : configuration.ready ? [] : [creemSelected() ? translate(mcpLanguage(req),'billing.creem.configuration') : 'Paddle configuration incomplete.'] } }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) { return workspaceFailure(error instanceof CreemError ? new WorkspaceError(translate(mcpLanguage(req),error.message as MessageKey),error.status) : error); }
}
export async function PATCH(req: Request) {
  try {
    await guard(req);
    const body = await readWorkspaceInput(req);
    if (body.action === 'organization-status') {
      if (typeof body.id !== 'string' || !['active','suspended'].includes(String(body.status))) throw new WorkspaceError('Statut invalide.');
      await getIdentityPool().query('UPDATE organizations SET status=$1 WHERE id=$2', [body.status, body.id]);
    } else if (body.action === 'plan') {
      if (paddleSelected() || creemSelected()) {
        const offer = (await plans()).find(p => p.key === body.key);
        if (!offer || offer.monthly_amount !== body.monthlyAmount || offer.currency !== body.currency || offer.monthly_price_id !== body.monthlyPriceId || body.yearlyPriceId !== null || body.trialDays !== offer.trial_days) throw new WorkspaceError(translate(mcpLanguage(req),'billing.providerSettings'),409);
        if (body.seatLimit !== null && (!Number.isInteger(body.seatLimit) || Number(body.seatLimit)<1 || Number(body.seatLimit)>1000000)) throw new WorkspaceError('Invalid seat limit.');
        function* updateQuota(): Generator<IdentityQuery, void, IdentityResult> {
          if (body.seatLimit !== null) {
            const used = (yield {sql:"SELECT s.organization_id FROM subscriptions s WHERE s.plan_key=$1 AND ((SELECT count(*) FROM organization_memberships m WHERE m.organization_id=s.organization_id AND m.status='active')+(SELECT count(*) FROM organization_invitations i WHERE i.organization_id=s.organization_id AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>$2))>$3 LIMIT 1",params:[body.key,new Date().toISOString(),body.seatLimit]}).rows.length;
            if (used) throw new WorkspaceError('Seat limit is below the number of used or reserved seats.',409);
          }
          yield {sql:'UPDATE subscription_plans SET seat_limit=$1 WHERE key=$2',params:[body.seatLimit,body.key]};
        }
        await identityTransaction(updateQuota());
        return Response.json({updated:true});
      }
      if (!validPlan(body.key) || !Number.isInteger(body.monthlyAmount) || Number(body.monthlyAmount) < 1 || Number(body.monthlyAmount) > 10000000 || typeof body.currency !== 'string' || !/^[A-Z]{3}$/.test(body.currency)) throw new WorkspaceError('Tarif ou devise invalide.');
      for (const field of ['seatLimit','trialDays']) if (body[field] !== null && (!Number.isInteger(body[field]) || Number(body[field]) < 1 || Number(body[field]) > (field === 'trialDays' ? 90 : 1000000))) throw new WorkspaceError('Quota ou durée d’essai invalide.');
      for (const field of ['monthlyPriceId','yearlyPriceId']) if (body[field] !== null && (typeof body[field] !== 'string' || !/^price_[a-z0-9]+$/i.test(String(body[field])))) throw new WorkspaceError('Identifiant de tarif du prestataire invalide.');
      const planKey = String(body.key);
      function* operation(): Generator<IdentityQuery, void, IdentityResult> {
        const existing = (yield { sql: 'SELECT * FROM subscription_plans WHERE key=$1', params: [planKey] }).rows[0];
        const changed = existing.monthly_amount !== body.monthlyAmount || existing.currency !== body.currency || existing.monthly_price_id !== body.monthlyPriceId || existing.yearly_price_id !== body.yearlyPriceId;
        if (changed) {
          const linked = (yield { sql: "SELECT organization_id FROM subscriptions WHERE plan_key=$1 AND provider_subscription_id IS NOT NULL AND status NOT IN ('canceled','incomplete_expired') LIMIT 1", params: [planKey] }).rows.length;
          const pending = (yield { sql: 'SELECT organization_id FROM billing_checkout_intents WHERE plan_key=$1 LIMIT 1', params: [planKey] }).rows.length;
          if (linked || pending) throw new WorkspaceError('Une migration tarifaire est nécessaire : cette offre possède des abonnements ou paiements en cours.', 409);
        }
        for (const id of [body.monthlyPriceId, body.yearlyPriceId]) if (id) {
          const duplicate = (yield { sql: 'SELECT key FROM subscription_plans WHERE key<>$1 AND (monthly_price_id=$2 OR yearly_price_id=$2)', params: [planKey, id] }).rows.length;
          if (duplicate || body.monthlyPriceId === body.yearlyPriceId) throw new WorkspaceError('Chaque offre et périodicité doit utiliser un tarif Stripe distinct.', 409);
        }
        if (body.seatLimit !== null) {
          const consumed = (yield { sql: `SELECT o.id FROM organizations o JOIN subscriptions s ON s.organization_id=o.id WHERE s.plan_key=$1 AND ((SELECT count(*) FROM organization_memberships m WHERE m.organization_id=o.id AND m.status='active')+(SELECT count(*) FROM organization_invitations i WHERE i.organization_id=o.id AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>$2)) > $3 LIMIT 1`, params: [planKey, new Date().toISOString(), body.seatLimit] }).rows[0];
          if (consumed) throw new WorkspaceError('Ce quota est inférieur aux sièges utilisés ou réservés par une organisation.', 409);
        }
        yield { sql: 'UPDATE subscription_plans SET monthly_amount=$1,currency=$2,seat_limit=$3,trial_days=$4,monthly_price_id=$5,yearly_price_id=$6 WHERE key=$7', params: [body.monthlyAmount, body.currency, body.seatLimit, body.trialDays, body.monthlyPriceId, body.yearlyPriceId, planKey] };
      }
      await identityTransaction(operation());
    } else throw new WorkspaceError('Action invalide.');
    return Response.json({ updated: true });
  } catch (error) { return workspaceFailure(error instanceof CreemError ? new WorkspaceError(translate(mcpLanguage(req),error.message as MessageKey),error.status) : error); }
}
export async function POST(req: Request) {
  try {
    await guard(req);
    const body = await readWorkspaceInput(req);
    if (body.action !== 'verify-price' || !validPlan(body.key)) throw new WorkspaceError('Offre invalide.');
    const plan = (await plans()).find(plan => plan.key === body.key)!;
    const price = creemSelected() ? await validateCreemProduct(plan.key) : paddleSelected() ? await validatePaddlePrice(plan.key) : await validateStripePlanPrice(plan, 'month');
    return Response.json({ verified: true, id: price.id, amount: creemSelected() ? price.price : paddleSelected() ? Number(price.unit_price.amount) : price.unit_amount, currency: paddleSelected() ? price.unit_price.currency_code : price.currency, mode: creemSelected() ? creemConfiguration().mode : paddleSelected() ? paddleConfiguration().mode : stripeBillingConfiguration().mode }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) { return workspaceFailure(error instanceof CreemError ? new WorkspaceError(translate(mcpLanguage(req),error.message as MessageKey),error.status) : error); }
}
