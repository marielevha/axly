"use client";
import { useState } from 'react';
import { useApi, apiSend } from '@/lib/client';
import { useI18n } from '@/lib/i18n';
import { useAppFeatures } from '@/components/axly/AppFeatures';
import { Card, Button } from '@/components/axly/ui';
export function EmailPreferences() {
  const { t } = useI18n(), { communityOnly } = useAppFeatures();
  const api = useApi<{ community: boolean; teams: boolean }>('/api/mail/preferences');
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  async function update(channel: 'community' | 'teams', checked: boolean) {
    if (!api.data) return; setBusy(true); setNotice('');
    try { await apiSend('/api/mail/preferences', 'PATCH', { ...api.data, [channel]: checked }); await api.reload(); setNotice(t('Préférences enregistrées.', 'Preferences saved.')); }
    catch { setNotice(t('Modification impossible. Réessayez.', 'Unable to update preferences. Please retry.')); } finally { setBusy(false); }
  }
  return <Card className="space-y-4 p-5"><h2 className="font-display text-base font-semibold">{t('E-mails et notifications', 'Email notifications')}</h2><p className="text-sm text-subtle">{t('Les e-mails de sécurité et les invitations restent disponibles. Les notifications ci-dessous sont facultatives et désactivées par défaut.', 'Security emails and invitations remain available. The notifications below are optional and off by default.')}</p>
    {api.loading && <p role="status" className="text-sm">{t('Chargement…', 'Loading…')}</p>}{api.error && <Button variant="outline" onClick={() => void api.reload()}>{t('Réessayer', 'Try again')}</Button>}
    {api.data && <fieldset disabled={busy} className="space-y-3"><label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={api.data.community} onChange={e => void update('community', e.target.checked)} /><span>{t('Recevoir mes notifications communautaires par e-mail (badges, podium).', 'Email me about my community achievements (badges and podium).')}</span></label>{!communityOnly && <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={api.data.teams} onChange={e => void update('teams', e.target.checked)} /><span>{t('Recevoir les notifications de mes espaces Teams.', 'Email me about my Teams workspaces.')}</span></label>}</fieldset>}
    {notice && <p role="status" className="text-sm text-brand">{notice}</p>}
  </Card>;
}
