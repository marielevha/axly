
import { translate } from "@/lib/translations";
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { getIdentityPool } from '@/lib/db';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { auditQuery, workspaceFor, requireWorkspaceAdmin, plans, WorkspaceError } from '@/lib/workspaces';
import { transactionalTemplate } from '@/lib/mail-templates';
import { mcpLanguage as requestLanguage } from '@/lib/mcp-localization';
import { WORKSPACE_ROLES, type WorkspaceOverview, type WorkspaceSummary } from '@/lib/workspace-types';
import type { WorkspaceRole } from '@/lib/workspace-context';
import { sendMail } from '@/lib/mail';
import { stripeBillingConfiguration } from '@/lib/stripe-billing';
import { paddleSelected, paddleConfiguration } from '@/lib/paddle-config';
import { billingProvider, creemSelected } from '@/lib/billing-provider';
import { creemConfiguration } from '@/lib/creem-config';
const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
export async function workspaceOverview(workspace: WorkspaceSummary, currentUserId: string): Promise<WorkspaceOverview> {
  const pool = getIdentityPool();
  const admin = ['owner', 'admin'].includes(workspace.role);
  const [members, teams, teamMembers, invitations, events, settings, offers] = await Promise.all([
    pool.query(`SELECT m.user_id,u.email,u.name,m.role,m.status,m.joined_at FROM organization_memberships m JOIN internal_users u ON u.id=m.user_id WHERE m.organization_id=$1 ${admin ? '' : "AND m.status='active'"} ORDER BY u.name`, [workspace.id]),
    pool.query('SELECT id,name,description FROM teams WHERE organization_id=$1 ORDER BY name', [workspace.id]),
    pool.query('SELECT team_id,user_id FROM team_memberships WHERE organization_id=$1', [workspace.id]),
    admin ? pool.query('SELECT id,email,role,expires_at FROM organization_invitations WHERE organization_id=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2 ORDER BY created_at DESC', [workspace.id, new Date().toISOString()]) : Promise.resolve({ rows: [] }),
    admin ? pool.query('SELECT id,action,actor_email,detail,created_at FROM workspace_audit_logs WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 100', [workspace.id]) : Promise.resolve({ rows: [] }),
    pool.query('SELECT allow_public_sharing FROM organizations WHERE id=$1', [workspace.id]), plans(),
  ]);
  const subscription = (await pool.query('SELECT * FROM subscriptions WHERE organization_id=$1', [workspace.id])).rows[0];
  const pending = (await pool.query('SELECT organization_id FROM billing_checkout_intents WHERE organization_id=$1', [workspace.id])).rows.length > 0;
  const configuration = creemSelected() ? creemConfiguration() : paddleSelected() ? paddleConfiguration() : stripeBillingConfiguration();
  const creemPending = creemSelected() && (await pool.query("SELECT id FROM creem_checkout_intents WHERE organization_id=$1 AND environment=$2 AND status IN ('creating','pending') LIMIT 1",[workspace.id,creemConfiguration().environment])).rows.length > 0;
  const paddlePending = paddleSelected() && (await pool.query("SELECT id FROM paddle_checkout_intents WHERE organization_id=$1 AND environment=$2 AND status='pending' LIMIT 1",[workspace.id,paddleConfiguration().environment])).rows.length > 0;
  const binding = creemSelected() ? creemConfiguration().binding : paddleSelected() ? paddleConfiguration().binding : configuration.mode;
  const matching = !subscription.provider_mode || subscription.provider_mode === binding;
  return { currentUserId, workspace, members: members.rows, teams: teams.rows.map(team => ({ ...team, member_ids: teamMembers.rows.filter(m => m.team_id === team.id).map(m => m.user_id) })), invitations: invitations.rows, events: events.rows, plans: offers, allow_public_sharing: Boolean(settings.rows[0]?.allow_public_sharing), billingReady: configuration.ready && matching, isAdmin: admin,
    billing: { provider: billingProvider(), providerMismatch: !matching, mode: configuration.mode, hasCustomer: Boolean(subscription.provider_customer_id), hasSubscription: Boolean(subscription.provider_subscription_id), checkoutPending: creemSelected() ? creemPending : paddleSelected() ? paddlePending : pending, cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end), currentPeriodEnd: subscription.current_period_end ?? null, trialEnd: subscription.trial_end ?? null } };
}

