const assert=require('node:assert/strict'),{randomBytes}=require('node:crypto');
module.exports=async function({base,pool,database}) {
 let checks=0;
 async function request(path,{cookie,body,method=body?'POST':'GET'}={}) {
  const response=await fetch(base+path,{method,redirect:'manual',signal:AbortSignal.timeout(60000),headers:{Origin:base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const text=await response.text();let data;try{data=JSON.parse(text);}catch{data={error:'Non-JSON error response'};}
  return {status:response.status,data,marker:response.headers.get('x-axly-postgres-test'),cookie:response.headers.get('set-cookie')?.split(';')[0]};
 }
 function expect(result,status){checks++;assert.equal(result.status,status,JSON.stringify(result.data).slice(0,350));return result.data;}
 assert.equal((await request('/api/auth/register')).marker,database,'Only an isolated PostgreSQL test database may be written');
 const tag=randomBytes(6).toString('hex');
 async function account(name){const email=name+'-'+tag+'@test.invalid',password=randomBytes(20).toString('hex');expect(await request('/api/auth/register',{body:{email,name,password}}),201);const auth=await request('/api/auth/login',{body:{email,password}});expect(auth,200);expect(await request('/api/auth/security',{cookie:auth.cookie}),200);await pool.query('UPDATE internal_user_security SET email_verified_at=now() WHERE user_id=(SELECT id FROM internal_users WHERE email=$1)',[email]);return {email,cookie:auth.cookie};}
 const owner=await account('Writer'),other=await account('Reader');
 const id=expect(await request('/api/prompts',{cookie:owner.cookie,body:{title:'Atomic content',body:'Original text',status:'published'}}),201).id;
 const original=expect(await request('/api/prompts/'+id,{cookie:owner.cookie}),200);assert.match(original.prompt.revision,/^[a-f0-9]{64}$/);
 expect(await request('/api/prompts/'+id,{cookie:owner.cookie,method:'PATCH',body:{body:'No revision'}}),428);
 expect(await request('/api/prompts/'+id,{cookie:other.cookie,method:'PATCH',body:{body:'Unauthorized',revision:original.prompt.revision}}),403);
 const failedCreation='rollback-create-'+tag,failedNote='rollback-update-'+tag;
 await pool.query(`CREATE FUNCTION prompt_write_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.note='${failedNote}' OR NEW.body='${failedCreation}' THEN RAISE EXCEPTION 'Intentional version test failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER prompt_write_failure BEFORE INSERT ON prompt_versions FOR EACH ROW EXECUTE FUNCTION prompt_write_failure()`);
 try {
  const failure=await request('/api/prompts/'+id,{cookie:owner.cookie,method:'PATCH',body:{revision:original.prompt.revision,body:'Rollback text',title:'Rollback title',versionNote:failedNote}});assert(failure.status>=500);checks++;
  const unchanged=expect(await request('/api/prompts/'+id,{cookie:owner.cookie}),200);assert.equal(unchanged.prompt.body,original.prompt.body);assert.equal(unchanged.prompt.title,original.prompt.title);assert.equal(unchanged.prompt.revision,original.prompt.revision);assert.equal(unchanged.versions.length,original.versions.length);
  const failureCreate=await request('/api/prompts',{cookie:owner.cookie,body:{title:'Rollback creation',body:failedCreation,status:'draft'}});assert(failureCreate.status>=500);checks++;assert.equal((await pool.query('SELECT id FROM prompts WHERE body=$1',[failedCreation])).rowCount,0);
 } finally {await pool.query('DROP TRIGGER prompt_write_failure ON prompt_versions; DROP FUNCTION prompt_write_failure()');}
 console.log('PASS PostgreSQL: failed version insertion rolls back prompt creation, content, metadata and timestamps');
 const competing=await Promise.all(['Writer A','Writer B'].map(body=>request('/api/prompts/'+id,{cookie:owner.cookie,method:'PATCH',body:{body,revision:original.prompt.revision}})));
 assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);checks+=2;
 let current=expect(await request('/api/prompts/'+id,{cookie:owner.cookie}),200);assert.equal(current.versions.length,original.versions.length+1);assert.equal(current.prompt.revision,competing.find(r=>r.status===200).data.revision);assert.equal(current.versions[0].body,current.prompt.body);
 expect(await request('/api/prompts/'+id,{cookie:owner.cookie,method:'PATCH',body:{title:'Stale tab',revision:original.prompt.revision}}),409);
 const metadata=expect(await request('/api/prompts/'+id,{cookie:owner.cookie,method:'PATCH',body:{tags:['new-tag'],revision:current.prompt.revision}}),200);assert.equal(metadata.versionCreated,false);assert.notEqual(metadata.revision,current.prompt.revision);
 current=expect(await request('/api/prompts/'+id,{cookie:owner.cookie}),200);assert.equal(current.prompt.revision,metadata.revision);
 console.log('PASS PostgreSQL: exactly one concurrent writer wins; stale tabs are blocked; metadata changes invalidate revisions');
 const collection=expect(await request('/api/collections',{cookie:owner.cookie,body:{name:'Shared collection',isShared:true,promptIds:[id]}}),201).id;
 const mine=expect(await request('/api/collections',{cookie:owner.cookie}),200).collections.find(c=>c.id===collection),shared=expect(await request('/api/collections',{cookie:other.cookie}),200).collections.find(c=>c.id===collection);
 assert.equal(mine.canDelete,true);assert.equal(shared.canDelete,false);expect(await request('/api/collections/'+collection,{cookie:other.cookie,method:'DELETE'}),403);
 console.log('PASS PostgreSQL: collection delete permission comes from the server and remains owner-only');
 const a=expect(await request('/api/workspaces',{cookie:owner.cookie,body:{name:'Scope A',slug:'write-a-'+tag,plan:'team'}}),201).workspace;
 const b=expect(await request('/api/workspaces',{cookie:owner.cookie,body:{name:'Scope B',slug:'write-b-'+tag,plan:'team'}}),201).workspace;
 await pool.query("UPDATE subscriptions SET status='active' WHERE organization_id IN ($1,$2)",[a.id,b.id]);
 const scope='/api/w/'+a.slug,second='/api/w/'+b.slug;
 const internal=expect(await request(scope+'/prompts',{cookie:owner.cookie,body:{title:'Internal content',body:'Private original',status:'published',accessTeamId:null}}),201).id;
 let internalData=expect(await request(scope+'/prompts/'+internal,{cookie:owner.cookie}),200);
 const edited=expect(await request(scope+'/prompts/'+internal,{cookie:owner.cookie,method:'PATCH',body:{body:'Private updated',revision:internalData.prompt.revision,accessTeamId:null}}),200);
 internalData=expect(await request(scope+'/prompts/'+internal,{cookie:owner.cookie}),200);assert.equal(internalData.prompt.body,'Private updated');assert.equal(internalData.prompt.revision,edited.revision);assert.equal(internalData.versions.length,2);
 expect(await request(second+'/prompts/'+internal,{cookie:owner.cookie}),404);expect(await request('/api/prompts/'+internal,{cookie:owner.cookie}),404);
 const role=(await pool.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];assert.equal(role.rolsuper,false);assert.equal(role.rolbypassrls,false);
 console.log('PASS PostgreSQL Teams: atomic edit/publication, stable returned revision, RLS runtime and cross-workspace isolation');
 const preference='/api/auth/prompt-import-preferences';
 assert.equal(expect(await request(preference,{cookie:owner.cookie}),200).enabled,false);
 expect(await request('/api/prompts/import',{cookie:owner.cookie,body:{prompts:[{title:'Disabled',body:'No'}]}}),403);
 expect(await request(preference,{cookie:owner.cookie,method:'PATCH',body:{enabled:true}}),200);
 assert.equal(expect(await request(preference,{cookie:other.cookie}),200).enabled,false);
 const imported=expect(await request(scope+'/prompts/import',{cookie:owner.cookie,body:{prompts:[{title:'Private import',body:'Imported {topic}',status:'published',authorEmail:other.email,visibility:'team'}]}}),201).ids[0];
 const importedPrompt=expect(await request(scope+'/prompts/'+imported,{cookie:owner.cookie}),200);
 assert.equal(importedPrompt.prompt.status,'draft');assert.equal(importedPrompt.prompt.visibility,'private');assert.equal(importedPrompt.prompt.authorEmail,owner.email.toLowerCase());assert.equal(importedPrompt.versions.length,1);
 expect(await request(second+'/prompts/'+imported,{cookie:owner.cookie}),404);
 expect(await request('/api/prompts/'+imported,{cookie:owner.cookie}),404);
 await pool.query("CREATE FUNCTION import_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.body='import rollback' THEN RAISE EXCEPTION 'Intentional import failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER import_failure BEFORE INSERT ON prompt_versions FOR EACH ROW EXECUTE FUNCTION import_failure()");
 try {
   expect(await request('/api/prompts/import',{cookie:owner.cookie,body:{prompts:[{title:'Batch rollback first',body:'ok'},{title:'Batch rollback second',body:'import rollback'}]}}),503);
   assert.equal((await pool.query("SELECT id FROM prompts WHERE title IN ('Batch rollback first','Batch rollback second')")).rowCount,0);
 } finally { await pool.query('DROP TRIGGER import_failure ON prompt_versions; DROP FUNCTION import_failure()'); }
 console.log('PASS PostgreSQL JSON import: default-off preference, user isolation, private drafts, versions, atomic batch rollback and cross-workspace RLS');
 console.log('PASS prompt writes PostgreSQL: '+checks+' HTTP checks; only temporary test data used');
};
