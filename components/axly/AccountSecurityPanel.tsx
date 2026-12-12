"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";
import { useState, type FormEvent } from 'react';
import { useApi, apiSend } from '@/lib/client';
import { Card, Button } from '@/components/axly/ui';

export function AccountSecurityPanel(){
  const { lang } = useI18n();

  const api=useApi<{email:string;emailVerifiedAt:string|null;mailReady:boolean}>('/api/auth/security');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  async function resend(){setBusy(true);setError('');setNotice('');try{await apiSend('/api/auth/verify-email/request','POST',{});setNotice(translate(lang, "components.axly.AccountSecurityPanel.a.verification.link.has.been.requested.check.your"));await api.reload();}catch(e){setError(e instanceof Error?e.message:translate(lang, "EmailVerificationBanner.unable.to.send"));}finally{setBusy(false);}}
  async function change(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError('');setNotice('');const form=new FormData(event.currentTarget);
    if(form.get('password')!==form.get('confirmation')){setError(translate(lang, "components.axly.AccountSecurityPanel.the.new.passwords.do.not.match"));return;}
    setBusy(true);try{await apiSend('/api/auth/change-password','POST',{currentPassword:form.get('current'),password:form.get('password')});try{localStorage.removeItem('axly:dev-login');}catch{}window.location.assign('/login?password=changed');}catch(e){setError(e instanceof Error?e.message:translate(lang, "components.axly.AccountSecurityPanel.unable.to.save.changes"));}finally{setBusy(false);}
  }
  return <Card className="space-y-5 p-5"><h2 className="font-display text-base font-semibold">{translate(lang, "components.axly.AccountSecurityPanel.account.security")}</h2>
    {api.error&&<p role="alert" className="text-sm text-bad">{translate(lang, "components.axly.AccountSecurityPanel.unable.to.load.account.security")}{" "}<button className="underline" onClick={()=>void api.reload()}>{translate(lang, "common.retry")}</button></p>}
    {api.data&&<div className="space-y-2 rounded-xl border border-line p-4"><p className="break-all text-sm font-semibold">{api.data.email}</p><p className="text-xs text-subtle">{api.data.emailVerifiedAt?translate(lang, "components.axly.AccountSecurityPanel.email.address.verified"):translate(lang, "components.axly.AccountSecurityPanel.email.address.needs.verification")}</p>{!api.data.emailVerifiedAt&&<><Button type="button" size="sm" variant="outline" disabled={busy||!api.data.mailReady} onClick={()=>void resend()}>{translate(lang, "components.axly.AccountSecurityPanel.send.a.verification.link")}</Button>{!api.data.mailReady&&<p className="text-xs text-subtle">{translate(lang, "components.axly.AccountSecurityPanel.email.delivery.must.be.configured.by.the.administrator")}</p>}</>}</div>}
    {error&&<p role="alert" className="text-sm text-bad">{error}</p>}{notice&&<p role="status" className="text-sm text-brand">{notice}</p>}
    <form method="post" onSubmit={change} className="space-y-4"><h3 className="text-sm font-semibold">{translate(lang, "components.axly.AccountSecurityPanel.change.my.password")}</h3><fieldset disabled={busy} className="space-y-4"><label className="block text-sm">{translate(lang, "components.axly.AccountSecurityPanel.current.password")}<input name="current" type="password" autoComplete="current-password" required maxLength={128} className="input mt-2 w-full" /></label><label className="block text-sm">{translate(lang, "AccountsView.new.password")}<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="input mt-2 w-full" /></label><label className="block text-sm">{translate(lang, "components.axly.AccountSecurityPanel.confirm.new.password")}<input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="input mt-2 w-full" /></label><p className="text-xs text-subtle">{translate(lang, "components.axly.AccountSecurityPanel.12.to.128.characters.all.your.sessions.will")}</p><Button disabled={busy}>{busy?translate(lang, "components.axly.AccountSecurityPanel.saving"):translate(lang, "components.axly.AccountSecurityPanel.change.my.password")}</Button></fieldset></form>
  </Card>;
}
