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

 // Public legal configuration is an explicit allowlist, not an environment dump.
 process.env.LEGAL_OPERATOR_NAME='Publisher fixture';process.env.LEGAL_OPERATOR_ADDRESS='Public address';
 process.env.LEGAL_HOSTING_PROVIDER='Hosting fixture';process.env.LEGAL_HOSTING_COUNTRY='France';
 process.env.LEGAL_RETENTION_DETAILS='Verified policy fixture';delete process.env.LEGAL_CNDP_REFERENCE;
 process.env.LEGAL_CONTACT_EMAIL='legal@example.test';process.env.LEGAL_REFUND_GUARANTEE_DAYS='14';
 process.env.PADDLE_API_KEY='DO_NOT_EXPOSE';
 const details=legalConfiguration();assert.equal(details.hostingCountry,'France');assert.equal(details.cndpReference,'');
 assert(!JSON.stringify(details).includes('DO_NOT_EXPOSE'));
 assert.deepEqual(validateEnvironmentChanges({LEGAL_HOSTING_COUNTRY:'France',LEGAL_RETENTION_DETAILS:'Verified policy fixture',LEGAL_CNDP_REFERENCE:''}),{LEGAL_HOSTING_COUNTRY:'France',LEGAL_RETENTION_DETAILS:'Verified policy fixture',LEGAL_CNDP_REFERENCE:''});
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const component=fs.readFileSync(path.join(root,'components/axly/LegalPage.tsx'),'utf8');
 for(const lang of ['fr','en']){
   const catalog=JSON.parse(fs.readFileSync(path.join(root,'lib/translations',lang+'.json'),'utf8'));
   const translate=(key,params={})=>{assert(key in catalog,key);return catalog[key].replace(/\{(\w+)\}/g,(_,key)=>String(params[key]??''));};
   const compiled={exports:{}};
   const deps={'@/lib/i18n':{useI18n:()=>({lang,t:translate})},'@/components/axly/PublicPageShell':{PublicPageShell:({children})=>React.createElement('main',null,children)}};
   new Function('require','module','exports',ts.transpileModule(component,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>deps[name]??require(name),compiled,compiled.exports);
   const render=(kind,config=details)=>renderToStaticMarkup(React.createElement(compiled.exports.LegalPage,{kind,details:config}));
   const refunds=render('refunds');assert(refunds.indexOf(translate('public.refunds.guarantee.title'))<refunds.indexOf(translate('public.legal.publisher')),'Guarantee appears before publisher details');
   assert(refunds.includes('mailto:legal@example.test?subject='+encodeURIComponent(translate('public.refunds.request.subject'))));
   assert(!/sandbox/i.test(refunds));assert(!render('refunds',{...details,guaranteeDays:0}).includes(translate('public.refunds.guarantee.title')));
   const privacy=render('privacy');assert(privacy.includes('id="connections"'));assert(privacy.includes('id="transfers"'));assert(privacy.includes('France'));assert(!privacy.includes(translate('public.privacy.infrastructure.cndp')));
   assert(render('privacy',{...details,cndpReference:'Confirmed reference fixture'}).includes('Confirmed reference fixture'));
   assert(render('terms').includes('CSV'));assert(!render('terms').includes(translate('public.legal.incomplete')));
 }
 console.log('PASS public pages: anonymous GET/HEAD in both feature modes, no session dependency, provisional publisher, 14-day guarantee and validated legal configuration.');
})().catch(e=>{console.error(e);process.exitCode=1;});
