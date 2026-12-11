"use client";
import { useState, type FormEvent } from 'react';
import { useApi, apiSend } from '@/lib/client';
import { Card, Button } from '@/components/axly/ui';

export function AccountSecurityPanel(){
  const api=useApi<{email:string;emailVerifiedAt:string|null;mailReady:boolean}>('/api/auth/security');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  async function resend(){setBusy(true);setError('');setNotice('');try{await apiSend('/api/auth/verify-email/request','POST',{});setNotice('L’envoi d’un lien de vérification a été demandé. Consultez votre boîte e-mail.');await api.reload();}catch(e){setError(e instanceof Error?e.message:'Envoi impossible.');}finally{setBusy(false);}}
  async function change(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setError('');setNotice('');const form=new FormData(event.currentTarget);
    if(form.get('password')!==form.get('confirmation')){setError('Les nouveaux mots de passe ne correspondent pas.');return;}
    setBusy(true);try{await apiSend('/api/auth/change-password','POST',{currentPassword:form.get('current'),password:form.get('password')});try{localStorage.removeItem('axly:dev-login');}catch{}window.location.assign('/login?password=changed');}catch(e){setError(e instanceof Error?e.message:'Modification impossible.');}finally{setBusy(false);}
  }
  return <Card className="space-y-5 p-5"><h2 className="font-display text-base font-semibold">Sécurité du compte</h2>
    {api.error&&<p role="alert" className="text-sm text-bad">Impossible de charger la sécurité du compte. <button className="underline" onClick={()=>void api.reload()}>Réessayer</button></p>}
    {api.data&&<div className="space-y-2 rounded-xl border border-line p-4"><p className="break-all text-sm font-semibold">{api.data.email}</p><p className="text-xs text-subtle">{api.data.emailVerifiedAt?'Adresse e-mail vérifiée':'Adresse e-mail à vérifier'}</p>{!api.data.emailVerifiedAt&&<><Button type="button" size="sm" variant="outline" disabled={busy||!api.data.mailReady} onClick={()=>void resend()}>Envoyer un lien de vérification</Button>{!api.data.mailReady&&<p className="text-xs text-subtle">L’envoi d’e-mails doit être configuré par l’administrateur. Votre accès à Community reste disponible.</p>}</>}</div>}
    {error&&<p role="alert" className="text-sm text-bad">{error}</p>}{notice&&<p role="status" className="text-sm text-brand">{notice}</p>}
    <form method="post" onSubmit={change} className="space-y-4"><h3 className="text-sm font-semibold">Changer mon mot de passe</h3><fieldset disabled={busy} className="space-y-4"><label className="block text-sm">Mot de passe actuel<input name="current" type="password" autoComplete="current-password" required maxLength={128} className="input mt-2 w-full" /></label><label className="block text-sm">Nouveau mot de passe<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="input mt-2 w-full" /></label><label className="block text-sm">Confirmer le nouveau mot de passe<input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className="input mt-2 w-full" /></label><p className="text-xs text-subtle">12 à 128 caractères. Toutes vos sessions seront déconnectées après le changement.</p><Button disabled={busy}>{busy?'Enregistrement…':'Changer mon mot de passe'}</Button></fieldset></form>
  </Card>;
}
