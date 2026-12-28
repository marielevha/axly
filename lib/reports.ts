import { pageSizeFor } from './pagination-config';
import { randomUUID } from 'node:crypto';
import { getIdentityPool } from './db';
import { getSessionFromRequest } from './auth/session';
import { ensureInternalAuth } from './auth/internal';
import { identityTransaction, type IdentityQuery, type IdentityResult } from './identity-transaction';
import { activeWorkspace } from './workspace-context';
import { isSameOrigin } from './request-origin';
import { translate, type MessageKey } from './translations';
import { getRequestLang } from './server-user';
import { logger } from './logger';
import { REPORT_REASONS, type ReportKind, type ReportsData } from './report-types';
import { REPORTS_SCHEMA } from './reports-schema';

class ReportError extends Error {constructor(readonly status:number,readonly key:MessageKey){super(key);}}
let ready:Promise<void>|undefined;
export async function ensureReports(){await ensureInternalAuth();ready??=getIdentityPool().query(REPORTS_SCHEMA).then(()=>undefined).catch(e=>{ready=undefined;throw e;});await ready;}
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
async function actor(req:Request,moderate=false){
 if(activeWorkspace()||new URL(req.url).pathname.startsWith('/api/w/'))throw new ReportError(404,'reports.notFound');
 const session=await getSessionFromRequest(req);if(!session?.email)throw new ReportError(401,'reports.signIn');
 if(moderate){const row=(await getIdentityPool().query('SELECT role FROM internal_users WHERE id=$1',[session.sub])).rows[0];if(!['Administrateur','Modérateur'].includes(row?.role))throw new ReportError(403,'reports.forbidden');}
 return session;
}
async function input(req:Request){
 if(!isSameOrigin(req))throw new ReportError(403,'reports.forbidden');
 const reader=req.body?.getReader();if(!reader)throw new ReportError(400,'reports.invalid');
 const parts:Uint8Array[]=[];let size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw new ReportError(413,'reports.invalid');}parts.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}const text=new TextDecoder().decode(bytes);
 try{const value=JSON.parse(text);if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value as Record<string,unknown>;}catch{throw new ReportError(400,'reports.invalid');}
}
const targetSql=(kind:ReportKind)=>kind==='prompt'
 ? `SELECT p.id AS prompt_id,p.author_email AS author FROM prompts p WHERE p.id=$1 AND p.deleted_at IS NULL AND p.status='published' AND p.visibility='team'`
 : `SELECT p.id AS prompt_id,c.author_email AS author FROM comments c JOIN prompts p ON p.id=c.prompt_id WHERE c.id=$1 AND p.deleted_at IS NULL AND p.status='published' AND p.visibility='team'`;

