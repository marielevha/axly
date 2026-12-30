import { mcpLanguage } from '@/lib/mcp-localization';
import { translate } from '@/lib/translations';
import { pageSizeFor } from './pagination-config';
import { createHash, randomUUID } from 'node:crypto';
import { isSameOrigin } from '@/lib/request-origin';
import { getIdentityPool } from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth/session';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { ensureSupport } from '@/lib/support-schema';
import { supportAdapter, SupportError, type VerifiedPayment } from '@/lib/support-payment';
import { SUPPORT_CURRENCIES, SUPPORT_STATUSES } from '@/lib/support-types';
import { logger } from '@/lib/logger';

export const supportHash = (value: string) => createHash('sha256').update(value).digest('hex');
export async function supportSettings() {
  await ensureSupport();
  const row = (await getIdentityPool().query('SELECT * FROM support_settings WHERE id=1')).rows[0];
  return { provider: String(row.provider), enabled: Boolean(row.enabled), suggestedAmounts: JSON.parse(row.suggested_amounts), allowedCurrencies: JSON.parse(row.allowed_currencies), customAmountMin: Number(row.custom_amount_min), customAmountMax: Number(row.custom_amount_max), publicMessageEnabled: Boolean(row.public_message_enabled), successMessage: String(row.success_message) };
}
export async function supportPublic() {
  const settings = await supportSettings();
  const messages = settings.publicMessageEnabled ? (await getIdentityPool().query("SELECT id,supporter_message AS message,CASE WHEN is_anonymous=1 THEN NULL ELSE supporter_name END AS name FROM support_contributions WHERE message_published=1 AND message_publication_consent=1 AND payment_status IN ('confirmed','partially_refunded') AND supporter_message<>'' ORDER BY confirmed_at DESC LIMIT 12")).rows : [];
  return { ...settings, available: settings.enabled && !supportAdapter(settings.provider).configurationIssues().length, messages };
}
export async function readSupportBody(req: Request, maximum: number): Promise<Buffer> {
  if (Number(req.headers.get('content-length') ?? 0) > maximum) throw new SupportError(translate('fr', 'lib.mailhttp.request.too.large'), 413, "lib.mailhttp.request.too.large");
  const reader = req.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = []; let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      length += value.byteLength;
      if (length > maximum) { await reader.cancel(); throw new SupportError(translate('fr', 'lib.mailhttp.request.too.large'), 413, "lib.mailhttp.request.too.large"); }
      chunks.push(value);
    }
    return Buffer.concat(chunks, length);
  } finally { reader.releaseLock(); }
}
export async function supportInput(req: Request): Promise<Record<string, unknown>> {
  if (!isSameOrigin(req)) throw new SupportError(translate('fr', 'lib.mailhttp.origin.refused'), 403, "lib.mailhttp.origin.refused");
  const text = (await readSupportBody(req, 16000)).toString('utf8');
  try { const body = JSON.parse(text); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); return body; }
  catch { throw new SupportError(translate('fr', 'ai.models.invalid.request'), 400, "ai.models.invalid.request"); }
}
export function supportFailure(error: unknown, req?: Request): Response {
  const lang = req ? mcpLanguage(req) : 'en';
  if (error instanceof SupportError) return Response.json({ error: error.messageKey ? translate(lang,error.messageKey) : error.message }, { status: error.status, headers: { 'cache-control': 'no-store' } });
  // Payment providers may echo customer data in messages: log the error type only.
  logger.error('support.failure', { errorName: error instanceof Error ? error.name : 'unknown', errorCode: (error as { code?: unknown })?.code });
  return Response.json({ error: translate(lang, 'support.failure') }, { status: 500 });
}
export async function requireSupportAdmin(req: Request) {
  const user = await getSessionFromRequest(req);
  if (!user) throw new SupportError(translate('fr', 'studio.sign.in.required'), 401, "studio.sign.in.required");
  const actor = (await getIdentityPool().query("SELECT u.id FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.id=$1 AND u.role='Administrateur' AND COALESCE(s.status,'active')='active'", [user.sub])).rows[0];
  if (!actor) throw new SupportError(translate('fr', 'server.messages.global.administration.permission.required'), 403, "server.messages.global.administration.permission.required");
  await ensureSupport();
  return user;
}
function* adminGuard(actorId: string): Generator<IdentityQuery, void, IdentityResult> {
  const actor = (yield { sql: "SELECT u.id FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id WHERE u.id=$1 AND u.role='Administrateur' AND COALESCE(s.status,'active')='active'", params: [actorId] }).rows[0];
  if (!actor) throw new SupportError(translate('fr', 'server.messages.administrator.permission.withdrawn'), 403, "server.messages.administrator.permission.withdrawn");
}
export async function createSupportCheckout(req: Request, body: Record<string, unknown>) {
  const settings = await supportSettings(), provider = supportAdapter(settings.provider);
  if (!settings.enabled || provider.configurationIssues().length) throw new SupportError(translate('fr', 'server.messages.support.payments.are.not.ready.yet.you.will.not.be.charged'), 503, "server.messages.support.payments.are.not.ready.yet.you.will.not.be.charged");
  const amount = Number(body.amount), currency = String(body.currency), receiptToken = String(body.receiptToken ?? '');
  if (!Number.isSafeInteger(amount) || amount < settings.customAmountMin || amount > settings.customAmountMax || !settings.allowedCurrencies.includes(currency)) throw new SupportError(translate('fr', 'server.messages.choose.an.allowed.amount.and.currency'), 400, "server.messages.choose.an.allowed.amount.and.currency");
  if (!/^[a-f0-9]{64}$/.test(receiptToken)) throw new SupportError(translate('fr', 'server.messages.invalid.payment.reference'), 400, "server.messages.invalid.payment.reference");
  const user = await getSessionFromRequest(req), anonymous = body.isAnonymous !== false;
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (message.length > 500) throw new SupportError(translate('fr', 'server.messages.your.message.must.not.exceed.500.characters'), 400, "server.messages.your.message.must.not.exceed.500.characters");
  const name = anonymous ? null : typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : 'Un membre de la communauté';
  const consent = body.messagePublicationConsent === true ? 1 : 0, tokenHash = supportHash(receiptToken), at = new Date().toISOString();
  function* operation(): Generator<IdentityQuery, Record<string, unknown>, IdentityResult> {
    const existing = (yield { sql: 'SELECT * FROM support_contributions WHERE receipt_token_hash=$1', params: [tokenHash] }).rows[0];
    if (existing) {
      if (existing.amount !== amount || existing.currency !== currency || existing.user_id !== (user?.sub ?? null) || Boolean(existing.is_anonymous) !== anonymous || existing.supporter_message !== message || existing.supporter_name !== name || Number(existing.message_publication_consent) !== consent) throw new SupportError(translate('fr', 'server.messages.this.attempt.belongs.to.a.different.form.refresh.the.page'), 409, "server.messages.this.attempt.belongs.to.a.different.form.refresh.the.page");
      if (Date.now() - new Date(String(existing.created_at)).getTime() > 23 * 3600000) throw new SupportError(translate('fr', 'server.messages.this.attempt.expired.start.a.new.contribution'), 409, "server.messages.this.attempt.expired.start.a.new.contribution");
      if (existing.payment_provider === 'paypal' && !existing.provider_session_id && Date.now() - new Date(String(existing.created_at)).getTime() > 5 * 3600000) throw new SupportError(translate('fr', 'server.messages.this.unconfirmed.attempt.requires.provider.verification.before.retrying'), 409, "server.messages.this.unconfirmed.attempt.requires.provider.verification.before.retrying");
      return existing;
    }
    const rateKey = supportHash(`support:${user?.sub ?? 'guest'}`);
    const limit = (yield { sql: 'SELECT attempts,reset_at FROM support_rate_limits WHERE key_hash=$1', params: [rateKey] }).rows[0];
    if (limit && String(limit.reset_at) > at && Number(limit.attempts) >= (user ? 15 : 90)) throw new SupportError(translate('fr', 'server.messages.too.many.attempts.please.retry.in.a.few.minutes'), 429, "server.messages.too.many.attempts.please.retry.in.a.few.minutes");
    yield { sql: 'DELETE FROM support_rate_limits WHERE reset_at<$1', params: [at] };
    yield { sql: 'INSERT INTO support_rate_limits (key_hash,attempts,reset_at) VALUES ($1,1,$2) ON CONFLICT(key_hash) DO UPDATE SET attempts=support_rate_limits.attempts+1', params: [rateKey, new Date(Date.now() + 600000).toISOString()] };
    const id = randomUUID();
    yield { sql: 'INSERT INTO support_contributions (id,user_id,amount,currency,payment_provider,is_anonymous,supporter_name,supporter_message,message_publication_consent,receipt_token_hash,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', params: [id, user?.sub ?? null, amount, currency, settings.provider, anonymous ? 1 : 0, name, message, consent, tokenHash, at] };
    return { id, payment_status: 'pending', payment_provider: settings.provider };
  }
  const contribution = await identityTransaction(operation());
  if (contribution.payment_status !== 'pending') return { url: `/support/thanks?ref=${receiptToken}` };
  const checkoutProvider = supportAdapter(String(contribution.payment_provider));
  if (checkoutProvider.configurationIssues().length) throw new SupportError(translate('fr', 'server.messages.the.payment.provider.for.this.attempt.is.unavailable'), 503, "server.messages.the.payment.provider.for.this.attempt.is.unavailable");
  const checkout = await checkoutProvider.checkout({ id: String(contribution.id), amount, currency, receiptToken, existingSessionId: contribution.provider_session_id ? String(contribution.provider_session_id) : undefined });
  await getIdentityPool().query('UPDATE support_contributions SET provider_session_id=$1 WHERE id=$2', [checkout.id, contribution.id]);
  return { url: checkout.url };
}

