// Isolated in-memory database. No .env, provider calls or real email delivery.
process.env.DB_PROVIDER='sqlite';process.env.SQLITE_PATH=':memory:';
process.env.NEXT_PUBLIC_APP_URL='https://axly.example.test';
process.env.AXLY_MAIL_ENABLED='false';process.env.AXLY_MAIL_PROVIDER='disabled';
const assert=require('node:assert/strict'),path=require('node:path');
const {load,root}=require('./lib/load-typescript.cjs');
const mod=file=>load(path.join(root,file));
const {getIdentityPool}=mod('lib/db.ts');
const oauth=mod('lib/mcp-oauth.ts'),auth=mod('lib/auth/internal.ts');
const {prepareAction,decideAction,actionStatus}=mod('lib/mcp-actions.ts');
const {promptRevision}=mod('lib/mcp-revision.ts');
(async()=>{
 const pool=getIdentityPool();await oauth.ensureOAuth();
 await pool.query('INSERT INTO internal_users (id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)',['draft-user','draft@example.test','Writer','fixture','Contributeur',new Date().toISOString()]);
 await pool.query('INSERT INTO internal_oauth_clients (id,name,redirect_uris,created_at) VALUES ($1,$2,$3,$4)',['draft-client','Test','[]',new Date().toISOString()]);
 const scope='prompts:read prompts:write prompts:publish private:read';
 await pool.query('INSERT INTO internal_oauth_grants (id,user_id,client_id,scope,resource,credential_hash,created_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',['draft-grant','draft-user','draft-client',scope,oauth.personalResource(),auth.tokenHash('fixture'),new Date().toISOString(),new Date(Date.now()+600000).toISOString()]);
 const identity=await oauth.authorizedGrant('draft-grant','draft-user');assert(identity);
 const {actionTools,previewAction}=mod('lib/mcp-actions.ts');
 const {validateTool}=mod('lib/mcp-community.ts');
 for(const name of ['create_prompt','publish_prompt']){
  const tool=actionTools.find(tool=>tool.name===name);assert(!tool.inputSchema.required.includes('visibility'));assert.equal(tool.inputSchema.properties.visibility.default,'team');
 }
 const publicArgs={workspace:'community',title:'Default public audience',body:'Default audience draft'};
 validateTool('create_prompt',publicArgs,actionTools);
 const defaultDraft=await prepareAction('create_prompt',publicArgs,identity);
 const publicRow=(await pool.query('SELECT status,visibility FROM prompts WHERE id=$1',[defaultDraft.result.id])).rows[0];
 assert.equal(publicRow.visibility,'team');assert.equal(publicRow.status,'draft');assert.equal(publicArgs.visibility,undefined);
 const publicCurrent=(await pool.query('SELECT * FROM prompts WHERE id=$1',[defaultDraft.result.id])).rows[0];
 const publishArgs={workspace:'community',id:defaultDraft.result.id,revision:promptRevision(publicCurrent)};
 validateTool('publish_prompt',publishArgs,actionTools);
 const defaultPublish=await prepareAction('publish_prompt',publishArgs,identity);
 assert.equal(defaultPublish.status,'pending');assert.equal((await previewAction(defaultPublish.actionId,identity.userId)).args.visibility,'team');
 assert.equal((await pool.query('SELECT status FROM prompts WHERE id=$1',[defaultDraft.result.id])).rows[0].status,'draft');
 await decideAction(defaultPublish.actionId,identity.userId,'reject');
 const create=await prepareAction('create_prompt',{workspace:'community',title:'Auto draft',body:'First {topic}',visibility:'private'},identity);
 assert.equal(create.status,'completed');assert.equal(create.confirmationRequired,false);assert.equal(create.confirmationUrl,undefined);
 const read=async()=> (await pool.query('SELECT * FROM prompts WHERE id=$1',[create.result.id])).rows[0];
 assert.equal((await read()).visibility,'private');assert.equal((await read()).status,'draft');assert.equal((await actionStatus(create.actionId,identity)).status,'completed');
 await assert.rejects(decideAction(create.actionId,identity.userId,'approve'));
 let prompt=await read();
 const edited=await prepareAction('update_prompt',{workspace:'community',id:prompt.id,revision:promptRevision(prompt),body:'Second {topic}'},identity);
 assert.equal(edited.status,'completed');assert.equal((await read()).body,'Second {topic}');
 assert.equal((await pool.query('SELECT * FROM prompt_versions WHERE prompt_id=$1',[prompt.id])).rows.length,2);
 await assert.rejects(prepareAction('update_prompt',{workspace:'community',id:prompt.id,revision:promptRevision(prompt),body:'Stale'},identity));
 prompt=await read();
 const publish=await prepareAction('publish_prompt',{workspace:'community',id:prompt.id,revision:promptRevision(prompt),visibility:'team'},identity);
 assert.equal(publish.status,'pending');assert.equal(publish.confirmationRequired,true);assert(publish.confirmationUrl);assert.equal((await read()).status,'draft');
 await decideAction(publish.actionId,identity.userId,'reject');
 await pool.query("UPDATE prompts SET status='published' WHERE id=$1",[prompt.id]);prompt=await read();
 const publicEdit=await prepareAction('update_prompt',{workspace:'community',id:prompt.id,revision:promptRevision(prompt),body:'Public edit'},identity);
 assert.equal(publicEdit.status,'pending');assert.equal((await read()).body,'Second {topic}');
 await assert.rejects(prepareAction('update_prompt',{workspace:'community',id:prompt.id,revision:promptRevision(prompt),body:'No publish right'},{...identity,scopes:['prompts:write','private:read']}));
 await assert.rejects(prepareAction('create_prompt',{workspace:'community',title:'Read only',body:'No',visibility:'private'},{...identity,scopes:['prompts:read']}));
 await assert.rejects(prepareAction('update_prompt',{workspace:'community',id:prompt.id,revision:promptRevision(prompt),body:'Other user'},{...identity,email:'other@example.test'}));
 await pool.query("UPDATE prompts SET status='draft' WHERE id=$1",[prompt.id]);prompt=await read();
 const originalQuery=pool.query.bind(pool);let raced=false;
 pool.query=async function(sql,args){
  if(!raced && typeof sql==='string' && sql.startsWith('SELECT g.*,u.email')){raced=true;await originalQuery("UPDATE prompts SET status='published' WHERE id=$1",[prompt.id]);}
  return originalQuery(sql,args);
 };
 try{await assert.rejects(prepareAction('update_prompt',{workspace:'community',id:prompt.id,revision:promptRevision(prompt),body:'Must not reach public'},identity));}finally{pool.query=originalQuery;}
 assert(raced);assert.equal((await read()).body,'Second {topic}');assert.equal((await read()).status,'published');
 await pool.query("UPDATE internal_oauth_grants SET revoked_at=$1 WHERE id=$2",[new Date().toISOString(),'draft-grant']);
 await assert.rejects(prepareAction('create_prompt',{workspace:'community',title:'Revoked',body:'No',visibility:'private'},identity));
 assert.equal((await pool.query('SELECT * FROM prompts WHERE title=$1',['Revoked'])).rows.length,0);
 const {localizeMcpFeedback,toolDescriptionsFr}=mod('lib/mcp-localization.ts');
 const {translate}=mod('lib/translations/index.ts');
 assert.equal(localizeMcpFeedback(create,'fr').message,translate('fr','McpDrafts.saved'));
 assert.equal(toolDescriptionsFr.create_prompt,translate('fr','McpDrafts.createDescription'));
 console.log('PASS automatic MCP drafts: creation/edit/versioning without approval, action status, no duplicate execution, stale revisions, explicit publication approval, published-edit approval, scopes/ownership/revocation, concurrent publication blocked and FR feedback');
 await pool.end();
})().catch(error=>{console.error(error);process.exitCode=1;});
