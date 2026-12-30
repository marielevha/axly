"use client";
import { defaultMcpConsentScopes } from '@/lib/mcp-consent-scopes';
import { translate } from "@/lib/translations";

import { useEffect, useState } from 'react';
import { Card, Button } from '@/components/axly/ui';
import { AxlyMascot } from '@/components/axly/AxlyMascot';
import { useI18n, tWorkspaceRole } from '@/lib/i18n';
import { mcpUiError } from '@/lib/mcp-localization';


interface Consent { requestId: string; clientName: string; redirectUri: string; scopes: string[]; userName: string; workspaces: { id: string; name: string; slug: string; role: string }[] }
export function OAuthConsent() {
  const { lang } = useI18n();
  const labels: Record<string, string> = { 'categories:propose': translate(lang, 'McpCategories.scope'),
  'prompts:read': translate(lang, 'ui.oauth.publicPrompts'), 'favorites:read': translate(lang, 'ui.oauth.favorites'), 'collections:read': translate(lang, 'ui.oauth.collections'),
  'private:read': translate(lang, "components.axly.OAuthConsent.include.my.private.prompts.and.drafts"),
  'prompts:write': translate(lang, "components.axly.OAuthConsent.create.and.edit.my.community.prompts.after.confirmation"),
  'prompts:publish': translate(lang, "components.axly.OAuthConsent.publish.my.community.prompts.after.confirmation.in.axly"),
  'teams:read': translate(lang, "components.axly.OAuthConsent.read.the.organizations.selected.below"),
  'teams:write': translate(lang, "components.axly.OAuthConsent.create.and.edit.my.teams.prompts.after.confirmation"),
  'teams:publish': translate(lang, "components.axly.OAuthConsent.publish.my.teams.prompts.after.confirmation.in.axly"),
};

  const [data, setData] = useState<Consent | null>(null), [scopes, setScopes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);
  async function load() {
    setError('');
    try {
      const res = await fetch('/api/oauth/authorize' + window.location.search, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      if (res.status === 401) { window.location.assign('/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); return; }
      if (!res.ok) throw Error(translate(lang, "components.axly.OAuthConsent.this.request.is.invalid.or.the.service.is"));
      const value = await res.json() as Consent; setData(value); setScopes(defaultMcpConsentScopes(value.scopes)); setWorkspaceIds([]);
    } catch (e) { setError(mcpUiError(e, lang)); }
  }
  useEffect(() => { void load(); }, []);
  async function decide(decision: 'allow' | 'deny') {
    if (!data) return; setBusy(true); setError('');
    try {
      const res = await fetch('/api/oauth/authorize', { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requestId: data.requestId, decision, scope: scopes.join(' '), workspaceIds }) });
      if (!res.ok) throw Error(translate(lang, "components.axly.OAuthConsent.authorization.unavailable.or.expired.restart.the.connection.from"));
      const value = await res.json(); window.location.assign(value.redirect);
    } catch (e) { setError(mcpUiError(e, lang)); setBusy(false); }
  }
  return <main className="min-h-screen bg-paper px-4 py-12"><Card className="mx-auto max-w-xl space-y-5 p-6">
    <AxlyMascot variant="wave" size={72} /><h1 className="font-display text-2xl font-bold text-ink">{translate(lang, "components.axly.OAuthConsent.connect.an.assistant.to.axly")}</h1>
    <p className="text-sm text-subtle">{translate(lang, "components.axly.OAuthConsent.you.stay.in.control.no.password.is.shared")}</p>
    {error && <p role="alert" className="text-sm text-bad">{error} <button className="underline" onClick={() => void load()}>{translate(lang, "common.retry")}</button></p>}
    {!data && !error && <p role="status">{translate(lang, "components.axly.OAuthConsent.loading.request")}</p>}
    {data && <><div className="rounded-xl border border-line p-4"><p className="font-semibold">{data.clientName}</p><p className="break-all text-sm text-subtle">{translate(lang, "components.axly.OAuthConsent.destination")}{" "}{new URL(data.redirectUri).origin}</p><p className="mt-2 text-xs text-subtle">{translate(lang, "components.axly.OAuthConsent.the.name.is.supplied.by.the.application.without")}</p></div>
      <p className="text-sm">{translate(lang, "components.axly.OAuthConsent.account")}{" "}<strong>{data.userName}</strong> {" "}{translate(lang, "components.axly.OAuthConsent.axly.community")}</p>
      <fieldset disabled={busy} className="space-y-3"><legend className="mb-3 font-semibold">{translate(lang, "components.axly.OAuthConsent.permissions.to.authorize")}</legend>{data.scopes.map(scope => <label key={scope} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm"><input type="checkbox" checked={scopes.includes(scope)} disabled={['teams:write','teams:publish'].includes(scope) && !scopes.includes('teams:read')} onChange={e => { const checked = e.target.checked; setScopes(current => checked ? [...current, scope] : current.filter(s => s !== scope && !(scope === 'teams:read' && s.startsWith('teams:')))); if (scope === 'teams:read' && !checked) setWorkspaceIds([]); }} className="mt-1" /><span>{labels[scope]}{scope === 'private:read' && <span className="mt-1 block text-xs text-subtle">{translate(lang, "components.axly.OAuthConsent.this.content.may.be.sent.to.the.selected")}</span>}</span></label>)}</fieldset>
      {scopes.includes('teams:read') && <fieldset disabled={busy} className="space-y-3 rounded-xl border border-line p-4"><legend className="font-semibold">{translate(lang, "components.axly.OAuthConsent.authorized.organizations")}</legend>{data.workspaces.map(w => <label key={w.id} className="flex items-start gap-3 text-sm"><input type="checkbox" checked={workspaceIds.includes(w.id)} onChange={e => setWorkspaceIds(current => e.target.checked ? [...current,w.id] : current.filter(id => id !== w.id))} /><span>{w.name} <span className="text-subtle">({tWorkspaceRole(w.role, lang)})</span></span></label>)}{!data.workspaces.length && <p className="text-sm text-subtle">{translate(lang, "components.axly.OAuthConsent.no.organization.available.deselect.teams.permission.to.continue")}</p>}</fieldset>}
      <p className="text-xs text-subtle">{translate(lang, "components.axly.OAuthConsent.authorization.lasts.up.to.30.days.and.can")}</p>
      <div className="flex flex-wrap gap-3"><Button disabled={busy || !scopes.some(s => s !== 'private:read') || scopes.includes('teams:read') && !workspaceIds.length} onClick={() => void decide('allow')}>{busy ? translate(lang, "MailAdminView.processing") : translate(lang, "components.axly.OAuthConsent.authorize.selected.permissions")}</Button><Button variant="outline" disabled={busy} onClick={() => void decide('deny')}>{translate(lang, "CategoryManager.reject")}</Button></div></>}
  </Card></main>;
}
