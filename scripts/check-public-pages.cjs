const assert=require('node:assert/strict'),path=require('node:path');
const {NextRequest}=require('next/server'),{load,root}=require('./lib/load-typescript.cjs');
const proxy=load(path.join(root,'proxy.ts')).proxy;
const {legalConfiguration}=load(path.join(root,'lib/legal-config.ts'));
const {validateEnvironmentChanges}=load(path.join(root,'lib/admin-environment.ts'));
(async()=>{
 for(const mode of ['true','false']){process.env.AXLY_COMMUNITY_ONLY=mode;for(const page of ['pricing','terms','privacy','refunds'])for(const method of ['GET','HEAD']){
  const r=await proxy(new NextRequest('https://axly.test/'+page,{method,headers:{cookie:'app_session=invalid'}}));assert.equal(r.headers.get('x-middleware-next'),'1',`${mode}/${page}/${method}`);
 }}
 assert.equal(legalConfiguration().operator,'Axly');assert.equal(legalConfiguration().guaranteeDays,14);
 process.env.LEGAL_CONTACT_EMAIL='invalid';assert.equal(legalConfiguration().contact,'');
 process.env.LEGAL_CONTACT_EMAIL='legal@example.test';assert.equal(legalConfiguration().contact,'legal@example.test');
 assert.deepEqual(validateEnvironmentChanges({LEGAL_REFUND_GUARANTEE_DAYS:'14',LEGAL_CONTACT_EMAIL:'legal@example.test'}),{LEGAL_REFUND_GUARANTEE_DAYS:'14',LEGAL_CONTACT_EMAIL:'legal@example.test'});
 assert.throws(()=>validateEnvironmentChanges({LEGAL_REFUND_GUARANTEE_DAYS:'-1'}));assert.throws(()=>validateEnvironmentChanges({LEGAL_REFUND_GUARANTEE_DAYS:'100'}));
 const ts=require('typescript'),fs=require('node:fs'),mod={exports:{}};let recurring=true;
 const dependencies={
  '@/lib/workspaces':{plans:async()=>{throw Error('Database offline');}},
  '@/lib/paddle-config':{paddleSelected:()=>true,paddleConfiguration:()=>({prices:{starter:'pri_starter',team:'pri_team'}})},
  '@/lib/paddle-billing':{paddleRequest:async()=>({status:'active',billing_cycle:recurring?{interval:'month',frequency:1}:null,unit_price:{amount:'777',currency_code:'EUR'}})},
  '@/lib/workspace-plans':load(path.join(root,'lib/workspace-plans.ts')),
  '@/lib/logger':{logger:{warn(){}}},
 };
 new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.join(root,'lib/public-pricing.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>dependencies[name],mod,mod.exports);
 const prices=await mod.exports.publicPricingPlans();assert.equal(prices.length,2);assert.equal(prices[0].monthly_amount,777);assert.equal(prices[0].currency,'EUR','Use provider data, not invented default prices');
 recurring=false;assert.equal(await mod.exports.publicPricingPlans(),null,'Do not advertise a one-time price as a monthly subscription');
 console.log('PASS public pages: anonymous GET/HEAD in both feature modes, no session dependency, provisional publisher, 14-day guarantee and validated legal configuration.');
})().catch(e=>{console.error(e);process.exitCode=1;});
