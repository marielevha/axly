'use client';
import {useId,useRef,useState} from 'react';
import {Loader2,Send} from 'lucide-react';
import {useI18n} from '@/lib/i18n';
import {CONTACT_TOPICS,type ContactTopic} from '@/lib/contact-types';
import {apiSend} from '@/lib/client';
import {localizedPublicPath} from '@/lib/public-routes';
import {Button} from './ui';
export function ContactForm({initialTopic='general'}:{initialTopic?:ContactTopic}){
 const {t,lang}=useI18n(),id=useId(),requestId=useRef<string|null>(null);
 const [busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('');
 if(sent)return <p role="status" className="mt-5 rounded-xl border border-line bg-raised p-4 text-sm leading-7">{t('contact.accepted')}</p>;
 return <form className="mt-5 space-y-4" onSubmit={async e=>{e.preventDefault();if(busy)return;const form=new FormData(e.currentTarget);requestId.current??=crypto.randomUUID();setBusy(true);setError('');try{await apiSend('/api/contact','POST',{name:form.get('name'),email:form.get('email'),topic:form.get('topic'),message:form.get('message'),website:form.get('website'),consent:form.get('consent')==='on',requestId:requestId.current},{feedback:false});setSent(true);}catch(e){setError(e instanceof Error?e.message:t('contact.unavailable'));}finally{setBusy(false);}}}>
 <fieldset disabled={busy} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><label htmlFor={id+'-name'} className="block text-sm">{t('contact.name')}<input id={id+'-name'} className="input mt-2 w-full" name="name" autoComplete="name" required maxLength={80}/></label><label htmlFor={id+'-email'} className="block text-sm">{t('contact.email')}<input id={id+'-email'} className="input mt-2 w-full" name="email" type="email" autoComplete="email" required maxLength={254}/></label></div>
 <label htmlFor={id+'-topic'} className="block text-sm">{t('contact.topic')}<select id={id+'-topic'} className="input mt-2 w-full" name="topic" defaultValue={initialTopic}>{CONTACT_TOPICS.map(topic=><option key={topic} value={topic}>{t(`contact.topic.${topic}`)}</option>)}</select></label>
 <label htmlFor={id+'-message'} className="block text-sm">{t('contact.message')}<textarea id={id+'-message'} className="input mt-2 w-full" name="message" required minLength={10} maxLength={5000} rows={6}/></label>
 <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden"><label>{t('contact.website')}<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
 <p className="text-xs leading-6 text-subtle">{t('contact.noSecrets')}</p><label className="flex items-start gap-2 text-sm leading-6"><input type="checkbox" required name="consent" className="mt-1"/>{t('contact.consent')}</label><a href={localizedPublicPath('/privacy',lang)} className="text-xs text-brand underline">{t('public.privacy.title')}</a>
 {error&&<p role="alert" className="rounded-lg border border-bad/30 p-3 text-sm text-bad">{error}</p>}<div><Button type="submit" disabled={busy}>{busy?<Loader2 size={15} className="animate-spin"/>:<Send size={15}/>} {t(busy?'contact.sending':'contact.send')}</Button></div></fieldset></form>;
}
