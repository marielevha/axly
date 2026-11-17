"use client";
import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Globe, ShieldCheck } from 'lucide-react';
import { currentWorkspaceSlug } from '@/lib/workspace-client';
import type { Prompt } from '@/lib/types';
import type { WorkspaceOverview } from '@/lib/workspace-types';
import { useApi, apiSend } from '@/lib/client';
import { Button, Card } from '@/components/axly/ui';
export function PromptSharingTools({ prompt, isOwn }: { prompt: Prompt; isOwn: boolean }) {
  const [slug, setSlug] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [publicId, setPublicId] = useState('');
  useEffect(() => setSlug(currentWorkspaceSlug()), []);
  const workspace = useApi<WorkspaceOverview>(slug ? `/api/workspaces/${slug}` : null);
  const provenance = useApi<{ provenance: { source_prompt_id: string; source_author_name: string } | null }>(slug ? `/api/workspaces/${slug}/provenance/${prompt.id}` : null);
  const reuse = useApi<{ allowed: boolean }>(!slug && !prompt.organizationId && prompt.visibility === 'team' && prompt.status === 'published' ? `/api/prompts/${prompt.id}/reuse` : null);
  async function setReuse(allowed: boolean) { setBusy(true); setError(''); try { await apiSend(`/api/prompts/${prompt.id}/reuse`, 'POST', { allowed }); await reuse.reload(); setNotice('Droits de réutilisation enregistrés.'); } catch (e) { setError(e instanceof Error ? e.message : 'Modification impossible.'); } finally { setBusy(false); } }
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try { const result = await apiSend<{ id: string }>(`/api/workspaces/${slug}/publish`, 'POST', { promptId: prompt.id, confirmPublication: form.get('confirm') === 'on', reviewNote: form.get('note') }); setPublicId(result.id); setNotice('Une copie publique distincte a été créée. Votre original professionnel reste privé.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Publication impossible.'); }
    finally { setBusy(false); }
  }
  const source = provenance.data?.provenance;
  const canPublish = slug && isOwn && workspace.data?.isAdmin && workspace.data.allow_public_sharing && !source && prompt.status === 'published';
  if (!source && !canPublish && !(isOwn && !prompt.organizationId && prompt.visibility === 'team' && prompt.status === 'published')) return null;
  return <Card className="space-y-3 p-4 text-xs"><div className="flex items-center gap-2 font-semibold text-ink"><ShieldCheck size={16} className="text-brand" />Provenance et droits de partage</div>{source && <p className="leading-6 text-subtle">Adaptation interne d’un prompt de <strong className="text-ink">{source.source_author_name}</strong>. <a className="font-semibold text-brand underline" href={`/prompts/${source.source_prompt_id}`}>Voir l’original Community <ExternalLink size={12} className="inline" /></a></p>}{!prompt.organizationId && isOwn && <label className="flex items-start gap-2 text-subtle"><input type="checkbox" checked={reuse.data?.allowed ?? false} disabled={busy || reuse.loading} onChange={event => void setReuse(event.target.checked)} className="mt-0.5 accent-[#EB6739]" /><span>J’autorise la création de copies internes attribuées dans Axly Teams. L’auteur original et le lien source doivent rester visibles.</span></label>}{canPublish && !publicId && <details><summary className="cursor-pointer font-semibold text-brand">Publier volontairement une copie dans Community</summary><form onSubmit={publish} className="mt-4 space-y-3"><p className="leading-6 text-subtle">Votre organisation autorise cette fonction. Vérifiez les droits et retirez toute information professionnelle confidentielle. Un contrôle de secrets potentiels est aussi effectué côté serveur.</p><textarea name="note" required minLength={12} maxLength={1000} className="input min-h-20 w-full" aria-label="Revue de confidentialité" placeholder="Documentez votre revue de confidentialité et votre autorisation de publication…" /><label className="flex items-start gap-2"><input name="confirm" type="checkbox" required className="mt-0.5 accent-[#EB6739]" /><span>J’ai vérifié les droits et la confidentialité du contenu. Je confirme explicitement la création d’une copie publique.</span></label><Button size="sm" disabled={busy}><Globe size={14} />Créer la copie publique</Button></form></details>}{error && <p role="alert" className="text-bad">{error}</p>}{notice && <p role="status" className="text-[#2B7750]">{notice}</p>}{publicId && <a href={`/prompts/${publicId}`} className="block font-semibold text-brand underline">Voir la publication publique</a>}</Card>;
}
