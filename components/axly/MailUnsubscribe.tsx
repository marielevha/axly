"use client";
import { useEffect, useRef, useState } from 'react';
import { Card, Button } from '@/components/axly/ui';
import { useI18n } from '@/lib/i18n';
export function MailUnsubscribe() {
  const { t } = useI18n();
  const [token, setToken] = useState(''), [done, setDone] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const readToken = useRef(false);
  useEffect(() => { if (readToken.current) return; readToken.current = true; const value = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? ''; setToken(value); window.history.replaceState(null, '', window.location.pathname); }, []);
  async function submit() { setBusy(true); setError(''); try { const r = await fetch('/api/mail/unsubscribe', { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) }); if (!r.ok) throw Error(); setDone(true); } catch { setError(t('Ce lien est invalide ou le service est indisponible. Vous pouvez aussi modifier vos préférences dans les paramètres.', 'This link is invalid or the service is unavailable. You can also update your preferences in settings.')); } finally { setBusy(false); } }
  return <main className="min-h-screen bg-page px-4 py-16"><Card className="mx-auto max-w-lg space-y-5 p-6"><h1 className="font-display text-2xl font-bold">{t('Vos e-mails, votre choix', 'Your emails, your choice')}</h1><p className="text-sm text-subtle">{done ? t('Les notifications concernées ont été désactivées. Les messages de sécurité et votre compte restent inchangés.', 'These optional notifications have been turned off. Security messages and your account are unchanged.') : t('Confirmez pour arrêter ces notifications facultatives.', 'Confirm to stop these optional notifications.')}</p>{error && <p role="alert" className="text-sm text-bad">{error}</p>}{!done && <Button disabled={busy || !token} onClick={() => void submit()}>{t('Me désinscrire de ces notifications', 'Unsubscribe from these notifications')}</Button>}<a href="/settings" className="block text-sm text-brand underline">{t('Ouvrir mes paramètres', 'Open my settings')}</a></Card></main>;
}
