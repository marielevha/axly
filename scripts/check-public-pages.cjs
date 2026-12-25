const assert=require('node:assert/strict'),path=require('node:path');
const {NextRequest}=require('next/server'),{load,root}=require('./lib/load-typescript.cjs');
const proxy=load(path.join(root,'proxy.ts')).proxy;
const {legalConfiguration,legalPageDetails}=load(path.join(root,'lib/legal-config.ts'));
const {validateEnvironmentChanges}=load(path.join(root,'lib/admin-environment.ts'));
(async()=>{
 delete process.env.LEGAL_SHOW_PUBLISHER;
 delete process.env.CONTACT_RECIPIENT_EMAIL;
 for(const mode of ['true','false']){process.env.AXLY_COMMUNITY_ONLY=mode;for(const page of ['product','pricing','terms','privacy','refunds','product/library-en.jpg','product/library-fr.jpg','product/collections-en.jpg','product/collections-fr.jpg','product/members-en.jpg','product/members-fr.jpg','product/library-en-dark.jpg','product/library-fr-dark.jpg','product/collections-en-dark.jpg','product/collections-fr-dark.jpg','product/members-en-dark.jpg','product/members-fr-dark.jpg'])for(const method of ['GET','HEAD']){
  const asset=page.endsWith('.jpg');const r=await proxy(new NextRequest('https://axly.test/'+(asset?'':'fr/')+page,{method,headers:{cookie:'app_session=invalid'}}));assert.equal(r.headers.get('x-middleware-next'),'1',`${mode}/${page}/${method}`);
 }}
 assert.equal(legalConfiguration().operator,'Axly');assert.equal(legalConfiguration().guaranteeDays,14);
 assert.equal(legalConfiguration().showPublisher,true);
 assert.deepEqual(validateEnvironmentChanges({LEGAL_SHOW_PUBLISHER:'false'}),{LEGAL_SHOW_PUBLISHER:'false'});
 assert.throws(()=>validateEnvironmentChanges({LEGAL_SHOW_PUBLISHER:'invalid'}));
 process.env.LEGAL_CONTACT_EMAIL='invalid';assert.equal(legalConfiguration().contact,'');
 process.env.LEGAL_CONTACT_EMAIL='legal@example.test';assert.equal(legalConfiguration().contact,'legal@example.test');
 assert.deepEqual(validateEnvironmentChanges({LEGAL_REFUND_GUARANTEE_DAYS:'14',LEGAL_CONTACT_EMAIL:'legal@example.test'}),{LEGAL_REFUND_GUARANTEE_DAYS:'14',LEGAL_CONTACT_EMAIL:'legal@example.test'});
 assert.throws(()=>validateEnvironmentChanges({LEGAL_REFUND_GUARANTEE_DAYS:'-1'}));assert.throws(()=>validateEnvironmentChanges({LEGAL_REFUND_GUARANTEE_DAYS:'100'}));
 const ts=require('typescript'),fs=require('node:fs'),mod={exports:{}};let recurring=true,useCreem=false;
 const dependencies={
  '@/lib/billing-provider':{creemSelected:()=>useCreem},
  '@/lib/creem-config':{creemConfiguration:()=>({products:{starter:'prod_starter',team:'prod_team'}})},
  '@/lib/creem-billing':{assertCreemMode(){},creemRequest:async()=>({status:'active',billing_type:recurring?'recurring':'onetime',billing_period:'every-month',price:777,currency:'EUR'})},
  '@/lib/workspaces':{plans:async()=>{throw Error('Database offline');}},
  '@/lib/paddle-config':{paddleSelected:()=>true,paddleConfiguration:()=>({prices:{starter:'pri_starter',team:'pri_team'}})},
  '@/lib/paddle-billing':{paddleRequest:async()=>({status:'active',billing_cycle:recurring?{interval:'month',frequency:1}:null,unit_price:{amount:'777',currency_code:'EUR'}})},
  '@/lib/workspace-plans':load(path.join(root,'lib/workspace-plans.ts')),
  '@/lib/logger':{logger:{warn(){}}},
 };
 new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.join(root,'lib/public-pricing.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>dependencies[name],mod,mod.exports);
 const prices=await mod.exports.publicPricingPlans();assert.equal(prices.length,2);assert.equal(prices[0].monthly_amount,777);assert.equal(prices[0].currency,'EUR','Use provider data, not invented default prices');
 recurring=false;assert.equal(await mod.exports.publicPricingPlans(),null,'Do not advertise a one-time price as a monthly subscription');
 useCreem=true;recurring=true;const creemPrices=await mod.exports.publicPricingPlans();assert.equal(creemPrices.length,2);assert.equal(creemPrices[0].monthly_amount,777);assert.equal(creemPrices[0].monthly_price_id,'prod_starter');
 recurring=false;assert.equal(await mod.exports.publicPricingPlans(),null,'Reject one-time Creem products in monthly pricing');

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
   const deps={'@/lib/i18n':{useI18n:()=>({lang,t:translate})},'@/components/axly/PublicPageShell':{PublicPageShell:({children})=>React.createElement('main',null,children)},'@/components/axly/ContactForm':{ContactForm:({initialTopic})=>React.createElement('form',{'data-contact-form':initialTopic})}};
   new Function('require','module','exports',ts.transpileModule(component,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>deps[name]??require(name),compiled,compiled.exports);
   const render=(kind,config=details)=>renderToStaticMarkup(React.createElement(compiled.exports.LegalPage,{kind,details:config}));
   for(const kind of ['terms','privacy','refunds']){
     assert(render(kind).includes('id="publisher"'));
     process.env.LEGAL_SHOW_PUBLISHER='false';const hidden=legalPageDetails();
     assert.equal(hidden.operator,'');assert.equal(hidden.address,'');assert.equal(hidden.registration,'');
     const html=render(kind,hidden);assert(!html.includes('id="publisher"'));assert(!html.includes('Publisher fixture'));assert(!html.includes('Public address'));assert(!html.includes(translate('public.legal.incomplete')));
     assert(html.includes('data-contact-form'),'The contact form remains available');assert(!html.includes('mailto:'));assert(!html.includes('legal@example.test'));assert.equal(hidden.contact,'');
     process.env.LEGAL_SHOW_PUBLISHER='true';assert(render(kind,legalPageDetails()).includes('id="publisher"'));
   }
   const clientModule=(file,deps)=>{const result={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>deps[name]??require(name),result,result.exports);return result.exports;};
   const productDeps={...deps,'@/lib/workspace-plans':load(path.join(root,'lib/workspace-plans.ts')),'@/lib/public-routes':load(path.join(root,'lib/public-routes.ts'))};
   productDeps['@/components/axly/PublicLink']=clientModule('components/axly/PublicLink.tsx',productDeps);
   productDeps['@/components/axly/WorkspacePlanFeatures']=clientModule('components/axly/WorkspacePlanFeatures.tsx',productDeps);
   const product=clientModule('components/axly/PublicProductPage.tsx',productDeps).PublicProductPage;
   const productHtml=renderToStaticMarkup(React.createElement(product));
   assert(productHtml.includes(translate('product.title')),'Product description is server-renderable without account or database');
   assert(productHtml.includes(translate('product.ai')));assert(productHtml.includes(translate('product.screens.note')));
   for(const section of ['library','collections','members']){for(const suffix of ['', '-dark']){const file=section+'-'+lang+suffix+'.jpg';assert(fs.statSync(path.join(root,'public','product',file)).size>1000);assert(productHtml.includes(file));}}
   for(const route of ['/pricing','/explore','/terms','/privacy','/refunds'])assert(productHtml.includes('href="/'+lang+route+'"'));
   const intro=clientModule('components/axly/ProductIntro.tsx',productDeps).ProductIntro;
   const introHtml=renderToStaticMarkup(React.createElement(intro));assert(introHtml.includes(translate('product.home.body')));assert(introHtml.includes('href="/'+lang+'/product"'));
   const refunds=render('refunds');assert(refunds.indexOf(translate('public.refunds.guarantee.title'))<refunds.indexOf(translate('public.legal.publisher')),'Guarantee appears before publisher details');
   assert(refunds.includes('href="#contact"'));assert(refunds.includes('data-contact-form="refund"'));assert(!refunds.includes('mailto:'));assert(!refunds.includes('legal@example.test'));
   assert(!/sandbox/i.test(refunds));assert(!render('refunds',{...details,guaranteeDays:0}).includes(translate('public.refunds.guarantee.title')));
   const privacy=render('privacy');assert(privacy.includes('id="connections"'));assert(privacy.includes('id="transfers"'));assert(privacy.includes('France'));assert(!privacy.includes(translate('public.privacy.infrastructure.cndp')));
   assert(render('privacy',{...details,cndpReference:'Confirmed reference fixture'}).includes('Confirmed reference fixture'));
   assert(render('terms').includes('CSV'));assert(!render('terms').includes(translate('public.legal.incomplete')));
 }
 console.log('PASS public pages: anonymous GET/HEAD in both feature modes, no session dependency, provisional publisher, 14-day guarantee and validated legal configuration.');
})().catch(e=>{console.error(e);process.exitCode=1;});
