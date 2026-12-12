"use client";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AxlyLogo, AxlyMascot } from '@/components/axly/AxlyMascot';
import { Button, Card } from '@/components/axly/ui';
import { readApi } from '@/lib/api-request';
import { notifyToast } from '@/lib/toasts';



export function AccountRecoveryPage({mode}:{mode:'forgot'|'reset'|'verify'}) {
  const { lang } = useI18n();
  const VERIFIED_MESSAGE=translate(lang, "components.auth.AccountRecoveryPage.your.email.address.is.verified.thank.you");


  const router=useRouter();
  const readMode=useRef<string|null>(null);
  const [token,setToken]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[done,setDone]=useState(false),[ready,setReady]=useState(false);
  useEffect(()=>{
    if(mode==='forgot'){setReady(true);return;}
    if(readMode.current===mode)return;
    readMode.current=mode;
    const value=new URLSearchParams(window.location.hash.slice(1)).get('token')??'';
    setToken(value);setReady(true);
    if(!/^[A-Za-z0-9_-]{43}$/.test(value))setError(translate(lang, "components.auth.AccountRecoveryPage.this.link.is.incomplete.request.a.new.link"));
  },[mode]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError('');setNotice('');const form=new FormData(event.currentTarget);
    if(mode==='reset'&&form.get('password')!==form.get('confirmation')){setError(translate(lang, "components.auth.AccountRecoveryPage.the.passwords.do.not.match"));return;}
    setBusy(true);
    try{
      const endpoint=mode==='forgot'?'forgot-password':mode==='reset'?'reset-password':'verify-email';
      const data=await readApi<{message?:string}>(fetch,'/api/auth/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(mode==='forgot'?{email:form.get('email')}:{token,password:form.get('password')})});
      setDone(true);setToken('');
      // Verified address: back to the home page; the toast survives client-side navigation.
      if(mode==='verify'){setNotice(VERIFIED_MESSAGE);notifyToast('success',VERIFIED_MESSAGE);router.replace('/');return;}
      if(mode==='reset'){try{localStorage.removeItem('axly:dev-login');}catch{}}
      setNotice(mode==='forgot'?(data.message??translate(lang, "components.auth.AccountRecoveryPage.if.an.active.account.matches.a.link.will")):translate(lang, "components.auth.AccountRecoveryPage.your.password.has.been.changed.sign.in.again"));
    }catch(e){setError(e instanceof Error?e.message:translate(lang, "components.auth.AccountRecoveryPage.action.unavailable"));}finally{setBusy(false);}
  }
  const title=mode==='forgot'?translate(lang, "components.auth.AuthPage.forgot.password"):mode==='reset'?translate(lang, "components.auth.AccountRecoveryPage.a.new.password"):translate(lang, "components.auth.AccountRecoveryPage.verify.your.email");
  return <main className="min-h-screen bg-page p-5 font-body text-ink"><div className="mx-auto max-w-lg py-8"><Link href="/" aria-label={translate(lang, "AxlyApp.axly.home")}><AxlyLogo /></Link><Card className="mt-10 space-y-6 p-6 sm:p-8"><AxlyMascot variant="wave" size={90} className="mx-auto" /><h1 className="font-display text-2xl font-bold">{title}</h1><p className="text-sm leading-6 text-subtle">{mode==='forgot'?translate(lang, "components.auth.AccountRecoveryPage.enter.your.account.address.we.will.send.you"):mode==='reset'?translate(lang, "components.auth.AccountRecoveryPage.choose.a.password.with.12.to.128.characters"):translate(lang, "components.auth.AccountRecoveryPage.confirm.your.address.to.secure.your.axly.account")}</p>
  {error&&<p role="alert" className="text-sm text-bad">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-brand/10 p-4 text-sm">{notice}</p>}
  {!done&&<form method="post" onSubmit={submit} className="space-y-4"><fieldset disabled={busy||!ready} className="space-y-4">
    {mode==='forgot'&&<label className="block text-sm">{translate(lang, "AccountsView.email.address")}<input name="email" type="email" autoComplete="email" required maxLength={254} className="input mt-2 w-full" /></label>}
    {mode==='reset'&&<><label className="block text-sm">{translate(lang, "AccountsView.new.password")}<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="input mt-2 w-full" /></label><label className="block text-sm">{translate(lang, "components.auth.AccountRecoveryPage.confirm.password")}<input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="input mt-2 w-full" /></label></>}
    <Button disabled={busy||(mode!=='forgot'&&!token)} className="w-full">{busy?translate(lang, "components.auth.AuthPage.just.a.moment"):mode==='forgot'?translate(lang, "components.auth.AccountRecoveryPage.send.me.the.link"):mode==='reset'?translate(lang, "components.auth.AccountRecoveryPage.save.password"):translate(lang, "components.auth.AccountRecoveryPage.confirm.my.address")}</Button>
  </fieldset></form>}
  {mode==='reset'&&<Link href="/forgot-password" className="block text-sm font-semibold text-brand">{translate(lang, "components.auth.AccountRecoveryPage.request.a.new.link")}</Link>}
  {mode==='verify'&&<p className="text-xs text-subtle">{translate(lang, "components.auth.AccountRecoveryPage.link.expired.sign.in.and.request.a.new")}</p>}
  <Link href="/login" className="block text-sm font-semibold text-brand">{translate(lang, "components.auth.AccountRecoveryPage.back.to.sign.in")}</Link></Card></div></main>;
}