export async function mutateWorkspace(req: Request, user: { id: string; email: string }, workspace: WorkspaceSummary, body: Record<string, unknown>) {
  const action = String(body.action ?? '');
  const isLeaving = action === 'leave';
  if (!isLeaving && action !== 'team-members') requireWorkspaceAdmin(workspace);
  if (action === 'team-members' && !['owner','admin','manager'].includes(workspace.role)) throw new WorkspaceError('Gestion des équipes requise.', 403);
  const at = new Date().toISOString();
  const token = randomBytes(32).toString('base64url');
  let invitationEmail = '';
  function* operation(): Generator<IdentityQuery, void, IdentityResult> {
    const actor = (yield { sql: "SELECT role FROM organization_memberships WHERE organization_id=$1 AND user_id=$2 AND status='active'", params: [workspace.id, user.id] }).rows[0];
    if (!actor || (!isLeaving && !['owner','admin','manager'].includes(String(actor.role)))) throw new WorkspaceError('Accès révoqué.', 403);
    if (!isLeaving && action !== 'team-members' && !['owner','admin'].includes(String(actor.role))) throw new WorkspaceError('Administration du workspace requise.', 403);
    if (action === 'invite') {
      const recent = (yield { sql: "SELECT count(*) AS n FROM workspace_audit_logs WHERE organization_id=$1 AND action='invite' AND created_at>$2", params: [workspace.id, new Date(Date.now()-3600000).toISOString()] }).rows[0];
      if (Number(recent.n) >= 100) throw new WorkspaceError('Trop d’invitations. Réessayez plus tard.', 429);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const role = String(body.role ?? 'contributor') as WorkspaceRole;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !WORKSPACE_ROLES.includes(role)) throw new WorkspaceError('E-mail ou rôle invalide.');
      if (role === 'owner' && actor.role !== 'owner') throw new WorkspaceError('Seul un propriétaire peut nommer un propriétaire.', 403);
      const membership = (yield { sql: `SELECT m.user_id FROM organization_memberships m JOIN internal_users u ON u.id=m.user_id WHERE m.organization_id=$1 AND u.email=$2 AND m.status='active'`, params: [workspace.id, email] }).rows[0];
      if (membership) throw new WorkspaceError('Ce collaborateur est déjà membre.');
      const pending = (yield { sql: 'SELECT id FROM organization_invitations WHERE organization_id=$1 AND email=$2 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $3', params: [workspace.id, email, at] }).rows[0];
      if (pending) throw new WorkspaceError('Une invitation est déjà en attente.');
      const seats = (yield { sql: `SELECT p.seat_limit,(SELECT count(*) FROM organization_memberships WHERE organization_id=$1 AND status='active') AS members,(SELECT count(*) FROM organization_invitations WHERE organization_id=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2) AS pending FROM subscriptions s JOIN subscription_plans p ON p.key=s.plan_key WHERE s.organization_id=$1`, params: [workspace.id, at] }).rows[0];
      if (seats.seat_limit !== null && Number(seats.members) + Number(seats.pending) >= Number(seats.seat_limit)) throw new WorkspaceError('Le quota de sièges de cette offre est atteint.', 409);
      yield { sql: 'INSERT INTO organization_invitations (id,organization_id,email,role,token_hash,expires_at,created_by,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', params: [randomUUID(), workspace.id, email, role, hash(token), new Date(Date.now() + 7 * 86400000).toISOString(), user.id, at] };
      invitationEmail = email;
    } else if (action === 'revoke-invitation') {
      yield { sql: 'UPDATE organization_invitations SET revoked_at=$1 WHERE id=$2 AND organization_id=$3 AND accepted_at IS NULL', params: [at, body.id, workspace.id] };
    } else if (action === 'member' || action === 'leave') {
      const targetId = isLeaving ? user.id : String(body.userId ?? '');
      const target = (yield { sql: 'SELECT role,status FROM organization_memberships WHERE organization_id=$1 AND user_id=$2', params: [workspace.id, targetId] }).rows[0];
      if (!target) throw new WorkspaceError('Membre introuvable.', 404);
      const role = isLeaving ? String(target.role) : String(body.role ?? target.role);
      const status = isLeaving || body.status === 'revoked' ? 'revoked' : 'active';
      if (targetId === user.id && target.role === 'owner' && status === 'revoked') throw new WorkspaceError(translate(requestLanguage(req),'workspace.owner.cannotLeave'),403);
      if (!WORKSPACE_ROLES.includes(role as WorkspaceRole)) throw new WorkspaceError('Rôle invalide.');
      if ((target.role === 'owner' || role === 'owner') && actor.role !== 'owner') throw new WorkspaceError('Action réservée aux propriétaires.', 403);
      if (target.role === 'owner' && target.status === 'active' && (role !== 'owner' || status === 'revoked')) {
        const count = (yield { sql: "SELECT count(*) AS n FROM organization_memberships WHERE organization_id=$1 AND role='owner' AND status='active'", params: [workspace.id] }).rows[0];
        if (Number(count.n) <= 1) throw new WorkspaceError('Nommez un autre propriétaire avant de quitter ou retirer ce rôle.');
      }
      if (status === 'active' && target.status !== 'active') {
        const seats = (yield { sql: `SELECT p.seat_limit,(SELECT count(*) FROM organization_memberships WHERE organization_id=$1 AND status='active') AS members FROM subscriptions s JOIN subscription_plans p ON p.key=s.plan_key WHERE s.organization_id=$1`, params: [workspace.id] }).rows[0];
        if (seats.seat_limit !== null && Number(seats.members) >= Number(seats.seat_limit)) throw new WorkspaceError('Le quota de sièges est atteint.', 409);
      }
      yield { sql: 'UPDATE organization_memberships SET role=$1,status=$2 WHERE organization_id=$3 AND user_id=$4', params: [role, status, workspace.id, targetId] };
      if (status === 'revoked') yield { sql: 'DELETE FROM team_memberships WHERE organization_id=$1 AND user_id=$2', params: [workspace.id, targetId] };
    } else if (action === 'team') {
      if (workspace.plan_key === 'starter') throw new WorkspaceError('Les équipes nécessitent une offre Team.', 402);
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2 || name.length > 60) throw new WorkspaceError('Nom de l’équipe : 2 à 60 caractères.');
      const description = typeof body.description === 'string' ? body.description.slice(0, 500) : '';
      yield { sql: 'INSERT INTO teams (id,organization_id,name,description,created_at) VALUES ($1,$2,$3,$4,$5)', params: [randomUUID(), workspace.id, name, description, at] };
    } else if (action === 'team-members') {
      const teamId = String(body.teamId ?? '');
      const team = (yield { sql: 'SELECT id FROM teams WHERE id=$1 AND organization_id=$2', params: [teamId, workspace.id] }).rows[0];
      if (!team) throw new WorkspaceError('Équipe introuvable.', 404);
      if (actor.role === 'manager') {
        const managed = (yield { sql: 'SELECT user_id FROM team_memberships WHERE organization_id=$1 AND team_id=$2 AND user_id=$3', params: [workspace.id, teamId, user.id] }).rows[0];
        if (!managed) throw new WorkspaceError('Vous ne gérez pas cette équipe.', 403);
      }
      const ids = Array.isArray(body.userIds) ? Array.from(new Set(body.userIds.filter(id => typeof id === 'string'))) as string[] : [];
      for (const id of ids) {
        const member = (yield { sql: "SELECT user_id FROM organization_memberships WHERE organization_id=$1 AND user_id=$2 AND status='active'", params: [workspace.id, id] }).rows[0];
        if (!member) throw new WorkspaceError('Chaque membre doit appartenir au workspace.');
      }
      yield { sql: 'DELETE FROM team_memberships WHERE organization_id=$1 AND team_id=$2', params: [workspace.id, teamId] };
      for (const id of ids) yield { sql: 'INSERT INTO team_memberships (organization_id,team_id,user_id) VALUES ($1,$2,$3)', params: [workspace.id, teamId, id] };
    } else if (action === 'settings') {
      const name = typeof body.name === 'string' ? body.name.trim() : workspace.name;
      const accent = typeof body.accent === 'string' ? body.accent : workspace.accent;
      if (name.length < 2 || name.length > 80 || !/^#[a-f0-9]{6}$/i.test(accent)) throw new WorkspaceError('Nom ou couleur invalide.');
      yield { sql: 'UPDATE organizations SET name=$1,accent=$2,allow_public_sharing=$3 WHERE id=$4', params: [name, accent, body.allowPublicSharing === true ? 1 : 0, workspace.id] };
    } else throw new WorkspaceError('Action invalide.');
    yield auditQuery(workspace.id, user.email, action, invitationEmail || String(body.userId ?? body.teamId ?? ''));
  }
  await identityTransaction(operation());
  if (invitationEmail) {
    const link = new URL(`/invite/${token}`, process.env.NEXT_PUBLIC_APP_URL || req.url).toString();
    const lang = requestLanguage(req);
    const message = transactionalTemplate({ lang, title: translate(lang, "workspace.actions.your.team.is.waiting.on.axly"), intro: translate(lang, "workspace.actions.you.have.been.invited.to.join", { name: workspace.name }), action: translate(lang, "workspace.actions.join.the.team"), url: link, note: translate(lang, "workspace.actions.this.link.is.valid.for.7.days.and") });
    const mailed = await sendMail({ to: invitationEmail, ...message, lang, kind:'invitation', organizationId:workspace.id, reference:{type:'invitation',id:hash(token)} });
    return { updated: true, invitationLink: link, mailed };
  }
  return { updated: true };
}

