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
      if(!isSameOrigin(req))throw new SecurityError('Origine refusée.',403);
      if(Number(req.headers.get('content-length')??0)>8192)throw new SecurityError('Requête trop volumineuse.',413);
      const reader=req.body?.getReader();if(!reader)throw new SecurityError('Requête invalide.');
      const chunks:Uint8Array[]=[];let size=0;
      while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>8192){await reader.cancel();throw new SecurityError('Requête trop volumineuse.',413);}chunks.push(part.value);}
      try{const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();body=parsed;}catch{throw new SecurityError('Requête invalide.');}
    }
    if(action==='security'||action==='resend'||action==='change'){
      const user=await getSessionFromRequest(req);if(!user?.email)throw new SecurityError('Connectez-vous pour continuer.',401);
      if(action==='security')return NextResponse.json(await accountSecurity(user.sub),{headers});
      if(action==='resend'){
        const status=await accountSecurity(user.sub);if(status.emailVerifiedAt)return NextResponse.json({verified:true},{headers});
        if(!securityMailReady()||!await requestAccountLink('verify',user.email,false,requestLanguage(req)))throw new SecurityError('L’envoi d’e-mails est indisponible. Réessayez plus tard.',503);
        return NextResponse.json({sent:true},{headers});
      }
      await changeAccountPassword(user.sub,body.currentPassword,body.password);
    }else if(action==='forgot'){
      const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new SecurityError('Adresse e-mail invalide.');
      if(!securityMailReady())throw new SecurityError('La récupération par e-mail est momentanément indisponible. Contactez un administrateur.',503);
      await limitAccountLinkRequests('reset',email);
      after(async()=>{try{await requestAccountLink('reset',email,true,requestLanguage(req));}catch(error){/* Never expose account presence, mail errors or secrets to the client. */logger.error('auth.reset_link_failed',{error});}});
      return NextResponse.json({message:'Si un compte actif correspond à cette adresse, un lien de réinitialisation vous sera envoyé.'},{headers});
    }else await consumeAccountLink(action==='reset'?'reset':'verify',body.token,body.password);
    const response=NextResponse.json({ok:true},{headers});
    if(action==='reset'||action==='change')response.cookies.delete(SESSION_COOKIE);
    return response;
  }catch(error){
    if(error instanceof SecurityError)return NextResponse.json({error:error.message},{status:error.status,headers});
    logger.error('auth.account_action_failed',{action,error});
    return NextResponse.json({error:'Action impossible. Réessayez plus tard.'},{status:500,headers});
  }
}
