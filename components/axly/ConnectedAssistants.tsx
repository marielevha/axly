"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";

import { useState } from 'react';
import { useApi, apiSend } from '@/lib/client';
import { Button, Card } from '@/components/axly/ui';

interface Connection { id: string; client_name: string; scope: string; created_at: string; expires_at: string; revoked_at: string | null; invalidated: boolean; workspaces: { id: string; name: string; slug: string }[] }
export function ConnectedAssistants() {
  const { lang } = useI18n();
  const labels: Record<string, string> = { 'categories:propose': translate(lang, 'McpCategories.scope'), 'prompts:read': translate(lang, "AxlyApp.prompts"), 'favorites:read': translate(lang, "FavoritesView.favorites"), 'collections:read': translate(lang, "CollectionsView.collections"), 'private:read': translate(lang, "components.axly.ConnectedAssistants.private.content.and.drafts"), 'prompts:write': translate(lang, "components.axly.ConnectedAssistants.community.editing.confirmation.required"), 'prompts:publish': translate(lang, "components.axly.ConnectedAssistants.community.publication.confirmation.required"), 'teams:read': translate(lang, 'ui.oauth.teamsRead'), 'teams:write': translate(lang, "components.axly.ConnectedAssistants.teams.editing.confirmation.required"), 'teams:publish': translate(lang, "components.axly.ConnectedAssistants.teams.publication.confirmation.required") };


  const api = useApi<{ connections: Connection[] }>('/api/oauth/connections');
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  async function revoke(id: string) {
    setBusy(id); setError(''); setNotice('');
    try { await apiSend('/api/oauth/connections', 'DELETE', { id }); setNotice(translate(lang, "components.axly.ConnectedAssistants.assistant.access.revoked")); await api.reload(); }
    catch { setError(translate(lang, "components.axly.ConnectedAssistants.unable.to.revoke.access.try.again")); } finally { setBusy(null); }
  }
  return <Card className="space-y-4 p-5"><h2 className="font-display text-base font-semibold">{translate(lang, "components.axly.ConnectedAssistants.connected.assistants")}</h2><p className="text-sm text-subtle">{translate(lang, "components.axly.ConnectedAssistants.assistants.have.only.the.permissions.you.grant.every")}</p>
    {api.loading && <p role="status" className="text-sm">{translate(lang, "common.loading")}</p>}
    {api.error && <p role="alert" className="text-sm text-bad">{translate(lang, "components.axly.ConnectedAssistants.unable.to.load.connections")}{" "}<button className="underline" onClick={() => void api.reload()}>{translate(lang, "common.retry")}</button></p>}
    {error && <p role="alert" className="text-sm text-bad">{error}</p>}{notice && <p role="status" className="text-sm text-brand">{notice}</p>}
    {api.data?.connections.length === 0 && <p className="text-sm text-subtle">{translate(lang, "components.axly.ConnectedAssistants.no.assistant.connected.start.connecting.from.your.mcp")}{" "}<code className="break-all">/api/mcp/personal</code>.</p>}
    {api.data?.connections.map(c => {
      const inactive = !!c.revoked_at || c.invalidated || Date.parse(c.expires_at) <= Date.now();
      return <div key={c.id} className="space-y-2 rounded-xl border border-line p-4">
        <p className="font-semibold">{c.client_name}</p>
        <p className="text-xs text-subtle">{c.scope.split(' ').map(s => labels[s] ?? s).join(' · ')}</p>
        {!!c.workspaces?.length && <p className="text-xs text-subtle">{translate(lang, "components.axly.ConnectedAssistants.organizations")}{" "}{c.workspaces.map(w => w.name).join(', ')}</p>}
        <p className="text-xs text-subtle">{translate(lang, "components.axly.ConnectedAssistants.authorized.on")}{" "}{new Date(c.created_at).toLocaleDateString()} · {c.revoked_at ? translate(lang, "components.axly.ConnectedAssistants.revoked") : c.invalidated ? translate(lang, "components.axly.ConnectedAssistants.invalidated.by.a.password.change") : inactive ? translate(lang, "MailAdminView.expired") : `Expire le ${new Date(c.expires_at).toLocaleDateString()}`}</p>
        {!inactive && <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void revoke(c.id)}>{busy === c.id ? translate(lang, "components.axly.ConnectedAssistants.revoking") : translate(lang, "components.axly.ConnectedAssistants.revoke.access")}</Button>}
      </div>;
    })}
  </Card>;
}