export async function invitationInfo(token: string) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) throw new WorkspaceError('Invitation introuvable.', 404);
  const invitation = (await getIdentityPool().query(`SELECT i.id,i.organization_id,i.email,i.role,i.expires_at,i.accepted_at,i.revoked_at,o.name,o.slug,o.status FROM organization_invitations i JOIN organizations o ON o.id=i.organization_id WHERE i.token_hash=$1`, [hash(token)])).rows[0];
  if (!invitation || invitation.accepted_at || invitation.revoked_at || invitation.expires_at <= new Date().toISOString() || invitation.status !== 'active') throw new WorkspaceError('Invitation expirée, révoquée ou déjà acceptée.', 410);
  return invitation;
}
export async function acceptInvitation(token: string, user: { id: string; email: string }) {
  const invitation = await invitationInfo(token);
  if (invitation.email !== user.email.toLowerCase()) throw new WorkspaceError('Connectez-vous avec le compte personnel destinataire de cette invitation.', 403);
  const now = new Date().toISOString();
  function* operation(): Generator<IdentityQuery, void, IdentityResult> {
    const valid = (yield { sql: 'SELECT id FROM organization_invitations WHERE id=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2', params: [invitation.id, now] }).rows[0];
    if (!valid) throw new WorkspaceError('Invitation déjà utilisée ou expirée.', 410);
    const seats = (yield { sql: `SELECT p.seat_limit,(SELECT count(*) FROM organization_memberships WHERE organization_id=$1 AND status='active') AS members FROM subscriptions s JOIN subscription_plans p ON p.key=s.plan_key WHERE s.organization_id=$1`, params: [invitation.organization_id] }).rows[0];
    const existing = (yield { sql: "SELECT user_id FROM organization_memberships WHERE organization_id=$1 AND user_id=$2 AND status='active'", params: [invitation.organization_id, user.id] }).rows[0];
    if (!existing && seats.seat_limit !== null && Number(seats.members) >= Number(seats.seat_limit)) throw new WorkspaceError('Le quota de sièges est atteint.', 409);
    if (!existing) yield { sql: "INSERT INTO organization_memberships (organization_id,user_id,role,status,joined_at) VALUES ($1,$2,$3,'active',$4) ON CONFLICT(organization_id,user_id) DO UPDATE SET role=excluded.role,status='active',joined_at=excluded.joined_at", params: [invitation.organization_id, user.id, invitation.role, now] };
    yield { sql: 'UPDATE organization_invitations SET accepted_at=$1 WHERE id=$2', params: [now, invitation.id] };
    yield auditQuery(invitation.organization_id, user.email, 'invitation.accepted');
  }
  await identityTransaction(operation());
  return workspaceFor(invitation.slug, user.id);
}
