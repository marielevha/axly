import { translate } from '@/lib/translations';
import { isEmailVerified } from '@/lib/auth/verification';
import { randomUUID } from 'node:crypto';
import { getDatabasePool, getIdentityPool } from '@/lib/db';
import { databaseProvider } from '@/lib/database-config';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { workspaceTransaction } from '@/lib/workspace-transaction';
import { activeWorkspace, inCommunity } from '@/lib/workspace-context';
import { authorizedGrant, ensureOAuth, oauthLimit, oauthOrigin, type OAuthIdentity } from '@/lib/mcp-oauth';
import { McpToolError, type McpTool } from '@/lib/mcp-tool-types';
import { inMcpWorkspace } from '@/lib/mcp-teams';
import { promptRevision } from '@/lib/mcp-revision';
import { extractVariables, sanitizeVariableTypes, sanitizeVariableOptions } from '@/lib/seed';
import { checkCategoryUsable } from '@/lib/category-access';
import { ANY_MODEL, checkModelUsable } from '@/lib/ai-models';
import { refreshBadges } from '@/lib/server-user';

const uuid = { type: 'string', format: 'uuid' }, target = { type: 'string', maxLength: 63, pattern: '^(community|[a-z0-9][a-z0-9-]{1,62})$' };
const content = { title: { type: 'string', maxLength: 120 }, description: { type: 'string', maxLength: 2000 }, body: { type: 'string', maxLength: 12000 }, categoryId: uuid, aiModel: { type: 'string', maxLength: 200 } };
const revision = { type: 'string', maxLength: 64, pattern: '^[a-f0-9]{64}$' };
const promptVisibility = {
  type: 'string', enum: ['team','private'], default: 'team',
  description: translate('en', 'McpVisibility.description'),
};
export const actionTools: McpTool[] = [
  ...[
    { name: 'create_prompt', description: translate('en', 'McpDrafts.createDescription'), properties: { workspace: target, ...content, visibility: promptVisibility, accessTeamId: uuid }, required: ['workspace','title','body'] },
    { name: 'update_prompt', description: translate('en', 'McpDrafts.updateDescription'), properties: { workspace: target, id: uuid, revision, ...content, versionNote: { type: 'string', maxLength: 200 } }, required: ['workspace','id','revision'] },
    { name: 'publish_prompt', description: translate('en', "mcp.tools.publish_prompt.description"), properties: { workspace: target, id: uuid, revision, visibility: promptVisibility, accessTeamId: uuid }, required: ['workspace','id','revision'] },
  ].map(t => ({ name: t.name, description: t.description, inputSchema: { type: 'object', properties: t.properties as Record<string, Record<string, unknown>>, required: t.required, additionalProperties: false }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } })),
  { name: 'get_mcp_action', description: translate('en', "mcp.tools.get_mcp_action.description"), inputSchema: { type: 'object', properties: { id: uuid }, required: ['id'], additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
];
export const actionsDDL = `CREATE TABLE IF NOT EXISTS internal_mcp_actions (
  id text PRIMARY KEY,user_id text NOT NULL,grant_id text NOT NULL REFERENCES internal_oauth_grants(id) ON DELETE CASCADE,
  payload text NOT NULL,status text NOT NULL CHECK(status IN ('pending','executing','completed','rejected','failed')),result text,
  created_at text NOT NULL,expires_at text NOT NULL);
CREATE INDEX IF NOT EXISTS internal_mcp_actions_actor_idx ON internal_mcp_actions(user_id,created_at);`;
let ready: Promise<void> | undefined;
export function ensureMcpActions() {
  ready ??= ensureOAuth().then(() => getIdentityPool().query(actionsDDL)).then(async () => {
    if (databaseProvider === 'postgres') await identityTransaction((function* (): Generator<IdentityQuery, void, IdentityResult> {
      yield { sql: 'ALTER TABLE internal_mcp_actions ENABLE ROW LEVEL SECURITY' };
      yield { sql: 'ALTER TABLE internal_mcp_actions FORCE ROW LEVEL SECURITY' };
      yield { sql: 'DROP POLICY IF EXISTS mcp_actor ON internal_mcp_actions' };
      yield { sql: "CREATE POLICY mcp_actor ON internal_mcp_actions USING (user_id=current_setting('axly.user_id',true)) WITH CHECK (user_id=current_setting('axly.user_id',true))" };
    })());
  }).catch(e => { ready = undefined; throw e; }); return ready;
}
async function actorTransaction<T>(userId: string, operation: Generator<IdentityQuery, T, IdentityResult>): Promise<T> {
  await ensureMcpActions();
  return identityTransaction((function* (): Generator<IdentityQuery, T, IdentityResult> {
    if (databaseProvider === 'postgres') yield { sql: "SELECT set_config('axly.user_id',$1,true)", params: [userId] };
    return yield* operation;
  })());
}
const at = () => new Date().toISOString();
export const requiredWriteScope = (name: string, workspace: string) => `${workspace === 'community' ? "prompts" : 'teams'}:${name === 'publish_prompt' ? 'publish' : 'write'}`;
function checkScope(identity: OAuthIdentity, name: string, workspace: string) {
  if (!identity.scopes.includes(requiredWriteScope(name, workspace))) throw new McpToolError(translate('en', "lib.mcplocalization.this.write.permission.was.not.authorized"), "lib.mcplocalization.this.write.permission.was.not.authorized");
}
const columns = 'id,title,description,body,author_email,status,visibility,category_id,ai_model,updated_at,variables,variable_types,variable_options';
async function inTarget<T>(identity: OAuthIdentity, workspace: string, callback: () => Promise<T>) {
  return workspace === 'community' ? inCommunity(callback) : inMcpWorkspace(identity, workspace, true, callback);
}
async function currentPrompt(id: string, identity: OAuthIdentity) {
  const r = await getDatabasePool().query(`SELECT ${columns}${activeWorkspace() ? ',access_team_id' : ''} FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id=$1 AND author_email=$2 AND status IN ('draft','published')`, [id, identity.email]);
  const p = r.rows[0];
  if (!p || (p.status !== 'published' || p.visibility === 'private') && !identity.scopes.includes('private:read')) throw new McpToolError(translate('en', "lib.mcplocalization.prompt.inaccessible.private.drafts.require.private.read"), "lib.mcplocalization.prompt.inaccessible.private.drafts.require.private.read");
  return p as Record<string, unknown>;
}
function checkTargetTeam(args: Record<string, unknown>) {
  if (args.accessTeamId && (!activeWorkspace() || !activeWorkspace()!.teamIds.includes(String(args.accessTeamId)))) throw new McpToolError(translate('en', "lib.mcplocalization.you.must.belong.to.the.selected.team"), "lib.mcplocalization.you.must.belong.to.the.selected.team");
}
// Community publishing requires a confirmed address (see lib/auth/verification.ts).
async function requireVerifiedPublisher(name: string, identity: OAuthIdentity) {
  if (name === 'publish_prompt' && !(await isEmailVerified(identity.email))) throw new McpToolError(translate('en', "server.messages.confirm.your.email.address.in.axly.before.publishing.drafts.remain.available"), "server.messages.confirm.your.email.address.in.axly.before.publishing.drafts.remain.available");
}
export async function prepareAction(name: string, args: Record<string, unknown>, identity: OAuthIdentity) {
  if (['create_prompt','publish_prompt'].includes(name) && args.visibility === undefined) args = { ...args, visibility: 'team' };
  const workspace = String(args.workspace); checkScope(identity, name, workspace);
  await oauthLimit('write:' + identity.userId, 30, 60000);
  if (name === 'update_prompt' && !Object.keys(content).some(k => k in args)) throw new McpToolError(translate('en', "lib.mcplocalization.provide.at.least.one.content.change"), "lib.mcplocalization.provide.at.least.one.content.change");
  return inTarget(identity, workspace, async () => {
    checkTargetTeam(args);
    await requireVerifiedPublisher(name, identity);
    let automaticDraft = name === 'create_prompt';
    if (name !== 'create_prompt') {
      const current = await currentPrompt(String(args.id), identity);
      if (name === 'publish_prompt') checkTargetTeam({ ...args, accessTeamId: args.accessTeamId ?? current.access_team_id });
      if (promptRevision(current) !== args.revision) throw new McpToolError(translate('en', "lib.mcplocalization.prompt.changed.read.the.current.revision.before.preparing"), "lib.mcplocalization.prompt.changed.read.the.current.revision.before.preparing");
      if (current.status === 'published' && name === 'update_prompt') checkScope(identity, 'publish_prompt', workspace);
      automaticDraft = name === 'update_prompt' && current.status === 'draft';
    }
    const id = randomUUID(), expires = new Date(Date.now() + 600000).toISOString();
    await actorTransaction(identity.userId, (function* (): Generator<IdentityQuery, void, IdentityResult> {
      yield { sql: 'DELETE FROM internal_mcp_actions WHERE user_id=$1 AND expires_at<$2', params: [identity.userId, new Date(Date.now() - 7 * 86400000).toISOString()] };
      yield { sql: "INSERT INTO internal_mcp_actions (id,user_id,grant_id,payload,status,created_at,expires_at) VALUES ($1,$2,$3,$4,'pending',$5,$6)", params: [id, identity.userId, identity.grantId, JSON.stringify({ name, args }), at(), expires] };
    })());
    if (automaticDraft) {
      const completed = await executeAction(id, identity.userId, 'approve', true);
      return { ...completed, actionId: id, confirmationRequired: false, message: translate('en', 'McpDrafts.saved') };
    }
    return { status: "pending", confirmationRequired: true, actionId: id, confirmationUrl: `${oauthOrigin()}/mcp/confirm/${id}`, expiresAt: expires,
      message: translate('en', "lib.mcplocalization.nothing.has.been.changed.ask.the.user.to") };
  });
}
async function getAction(id: string, userId: string) {
  return actorTransaction(userId, (function* (): Generator<IdentityQuery, Record<string, unknown>, IdentityResult> {
    const r = yield { sql: 'SELECT * FROM internal_mcp_actions WHERE id=$1 AND user_id=$2', params: [id, userId] };
    if (!r.rows[0]) throw new McpToolError(translate('fr', "lib.mcplocalization.action.inaccessible"), "lib.mcplocalization.action.inaccessible"); return r.rows[0];
  })());
}
export async function actionStatus(id: string, identity: OAuthIdentity) {
  const row = await getAction(id, identity.userId);
  if (row.grant_id !== identity.grantId) throw new McpToolError(translate('fr', "lib.mcplocalization.action.inaccessible"), "lib.mcplocalization.action.inaccessible");
  return { actionId: id, status: row.status === "pending" && String(row.expires_at) < at() ? 'expired' : row.status, result: row.result ? JSON.parse(String(row.result)) : null };
}
export async function previewAction(id: string, userId: string) {
  const row = await getAction(id, userId), identity = await authorizedGrant(String(row.grant_id), userId);
  if (!identity) throw new McpToolError(translate('en', "lib.mcplocalization.connection.expired.or.revoked"), "lib.mcplocalization.connection.expired.or.revoked");
  const payload = JSON.parse(String(row.payload)) as { name: string; args: Record<string, unknown> };
  checkScope(identity, payload.name, String(payload.args.workspace));
  return inTarget(identity, String(payload.args.workspace), async () => {
    checkTargetTeam(payload.args);
    const before = payload.name === 'create_prompt' ? null : await currentPrompt(String(payload.args.id), identity);
    if (before?.status === 'published' && payload.name === 'update_prompt') checkScope(identity, 'publish_prompt', String(payload.args.workspace));
    const teamId = payload.args.accessTeamId ?? before?.access_team_id;
    if (payload.name === 'publish_prompt') checkTargetTeam({ ...payload.args, accessTeamId: teamId });
    const teamName = activeWorkspace() && teamId ? (await getIdentityPool().query('SELECT name FROM teams WHERE id=$1 AND organization_id=$2', [teamId, activeWorkspace()!.id])).rows[0]?.name ?? null : null;
    return { actionId: id, status: row.status === "pending" && String(row.expires_at) < at() ? 'expired' : row.status,
      operation: payload.name, workspace: activeWorkspace()?.name ?? 'Axly Community', workspaceSlug: payload.args.workspace,
      args: payload.args, teamName, before: before ? { title: before.title, description: before.description, body: before.body, visibility: before.visibility, status: before.status, accessTeamId: before.access_team_id ?? null } : null,
      result: row.result ? JSON.parse(String(row.result)) : null };
  });
}
async function mutate(name: string, args: Record<string, unknown>, identity: OAuthIdentity, actionId: string, draftOnly = false) {
  const context = activeWorkspace();
  await requireVerifiedPublisher(name, identity);
  if (args.categoryId) { const err = await checkCategoryUsable(String(args.categoryId), identity.email, 'en'); if (err) throw new McpToolError(err); }
  if (args.aiModel) { const err = await checkModelUsable(String(args.aiModel), identity.email, 'en'); if (err) throw new McpToolError(err); }
  const transaction = context ? workspaceTransaction : identityTransaction;
  const result = await transaction((function* (): Generator<IdentityQuery, { id: string; versionCreated: boolean; published: boolean }, IdentityResult> {
    const id = name === 'create_prompt' ? actionId : String(args.id);
    let old: Record<string, unknown> | undefined;
    if (name !== 'create_prompt') {
      const r = yield { sql: `SELECT ${columns}${context ? ',access_team_id' : ''} FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id=$1 AND author_email=$2${databaseProvider === 'postgres' ? ' FOR UPDATE' : ''}`, params: [id, identity.email] };
      old = r.rows[0];
      if (!old || !['draft','published'].includes(String(old.status)) || promptRevision(old) !== args.revision) throw new McpToolError(translate('en', "lib.mcplocalization.prompt.changed.or.access.revoked.prepare.a.new"), "lib.mcplocalization.prompt.changed.or.access.revoked.prepare.a.new");
      // Checked under the row lock: a concurrent publication must never bypass confirmation.
      if (draftOnly && old.status !== 'draft') throw new McpToolError(translate('en', 'McpDrafts.changed'));
      if (name === 'publish_prompt') checkTargetTeam({ ...args, accessTeamId: args.accessTeamId ?? old.access_team_id });
      if (old.status === 'published' && name === 'update_prompt') checkScope(identity, 'publish_prompt', String(args.workspace));
    }
    const body = String(args.body ?? old?.body ?? '').trim(), variables = extractVariables(body);
    const types = sanitizeVariableTypes(variables, old?.variable_types), options = sanitizeVariableOptions(types, old?.variable_options);
    const time = at();
    if (!old) {
      yield { sql: `INSERT INTO prompts (id,title,description,body,author_email,author_name,status,visibility,category_id,ai_model,variables,variable_types,variable_options,updated_at${context ? ',access_team_id' : ''}) VALUES ($1,$2,$3,$4,$5,$6,'draft',$7,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13${context ? ',$14' : ''})`,
        params: [id, String(args.title).trim(), String(args.description ?? '').trim(), body, identity.email, identity.name, args.visibility, args.categoryId ?? null, args.aiModel ?? ANY_MODEL, JSON.stringify(variables), JSON.stringify(types), JSON.stringify(options), time, ...(context ? [args.accessTeamId ?? null] : [])] };
    } else if (name === 'publish_prompt') {
      yield { sql: `UPDATE prompts SET status='published',visibility=$1,published_at=COALESCE(published_at,$2),updated_at=$2${context ? ',access_team_id=$4' : ''} WHERE id=$3 AND deleted_at IS NULL`, params: [args.visibility, time, id, ...(context ? [args.accessTeamId ?? old.access_team_id ?? null] : [])] };
    } else {
      yield { sql: 'UPDATE prompts SET title=$1,description=$2,body=$3,category_id=$4,ai_model=$5,variables=$6::jsonb,variable_types=$7::jsonb,variable_options=$8::jsonb,updated_at=$9 WHERE id=$10 AND deleted_at IS NULL',
        params: [String(args.title ?? old.title).trim(), String(args.description ?? old.description).trim(), body, args.categoryId ?? old.category_id, args.aiModel ?? old.ai_model, JSON.stringify(variables), JSON.stringify(types), JSON.stringify(options), time, id] };
    }
    const versionCreated = !old || name === 'update_prompt' && body !== old.body;
    if (versionCreated) {
      yield { sql: 'INSERT INTO prompt_versions (prompt_id,version_number,body,note,author_email) SELECT $1,COALESCE(max(version_number),0)+1,$2,$3,$4 FROM (SELECT * FROM prompt_versions WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) prompt_versions WHERE prompt_id=$1', params: [id, body, args.versionNote ?? (old ? 'Updated via MCP' : 'Initial version via MCP'), identity.email] };
    }
    const published = name === 'publish_prompt';
    const justPublished = published && (old?.status !== 'published' || old.visibility === 'private' && args.visibility === 'team');
    if (justPublished) yield { sql: "INSERT INTO activities (type,actor_email,actor_name,prompt_id,prompt_title,detail) VALUES ('publish',$1,$2,$3,$4,'published via MCP after confirmation')", params: [identity.email, identity.name, id, old?.title] };
    return { id, versionCreated, published };
  })());
  if (result.published) await refreshBadges(identity.email, { promptId: result.id });
  return { ...result, workspace: args.workspace, path: `${context ? '/w/' + context.slug : ''}/prompts/${result.id}` };
}
export async function decideAction(id: string, userId: string, decision: string) {
  return executeAction(id, userId, decision);
}
async function executeAction(id: string, userId: string, decision: string, draftOnly = false) {
  if (!['approve','reject'].includes(decision)) throw new McpToolError(translate('en', "lib.mcplocalization.invalid.decision"), "lib.mcplocalization.invalid.decision");
  const row = await getAction(id, userId), identity = await authorizedGrant(String(row.grant_id), userId);
  if (!identity) throw new McpToolError(translate('en', "lib.mcplocalization.connection.expired.or.revoked"), "lib.mcplocalization.connection.expired.or.revoked");
  if (row.status !== "pending" || String(row.expires_at) < at()) throw new McpToolError(translate('en', "lib.mcplocalization.this.action.was.already.processed.or.expired"), "lib.mcplocalization.this.action.was.already.processed.or.expired");
  const { name, args } = JSON.parse(String(row.payload)) as { name: string; args: Record<string, unknown> };
  checkScope(identity, name, String(args.workspace));
  if (draftOnly && !['create_prompt','update_prompt'].includes(name)) throw new McpToolError(translate('en', 'McpDrafts.changed'));
  return inTarget(identity, String(args.workspace), async () => {
    checkTargetTeam(args);
    const claimed = await actorTransaction(userId, (function* (): Generator<IdentityQuery, boolean, IdentityResult> {
      const r = yield { sql: 'UPDATE internal_mcp_actions SET status=$1 WHERE id=$2 AND user_id=$3 AND status=$4 AND expires_at>$5 RETURNING id', params: [decision === 'approve' ? 'executing' : 'rejected', id, userId, "pending", at()] }; return r.rows.length === 1;
    })());
    if (!claimed) throw new McpToolError(translate('en', "lib.mcplocalization.this.action.was.already.processed.or.expired"), "lib.mcplocalization.this.action.was.already.processed.or.expired");
    if (decision === 'reject') return { status: 'rejected' };
    let result;
    try { result = await mutate(name, args, identity, id, draftOnly); }
    catch (e) {
      const knownFailure = e instanceof McpToolError;
      const message = knownFailure ? e.message : translate('en', "lib.mcplocalization.execution.result.uncertain.check.the.prompt.in.axly");
      await actorTransaction(userId, (function* (): Generator<IdentityQuery, void, IdentityResult> {
        yield { sql: 'UPDATE internal_mcp_actions SET status=$1,result=$2 WHERE id=$3 AND user_id=$4', params: [knownFailure ? 'failed' : 'executing', JSON.stringify({ error: message }), id, userId] };
      })());
      throw new McpToolError(message);
    }
    // A failed acknowledgement leaves 'executing'; never retry a potentially committed write.
    await actorTransaction(userId, (function* (): Generator<IdentityQuery, void, IdentityResult> {
      if (activeWorkspace()) yield { sql: 'INSERT INTO workspace_audit_logs (id,organization_id,actor_email,action,detail,created_at) VALUES ($1,$2,$3,$4,$5,$6)', params: [randomUUID(), activeWorkspace()!.id, identity.email, 'mcp.' + name, JSON.stringify({ actionId: id, promptId: result.id }), at()] };
      yield { sql: "UPDATE internal_mcp_actions SET status='completed',result=$1 WHERE id=$2 AND user_id=$3", params: [JSON.stringify(result), id, userId] };
    })());
    return { status: 'completed', result };
  });
}
