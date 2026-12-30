import { translate } from '@/lib/translations';
import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';
import { isSameOrigin } from '@/lib/request-origin';
import { getSessionFromRequest, SESSION_COOKIE } from '@/lib/auth/session';
import { after } from 'next/server';
import { accountSecurity, securityMailReady, requestAccountLink, limitAccountLinkRequests, consumeAccountLink, changeAccountPassword, SecurityError } from '@/lib/auth/security';
import { mcpLanguage as requestLanguage } from '@/lib/mcp-localization';

type Action='security'|'forgot'|'reset'|'verify'|'resend'|'change';
export async function securityRoute(req: Request,action: Action): Promise<Response> {
  const headers={'cache-control':'no-store','referrer-policy':'no-referrer'};
  try {
    let body: Record<string,unknown>={};
    if(req.method==='POST'){
      if(!isSameOrigin(req))throw new SecurityError(translate('fr', 'lib.mailhttp.origin.refused'), 403, 'lib.mailhttp.origin.refused');
      if(Number(req.headers.get('content-length')??0)>8192)throw new SecurityError(translate('fr', 'lib.mailhttp.request.too.large'), 413, 'lib.mailhttp.request.too.large');
      const reader=req.body?.getReader();if(!reader)throw new SecurityError(translate('fr', 'ai.models.invalid.request'), 400, 'ai.models.invalid.request');
      const chunks:Uint8Array[]=[];let size=0;
      while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>8192){await reader.cancel();throw new SecurityError(translate('fr', 'lib.mailhttp.request.too.large'), 413, 'lib.mailhttp.request.too.large');}chunks.push(part.value);}
      try{const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();body=parsed;}catch{throw new SecurityError(translate('fr', 'ai.models.invalid.request'), 400, 'ai.models.invalid.request');}
    }
    if(action==='security'||action==='resend'||action==='change'){
      const user=await getSessionFromRequest(req);if(!user?.email)throw new SecurityError(translate('fr', 'lib.mailhttp.authentication.required'), 401, 'lib.mailhttp.authentication.required');
      if(action==='security')return NextResponse.json(await accountSecurity(user.sub),{headers});
      if(action==='resend'){
        const status=await accountSecurity(user.sub);if(status.emailVerifiedAt)return NextResponse.json({verified:true},{headers});
        if(!securityMailReady()||!await requestAccountLink('verify',user.email,false,requestLanguage(req)))throw new SecurityError(translate('fr', 'security.mailUnavailable'), 503, 'security.mailUnavailable');
        return NextResponse.json({sent:true},{headers});
      }
      await changeAccountPassword(user.sub,body.currentPassword,body.password);
    }else if(action==='forgot'){
      const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new SecurityError(translate('fr', 'lib.mailhttp.invalid.email.address'), 400, 'lib.mailhttp.invalid.email.address');
      if(!securityMailReady())throw new SecurityError(translate('fr', 'security.recoveryUnavailable'), 503, 'security.recoveryUnavailable');
      await limitAccountLinkRequests('reset',email);
      after(async()=>{try{await requestAccountLink('reset',email,true,requestLanguage(req));}catch(error){/* Never expose account presence, mail errors or secrets to the client. */logger.error('auth.reset_link_failed',{error});}});
      return NextResponse.json({message:translate(requestLanguage(req), 'security.resetSent')},{headers});
    }else await consumeAccountLink(action==='reset'?'reset':'verify',body.token,body.password);
    const response=NextResponse.json({ok:true},{headers});
    if(action==='reset'||action==='change')response.cookies.delete(SESSION_COOKIE);
    return response;
  }catch(error){
    if(error instanceof SecurityError)return NextResponse.json({error:error.messageKey ? translate(requestLanguage(req),error.messageKey) : error.message},{status:error.status,headers});
    logger.error('auth.account_action_failed',{action,error});
    return NextResponse.json({error:translate(requestLanguage(req), 'security.actionFailed')},{status:500,headers});
  }
}