export async function submitReport(req:Request,kind:ReportKind,targetId:string){
 const user=await actor(req);if(!validId(targetId))throw new ReportError(404,'reports.notFound');
 const body=await input(req);body.details??='';if(!REPORT_REASONS.includes(body.reason as never)||typeof body.details!=='string'||body.details.trim().length>1000)throw new ReportError(400,'reports.invalid');
 await ensureReports();const at=new Date().toISOString(),since=new Date(Date.now()-3600000).toISOString(),day=new Date(Date.now()-86400000).toISOString();
 function* write():Generator<IdentityQuery,{duplicate:boolean},IdentityResult>{
  const target=(yield{sql:targetSql(kind),params:[targetId]}).rows[0];if(!target)throw new ReportError(404,'reports.notFound');
  if(target.author===user.email)throw new ReportError(400,'reports.ownContent');
  if((yield{sql:'SELECT id FROM moderation_reports WHERE reporter_id=$1 AND target_kind=$2 AND target_id=$3',params:[user.sub,kind,targetId]}).rows.length)return {duplicate:true};
  const counts=(yield{sql:'SELECT created_at FROM moderation_reports WHERE reporter_id=$1 AND created_at>$2',params:[user.sub,day]}).rows;
  if(counts.length>=20||counts.filter(r=>String(r.created_at)>since).length>=5)throw new ReportError(429,'reports.limited');
  yield{sql:'INSERT INTO moderation_reports(id,reporter_id,target_kind,target_id,prompt_id,reason,details,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',params:[randomUUID(),user.sub,kind,targetId,target.prompt_id,body.reason,(body.details as string).trim(),at]};
  return {duplicate:false};
 }
 return identityTransaction(write());
}
export async function listReports(req:Request):Promise<ReportsData>{
 const pageSize=pageSizeFor('reports');
 await actor(req,true);await ensureReports();const q=new URL(req.url).searchParams,status=q.get('status')??'pending',page=Number(q.get('page')??0);
 if(!['pending','dismissed','removed','all'].includes(status)||!Number.isInteger(page)||page<0||page>10000)throw new ReportError(400,'reports.invalid');
 const pool=getIdentityPool(),rows=(await pool.query(`SELECT r.*,p.title,CASE WHEN p.id IS NULL THEN NULL WHEN r.target_kind='prompt' THEN p.body ELSE c.body END AS excerpt,
 CASE WHEN p.id IS NOT NULL AND p.deleted_at IS NULL AND (r.target_kind='prompt' OR c.id IS NOT NULL) THEN 1 ELSE 0 END AS available
 FROM moderation_reports r LEFT JOIN prompts p ON p.id::text=r.prompt_id AND p.status='published' AND p.visibility='team'
 LEFT JOIN comments c ON r.target_kind='comment' AND c.id::text=r.target_id AND c.prompt_id=p.id
 WHERE ($1='all' OR r.status=$1) ORDER BY r.created_at DESC,r.id LIMIT ${pageSize+1} OFFSET $2`,[status,page*pageSize])).rows;
 const counts={pending:0,dismissed:0,removed:0};for(const row of (await pool.query('SELECT status,count(*) AS n FROM moderation_reports GROUP BY status')).rows)counts[row.status as keyof typeof counts]=Number(row.n);
 return {counts,hasMore:rows.length>pageSize,reports:rows.slice(0,pageSize).map(r=>({id:r.id,kind:r.target_kind,targetId:r.target_id,promptId:r.prompt_id,reason:r.reason,details:r.details,status:r.status,createdAt:r.created_at,resolvedAt:r.resolved_at,note:r.decision_note,title:r.title??null,excerpt:r.excerpt?.slice(0,1200)??null,available:Number(r.available)===1}))};
}
export async function resolveReport(req:Request,id:string){
 const user=await actor(req,true);if(!validId(id))throw new ReportError(404,'reports.notFound');const body=await input(req);
 if(!['dismiss','remove'].includes(String(body.action))||typeof body.note!=='string'||!body.note.trim()||body.note.trim().length>1000||body.confirm!==true)throw new ReportError(400,'reports.invalid');
 await ensureReports();const at=new Date().toISOString(),status=body.action==='remove'?'removed':'dismissed',note=body.note.trim();
 function* resolve():Generator<IdentityQuery,{ok:true},IdentityResult>{
  const r=(yield{sql:'SELECT * FROM moderation_reports WHERE id=$1',params:[id]}).rows[0];if(!r)throw new ReportError(404,'reports.notFound');if(r.status!=='pending')throw new ReportError(409,'reports.alreadyProcessed');
  if(status==='removed'){
   const p=(yield{sql:"SELECT id,deleted_at FROM prompts WHERE id=$1 AND status='published' AND visibility='team'",params:[r.prompt_id]}).rows[0];if(!p)throw new ReportError(409,'reports.unavailable');
   if(r.target_kind==='prompt')yield{sql:'UPDATE prompts SET deleted_at=$2,deleted_by=$3 WHERE id=$1 AND deleted_at IS NULL',params:[r.target_id,at,user.sub]};
   else yield{sql:'WITH RECURSIVE thread(id) AS (SELECT id FROM comments WHERE id=$1 AND prompt_id=$2 UNION SELECT c.id FROM comments c JOIN thread t ON c.parent_id=t.id WHERE c.prompt_id=$2) DELETE FROM comments WHERE id IN (SELECT id FROM thread)',params:[r.target_id,r.prompt_id]};
  }
  yield{sql:"UPDATE moderation_reports SET status=$2,resolved_at=$3,resolved_by=$4,decision_note=$5 WHERE id=$1 AND status='pending'",params:[id,status,at,user.sub,note]};
  yield{sql:'INSERT INTO moderation_report_events(id,report_id,moderator_id,action,note,created_at) VALUES ($1,$2,$3,$4,$5,$6)',params:[randomUUID(),id,user.sub,status,note,at]};
  return {ok:true};
 }
 return identityTransaction(resolve());
}
export async function reportResponse(req:Request,run:()=>Promise<unknown>){
 try{return Response.json(await run(),{headers:{'cache-control':'no-store'}});}catch(error){if(error instanceof ReportError)return Response.json({error:translate(getRequestLang(req),error.key)},{status:error.status,headers:{'cache-control':'no-store'}});logger.error('moderation.failure',{error});return Response.json({error:translate(getRequestLang(req),'reports.failed')},{status:503});}
}
