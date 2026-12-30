"use client";
import { translate } from '@/lib/translations';
import { getBrowserLanguage } from '@/lib/language';
import { scopedFetch } from '@/lib/workspace-client';
import { useCallback,useEffect,useRef,useState } from 'react';
import { readApi,ApiError } from '@/lib/api-request';
import { notifyToast } from '@/lib/toasts';
import { actionFeedback } from '@/lib/action-feedback';
export function useApi<T>(url:string|null,deps:unknown[]=[],initialData:T|null=null){
 const [data,setData]=useState<T|null>(initialData),[loading,setLoading]=useState(Boolean(url)&&initialData===null),[error,setError]=useState<string|null>(null),[errorStatus,setErrorStatus]=useState<number|null>(null);
 const urlRef=useRef(url),sequence=useRef(0),controller=useRef<AbortController|null>(null);urlRef.current=url;
 const load=useCallback(async(silent?:unknown)=>{
   const id=++sequence.current;controller.current?.abort();controller.current=new AbortController();
   if(!urlRef.current){setData(null);setLoading(false);setError(null);setErrorStatus(null);return;}
   if(silent!==true)setLoading(true);
   try{const result=await readApi<T>(scopedFetch,urlRef.current,{cache:'no-store',signal:controller.current.signal});if(id!==sequence.current)return;setData(result);setError(null);setErrorStatus(null);}
   catch(e){if(id!==sequence.current)return;setError(e instanceof Error?e.message:translate(getBrowserLanguage(), 'ui.client.unavailable'));setErrorStatus(e instanceof ApiError?e.status:0);}
   finally{if(id===sequence.current)setLoading(false);}
 },[url]);
 useEffect(()=>{setData(initialData);setError(null);setErrorStatus(null);void load(initialData!==null);return()=>{sequence.current++;controller.current?.abort();};},[url,...deps]);
 const refresh=useCallback(()=>load(true),[load]);
 return{data,loading,error,errorStatus,reload:load,refresh,setData};
}
export async function apiSend<T=unknown>(url:string,method:'POST'|'PATCH'|'DELETE',body?:unknown,options:{feedback?:boolean}={}):Promise<T>{
 try {
   const result=await readApi<T>(scopedFetch,url,{method,headers:body?{'content-type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
   const message=actionFeedback(url,method,body,result);
   if(options.feedback!==false&&message)notifyToast('success',message);
   return result;
 }catch(error){
   if(options.feedback!==false)notifyToast('error',error instanceof Error?error.message:translate(getBrowserLanguage(), 'ui.client.actionFailed'));
   throw error;
 }
}
