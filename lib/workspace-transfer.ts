import { and as _liveAnd } from 'drizzle-orm';
import { liveContent as _liveContent } from '@/lib/live-content';
﻿import { randomUUID } from 'node:crypto';
import { db, getIdentityPool, getDatabasePool } from '@/lib/db';
import { prompts } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { workspacePool } from '@/lib/workspace-pools';
import { inWorkspace, inCommunity } from '@/lib/workspace-context';
import { workspaceFor, requireAvailableSeats, auditQuery, WorkspaceError } from '@/lib/workspaces';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { workspaceTransaction } from '@/lib/workspace-transaction';
import { databaseProvider } from '@/lib/database-config';
import type { WorkspaceSummary } from '@/lib/workspace-types';

export async function transferContext(slug: string, user: { id: string; email: string }, readOnly = false) {
  const workspace = await workspaceFor(slug, user.id);
  if (!readOnly && workspace.role === 'viewer') throw new WorkspaceError('Le rôle Viewer ne permet pas de publier.', 403);
  if (!readOnly && !['active','trialing'].includes(workspace.subscription_status) && !(billingProvider() === 'stripe' && workspace.subscription_status === 'configuration_pending' && process.env.NODE_ENV !== 'production')) throw new WorkspaceError('Abonnement Teams inactif.', 402);
  if (!readOnly) await requireAvailableSeats(workspace.id);
  const teams = await getIdentityPool().query('SELECT team_id FROM team_memberships WHERE organization_id=$1 AND user_id=$2', [workspace.id, user.id]);
  return { workspace, context: { id: workspace.id, slug, name: workspace.name, role: workspace.role, userId: user.id, email: user.email, pool: await workspacePool(workspace.id), teamIds: teams.rows.map(row => String(row.team_id)) } };
}
async function provenanceTable(workspace: WorkspaceSummary): Promise<void> {
  const pool = getDatabasePool();
  await pool.query(`CREATE TABLE IF NOT EXISTS prompt_provenance (prompt_id text PRIMARY KEY REFERENCES prompts(id) ON DELETE CASCADE,source_prompt_id text NOT NULL,source_author_email text NOT NULL,source_author_name text NOT NULL,imported_by text NOT NULL,imported_at text NOT NULL,organization_id text NOT NULL DEFAULT '${workspace.id}' CHECK(organization_id='${workspace.id}'),created_at timestamptz DEFAULT now());
    CREATE UNIQUE INDEX IF NOT EXISTS prompt_provenance_source_idx ON prompt_provenance(source_prompt_id,imported_by);`);
  if (databaseProvider === 'postgres') {
    await pool.query(`ALTER TABLE prompt_provenance ENABLE ROW LEVEL SECURITY; ALTER TABLE prompt_provenance FORCE ROW LEVEL SECURITY; DROP POLICY IF EXISTS provenance_scope ON prompt_provenance;
      CREATE POLICY provenance_scope ON prompt_provenance USING (organization_id=current_setting('axly.organization_id',true) AND prompt_id IN (SELECT id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts)) WITH CHECK (organization_id=current_setting('axly.organization_id',true) AND prompt_id IN (SELECT id FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts));`);
  }
}
interface CopySource { title: string; description: string; body: string; tags: unknown; variables: unknown; variableTypes: unknown; variableOptions: unknown; aiModel: string; difficulty: string }
function* copyQueries(id: string, source: CopySource, user: { email: string; name: string }, note: string): Generator<IdentityQuery, void, IdentityResult> {
  const json = (value: unknown): string => typeof value === 'string' ? value : JSON.stringify(value ?? {});
  yield { sql: `INSERT INTO prompts (id,title,description,body,tags,variables,variable_types,variable_options,ai_model,difficulty,status,visibility,author_email,author_name,published_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'published','team',$11,$12,$13)`, params: [id, source.title, source.description, source.body, json(source.tags), json(source.variables), json(source.variableTypes), json(source.variableOptions), source.aiModel, source.difficulty, user.email, user.name, new Date().toISOString()] };
  yield { sql: 'INSERT INTO prompt_versions (id,prompt_id,version_number,body,note,author_email) VALUES ($1,$2,1,$3,$4,$5)', params: [randomUUID(), id, source.body, note, user.email] };
}
export async function importCommunityPrompt(slug: string, user: { id: string; email: string; name: string }, body: Record<string, unknown>) {
  const { workspace, context } = await transferContext(slug, user);
  if (typeof body.promptId !== 'string') throw new WorkspaceError('Prompt invalide.');
  const original = (await getIdentityPool().query("SELECT p.*,COALESCE(r.reuse_allowed,0) AS reuse_allowed FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) p LEFT JOIN prompt_reuse_permissions r ON r.prompt_id=p.id WHERE p.id=$1 AND p.status='published' AND p.visibility='team'", [body.promptId])).rows[0];
  if (!original) throw new WorkspaceError('Prompt public introuvable.', 404);
  if (!original.reuse_allowed && original.author_email !== user.email) throw new WorkspaceError('L’auteur n’a pas autorisé la réutilisation de ce prompt dans Teams.', 403);
  if (body.confirmAttribution !== true) throw new WorkspaceError('Confirmez que l’attribution à l’auteur original sera conservée.');
  return inWorkspace(context, async () => {
    await provenanceTable(workspace);
    const id = randomUUID();
    const source: CopySource = { ...original, variableTypes: original.variable_types, variableOptions: original.variable_options, aiModel: original.ai_model };
    function* operation(): Generator<IdentityQuery, { id: string }, IdentityResult> {
      const previous = (yield { sql: 'SELECT prompt_id FROM prompt_provenance WHERE source_prompt_id=$1 AND imported_by=$2', params: [original.id, user.email] }).rows[0];
      const targetId = previous ? String(previous.prompt_id) : id;
      if (body.collectionId) {
        if (workspace.plan_key === 'starter') throw new WorkspaceError('Les collections partagées nécessitent Team.', 402);
        const target = (yield { sql: 'SELECT owner_email FROM (SELECT * FROM collections WHERE deleted_at IS NULL) collections WHERE id=$1', params: [body.collectionId] }).rows[0];
        if (!target || target.owner_email !== user.email) throw new WorkspaceError('Collection inaccessible.', 404);
      }
      if (!previous) {
        yield* copyQueries(targetId, source, user, 'Copie attribuée depuis Axly Community');
        yield { sql: 'INSERT INTO prompt_provenance (prompt_id,source_prompt_id,source_author_email,source_author_name,imported_by,imported_at) VALUES ($1,$2,$3,$4,$5,$6)', params: [targetId, original.id, original.author_email, original.author_name, user.email, new Date().toISOString()] };
      }
      if (body.collectionId) yield { sql: 'INSERT INTO collection_prompts (id,collection_id,prompt_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', params: [randomUUID(), body.collectionId, targetId] };
      return { id: targetId };
    }
    const result = await workspaceTransaction(operation());
    const audit = auditQuery(workspace.id, user.email, 'community.prompt_imported', String(original.id));
    await getIdentityPool().query(audit.sql, audit.params);
    return result;
  });
}
export async function publishWorkspacePrompt(slug: string, user: { id: string; email: string; name: string }, body: Record<string, unknown>) {
  const { workspace, context } = await transferContext(slug, user);
  if (!['owner','admin'].includes(workspace.role)) throw new WorkspaceError('Validation d’un administrateur du workspace requise.', 403);
  const policy = (await getIdentityPool().query('SELECT allow_public_sharing FROM organizations WHERE id=$1', [workspace.id])).rows[0];
  if (!policy?.allow_public_sharing) throw new WorkspaceError('La publication vers Community est désactivée par votre organisation.', 403);
  if (body.confirmPublication !== true || typeof body.reviewNote !== 'string' || body.reviewNote.trim().length < 12 || body.reviewNote.length > 1000) throw new WorkspaceError('Confirmez la publication et documentez votre revue de confidentialité.');
  const source = await inWorkspace(context, async () => {
    await provenanceTable(workspace);
    const attributed = await getDatabasePool().query('SELECT prompt_id FROM prompt_provenance WHERE prompt_id=$1', [body.promptId]);
    if (attributed.rows.length) throw new WorkspaceError('Ce contenu possède déjà une source publique : partagez le lien de l’auteur original.');
    return (await db.select().from(prompts).where(_liveAnd(_liveContent('prompts'), eq(prompts.id, String(body.promptId)))).limit(1))[0];
  });
  if (!source || source.authorEmail !== user.email || source.status !== 'published') throw new WorkspaceError('Seul l’auteur habilité peut publier une copie de ce prompt.', 403);
  if (/(?:sk_(?:live|test)_[a-z0-9]+|AKIA[A-Z0-9]{16}|-----BEGIN.*PRIVATE KEY|(?:password|secret|token|api[_ -]?key)\s*[:=]\s*[^\s{][^\s]{5,})/i.test(`${source.title}\n${source.description}\n${source.body}`)) throw new WorkspaceError('La vérification de confidentialité a détecté un secret potentiel. Retirez-le avant publication.');
  const id = randomUUID();
  const note = body.reviewNote;
  return inCommunity(async () => {
    function* operation(): Generator<IdentityQuery, { id: string }, IdentityResult> {
      const current = (yield { sql: "SELECT o.allow_public_sharing,m.role FROM organizations o JOIN organization_memberships m ON m.organization_id=o.id WHERE o.id=$1 AND o.status='active' AND m.user_id=$2 AND m.status='active'", params: [workspace.id, user.id] }).rows[0];
      if (!current?.allow_public_sharing || !['owner','admin'].includes(String(current.role))) throw new WorkspaceError('Autorisation de publication retirée.', 403);
      const previous = (yield { sql: 'SELECT public_prompt_id FROM workspace_publications WHERE organization_id=$1 AND source_prompt_id=$2 AND actor_id=$3', params: [workspace.id, source.id, user.id] }).rows[0];
      if (previous) return { id: String(previous.public_prompt_id) };
      yield* copyQueries(id, source, user, 'Publication professionnelle explicitement validée');
      yield { sql: 'INSERT INTO workspace_publications (id,organization_id,source_prompt_id,public_prompt_id,actor_id,review_note,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)', params: [randomUUID(), workspace.id, source.id, id, user.id, note, new Date().toISOString()] };
      yield auditQuery(workspace.id, user.email, 'community.publication_approved', id);
      return { id };
    }
    return identityTransaction(operation());
  });
}
import { billingProvider } from '@/lib/billing-provider';