/** A verified provider snapshot is the only entry point that can confirm money. */
export async function applySupportPayment(provider: string, event: { id: string; type: string; created: number }, payment: VerifiedPayment) {
  await ensureSupport();
  function* operation(): Generator<IdentityQuery, void, IdentityResult> {
    if ((yield { sql: 'SELECT id FROM support_payment_events WHERE provider=$1 AND provider_event_id=$2', params: [provider, event.id] }).rows.length) return;
    const row = (yield { sql: 'SELECT * FROM support_contributions WHERE id=$1', params: [payment.contributionId] }).rows[0];
    if (!row || row.payment_provider !== provider || Number(row.amount) !== payment.amount || row.currency !== payment.currency || !Number.isSafeInteger(payment.refunded) || payment.refunded < 0 || payment.refunded > payment.amount || (row.provider_transaction_id && row.provider_transaction_id !== payment.transactionId) || (row.provider_session_id && payment.sessionId && row.provider_session_id !== payment.sessionId)) throw new SupportError(translate('fr', 'server.messages.inconsistent.transaction'), 409, "server.messages.inconsistent.transaction");
    let refunded = Math.max(Number(row.refunded_amount), payment.refunded);
    if (payment.refund) {
      if (!Number.isSafeInteger(payment.refund.amount) || payment.refund.amount <= 0 || payment.refund.amount > payment.amount) throw new SupportError(translate('fr', 'server.messages.inconsistent.refund'), 409, "server.messages.inconsistent.refund");
      const prior = (yield { sql: 'SELECT provider_refund_id FROM support_refunds WHERE provider=$1 AND provider_refund_id=$2', params: [provider, payment.refund.id] }).rows[0];
      if (!prior) {
        yield { sql: 'INSERT INTO support_refunds (provider,provider_refund_id,contribution_id,amount) VALUES ($1,$2,$3,$4)', params: [provider, payment.refund.id, payment.contributionId, payment.refund.amount] };
      }
      const sum = (yield { sql: 'SELECT COALESCE(sum(amount),0) AS n FROM support_refunds WHERE contribution_id=$1', params: [payment.contributionId] }).rows[0];
      refunded = Math.max(refunded, Number(sum.n));
      if (refunded > payment.amount) throw new SupportError(translate('fr', 'server.messages.the.refund.exceeds.the.payment'), 409, "server.messages.the.refund.exceeds.the.payment");
    }
    const confirmedAt = row.confirmed_at ?? (payment.paid ? new Date().toISOString() : null);
    let status = payment.status;
    // Refund totals and completed payments never regress on a delayed failure event.
    if (confirmedAt) status = refunded >= payment.amount ? 'refunded' : payment.status === 'disputed' ? 'disputed' : refunded ? 'partially_refunded' : 'confirmed';
    if (Number(row.last_event_created) > event.created && status === 'confirmed' && row.payment_status === 'disputed') status = 'disputed';
    yield { sql: 'INSERT INTO support_payment_events (id,provider,provider_event_id,contribution_id,event_type,processed_at) VALUES ($1,$2,$3,$4,$5,$6)', params: [randomUUID(), provider, event.id, payment.contributionId, event.type, new Date().toISOString()] };
    yield { sql: 'UPDATE support_contributions SET provider_transaction_id=COALESCE(provider_transaction_id,$1),provider_session_id=COALESCE(provider_session_id,$2),payment_status=$3,refunded_amount=$4,confirmed_at=$5,receipt_url=COALESCE($6,receipt_url),last_event_created=$7 WHERE id=$8', params: [payment.transactionId, payment.sessionId, status, refunded, confirmedAt, payment.receiptUrl, Math.max(Number(row.last_event_created), event.created), payment.contributionId] };
  }
  await identityTransaction(operation());
}
export async function captureSupport(token: string): Promise<void> {
  await supportReceipt(token);
  const row = (await getIdentityPool().query('SELECT id,payment_provider,provider_session_id,confirmed_at FROM support_contributions WHERE receipt_token_hash=$1', [supportHash(token)])).rows[0];
  if (row.confirmed_at) return;
  const adapter = supportAdapter(String(row.payment_provider));
  if (!adapter.capture || !row.provider_session_id) throw new SupportError(translate('fr', 'server.messages.this.payment.does.not.require.this.confirmation'), 409, "server.messages.this.payment.does.not.require.this.confirmation");
  await adapter.capture(String(row.provider_session_id), String(row.id));
}
export async function supportReceipt(token: string) {
  await ensureSupport();
  if (!/^[a-f0-9]{64}$/.test(token)) throw new SupportError(translate('fr', 'server.messages.receipt.not.found'), 404, "server.messages.receipt.not.found");
  const row = (await getIdentityPool().query('SELECT amount,currency,payment_status,refunded_amount,receipt_url,confirmed_at FROM support_contributions WHERE receipt_token_hash=$1', [supportHash(token)])).rows[0];
  if (!row) throw new SupportError(translate('fr', 'server.messages.receipt.not.found'), 404, "server.messages.receipt.not.found");
  return { amount: row.amount, currency: row.currency, status: row.payment_status, refunded: row.refunded_amount, receiptUrl: row.confirmed_at ? row.receipt_url : null, confirmedAt: row.confirmed_at, successMessage: (await supportSettings()).successMessage };
}
export async function supportAdminOverview(req: Request) {
  const pageSize = pageSizeFor('contributions');
  await requireSupportAdmin(req);
  const params = new URL(req.url).searchParams, filters: string[] = [], values: unknown[] = [];
  const add = (sql: string, value: unknown) => { values.push(value); filters.push(sql.replace('?', `$${values.length}`)); };
  for (const key of ['from', 'to']) {
    const value = params.get(key);
    if (value) { if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw new SupportError(translate('fr', 'server.messages.invalid.period'), 400, "server.messages.invalid.period"); add(`created_at${key === 'from' ? '>=' : '<'}?`, key === 'from' ? `${value}T00:00:00.000Z` : new Date(Date.parse(value) + 86400000).toISOString()); }
  }
  if (params.get('status')) { if (!SUPPORT_STATUSES.includes(params.get('status') as never)) throw new SupportError(translate('fr', 'prompts.id.invalid.status'), 400, "prompts.id.invalid.status"); add('payment_status=?', params.get('status')); }
  if (params.get('currency')) { if (!SUPPORT_CURRENCIES.includes(params.get('currency') as never)) throw new SupportError(translate('fr', 'server.messages.invalid.currency'), 400, "server.messages.invalid.currency"); add('currency=?', params.get('currency')); }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '', pool = getIdentityPool();
  const page = Math.max(0, Math.min(100000, Number.parseInt(params.get('page') ?? '0', 10) || 0));
  const [rows, total, totals, monthly, settings] = await Promise.all([
    pool.query(`SELECT id,amount,currency,payment_provider,provider_transaction_id,payment_status,refunded_amount,is_anonymous,supporter_name,supporter_message,message_publication_consent,message_published,created_at,confirmed_at FROM support_contributions ${where} ORDER BY created_at DESC LIMIT ${pageSize} OFFSET ${page * pageSize}`, values),
    pool.query(`SELECT count(*) AS n FROM support_contributions ${where}`, values),
    pool.query(`SELECT currency,COALESCE(sum(CASE WHEN confirmed_at IS NOT NULL THEN amount ELSE 0 END),0) AS gross,COALESCE(sum(refunded_amount),0) AS refunded,sum(CASE WHEN confirmed_at IS NOT NULL THEN 1 ELSE 0 END) AS count,sum(CASE WHEN confirmed_at IS NOT NULL AND is_anonymous=1 THEN 1 ELSE 0 END) AS anonymous FROM support_contributions ${where} GROUP BY currency`, values),
    pool.query(`SELECT substr(created_at,1,7) AS month,currency,sum(CASE WHEN confirmed_at IS NOT NULL THEN amount ELSE 0 END) AS gross,sum(refunded_amount) AS refunded,sum(CASE WHEN confirmed_at IS NOT NULL THEN 1 ELSE 0 END) AS count FROM support_contributions ${where} GROUP BY substr(created_at,1,7),currency ORDER BY month`, values), supportSettings(),
  ]);
  const numeric = (row: Record<string, unknown>) => ({ ...row, gross: Number(row.gross), refunded: Number(row.refunded), count: Number(row.count), anonymous: Number(row.anonymous ?? 0) });
  const issues = supportAdapter(settings.provider).configurationIssues();
  return { settings, checkoutAvailable: settings.enabled && !issues.length, configurationIssues: issues, pageSize, contributions: rows.rows, totalRows: Number(total.rows[0].n), page, totals: totals.rows.map(numeric), monthly: monthly.rows.map(numeric) };
}
export async function mutateSupportAdmin(req: Request, body: Record<string, unknown>) {
  const user = await requireSupportAdmin(req);
  if (body.action === 'settings') {
    const amounts = body.suggestedAmounts, currencies = body.allowedCurrencies;
    if (!Array.isArray(amounts) || amounts.length !== 3 || amounts.some(value => !Number.isSafeInteger(value) || Number(value) <= 0) || new Set(amounts).size !== 3 || !Array.isArray(currencies) || !currencies.length || currencies.some(value => !SUPPORT_CURRENCIES.includes(value as never)) || !Number.isSafeInteger(body.customAmountMin) || !Number.isSafeInteger(body.customAmountMax) || Number(body.customAmountMin) < 50 || Number(body.customAmountMax) > 100000000 || Number(body.customAmountMax) < Number(body.customAmountMin) || amounts.some(value => Number(value) < Number(body.customAmountMin) || Number(value) > Number(body.customAmountMax)) || typeof body.successMessage !== 'string' || body.successMessage.trim().length < 10 || body.successMessage.length > 600) throw new SupportError(translate('fr', 'server.messages.invalid.amount.currency.or.message.configuration'), 400, "server.messages.invalid.amount.currency.or.message.configuration");
    const adapter = supportAdapter(String(body.provider));
    if (body.provider === 'paypal' && (body.allowedCurrencies as string[]).includes('MAD')) throw new SupportError(translate('fr', 'server.messages.the.paypal.adapter.does.not.support.payments.in.mad.choose.a.supported.currency'), 400, "server.messages.the.paypal.adapter.does.not.support.payments.in.mad.choose.a.supported.currency");
    if (body.enabled === true && adapter.configurationIssues().length) throw new SupportError(translate('fr', 'server.messages.validate.the.provider.account.country.and.keys.first.payments.remain.disabled'), 409, "server.messages.validate.the.provider.account.country.and.keys.first.payments.remain.disabled");
  } else if (body.action !== 'publish-message') throw new SupportError(translate('fr', 'ai.models.id.review.invalid.action'), 400, "ai.models.id.review.invalid.action");
  function* operation(): Generator<IdentityQuery, void, IdentityResult> {
    yield* adminGuard(user.sub);
    if (body.action === 'settings') yield { sql: 'UPDATE support_settings SET provider=$1,enabled=$2,suggested_amounts=$3,allowed_currencies=$4,custom_amount_min=$5,custom_amount_max=$6,public_message_enabled=$7,success_message=$8 WHERE id=1', params: [body.provider, body.enabled === true ? 1 : 0, JSON.stringify(body.suggestedAmounts), JSON.stringify(body.allowedCurrencies), body.customAmountMin, body.customAmountMax, body.publicMessageEnabled === true ? 1 : 0, String(body.successMessage).trim()] };
    else {
      const contribution = (yield { sql: 'SELECT message_publication_consent,supporter_message,payment_status FROM support_contributions WHERE id=$1', params: [body.id] }).rows[0];
      if (!contribution) throw new SupportError(translate('fr', 'server.messages.contribution.not.found'), 404, "server.messages.contribution.not.found");
      if (body.published === true && (!contribution.message_publication_consent || !contribution.supporter_message || !['confirmed', 'partially_refunded'].includes(String(contribution.payment_status)))) throw new SupportError(translate('fr', 'server.messages.a.confirmed.payment.and.explicit.consent.are.required'), 409, "server.messages.a.confirmed.payment.and.explicit.consent.are.required");
      yield { sql: 'UPDATE support_contributions SET message_published=$1 WHERE id=$2', params: [body.published === true ? 1 : 0, body.id] };
    }
    yield { sql: 'INSERT INTO support_admin_events (id,actor_id,action,contribution_id,created_at) VALUES ($1,$2,$3,$4,$5)', params: [randomUUID(), user.sub, body.action, body.action === 'publish-message' ? body.id : null, new Date().toISOString()] };
  }
  await identityTransaction(operation());
}
