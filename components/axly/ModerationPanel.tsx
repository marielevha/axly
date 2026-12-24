'use client';
import {useState} from 'react';
import {useI18n} from '@/lib/i18n';
import {apiSend,useApi} from '@/lib/client';
import type {ModerationReport,ReportsData,ReportStatus} from '@/lib/report-types';
import {localizedPublicPath} from '@/lib/public-routes';
import {Button,Card} from './ui';
import {ReportDialog} from './ReportButton';

export function ModerationPanel(){
 const {t,lang}=useI18n();const [status,setStatus]=useState<ReportStatus|'all'>('pending'),[page,setPage]=useState(0),[decision,setDecision]=useState<{report:ModerationReport;action:'dismiss'|'remove'}|null>(null),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const api=useApi<ReportsData>(`/api/reports?status=${status}&page=${page}`);
 const choose=(report:ModerationReport,action:'dismiss'|'remove')=>{setDecision({report,action});setNote('');setError('');};
 return <section className="space-y-4"><div><h2 className="font-display text-xl font-semibold">{t('reports.queue')}</h2><p className="mt-2 text-sm text-subtle">{t('reports.queueHelp')}</p></div>
 <div className="grid grid-cols-3 gap-3">{(['pending','dismissed','removed'] as const).map(s=><Card key={s} className="p-4"><p className="text-xs text-subtle">{t(`reports.status.${s}`)}</p><p className="mt-2 text-xl font-bold">{api.data?.counts[s]??'—'}</p></Card>)}</div>
 <label className="block text-sm">{t('reports.filter')}<select className="input ml-3" value={status} onChange={e=>{setStatus(e.target.value as typeof status);setPage(0);}}>{(['pending','dismissed','removed','all'] as const).map(s=><option key={s} value={s}>{t(`reports.status.${s}`)}</option>)}</select></label>
 {notice&&<p role="status" className="rounded-xl border border-line p-4">{notice}</p>}
 {api.error?<Card className="p-5"><p role="alert">{api.error}</p><Button onClick={()=>void api.reload()}>{t('common.retry')}</Button></Card>:api.loading?<p role="status">{t('reports.loading')}</p>:!api.data?.reports.length?<Card className="p-8 text-center text-subtle">{t('reports.empty')}</Card>:api.data.reports.map(r=><Card key={r.id} className="space-y-3 p-5">
 <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{r.title??t('reports.unavailable')}</h3><span className="text-xs text-subtle">{t(`reports.kind.${r.kind}`)} · {t(`reports.status.${r.status}`)}</span></div>
 <p className="text-sm font-medium text-brand">{t(`reports.reason.${r.reason}`)}</p>{r.excerpt&&<blockquote className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-raised p-3 text-sm">{r.excerpt}</blockquote>}{r.details&&<p className="whitespace-pre-wrap text-sm">{r.details}</p>}
 <p className="text-xs text-subtle">{new Date(r.createdAt).toLocaleString(lang==='fr'?'fr-FR':'en-GB')}</p>
 {r.available&&<a className="text-sm font-semibold text-brand underline" href={localizedPublicPath(`/prompts/${r.promptId}`,lang)} target="_blank" rel="noopener noreferrer">{t('reports.openContent')}</a>}
 {r.status==='pending'?<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>choose(r,'dismiss')}>{t('reports.dismiss')}</Button><Button size="sm" variant="danger" disabled={!r.available} onClick={()=>choose(r,'remove')}>{t('reports.remove')}</Button></div>:<div className="border-t border-line pt-3 text-sm"><p>{r.note}</p><p className="text-xs text-subtle">{r.resolvedAt&&new Date(r.resolvedAt).toLocaleString(lang==='fr'?'fr-FR':'en-GB')}</p></div>}
 </Card>)}
 <div className="flex justify-between"><Button variant="ghost" disabled={page===0||api.loading} onClick={()=>setPage(p=>p-1)}>{t('reports.previous')}</Button><Button variant="ghost" disabled={!api.data?.hasMore||api.loading} onClick={()=>setPage(p=>p+1)}>{t('reports.next')}</Button></div>
 {decision&&<ReportDialog title={t(decision.action==='dismiss'?'reports.dismiss':'reports.remove')} onClose={()=>{if(!busy)setDecision(null);}}><form className="space-y-4" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError('');try{await apiSend(`/api/reports/${decision.report.id}`,'PATCH',{action:decision.action,note,confirm:true},{feedback:false});setDecision(null);setNotice(t('reports.processed'));await api.refresh();}catch(e){setError(e instanceof Error?e.message:t('reports.failed'));}finally{setBusy(false);}}}>
 <p className="text-sm text-subtle">{t(decision.action==='dismiss'?'reports.dismissHelp':decision.report.kind==='prompt'?'reports.removePromptHelp':'reports.removeCommentHelp')}</p><label className="block text-sm">{t('reports.decisionNote')}<textarea className="input mt-2 w-full" required minLength={1} maxLength={1000} rows={4} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><label className="flex gap-2 text-sm"><input type="checkbox" required disabled={busy}/>{t('reports.confirm')}</label>{error&&<p role="alert" className="text-bad">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={()=>setDecision(null)}>{t('common.cancel')}</Button><Button type="submit" disabled={busy||!note.trim()}>{t('reports.applyDecision')}</Button></div></form></ReportDialog>}
 </section>;
}
