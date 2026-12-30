"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";

import { use, useState } from 'react';
import { useApi, apiSend } from '@/lib/client';
import { AxlyMascot } from '@/components/axly/AxlyMascot';
import { Button, Card } from '@/components/axly/ui';
export default function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { lang } = useI18n();

  const { token } = use(params);
  const info = useApi<{ name: string; emailHint: string }>(`/api/invitations/${token}`);
  const session = useApi<{ authenticated: boolean }>('/api/auth/session');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const next = encodeURIComponent(`/invite/${token}`);
  async function accept() { setBusy(true); try { const result = await apiSend<{ workspace: { slug: string } }>(`/api/invitations/${token}`, 'POST', {}); window.location.assign(`/w/${result.workspace.slug}`); } catch (e) { setError(e instanceof Error ? e.message : translate(lang, "app.invite.[token].page.invitation.unavailable")); setBusy(false); } }
  return <main className="flex min-h-screen items-center justify-center bg-page p-4 font-body text-ink"><Card className="w-full max-w-md space-y-5 p-8 text-center"><AxlyMascot variant="wave" size={90} className="mx-auto" /><span className="text-xs font-semibold uppercase tracking-widest text-brand">Axly Teams</span><h1 className="font-display text-2xl font-bold">{info.data ? translate(lang, 'ui.invitation.join', { name: info.data.name }) : translate(lang, "app.invite.[token].page.your.invitation")}</h1>{info.data && <p className="text-sm leading-6 text-subtle">{translate(lang, "app.invite.[token].page.invitation.for")}{" "}{info.data.emailHint}{translate(lang, "app.invite.[token].page.your.community.account.and.personal.contributions.are.preserved")}</p>}{(info.error || error) && <p role="alert" className="text-sm text-bad">{error || translate(lang, "app.invite.[token].page.invitation.expired.revoked.or.already.accepted")}</p>}{!info.error && (session.data?.authenticated ? <Button disabled={busy || info.loading} onClick={accept}>{busy ? translate(lang, "components.auth.AuthPage.just.a.moment") : translate(lang, "app.invite.[token].page.accept.invitation")}</Button> : <div className="space-y-3"><a className="block text-sm font-semibold text-brand" href={`/login?next=${next}`}>{translate(lang, "AxlyApp.sign.in")}</a><a className="block text-xs text-subtle underline" href={`/register?next=${next}`}>{translate(lang, "app.invite.[token].page.create.my.free.personal.account")}</a></div>)}</Card></main>;
}
