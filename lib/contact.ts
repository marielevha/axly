import {readMailJson,MailRequestError} from './mail-http';
import {isSameOrigin} from './request-origin';
import {ensureInternalAuth,tokenHash} from './auth/internal';
import {identityTransaction,type IdentityQuery,type IdentityResult} from './identity-transaction';
import {submitMail} from './mail-transport';
import {mailConfiguration} from './mail-config';
import {escapeMail} from './mail-templates';
import {contactRecipient} from './contact-config';
import {CONTACT_TOPICS,type ContactTopic} from './contact-types';
import {translate,type MessageKey} from './translations';
import {mcpLanguage} from './mcp-localization';
import {logger,requestFields} from './logger';
class ContactError extends Error{constructor(readonly status:number,readonly key:MessageKey){super(key);}}
export async function sendContact(req:Request){
 const lang=mcpLanguage(req),t=(key:MessageKey)=>translate(lang,key);
 try{
  if(!isSameOrigin(req))throw new ContactError(403,'contact.forbidden');
  const b=await readMailJson(req,24000);
  if(typeof b.website==='string'&&b.website.trim())return Response.json({accepted:true},{status:202,headers:{'cache-control':'no-store'}});
  const name=typeof b.name==='string'?b.name.trim():'',email=typeof b.email==='string'?b.email.trim().toLowerCase():'',message=typeof b.message==='string'?b.message.trim():'';
  if(!name||name.length>80||/[\x00-\x1f\x7f]/.test(name)||email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)||message.length<10||message.length>5000||message.includes('\0')||b.consent!==true||!CONTACT_TOPICS.includes(b.topic as never)||typeof b.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.requestId))throw new ContactError(400,'contact.invalid');
  const to=contactRecipient();if(!to||!mailConfiguration().ready)throw new ContactError(503,'contact.unavailable');
  await ensureInternalAuth();const at=new Date().toISOString(),ip=String(requestFields(req).ip??'unknown');
  function* reserve():Generator<IdentityQuery,void,IdentityResult>{
   yield{sql:'DELETE FROM internal_auth_limits WHERE window_end<$1',params:[at]};
   for(const [key,limit,seconds]of [[`ip-hour:${ip}`,5,3600],[`ip-day:${ip}`,20,86400],[`email:${email}`,3,3600],['global',100,3600]] as const){
    const hash=tokenHash('contact:'+key),row=(yield{sql:'SELECT attempts,window_end FROM internal_auth_limits WHERE key_hash=$1',params:[hash]}).rows[0];
    if(row&&Number(row.attempts)>=limit)throw new ContactError(429,'contact.limited');
    yield{sql:'INSERT INTO internal_auth_limits(key_hash,attempts,window_end) VALUES ($1,1,$2) ON CONFLICT(key_hash) DO UPDATE SET attempts=internal_auth_limits.attempts+1',params:[hash,new Date(Date.now()+seconds*1000).toISOString()]};
   }
  }
  await identityTransaction(reserve());
  const topic=t(`contact.topic.${b.topic as ContactTopic}`),subject='Axly — '+topic;
  const text=[t('contact.mailIntro'),`${t('contact.name')}: ${name}`,`${t('contact.email')}: ${email}`,`${t('contact.topic')}: ${topic}`,'',message].join('\n');
  const accepted=await submitMail({to,replyTo:email,subject,text,html:`<div style="font:15px Arial,sans-serif;line-height:1.6"><h1>Axly</h1><p>${escapeMail(t('contact.mailIntro'))}</p><p><strong>${escapeMail(t('contact.name'))}:</strong> ${escapeMail(name)}<br><strong>${escapeMail(t('contact.email'))}:</strong> ${escapeMail(email)}<br><strong>${escapeMail(t('contact.topic'))}:</strong> ${escapeMail(topic)}</p><p style="white-space:pre-wrap">${escapeMail(message)}</p></div>`,kind:'contact',lang,dedupeKey:'contact:'+b.requestId+':'+tokenHash([name,email,b.topic,message].join('\0'))});
  if(!accepted)throw new ContactError(503,'contact.unavailable');
  return Response.json({accepted:true},{status:202,headers:{'cache-control':'no-store'}});
 }catch(error){
  const status=error instanceof ContactError||error instanceof MailRequestError?error.status:503;
  if(!(error instanceof ContactError)&&!(error instanceof MailRequestError))logger.error('contact.failed',{error});
  const key=error instanceof ContactError?error.key:error instanceof MailRequestError?'contact.invalid':'contact.unavailable';
  return Response.json({error:t(key)},{status,headers:{'cache-control':'no-store',...(status===429?{'retry-after':'3600'}:{})}});
 }
}
