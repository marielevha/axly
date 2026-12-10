"use client";
export type ToastKind='success'|'error';
export interface ToastMessage { id:number;kind:ToastKind;message:string }
let items:ToastMessage[]=[];let nextId=0;let lastAt=0;let lastKey='';
const listeners=new Set<()=>void>();
const emit=()=>listeners.forEach(listener=>listener());
export const subscribeToasts=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
export const getToasts=()=>items;
const empty:ToastMessage[]=[];
export const getServerToasts=()=>empty;
export function dismissToast(id:number){items=items.filter(item=>item.id!==id);emit();}
export function notifyToast(kind:ToastKind,message:string){
 if(typeof window==='undefined'||!message.trim())return;
 const key=kind+':'+message,now=Date.now();
 if(key===lastKey&&now-lastAt<1500&&items.some(item=>item.kind===kind&&item.message===message))return;
 lastKey=key;lastAt=now;items=[...items,{id:++nextId,kind,message}].slice(-3);emit();
}
