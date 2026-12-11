const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {NextRequest}=require('next/server');const {load,root}=require('./lib/load-typescript.cjs');
const features=load(path.join(root,'lib/app-features.ts'));
const routes=load(path.join(root,'lib/route-aliases.ts'));
let sessionUnavailable=false;
const mod={exports:{}};
const code=ts.transpileModule(fs.readFileSync(path.join(root,'proxy.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
new Function('require','module','exports',code)(name=>name==='@/lib/app-features'?features:name==='@/lib/route-aliases'?routes:name==='@/lib/auth/session'?{getSessionFromRequest:async()=>{if(sessionUnavailable)throw Error('PRIVATE_DATABASE_DETAIL');return null;}}:name.startsWith('@/')?load(path.join(root,name.slice(2)+'.ts')):require(name),mod,mod.exports);
async function main(){
 const hidden=['/support','/support/thanks','/contributions','/teams/create','/w/company','/invite/token','/billing','/members'];
 const apis=['/api/support','/api/%73upport','/api/support/webhooks/stripe','/api/billing/webhook','/api/workspaces','/api/invitations/token','/api/w/company/prompts','/api/platform/organizations','/api/community/catalog','/api/prompts/test/reuse'];
 for(const p of [...hidden,...apis])assert.equal(features.isExtendedFeaturePath(p),true,p);
 for(const p of ['/','/community','/lab','/gems','/badges','/studio','/api/studio/dashboard','/api/studio/badges','/accounts','/api/badges','/api/prompts','/api/challenges','/api/accounts','/supporting','/welcome'])assert.equal(features.isExtendedFeaturePath(p),false,p);
 process.env.AXLY_COMMUNITY_ONLY='true';assert.equal(features.communityOnlyEnabled(),true);
 for(const p of hidden){const r=await mod.exports.proxy(new NextRequest('https://axly.test'+p));assert.equal(r.status,307,p);assert.equal(new URL(r.headers.get('location')).pathname,'/');}
 for(const p of apis){for(const method of ['GET','POST'])assert.equal((await mod.exports.proxy(new NextRequest('https://axly.test'+p,{method}))).status,404,p);}
 for(const p of ['/','/api/prompts','/api/categories','/login','/register'])assert.equal((await mod.exports.proxy(new NextRequest('https://axly.test'+p))).headers.get('x-middleware-next'),'1',p);
 process.env.AXLY_COMMUNITY_ONLY='false';assert.equal(features.communityOnlyEnabled(),false);
 for(const p of ['/support','/api/support','/api/billing/webhook','/api/support/webhooks/stripe']){const method=p.includes('webhook')?'POST':'GET';const r=await mod.exports.proxy(new NextRequest('https://axly.test'+p,{method}));assert.equal(r.headers.get('x-middleware-next'),'1',p);}
 sessionUnavailable=true;
 const protectedPage=await mod.exports.proxy(new NextRequest('https://axly.test/accounts'));assert.equal(protectedPage.status,503);assert.equal(new URL(protectedPage.headers.get('x-middleware-rewrite')).pathname,'/unavailable');
 const protectedApi=await mod.exports.proxy(new NextRequest('https://axly.test/api/accounts'));assert.equal(protectedApi.status,503);assert.ok(!(await protectedApi.text()).includes('PRIVATE_DATABASE_DETAIL'));
 assert.equal((await mod.exports.proxy(new NextRequest('https://axly.test/unavailable'))).headers.get('x-middleware-next'),'1');
 console.log('PASS: Community flag, precise route boundaries, blocked GET/POST APIs and webhooks, preserved Community routes, runtime reactivation without rebuild.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
