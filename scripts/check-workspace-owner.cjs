const assert=require('node:assert/strict'),path=require('node:path');
Object.assign(process.env,{DB_PROVIDER:'sqlite',SQLITE_PATH:':memory:',AXLY_MAIL_ENABLED:'false'});
const {load,root}=require('./lib/load-typescript.cjs'),source=n=>load(path.join(root,'lib',n+'.ts'));
(async()=>{
 const ws=source('workspaces');await ws.ensureWorkspaces();const pool=source('db').getIdentityPool(),at=new Date().toISOString();
 for(const id of ['owner-a','owner-b','member'])await pool.query('INSERT INTO internal_users(id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)',[id,id+'@test.invalid',id,'fixture','Contributeur',at]);
 const actor={id:'owner-a',email:'owner-a@test.invalid'},workspace=await ws.createWorkspace(actor,{name:'Owner protection',slug:'owner-protection',plan:'team'});
 const request=new Request('https://axly.test/api/workspaces/owner-protection',{headers:{'accept-language':'fr'}}),mutate=source('workspace-actions').mutateWorkspace;
 for(const body of [{action:'leave'},{action:'member',userId:actor.id,status:'revoked',role:'owner'},{action:'member',userId:actor.id,status:'revoked',role:'contributor'}])await assert.rejects(mutate(request,actor,workspace,body),e=>e.status===403&&e.message.includes('propriétaire'));
 await pool.query("INSERT INTO organization_memberships(organization_id,user_id,role,status,joined_at) VALUES ($1,'owner-b','owner','active',$2),($1,'member','contributor','active',$2)",[workspace.id,at]);
 for(const body of [{action:'leave'},{action:'member',userId:actor.id,status:'revoked',role:'owner'}])await assert.rejects(mutate(request,actor,workspace,body),e=>e.status===403);
 assert.equal((await pool.query('SELECT status FROM organization_memberships WHERE organization_id=$1 AND user_id=$2',[workspace.id,actor.id])).rows[0].status,'active');
 await mutate(request,actor,workspace,{action:'member',userId:'owner-b',status:'revoked',role:'owner'});
 await assert.rejects(mutate(request,actor,workspace,{action:'member',userId:actor.id,status:'active',role:'contributor'}),e=>e.message.includes('autre propriétaire'));
 const member={id:'member',email:'member@test.invalid'},memberWorkspace=await ws.workspaceFor(workspace.slug,member.id);
 await mutate(request,member,memberWorkspace,{action:'leave'});assert.equal((await pool.query('SELECT status FROM organization_memberships WHERE organization_id=$1 AND user_id=$2',[workspace.id,member.id])).rows[0].status,'revoked');
 assert.equal((await pool.query('SELECT count(*) AS n FROM internal_users')).rows[0].n,3);
 await pool.end();console.log('PASS owner protection: owner cannot leave or self-revoke with one or multiple owners; last-owner guard preserved; ordinary members may leave and keep their personal account.');
})().catch(e=>{console.error(e);process.exitCode=1;});
