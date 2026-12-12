"use client";
import { translate } from "@/lib/translations";

import { useEffect, useState } from 'react';
import { Card, Button } from '@/components/axly/ui';
import { useI18n } from '@/lib/i18n';
import { mcpUiError } from '@/lib/mcp-localization';
interface Preview { actionId: string; status: string; operation: string; workspace: string; workspaceSlug: string; teamName: string | null; args: Record<string, string>; before: { title: string; body: string; description: string; visibility: string; status: string; accessTeamId: string | null } | null; result: { path?: string; error?: string } | null }
export function McpActionConfirmation({ id }: { id: string }) {
  const { lang } = useI18n();
  const [loaded, setData] = useState<Preview | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const data = loaded?.actionId === id ? loaded : null;
  async function load(clearError = true) {
    try { const res = await fetch('/api/mcp/actions/' + id, { cache: 'no-store', signal: AbortSignal.timeout(20000) }); const value = await res.json(); if (!res.ok) throw Error(value.error); setData(value); if (clearError) setError(''); }
    catch (e) { setError(mcpUiError(e, lang)); }
  }
  useEffect(() => { void load(); }, [id]);
  async function decide(decision: string) {
    if (!data || data.actionId !== id || data.status !== 'pending') return;
    setBusy(true); setError('');
    try { const res = await fetch('/api/mcp/actions/' + id, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) }); const value = await res.json(); if (!res.ok) throw Error(value.error); await load(); }
    catch (e) { setError(mcpUiError(e, lang)); await load(false); }
    finally { setBusy(false); }
  }
  const args = data?.args, before = data?.before;
  const audience = args?.visibility ?? before?.visibility;
  return <main className="min-h-screen bg-paper px-4 py-12"><Card className="mx-auto max-w-3xl space-y-5 p-6">
    <h1 className="font-display text-2xl font-bold">{translate(lang, "components.axly.McpActionConfirmation.approve.an.action.from.your.assistant")}</h1>
    {error && <p role="alert" className="text-sm text-bad">{error} <button className="underline" onClick={() => void load()}>{translate(lang, "components.axly.McpActionConfirmation.check.result")}</button></p>}
    {!data && !error && <p role="status">{translate(lang, "common.loading")}</p>}
    {data && <><div className="rounded-xl border-2 border-brand bg-brand/5 p-4"><p className="font-semibold">{translate(lang, "components.axly.McpActionConfirmation.target.workspace")}{" "}{data.workspace}</p><p className="text-sm">{data.workspaceSlug === 'community' ? 'Axly Community' : `Espace de travail privé : ${data.workspaceSlug}`} · {audience === 'private' ? translate(lang, "components.axly.McpActionConfirmation.visible.only.to.you") : args?.accessTeamId || before?.accessTeamId ? `Équipe : ${data.teamName ?? args?.accessTeamId ?? before?.accessTeamId}` : data.workspaceSlug === 'community' ? translate(lang, "components.axly.McpActionConfirmation.public.community.audience") : translate(lang, "components.axly.McpActionConfirmation.organization")}</p></div>
      <p className="font-semibold">{data.operation === 'create_prompt' ? translate(lang, "components.axly.McpActionConfirmation.create.a.draft") : data.operation === 'publish_prompt' ? translate(lang, "components.axly.McpActionConfirmation.publish.prompt") : translate(lang, "components.axly.McpActionConfirmation.edit.prompt")}</p>
      {data.workspaceSlug === 'community' && audience === 'team' && (data.operation === 'publish_prompt' || before?.status === 'published') && <p className="rounded-xl bg-brand/10 p-3 text-sm">{translate(lang, "components.axly.McpActionConfirmation.this.content.will.be.publicly.accessible.check.that")}</p>}
      <h2 className="font-display text-xl font-semibold break-words">{args?.title ?? before?.title}</h2><p className="whitespace-pre-wrap break-words text-sm">{args?.description ?? before?.description}</p>
      {before && args?.title && args.title !== before.title && <p className="text-xs text-subtle">{translate(lang, "components.axly.McpActionConfirmation.current.title")}{" "}{before.title}</p>}
      {before && args?.body && <details className="rounded-xl border border-line p-3"><summary className="cursor-pointer text-sm font-semibold">{translate(lang, "components.axly.McpActionConfirmation.current.content")}</summary><pre className="mt-3 whitespace-pre-wrap break-words text-sm">{before.body}</pre></details>}
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line p-4 text-sm">{args?.body ?? before?.body}</pre>
      {args?.categoryId && <p className="break-all text-xs text-subtle">{translate(lang, "components.axly.McpActionConfirmation.category")}{" "}{args.categoryId}</p>}{args?.aiModel && <p className="text-xs text-subtle">{translate(lang, "components.axly.McpActionConfirmation.model")}{" "}{args.aiModel}</p>}
      {data.status === 'pending' ? <div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={() => void decide('approve')}>{busy ? translate(lang, "MailAdminView.processing") : translate(lang, "components.axly.McpActionConfirmation.confirm.this.action")}</Button><Button variant="outline" disabled={busy} onClick={() => void decide('reject')}>{translate(lang, "CategoryManager.reject")}</Button></div> : <p role="status" className="text-sm font-semibold">{data.status === 'completed' ? translate(lang, "components.axly.McpActionConfirmation.action.completed") : data.status === 'executing' ? translate(lang, "components.axly.McpActionConfirmation.action.in.progress.or.result.needs.checking.do") : data.status === 'rejected' ? translate(lang, "components.axly.McpActionConfirmation.action.declined") : data.status === 'expired' ? translate(lang, "components.axly.McpActionConfirmation.request.expired.prepare.a.new.action.from.your") : translate(lang, "components.axly.McpActionConfirmation.action.not.performed")}</p>}
      {data.result?.error && <p role="alert" className="text-sm text-bad">{data.result.error}</p>}{data.result?.path && <a className="text-brand underline" href={data.result.path}>{translate(lang, "components.axly.McpActionConfirmation.open.prompt.in.axly")}</a>}
    </>}
  </Card></main>;
}
