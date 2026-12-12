"use client";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AxlyLogo, AxlyMascot } from '@/components/axly/AxlyMascot';
import { Button, Card } from '@/components/axly/ui';
import { readApi } from '@/lib/api-request';
import { notifyToast } from '@/lib/toasts';

const VERIFIED_MESSAGE='Votre adresse e-mail est vérifiée. Merci !';

export function AccountRecoveryPage({mode}:{mode:'forgot'|'reset'|'verify'}) {
  const router=useRouter();
  const readMode=useRef<string|null>(null);
  const [token,setToken]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[done,setDone]=useState(false),[ready,setReady]=useState(false);
  useEffect(()=>{
    if(mode==='forgot'){setReady(true);return;}
    if(readMode.current===mode)return;
    readMode.current=mode;
    const value=new URLSearchParams(window.location.hash.slice(1)).get('token')??'';
    setToken(value);setReady(true);
    if(!/^[A-Za-z0-9_-]{43}$/.test(value))setError('Ce lien est incomplet. Demandez un nouveau lien.');
  },[mode]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError('');setNotice('');const form=new FormData(event.currentTarget);
    if(mode==='reset'&&form.get('password')!==form.get('confirmation')){setError('Les mots de passe ne correspondent pas.');return;}
    setBusy(true);
    try{
      const endpoint=mode==='forgot'?'forgot-password':mode==='reset'?'reset-password':'verify-email';
      const data=await readApi<{message?:string}>(fetch,'/api/auth/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(mode==='forgot'?{email:form.get('email')}:{token,password:form.get('password')})});
      setDone(true);setToken('');
      // Verified address: back to the home page; the toast survives client-side navigation.
      if(mode==='verify'){setNotice(VERIFIED_MESSAGE);notifyToast('success',VERIFIED_MESSAGE);router.replace('/');return;}
      if(mode==='reset'){try{localStorage.removeItem('axly:dev-login');}catch{}}
      setNotice(mode==='forgot'?(data.message??'Si un compte actif correspond, un lien vous sera envoyé.'):'Votre mot de passe a été changé. Reconnectez-vous avec votre nouveau mot de passe.');
    }catch(e){setError(e instanceof Error?e.message:'Action impossible.');}finally{setBusy(false);}
  }
  const title=mode==='forgot'?'Mot de passe oublié ?':mode==='reset'?'Un nouveau mot de passe':'Vérifier votre e-mail';
  return <main className="min-h-screen bg-page p-5 font-body text-ink"><div className="mx-auto max-w-lg py-8"><Link href="/" aria-label="Accueil Axly"><AxlyLogo /></Link><Card className="mt-10 space-y-6 p-6 sm:p-8"><AxlyMascot variant="wave" size={90} className="mx-auto" /><h1 className="font-display text-2xl font-bold">{title}</h1><p className="text-sm leading-6 text-subtle">{mode==='forgot'?'Indiquez l’adresse de votre compte. Nous vous enverrons un lien pour choisir un nouveau mot de passe.':mode==='reset'?'Choisissez un mot de passe de 12 à 128 caractères. Toutes vos sessions seront déconnectées.':'Confirmez votre adresse pour sécuriser votre compte Axly. Cette action ne vous connecte pas automatiquement.'}</p>
  {error&&<p role="alert" className="text-sm text-bad">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-brand/10 p-4 text-sm">{notice}</p>}
  {!done&&<form method="post" onSubmit={submit} className="space-y-4"><fieldset disabled={busy||!ready} className="space-y-4">
    {mode==='forgot'&&<label className="block text-sm">Adresse e-mail<input name="email" type="email" autoComplete="email" required maxLength={254} className="input mt-2 w-full" /></label>}
    {mode==='reset'&&<><label className="block text-sm">Nouveau mot de passe<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="input mt-2 w-full" /></label><label className="block text-sm">Confirmer le mot de passe<input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="input mt-2 w-full" /></label></>}
    <Button disabled={busy||(mode!=='forgot'&&!token)} className="w-full">{busy?'Un instant…':mode==='forgot'?'Recevoir le lien':mode==='reset'?'Enregistrer le mot de passe':'Confirmer mon adresse'}</Button>
  </fieldset></form>}
  {mode==='reset'&&<Link href="/forgot-password" className="block text-sm font-semibold text-brand">Demander un nouveau lien</Link>}
  {mode==='verify'&&<p className="text-xs text-subtle">Lien expiré ? Connectez-vous et demandez un nouvel e-mail dans les paramètres du compte.</p>}
  <Link href="/login" className="block text-sm font-semibold text-brand">Retour à la connexion</Link></Card></div></main>;
}
