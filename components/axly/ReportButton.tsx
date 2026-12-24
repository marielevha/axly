'use client';
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {Flag,Loader2,X} from 'lucide-react';
import {useI18n} from '@/lib/i18n';
import {apiSend} from '@/lib/client';
import {currentWorkspaceSlug} from '@/lib/workspace-client';
import {REPORT_REASONS,type ReportKind,type ReportReason} from '@/lib/report-types';
import {Button} from './ui';

export function ReportDialog({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null),id=useId();
 useEffect(()=>{const d=ref.current,previous=document.activeElement,overflow=document.body.style.overflow;d?.showModal();document.body.style.overflow='hidden';return()=>{d?.close();document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
 const {t}=useI18n();
 return <dialog ref={ref} aria-labelledby={id} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-line bg-panel p-5 text-ink shadow-xl backdrop:bg-black/60"><header className="mb-4 flex items-center justify-between gap-3"><h2 id={id} className="font-display text-lg font-semibold">{title}</h2><button type="button" aria-label={t('common.close')} onClick={onClose} className="rounded-lg p-2 hover:bg-raised"><X size={18}/></button></header>{children}</dialog>;
}
export function ReportButton({kind,id,signedIn,onSignIn}:{kind:ReportKind;id:string;signedIn:boolean;onSignIn?:()=>void}){
 const {t}=useI18n();const [open,setOpen]=useState(false),[reason,setReason]=useState<ReportReason|''>(''),[details,setDetails]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sent,setSent]=useState(false),[duplicate,setDuplicate]=useState(false);
 if(currentWorkspaceSlug())return null;
 const close=()=>{if(!busy)setOpen(false);};
 return <><button type="button" title={t('PromptDetail.report.to.moderators')} className="inline-flex items-center gap-1 text-xs text-subtle hover:text-warn" onClick={()=>{if(!signedIn){if(onSignIn)onSignIn();else window.location.assign('/login?next='+encodeURIComponent(window.location.pathname+window.location.search));return;}setOpen(true);}}><Flag size={13}/>{sent?t('PromptDetail.reported'):t('PromptDetail.report')}</button>
 {open&&<ReportDialog title={t('reports.title')} onClose={close}>{sent?<div className="space-y-4"><p role="status">{t(duplicate?'reports.duplicate':'reports.sent')}</p><Button onClick={close}>{t('common.close')}</Button></div>:<form className="space-y-4" onSubmit={async e=>{e.preventDefault();if(!reason||busy)return;setBusy(true);setError('');try{const result=await apiSend<{duplicate:boolean}>(`/api/${kind==='prompt'?'prompts':'comments'}/${id}/report`,'POST',{reason,details},{feedback:false});setDuplicate(result.duplicate);setSent(true);}catch(e){setError(e instanceof Error?e.message:t('reports.failed'));}finally{setBusy(false);}}}>
 <p className="text-sm text-subtle">{t('reports.explanation')}</p><label className="block text-sm">{t('reports.reason')}<select required className="input mt-2 w-full" value={reason} onChange={e=>setReason(e.target.value as ReportReason)} disabled={busy}><option value="">{t('reports.chooseReason')}</option>{REPORT_REASONS.map(r=><option key={r} value={r}>{t(`reports.reason.${r}`)}</option>)}</select></label>
 <label className="block text-sm">{t('reports.details')}<textarea className="input mt-2 w-full" value={details} maxLength={1000} rows={4} disabled={busy} onChange={e=>setDetails(e.target.value)}/></label>
 <p className="text-xs text-subtle">{t('reports.privacy')}</p>{error&&<p role="alert" className="text-sm text-bad">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={close}>{t('common.cancel')}</Button><Button type="submit" disabled={busy||!reason}>{busy&&<Loader2 size={14} className="animate-spin"/>}{t('reports.send')}</Button></div></form>}</ReportDialog>}</>;
}
