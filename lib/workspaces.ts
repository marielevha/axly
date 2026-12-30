import { translate } from '@/lib/translations';
import { mcpLanguage } from '@/lib/mcp-localization';
import { randomUUID } from 'node:crypto';
import { isSameOrigin } from '@/lib/request-origin';
import { getIdentityPool } from '@/lib/db';
import { ensureInternalAuth } from '@/lib/auth/internal';
import { getSessionFromRequest } from '@/lib/auth/session';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import type { WorkspaceSummary, WorkspacePlan, PlanKey } from '@/lib/workspace-types';
import { logger } from '@/lib/logger';
import { AVAILABLE_WORKSPACE_PLANS, validPlan, type StoredPlanKey } from '@/lib/workspace-plans';
import { paddleSelected, paddleConfiguration } from '@/lib/paddle-config';
import { paddleSchema } from '@/lib/paddle-schema';
import { creemSchema } from '@/lib/creem-schema';
import { creemSelected } from '@/lib/billing-provider';
import { creemConfiguration } from '@/lib/creem-config';
import { notifyWorkspaceCreated } from '@/lib/workspace-created-mail';
import { DEFAULT_LANG, type Lang } from '@/lib/language';
import { workspaceSlugIssue } from '@/lib/workspace-slugs';

export class WorkspaceError extends Error {
  constructor(message: string, readonly status = 400, readonly messageKey?: import('@/lib/translations').MessageKey) { super(message); }
}
export { validPlan } from '@/lib/workspace-plans';
let ready: Promise<void> | undefined;
export async function ensureWorkspaces(): Promise<void> {
  await ensureInternalAuth();
  ready ??= getIdentityPool().query(`
    CREATE TABLE IF NOT EXISTS organizations (id text PRIMARY KEY,name text NOT NULL,slug text UNIQUE NOT NULL,logo text,accent text NOT NULL DEFAULT '#EB6739',status text NOT NULL DEFAULT 'active',allow_public_sharing integer NOT NULL DEFAULT 0,created_at text NOT NULL,updated_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS organization_memberships (organization_id text NOT NULL REFERENCES organizations(id),user_id text NOT NULL REFERENCES internal_users(id),role text NOT NULL,status text NOT NULL DEFAULT 'active',joined_at text NOT NULL,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),PRIMARY KEY(organization_id,user_id));
    CREATE TABLE IF NOT EXISTS teams (id text PRIMARY KEY,organization_id text NOT NULL REFERENCES organizations(id),name text NOT NULL,description text NOT NULL DEFAULT '',created_at text NOT NULL,updated_at timestamptz DEFAULT now(),UNIQUE(organization_id,name));
    CREATE TABLE IF NOT EXISTS team_memberships (organization_id text NOT NULL REFERENCES organizations(id),team_id text NOT NULL REFERENCES teams(id),user_id text NOT NULL REFERENCES internal_users(id),created_at timestamptz DEFAULT now(),PRIMARY KEY(team_id,user_id));
    CREATE TABLE IF NOT EXISTS organization_invitations (id text PRIMARY KEY,organization_id text NOT NULL REFERENCES organizations(id),email text NOT NULL,role text NOT NULL,token_hash text UNIQUE NOT NULL,expires_at text NOT NULL,accepted_at text,revoked_at text,created_by text NOT NULL,created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS subscription_plans (key text PRIMARY KEY,name text NOT NULL,monthly_amount integer NOT NULL,currency text NOT NULL DEFAULT 'USD',seat_limit integer,trial_days integer,monthly_price_id text,yearly_price_id text,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS subscriptions (organization_id text PRIMARY KEY REFERENCES organizations(id),plan_key text NOT NULL REFERENCES subscription_plans(key),status text NOT NULL DEFAULT 'configuration_pending',billing_interval text NOT NULL DEFAULT 'month',provider_customer_id text,provider_subscription_id text,current_period_end text,trial_end text,updated_at text NOT NULL,created_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS workspace_audit_logs (id text PRIMARY KEY,organization_id text NOT NULL REFERENCES organizations(id),actor_email text NOT NULL,action text NOT NULL,detail text NOT NULL DEFAULT '',created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS billing_checkout_intents (organization_id text PRIMARY KEY REFERENCES organizations(id),idempotency_key text NOT NULL,plan_key text NOT NULL,billing_interval text NOT NULL,session_id text,url text,created_at text NOT NULL);
    CREATE TABLE IF NOT EXISTS billing_events (id text PRIMARY KEY,received_at text NOT NULL);
    ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider_mode text;
    ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS cancel_at_period_end integer NOT NULL DEFAULT 0;
    ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS provider_event_created bigint NOT NULL DEFAULT 0;
    ALTER TABLE billing_checkout_intents ADD COLUMN IF NOT EXISTS provider_mode text;
    ALTER TABLE billing_checkout_intents ADD COLUMN IF NOT EXISTS request_body text;
    CREATE TABLE IF NOT EXISTS billing_retired_subscriptions (provider_mode text NOT NULL,subscription_id text NOT NULL,organization_id text NOT NULL REFERENCES organizations(id),retired_at text NOT NULL,PRIMARY KEY(provider_mode,subscription_id));
    CREATE TABLE IF NOT EXISTS prompt_reuse_permissions (prompt_id text PRIMARY KEY,reuse_allowed integer NOT NULL DEFAULT 0,updated_at text NOT NULL,created_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS workspace_publications (id text PRIMARY KEY,organization_id text NOT NULL REFERENCES organizations(id),source_prompt_id text NOT NULL,public_prompt_id text NOT NULL,actor_id text NOT NULL,review_note text NOT NULL,created_at text NOT NULL);
    CREATE INDEX IF NOT EXISTS organization_memberships_user_idx ON organization_memberships(user_id,status);
    CREATE INDEX IF NOT EXISTS workspace_audit_org_idx ON workspace_audit_logs(organization_id,created_at);
  `).then(async () => {
    await getIdentityPool().query(paddleSchema);
    await getIdentityPool().query(creemSchema);
    for (const { key, name, monthlyAmount: amount } of AVAILABLE_WORKSPACE_PLANS) {
      await getIdentityPool().query('INSERT INTO subscription_plans (key,name,monthly_amount,currency) VALUES ($1,$2,$3,$4) ON CONFLICT(key) DO NOTHING', [key, name, amount, 'USD']);
    }
  }).catch(error => { ready = undefined; throw error; });
  return ready;
}
export async function identity(req: Request) {
  const user = await getSessionFromRequest(req);
  if (!user?.email) throw new WorkspaceError(translate('fr', "server.messages.sign.in.with.your.personal.account"), 401, "server.messages.sign.in.with.your.personal.account");
  return { id: user.sub, email: user.email.toLowerCase(), name: user.name ?? user.email };
}
export async function listWorkspaces(userId: string): Promise<WorkspaceSummary[]> {
  await ensureWorkspaces();
  const result = await getIdentityPool().query(`SELECT o.id,o.name,o.slug,o.logo,o.accent,o.status,m.role,s.plan_key,s.status AS subscription_status,s.provider_mode,s.current_period_end FROM organizations o
    JOIN organization_memberships m ON m.organization_id=o.id JOIN subscriptions s ON s.organization_id=o.id WHERE m.user_id=$1 AND m.status='active' ORDER BY o.name`, [userId]);
  return result.rows.map(({provider_mode,current_period_end,...row}) => ({...row,subscription_status: String(provider_mode??'').startsWith('creem:') && ['active','trialing'].includes(row.subscription_status) && (!current_period_end || !Number.isFinite(Date.parse(current_period_end)) || Date.parse(current_period_end)<=Date.now()) ? 'unpaid' : row.subscription_status}));
}
export async function workspaceFor(slug: string, userId: string): Promise<WorkspaceSummary> {
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) throw new WorkspaceError(translate('fr', "server.messages.workspace.not.found"), 404, "server.messages.workspace.not.found");
  const workspace = (await listWorkspaces(userId)).find(w => w.slug === slug);
  if (!workspace) throw new WorkspaceError(translate('fr', "server.messages.workspace.not.found.or.access.revoked"), 404, "server.messages.workspace.not.found.or.access.revoked");
  if (workspace.status !== 'active') throw new WorkspaceError(translate('fr', "server.messages.this.workspace.is.suspended"), 403, "server.messages.this.workspace.is.suspended");
  return workspace;
}
type HistoricalWorkspacePlan = Omit<WorkspacePlan, 'key'> & { key: StoredPlanKey };
export async function plans(includeRetired: true): Promise<HistoricalWorkspacePlan[]>;
export async function plans(includeRetired?: false): Promise<WorkspacePlan[]>;
export async function plans(includeRetired = false): Promise<HistoricalWorkspacePlan[]> {
  await ensureWorkspaces();
  const rows = (await getIdentityPool().query(includeRetired ? "SELECT * FROM subscription_plans WHERE key IN ('starter','team','business') ORDER BY monthly_amount" : "SELECT * FROM subscription_plans WHERE key IN ('starter','team') ORDER BY monthly_amount")).rows;
  if (paddleSelected() && !includeRetired) {
    const prices = paddleConfiguration().prices;
    return rows.map(row => ({...row, monthly_price_id: prices[row.key as keyof typeof prices] || null, yearly_price_id: null}));
  }
  if (creemSelected() && !includeRetired) {
    const products = creemConfiguration().products;
    return rows.map(row => ({...row, monthly_price_id: products[row.key as keyof typeof products] || null, yearly_price_id: null}));
  }
  return rows;
}
export function requireWorkspaceAdmin(workspace: WorkspaceSummary): void { if (!['owner', 'admin'].includes(workspace.role)) throw new WorkspaceError(translate('fr', "server.messages.workspace.administration.permission.required"), 403, "server.messages.workspace.administration.permission.required"); }
export async function createWorkspace(user: { id: string; email: string }, input: { name: string; slug: string; plan: PlanKey; logo?: string | null; accent?: string }, lang: Lang = DEFAULT_LANG): Promise<WorkspaceSummary> {
  await ensureWorkspaces();
  if (input.name.trim().length < 2 || input.name.trim().length > 80) throw new WorkspaceError(translate('fr', "server.messages.workspace.name.2.to.80.characters"), 400, "server.messages.workspace.name.2.to.80.characters");
  if (workspaceSlugIssue(input.slug)) throw new WorkspaceError(translate('fr', "server.messages.workspace.address.invalid.or.reserved"), 400, "server.messages.workspace.address.invalid.or.reserved");
  if (!validPlan(input.plan)) throw new WorkspaceError(translate('fr', "server.messages.invalid.plan"), 400, "server.messages.invalid.plan");
  if (input.accent && !/^#[0-9a-f]{6}$/i.test(input.accent)) throw new WorkspaceError(translate('fr', "server.messages.invalid.color"), 400, "server.messages.invalid.color");
  if (input.logo && (!/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(input.logo) || input.logo.length > 280000)) throw new WorkspaceError(translate('fr', "server.messages.png.jpeg.or.webp.logo.200.kb.maximum"), 400, "server.messages.png.jpeg.or.webp.logo.200.kb.maximum");
  const id = randomUUID(), at = new Date().toISOString();
  function* operation(): Generator<IdentityQuery, void, IdentityResult> {
    const recent = (yield { sql: "SELECT count(*) AS n FROM workspace_audit_logs WHERE actor_email=$1 AND action='workspace.created' AND created_at>$2", params: [user.email, new Date(Date.now()-3600000).toISOString()] }).rows[0];
    if (Number(recent.n) >= 20) throw new WorkspaceError(translate('fr', "server.messages.too.many.workspace.creations.please.retry.later"), 429, "server.messages.too.many.workspace.creations.please.retry.later");
    yield { sql: 'INSERT INTO organizations (id,name,slug,logo,accent,status,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)', params: [id, input.name.trim(), input.slug, input.logo ?? null, input.accent ?? '#EB6739', 'active', at] };
    yield { sql: "INSERT INTO organization_memberships (organization_id,user_id,role,status,joined_at) VALUES ($1,$2,'owner','active',$3)", params: [id, user.id, at] };
    yield { sql: "INSERT INTO subscriptions (organization_id,plan_key,status,updated_at) VALUES ($1,$2,'configuration_pending',$3)", params: [id, input.plan, at] };
    yield auditQuery(id, user.email, 'workspace.created', input.plan);
  }
  await identityTransaction(operation());
  const workspace = await workspaceFor(input.slug, user.id);
  await notifyWorkspaceCreated(user,workspace,lang);
  return workspace;
}
export function auditQuery(organizationId: string, actor: string, action: string, detail = ''): IdentityQuery {
  return { sql: 'INSERT INTO workspace_audit_logs (id,organization_id,actor_email,action,detail,created_at) VALUES ($1,$2,$3,$4,$5,$6)', params: [randomUUID(), organizationId, actor, action, detail, new Date().toISOString()] };
}
export async function readWorkspaceInput(req: Request): Promise<Record<string, unknown>> {
  if (!isSameOrigin(req)) throw new WorkspaceError(translate('fr', "auth.errors.origin"), 403, "auth.errors.origin");
  if (Number(req.headers.get('content-length') ?? 0) > 300000) throw new WorkspaceError(translate('fr', "auth.errors.payload"), 413, "auth.errors.payload");
  try { const body: unknown = await req.json(); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); return body as Record<string, unknown>; }
  catch { throw new WorkspaceError(translate('fr', "auth.errors.request"), 400, "auth.errors.request"); }
}
export function workspaceFailure(error: unknown, req?: Request): Response {
  const lang = req ? mcpLanguage(req) : DEFAULT_LANG;
  const headers = { 'cache-control': 'no-store', 'content-language': lang };
  if (error instanceof WorkspaceError) return Response.json({ error: error.messageKey ? translate(lang, error.messageKey) : error.message }, { status: error.status, headers });
  const duplicate = error as { code?: string; errcode?: number };
  if (duplicate.code === '23505' || duplicate.errcode === 2067) return Response.json({ error: translate(lang, 'server.messages.duplicateResource') }, { status: 409, headers });
  logger.error('workspaces.failure', { error });
  return Response.json({ error: translate(lang, 'server.messages.operationFailed') }, { status: 500, headers });
}

/** Downgrades preserve members and content; publishing pauses until seat usage fits. */
export async function requireAvailableSeats(organizationId: string): Promise<void> {
  const result = (await getIdentityPool().query(`SELECT p.seat_limit,(SELECT count(*) FROM organization_memberships WHERE organization_id=$1 AND status='active') AS members FROM subscriptions s JOIN subscription_plans p ON p.key=s.plan_key WHERE s.organization_id=$1`, [organizationId])).rows[0];
  if (!result || (result.seat_limit !== null && Number(result.members) > Number(result.seat_limit))) throw new WorkspaceError(translate('fr', "server.messages.the.number.of.members.exceeds.the.quota.adjust.seats.to.resume.publishing"), 402, "server.messages.the.number.of.members.exceeds.the.quota.adjust.seats.to.resume.publishing");
}
