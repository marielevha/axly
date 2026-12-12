import { translate } from '@/lib/translations';
import { getBrowserLanguage } from '@/lib/language';
﻿export class ApiError extends Error { constructor(message:string,readonly status:number=0){super(message);this.name='ApiError';} }
/** Keep the timeout active while reading JSON, not just until response headers arrive. */
export async function readApi<T>(fetcher:typeof fetch,url:RequestInfo|URL,init:RequestInit={},timeout=20000):Promise<T>{
  const signal=init.signal?AbortSignal.any([init.signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout);
  try{
    const response=await fetcher(url,{...init,signal});
    if(!response.ok){
      let message=response.status===401?translate(getBrowserLanguage(), 'errors.authentication'):response.status===403?translate(getBrowserLanguage(), 'errors.forbidden'):response.status===404?translate(getBrowserLanguage(), 'errors.notFound'):response.status===429?translate(getBrowserLanguage(), 'errors.limited'):translate(getBrowserLanguage(), 'errors.unavailable');
      if(response.status>=400&&response.status<500){try{const body=await response.json();const detail=typeof body.error_description==='string'?body.error_description:body.error;if(typeof detail==='string'&&detail.length<500&&!detail.includes('<'))message=detail;}catch{}}
      throw new ApiError(message,response.status);
    }
    try{return await response.json();}catch(error){if(signal.aborted)throw error;throw new ApiError(translate(getBrowserLanguage(), 'errors.invalidResponse'),502);}
  }catch(error){
    if(init.signal?.aborted)throw error;
    if(error instanceof ApiError)throw error;
    if(signal.aborted)throw new ApiError(init.method&&init.method!=='GET'?translate(getBrowserLanguage(), 'errors.writeTimeout'):translate(getBrowserLanguage(), 'errors.readTimeout'),408);
    throw new ApiError(translate(getBrowserLanguage(), 'errors.network'));
  }
}
