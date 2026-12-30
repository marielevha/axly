
import { translate } from "@/lib/translations";
﻿import { randomBytes, randomUUID } from 'node:crypto';
import { getIdentityPool } from '@/lib/db';
import { ensureInternalAuth, tokenHash, passwordHash, verifyPassword } from '@/lib/auth/internal';
import { identityTransaction, type IdentityQuery, type IdentityResult } from '@/lib/identity-transaction';
import { sendMail } from '@/lib/mail';
import { mailReady } from '@/lib/mail-config';
import { transactionalTemplate } from '@/lib/mail-templates';
import { DEFAULT_LANG, type Lang } from '@/lib/language';

export class SecurityError extends Error { constructor(message: string, readonly status = 400, readonly messageKey?: import('@/lib/translations').MessageKey) { super(message); } }
type Operation<T = void> = Generator<IdentityQuery, T, IdentityResult>;
type Purpose = 'reset' | 'verify';
const invalid = () => new SecurityError(translate('fr', 'security.invalidLink'), 400, 'security.invalidLink');
const activeUserSql = "SELECT u.*,COALESCE(s.status,'active') AS status FROM internal_users u LEFT JOIN internal_user_state s ON s.user_id=u.id";
function appOrigin(): string | null {
  try { const url = new URL(process.env.NEXT_PUBLIC_APP_URL ?? ''); if (url.username || url.password || url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname) && url.protocol === 'http:')) return null; return url.origin; } catch { return null; }
}
export const securityMailReady = () => Boolean(mailReady() && appOrigin());
function* limit(key: string, maximum = 5, duration = 15 * 60000): Operation {
  const now = new Date().toISOString(), hash = tokenHash(key);
  yield { sql:'DELETE FROM internal_auth_limits WHERE window_end<$1',params:[now] };
  const row = (yield { sql:'SELECT attempts FROM internal_auth_limits WHERE key_hash=$1',params:[hash] }).rows[0];
  if (Number(row?.attempts ?? 0) >= maximum) throw new SecurityError(translate('fr', 'security.tooManyAttempts'), 429, 'security.tooManyAttempts');
  yield { sql:'INSERT INTO internal_auth_limits (key_hash,attempts,window_end) VALUES ($1,1,$2) ON CONFLICT(key_hash) DO UPDATE SET attempts=internal_auth_limits.attempts+1',params:[hash,new Date(Date.now()+duration).toISOString()] };
}
function audit(email: string, action: string): IdentityQuery { return { sql:'INSERT INTO internal_account_events (id,actor_email,target_email,action,detail,created_at) VALUES ($1,$2,$3,$4,$5,$6)',params:[randomUUID(),email,email,action,'',new Date().toISOString()] }; }
export async function accountSecurity(userId: string) {
  await ensureInternalAuth();
  const row = (await getIdentityPool().query('SELECT u.email,s.email_verified_at FROM internal_users u LEFT JOIN internal_user_security s ON s.user_id=u.id WHERE u.id=$1',[userId])).rows[0];
  if (!row) throw new SecurityError(translate('fr', 'studio.sign.in.required'), 401, 'studio.sign.in.required');
  return { email:row.email, emailVerifiedAt:row.email_verified_at ?? null, mailReady:securityMailReady() };
}
export async function limitAccountLinkRequests(purpose: Purpose,email:string) {
  await ensureInternalAuth();
  function* throttle():Operation { yield* limit('link:'+purpose+':'+email); yield* limit('mail:global',120,60000); }
  await identityTransaction(throttle());
}
export async function requestAccountLink(purpose: Purpose, email: string, alreadyLimited = false, lang: Lang = DEFAULT_LANG): Promise<boolean> {
  await ensureInternalAuth();
  if (!securityMailReady()) return false;
  const token = randomBytes(32).toString('base64url'), hash = tokenHash(token), at = new Date().toISOString();
  let recipient: string | undefined;
  function* reserve(): Operation {
    if(!alreadyLimited){yield* limit('link:'+purpose+':'+email); yield* limit('mail:global',120,60000);}
    const user = (yield { sql:activeUserSql+' WHERE u.email=$1',params:[email] }).rows[0];
    if (!user || user.status !== 'active') return;
    if (purpose === 'verify' && (yield { sql:'SELECT email_verified_at FROM internal_user_security WHERE user_id=$1',params:[user.id] }).rows[0]?.email_verified_at) return;
    yield { sql:'DELETE FROM internal_auth_tokens WHERE expires_at<$1',params:[at] };
    yield { sql:'INSERT INTO internal_auth_tokens (token_hash,user_id,purpose,email,credential_hash,expires_at,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',params:[hash,user.id,purpose,email,tokenHash(String(user.password_hash)),new Date(Date.now()+(purpose==='reset'?30*60000:24*3600000)).toISOString(),at] };
    recipient = email;
  }
  await identityTransaction(reserve());
  if (!recipient) return true;
  const link = `${appOrigin()}/${purpose==='reset'?'reset-password':'verify-email'}#token=${token}`;
  const heading = purpose==='reset' ? (translate(lang, "auth.security.reset.your.axly.password")) : (translate(lang, "auth.security.verify.your.axly.email.address"));
  const message = transactionalTemplate({ lang, title: heading, intro: translate(lang, "auth.security.one.small.step.to.keep.your.ideas.safe"), action: heading, url: link,
    note: translate(lang, "auth.security.this.single.use.link.is.valid.for", { duration: translate(lang, purpose === 'reset' ? 'auth.duration.short' : 'auth.duration.long') }) });
  const sent = await sendMail({to:recipient,...message,kind:'security',lang,reference:{type:'auth',id:hash},expiresAt:new Date(Date.now()+(purpose==='reset'?30*60000:24*3600000)).toISOString()});
  if (!sent) await getIdentityPool().query('DELETE FROM internal_auth_tokens WHERE token_hash=$1',[hash]);
  return sent;
}
export function checkedPassword(value: unknown): string {
  if (typeof value !== 'string' || value.length<12 || value.length>128) throw new SecurityError(translate('fr', 'security.passwordLength'), 400, 'security.passwordLength'); return value;
}
export async function consumeAccountLink(purpose: Purpose, token: unknown, password?: unknown) {
  await ensureInternalAuth();
  if (typeof token!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw invalid();
  const hash=tokenHash(token), at=new Date().toISOString(), pool=getIdentityPool();
  const preview=(await pool.query('SELECT token_hash FROM internal_auth_tokens WHERE token_hash=$1 AND purpose=$2 AND used_at IS NULL AND expires_at>$3',[hash,purpose,at])).rows[0];
  if (!preview) throw invalid();
  const newHash=purpose==='reset'?await passwordHash(checkedPassword(password)):null;
  function* consume(): Operation {
    const now=new Date().toISOString();
    const row=(yield{sql:'SELECT * FROM internal_auth_tokens WHERE token_hash=$1 AND purpose=$2 AND used_at IS NULL AND expires_at>$3',params:[hash,purpose,now]}).rows[0];
    if(!row)throw invalid();
    const user=(yield{sql:activeUserSql+' WHERE u.id=$1',params:[row.user_id]}).rows[0];
    if(!user||user.status!=='active'||user.email!==row.email||tokenHash(String(user.password_hash))!==row.credential_hash)throw invalid();
    yield{sql:'UPDATE internal_auth_tokens SET used_at=$1 WHERE user_id=$2 AND used_at IS NULL',params:[at,user.id]};
    if(purpose==='reset'){
      yield{sql:'UPDATE internal_users SET password_hash=$1 WHERE id=$2',params:[newHash,user.id]};
      yield{sql:'DELETE FROM internal_sessions WHERE user_id=$1',params:[user.id]};
      yield{sql:'DELETE FROM internal_login_attempts WHERE email=$1',params:[user.email]};
    }else yield{sql:'INSERT INTO internal_user_security (user_id,email_verified_at) VALUES ($1,$2) ON CONFLICT(user_id) DO UPDATE SET email_verified_at=excluded.email_verified_at',params:[user.id,at]};
    yield audit(String(user.email),purpose==='reset'?'password.recovered':'email.verified');
  }
  await identityTransaction(consume());
}
export async function changeAccountPassword(userId: string,current: unknown,next: unknown) {
  await ensureInternalAuth(); const password=checkedPassword(next);
  if(typeof current!=='string'||current.length>128||!current)throw new SecurityError(translate('fr', 'security.currentPasswordRequired'), 400, 'security.currentPasswordRequired');
  function* throttle(): Operation { yield* limit('change:'+userId,6); }
  await identityTransaction(throttle());
  const user=(await getIdentityPool().query(activeUserSql+' WHERE u.id=$1',[userId])).rows[0];
  if(!user||user.status!=='active'||!await verifyPassword(current,String(user.password_hash)))throw new SecurityError(translate('fr', 'security.currentPasswordIncorrect'), 403, 'security.currentPasswordIncorrect');
  if(current===password)throw new SecurityError(translate('fr', 'security.passwordMustDiffer'), 400, 'security.passwordMustDiffer');
  const hash=await passwordHash(password);
  function* update(): Operation {
    const latest=(yield{sql:activeUserSql+' WHERE u.id=$1',params:[userId]}).rows[0];
    if(!latest||latest.status!=='active'||latest.password_hash!==user.password_hash)throw new SecurityError(translate('fr', 'security.accountChanged'), 409, 'security.accountChanged');
    yield{sql:'UPDATE internal_users SET password_hash=$1 WHERE id=$2',params:[hash,userId]};
    yield{sql:'DELETE FROM internal_sessions WHERE user_id=$1',params:[userId]};
    yield{sql:'DELETE FROM internal_auth_tokens WHERE user_id=$1',params:[userId]};
    yield{sql:'DELETE FROM internal_login_attempts WHERE email=$1',params:[user.email]};
    yield audit(String(user.email),'password.changed');
  }
  await identityTransaction(update());
}
