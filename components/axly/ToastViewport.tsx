"use client";
import { useEffect,useRef,useState,useSyncExternalStore } from 'react';
import { CheckCircle2,AlertCircle,X } from 'lucide-react';
import { dismissToast,getServerToasts,getToasts,subscribeToasts,type ToastMessage } from '@/lib/toasts';
import { useI18n } from '@/lib/i18n';
function Toast({item}:{item:ToastMessage}){
 const { t } = useI18n();
 const [hovered,setHovered]=useState(false),[focused,setFocused]=useState(false);const paused=hovered||focused;const remaining=useRef(item.kind==='error'?8000:4500);
 useEffect(()=>{if(paused)return;const started=Date.now();const timer=setTimeout(()=>dismissToast(item.id),remaining.current);return()=>{clearTimeout(timer);remaining.current=Math.max(0,remaining.current-(Date.now()-started));};},[paused,item.id]);
 const Icon=item.kind==='error'?AlertCircle:CheckCircle2;
 return <li onPointerEnter={()=>setHovered(true)} onPointerLeave={()=>setHovered(false)} onFocus={()=>setFocused(true)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setFocused(false);}} className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-line bg-panel p-4 text-ink shadow-lg" style={{borderLeft:`4px solid ${item.kind==='error'?'#C24132':'#EB6739'}`}}>
   <Icon aria-hidden="true" size={20} className="mt-0.5 shrink-0" style={{color:item.kind==='error'?'#C24132':'#EB6739'}}/>
   <p className="min-w-0 flex-1 break-words text-sm leading-6">{item.message}</p>
   <button type="button" onClick={()=>dismissToast(item.id)} aria-label={t("ToastViewport.dismiss.notification")} className="shrink-0 rounded-lg p-1 text-subtle hover:bg-raised focus-visible:outline focus-visible:outline-brand"><X size={16}/></button>
 </li>;
}
export function ToastViewport(){
 const { t } = useI18n();
 const items=useSyncExternalStore(subscribeToasts,getToasts,getServerToasts);
 return <><div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{items.filter(item=>item.kind==='success').at(-1)?.message??''}</div><div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">{items.filter(item=>item.kind==='error').at(-1)?.message??''}</div><ol aria-label={t("ToastViewport.action.notifications")} className="pointer-events-none fixed inset-x-3 top-[calc(env(safe-area-inset-top)+4.5rem)] z-[100] m-0 flex list-none flex-col gap-3 p-0 sm:left-auto sm:right-5 sm:top-auto sm:bottom-5 sm:w-[360px]">{items.map(item=><Toast key={item.id} item={item}/>)}</ol></>;
}
