"use client";
import { useEffect, useState } from 'react';
import { DEFAULT_LANG, LANG_STORAGE, resolveLanguage, type Lang } from '@/lib/language';
export function UnexpectedError({retry}:{retry:()=>void}){
 const [lang,setLang]=useState<Lang>(DEFAULT_LANG);
 useEffect(()=>{let saved:string|null=null;try{saved=localStorage.getItem(LANG_STORAGE);}catch{}const cookie=document.cookie.match(/(?:^|;\s*)axly-lang=(fr|en)(?:;|$)/)?.[1];const next=resolveLanguage(saved==='fr'||saved==='en'?saved:cookie);setLang(next);document.documentElement.lang=next;},[]);
 const t=(fr:string,en:string)=>lang==='fr'?fr:en;
 return <main style={{minHeight:'65vh',display:'grid',placeItems:'center',padding:24,background:'#fff8ed',color:'#012D48',fontFamily:'system-ui,sans-serif'}}><section role="alert" style={{maxWidth:480,padding:32,borderRadius:24,background:'white',border:'1px solid #FED7AA'}}><h1 style={{fontSize:24,marginTop:0}}>{t('Un souci empêche le chargement','Something prevented this page from loading')}</h1><p style={{lineHeight:1.7}}>{t('Le service est temporairement indisponible. Patientez quelques instants puis réessayez.','The service is temporarily unavailable. Please wait a moment and try again.')}</p><button onClick={retry} style={{background:'#EB6739',color:'white',border:0,borderRadius:12,padding:'12px 20px',fontWeight:600,cursor:'pointer'}}>{t('Réessayer','Try again')}</button><a href="/" style={{display:'block',marginTop:20,color:'#012D48'}}>{t('Revenir à l’accueil','Back to home')}</a></section></main>;
}
