"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";

import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Globe, ShieldCheck } from 'lucide-react';
import { currentWorkspaceSlug } from '@/lib/workspace-client';
import type { Prompt } from '@/lib/types';
import type { WorkspaceOverview } from '@/lib/workspace-types';
import { useApi, apiSend } from '@/lib/client';
import { Button, Card } from '@/components/axly/ui';
export function PromptSharingTools({ prompt, isOwn }: { prompt: Prompt; isOwn: boolean }) {
  const { lang } = useI18n();

  const [slug, setSlug] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [publicId, setPublicId] = useState('');
  useEffect(() => setSlug(currentWorkspaceSlug()), []);
  const workspace = useApi<WorkspaceOverview>(slug ? `/api/workspaces/${slug}` : null);
  const provenance = useApi<{ provenance: { source_prompt_id: string; source_author_name: string } | null }>(slug ? `/api/workspaces/${slug}/provenance/${prompt.id}` : null);
  const reuse = useApi<{ allowed: boolean }>(!slug && !prompt.organizationId && prompt.visibility === 'team' && prompt.status === 'published' ? `/api/prompts/${prompt.id}/reuse` : null);
  async function setReuse(allowed: boolean) { setBusy(true); setError(''); try { await apiSend(`/api/prompts/${prompt.id}/reuse`, 'POST', { allowed }); await reuse.reload(); setNotice(translate(lang, "components.axly.PromptSharingTools.reuse.permissions.saved")); } catch (e) { setError(e instanceof Error ? e.message : translate(lang, "components.axly.AccountSecurityPanel.unable.to.save.changes")); } finally { setBusy(false); } }
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try { const result = await apiSend<{ id: string }>(`/api/workspaces/${slug}/publish`, 'POST', { promptId: prompt.id, confirmPublication: form.get('confirm') === 'on', reviewNote: form.get(translate(lang, "badge.rules.rating")) }); setPublicId(result.id); setNotice(translate(lang, "components.axly.PromptSharingTools.a.separate.public.copy.has.been.created.your")); }
    catch (e) { setError(e instanceof Error ? e.message : translate(lang, "components.axly.PromptSharingTools.unable.to.publish")); }
    finally { setBusy(false); }
  }
  const source = provenance.data?.provenance;
  const canPublish = slug && isOwn && workspace.data?.isAdmin && workspace.data.allow_public_sharing && !source && prompt.status === 'published';
  if (!source && !canPublish && !(isOwn && !prompt.organizationId && prompt.visibility === 'team' && prompt.status === 'published')) return null;
  return <Card className="space-y-3 p-4 text-xs"><div className="flex items-center gap-2 font-semibold text-ink"><ShieldCheck size={16} className="text-brand" />{translate(lang, "components.axly.PromptSharingTools.provenance.and.sharing.permissions")}</div>{source && <p className="leading-6 text-subtle">{translate(lang, "components.axly.PromptSharingTools.internal.adaptation.of.a.prompt.by")}{" "}<strong className="text-ink">{source.source_author_name}</strong>. <a className="font-semibold text-brand underline" href={`/prompts/${source.source_prompt_id}`}>{translate(lang, "components.axly.PromptSharingTools.view.the.community.original")}{" "}<ExternalLink size={12} className="inline" /></a></p>}{!prompt.organizationId && isOwn && <label className="flex items-start gap-2 text-subtle"><input type="checkbox" checked={reuse.data?.allowed ?? false} disabled={busy || reuse.loading} onChange={event => void setReuse(event.target.checked)} className="mt-0.5 accent-[#EB6739]" /><span>{translate(lang, "components.axly.PromptSharingTools.i.allow.attributed.internal.copies.in.axly.teams")}</span></label>}{canPublish && !publicId && <details><summary className="cursor-pointer font-semibold text-brand">{translate(lang, "components.axly.PromptSharingTools.voluntarily.publish.a.copy.in.community")}</summary><form onSubmit={publish} className="mt-4 space-y-3"><p className="leading-6 text-subtle">{translate(lang, "components.axly.PromptSharingTools.your.organization.allows.this.feature.check.your.rights")}</p><textarea name="note" required minLength={12} maxLength={1000} className="input min-h-20 w-full" aria-label={translate(lang, "components.axly.PromptSharingTools.confidentiality.review")} placeholder={translate(lang, "components.axly.PromptSharingTools.document.your.confidentiality.review.and.publication.authorization")} /><label className="flex items-start gap-2"><input name="confirm" type="checkbox" required className="mt-0.5 accent-[#EB6739]" /><span>{translate(lang, "components.axly.PromptSharingTools.i.have.checked.the.content.s.rights.and")}</span></label><Button size="sm" disabled={busy}><Globe size={14} />{translate(lang, "components.axly.PromptSharingTools.create.public.copy")}</Button></form></details>}{error && <p role="alert" className="text-bad">{error}</p>}{notice && <p role="status" className="text-[#2B7750]">{notice}</p>}{publicId && <a href={`/prompts/${publicId}`} className="block font-semibold text-brand underline">{translate(lang, "components.axly.PromptSharingTools.view.public.publication")}</a>}</Card>;
}
