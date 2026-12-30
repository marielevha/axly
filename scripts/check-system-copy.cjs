process.env.AXLY_COMMUNITY_ONLY='false';process.env.DB_PROVIDER='sqlite';process.env.SQLITE_PATH=':memory:';process.env.AXLY_MAIL_ENABLED='false';process.env.AXLY_MAIL_PROVIDER='disabled';
const assert=require('node:assert/strict'),path=require('node:path'),{load,root}=require('./lib/load-typescript.cjs');
const mod=file=>load(path.join(root,file));const {translate}=mod('lib/translations/index.ts');
const {workspaceFailure,WorkspaceError}=mod('lib/workspaces.ts');const {supportFailure}=mod('lib/support.ts');const {SupportError}=mod('lib/support-payment.ts');
const {securityRoute}=mod('lib/auth/security-http.ts');const {handleMcp}=mod('lib/mcp-http.ts');const {actionTools,requiredWriteScope}=mod('lib/mcp-actions.ts');const {communityTools}=mod('lib/mcp-community.ts');
(async()=>{
 for(const lang of ['en','fr']){
  const {NextRequest}=require('next/server');const {proxy}=mod('proxy.ts');
  const unauthenticated=await proxy(new NextRequest('https://axly.example.test/api/workspaces',{headers:{cookie:'axly-lang='+lang}}));
  assert.equal(unauthenticated.status,401);assert.equal(unauthenticated.headers.get('content-language'),lang);assert.equal((await unauthenticated.json()).error,translate(lang,'errors.authentication'));
  const originDenied=await proxy(new NextRequest('https://axly.example.test/api/prompts',{method:'POST',headers:{cookie:'axly-lang='+lang,origin:'https://other.example.test'}}));
  assert.equal(originDenied.status,403);assert.equal((await originDenied.json()).error,translate(lang,'lib.mailhttp.origin.refused'));
  process.env.AXLY_COMMUNITY_ONLY='true';
  const unavailable=await proxy(new NextRequest('https://axly.example.test/api/workspaces',{headers:{cookie:'axly-lang='+lang}}));
  assert.equal(unavailable.status,404);assert.equal((await unavailable.json()).error,translate(lang,'proxy.featureUnavailable'));
  process.env.AXLY_COMMUNITY_ONLY='false';
  const req=new Request('https://axly.example.test/api/test',{headers:{cookie:'axly-lang='+lang}});
  const key='server.messages.workspace.not.found';const r=workspaceFailure(new WorkspaceError(translate('fr',key),404,key),req);
  assert.equal(r.status,404);assert.equal(r.headers.get('content-language'),lang);assert.equal((await r.json()).error,translate(lang,key));
  const dup=workspaceFailure({code:'23505'},req);assert.equal(dup.status,409);assert.equal((await dup.json()).error,translate(lang,'server.messages.duplicateResource'));
  const support=supportFailure(new SupportError(translate('fr',key),404,key),req);assert.equal((await support.json()).error,translate(lang,key));
  const security=await securityRoute(req,'security');assert.equal(security.status,401);assert.equal((await security.json()).error,translate(lang,'lib.mailhttp.authentication.required'));
  const rpcReq=new Request('https://axly.example.test/api/mcp',{method:'POST',headers:{cookie:'axly-lang='+lang,'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})});
  const body=await (await handleMcp(rpcReq,async()=>({}))).json();assert.equal(body.result.tools.find(t=>t.name==='get_prompt').description,translate(lang,'mcp.tools.get_prompt.description'));
 }
 assert.equal(requiredWriteScope('create_prompt','community'),'prompts:write');assert.equal(requiredWriteScope('publish_prompt','business-space'),'teams:publish');
 assert.deepEqual(communityTools.find(t=>t.name==='get_top_prompts').inputSchema.properties.scope.enum,['all','month','copies']);
 assert.deepEqual(actionTools.find(t=>t.name==='create_prompt').inputSchema.properties.visibility.enum,['team','private']);
 console.log('PASS system copy FR/EN: workspace and support errors, authentication, MCP descriptions and unchanged technical scopes/enums');
 await mod('lib/db.ts').getIdentityPool().end();
})().catch(error=>{console.error(error);process.exitCode=1;});
