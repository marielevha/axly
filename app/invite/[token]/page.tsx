"use client";
import { use, useState } from 'react';
import { useApi, apiSend } from '@/lib/client';
import { AxlyMascot } from '@/components/axly/AxlyMascot';
import { Button, Card } from '@/components/axly/ui';
export default function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const info = useApi<{ name: string; emailHint: string }>(`/api/invitations/${token}`);
  const session = useApi<{ authenticated: boolean }>('/api/auth/session');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const next = encodeURIComponent(`/invite/${token}`);
  async function accept() { setBusy(true); try { const result = await apiSend<{ workspace: { slug: string } }>(`/api/invitations/${token}`, 'POST', {}); window.location.assign(`/w/${result.workspace.slug}`); } catch (e) { setError(e instanceof Error ? e.message : 'Invitation indisponible.'); setBusy(false); } }
  return <main className="flex min-h-screen items-center justify-center bg-page p-4 font-body text-ink"><Card className="w-full max-w-md space-y-5 p-8 text-center"><AxlyMascot variant="wave" size={90} className="mx-auto" /><span className="text-xs font-semibold uppercase tracking-widest text-brand">Axly Teams</span><h1 className="font-display text-2xl font-bold">{info.data ? `Rejoindre ${info.data.name}` : 'Votre invitation'}</h1>{info.data && <p className="text-sm leading-6 text-subtle">Invitation destinée à {info.data.emailHint}. Votre compte Community et vos contributions personnelles restent en place.</p>}{(info.error || error) && <p role="alert" className="text-sm text-bad">{error || 'Invitation expirée, révoquée ou déjà acceptée.'}</p>}{!info.error && (session.data?.authenticated ? <Button disabled={busy || info.loading} onClick={accept}>{busy ? 'Un instant…' : 'Accepter l’invitation'}</Button> : <div className="space-y-3"><a className="block text-sm font-semibold text-brand" href={`/login?next=${next}`}>Se connecter</a><a className="block text-xs text-subtle underline" href={`/register?next=${next}`}>Créer mon compte personnel gratuit</a></div>)}</Card></main>;
}
