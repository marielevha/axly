"use client";
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button,Card } from '@/components/axly/ui';
import { useI18n } from '@/lib/i18n';
export function ApiErrorNotice({message,onRetry}:{message?:string|null;onRetry:()=>unknown}){
 const {t}=useI18n();const [busy,setBusy]=useState(false);
 return <Card className="space-y-3 border-brand/25 p-6" role="alert"><h2 className="font-display text-lg font-semibold">{t('Impossible de charger les données','Unable to load data')}</h2><p className="text-sm text-subtle">{message||t('Le service est temporairement indisponible. Vos données ne sont pas supprimées.','The service is temporarily unavailable. Your data has not been deleted.')}</p><Button variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{await onRetry();}finally{setBusy(false);}}}><RefreshCw size={15} className={busy?'animate-spin':''}/>{busy?t('Nouvelle tentative…','Retrying…'):t('Réessayer','Try again')}</Button></Card>;
}
