const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {load,root}=require('./lib/load-typescript.cjs');
const compile=(file,deps={})=>{const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)(name=>name in deps?deps[name]:require(name),mod,mod.exports);return mod.exports;};
(async()=>{
 const routes=load(path.join(root,'lib/public-routes.ts'));
 assert.equal(routes.localizedPublicPath('/explore/writing?sort=newest#results','fr'),'/fr/explore/writing?sort=newest#results');
 assert.equal(routes.localizedPublicPath('/en/product','fr'),'/fr/product');
 for(const privatePath of ['/api/prompts','/w/company/explore','/settings','/uploads/file.png','https://example.test/'])assert.equal(routes.localizedPublicPath(privatePath,'fr'),privatePath);
 assert(!routes.isPublicPage('/prompts/not-a-uuid'));assert(!routes.isWorkspaceAppPath(['missing']));assert(routes.isWorkspaceAppPath(['explore','writing']));
 const {NextRequest}=require('next/server'),{proxy}=load(path.join(root,'proxy.ts'));
 for(const mode of ['true','false']){
  process.env.AXLY_COMMUNITY_ONLY=mode;
  for(const resource of ['/robots.txt','/sitemap.xml','/sitemaps/pages.xml','/sitemaps/prompts-1.xml'])for(const method of ['GET','HEAD'])assert.equal((await proxy(new NextRequest('https://axly.test'+resource,{method}))).headers.get('x-middleware-next'),'1');
  for(const resource of ['/','/explore','/product','/pricing','/terms']){
   const legacy=await proxy(new NextRequest('https://axly.test'+resource));assert.equal(legacy.status,308);assert.equal(legacy.headers.get('location'),'https://axly.test'+routes.localizedPublicPath(resource,'en'));
   const localized=await proxy(new NextRequest('https://axly.test'+routes.localizedPublicPath(resource,'fr'),{headers:{[routes.LOCALE_HEADER]:'en',cookie:'app_session=invalid'}}));assert.equal(localized.headers.get('x-middleware-next'),'1');assert.equal(localized.headers.get('x-middleware-request-'+routes.LOCALE_HEADER),'fr');
  }
  for(const resource of ['/missing','/fr/missing']){const r=await proxy(new NextRequest('https://axly.test'+resource));assert.equal(r.headers.get('x-middleware-next'),'1');assert.equal(r.headers.get('x-middleware-rewrite'),null);assert.equal(r.headers.get('x-robots-tag'),'noindex');}
  const uploads=await proxy(new NextRequest('https://axly.test/uploads/private.png'));assert.equal(uploads.status,307,'Existing upload authentication stays enforced');
 }
 const ctx=load(path.join(root,'lib/workspace-context.ts'));
 const pub={id:'11111111-1111-4111-8111-111111111111',title:'Public prompt',description:'Description',body:'Public body',authorEmail:'hidden@example.test',authorName:'Secret real name',status:'published',visibility:'team',contentScope:'community',organizationId:null};
 const privatePrompt={...pub,id:'22222222-2222-4222-8222-222222222222',visibility:'private',contentScope:'personal_private'};
 const teamPrompt={...pub,id:'33333333-3333-4333-8333-333333333333',organizationId:'organization-a',contentScope:'organization',title:'Confidential company title'};
 const draft={...pub,id:'44444444-4444-4444-8444-444444444444',status:'draft'};
 const source=[pub,privatePrompt,teamPrompt,draft];
 const check=()=>assert.equal(ctx.activeWorkspace(),undefined,'SEO reads cannot inherit a workspace context');
 const query={listPrompts:async opts=>{check();assert.equal(opts.viewerEmail,null);return source;},getPromptById:async(id,viewer)=>{check();assert.equal(viewer,null);return source.find(p=>p.id===id)??null;},getCategoriesWithCounts:async()=>{check();return [{slug:'writing',name:'Writing'}];},getKpis:async()=>{check();return {};},getTopPrompts:async()=>{check();return source;}};
 const translations=load(path.join(root,'lib/translations/index.ts'));
 const data=compile('lib/public-page-data.ts',{'./pagination-config':load(path.join(root,'lib/pagination-config.ts')),'react':{cache:fn=>fn},'@/lib/workspace-context':ctx,'@/lib/queries':query,'@/lib/translations':translations,'@/lib/logger':{logger:{warn(){}}},'@/lib/public-identity':{redactPublicIdentities:async(rows,anonymous,viewer)=>{assert.equal(viewer,null);return rows.map(p=>({...p,authorName:anonymous}));}}});
 const output=await ctx.inWorkspace({id:'organization-a'},()=>data.publicPageData('dashboard','','fr'));
 assert.deepEqual(output.prompts.map(p=>p.id),[pub.id]);assert.equal(output.prompts[0].authorEmail,'');assert.equal(output.prompts[0].authorName,translations.translate('fr','identity.anonymous'));assert.equal(output.stats.top3.length,1);assert(!JSON.stringify(output).includes('Confidential company title'));assert(!JSON.stringify(output).includes('Secret real name'));
 for(const p of [privatePrompt,teamPrompt,draft])assert.equal((await data.publicPageData('prompt',p.id,'en')).prompt,null);
 const unavailable=compile('lib/public-page-data.ts',{'./pagination-config':load(path.join(root,'lib/pagination-config.ts')),'react':{cache:fn=>fn},'@/lib/workspace-context':ctx,'@/lib/queries':{...query,listPrompts:async()=>{throw Error('offline');}},'@/lib/translations':translations,'@/lib/logger':{logger:{warn(){}}},'@/lib/public-identity':{redactPublicIdentities(){throw Error('unexpected');}}});assert((await unavailable.publicPageData('explore','','en')).unavailable);
 const origin={seoOrigin:()=> 'https://axly.test'};
 const legal={legalConfiguration:()=>({address:'Confirmed public address',contact:'contact@example.test'})};
 const dates=load(path.join(root,'lib/dates.ts'));
 const calls=[];
 const pool={query:async(sql,params)=>{calls.push({sql,params});assert(/FROM public\.(prompts|categories)/.test(sql));assert(!sql.includes('workspace_'));
  const prompts=sql.includes('public.prompts');if(prompts)assert(sql.includes("status='published' AND visibility='team' AND deleted_at IS NULL"));else assert(sql.includes("status='approved'"));
  if(sql.includes('count(*)'))return {rows:[{n:prompts?'20001':'1'}]};
  assert.deepEqual(params,[20000,0]);return {rows:prompts?[{id:pub.id,updated_at:'2026-12-16T10:00:00Z'}]:[{slug:'writing',updated_at:null}]};}};
 const sitemap=compile('lib/seo-sitemaps.ts',{'@/lib/db':{getIdentityPool:()=>pool},'@/lib/database-config':{databaseProvider:'postgres'},'@/lib/public-routes':routes,'@/lib/seo-origin':origin,'@/lib/legal-config':legal,'@/lib/dates':dates});
 const index=await sitemap.sitemapIndex();assert(index.includes('prompts-2.xml'));assert(index.includes('categories-1.xml'));
 const xml=await sitemap.sitemapFile('prompts-1.xml');assert(xml.includes('/en/prompts/'+pub.id));assert(xml.includes('/fr/prompts/'+pub.id));assert(xml.includes('hreflang="x-default"'));assert(xml.includes('<lastmod>2026-12-16T10:00:00.000Z</lastmod>'));for(const p of [privatePrompt,teamPrompt,draft])assert(!xml.includes(p.id));
 const categories=await sitemap.sitemapFile('categories-1.xml');assert(categories.includes('/fr/explore/writing'));assert(!categories.includes('<lastmod>'));
 const pages=await sitemap.sitemapFile('pages.xml');for(const hidden of ['/settings','/w/','/login','/lab'])assert(!pages.includes(hidden));
 assert.equal(await sitemap.sitemapFile('prompts-0.xml'),null);assert.equal(await sitemap.sitemapFile('../private'),null);
 const meta=compile('lib/seo-metadata.ts',{'next/headers':{},'@/lib/language':load(path.join(root,'lib/language.ts')),'@/lib/public-routes':routes,'@/lib/seo-origin':origin}).seoMetadata('/explore','fr','French title','Description');assert.equal(meta.alternates.canonical,'https://axly.test/fr/explore');assert.equal(meta.alternates.languages.en,'https://axly.test/en/explore');
 const failure=compile('app/sitemap.xml/route.ts',{'@/lib/seo-sitemaps':{sitemapIndex:async()=>{throw Error('offline');}},'@/lib/logger':{logger:{warn(){}}}});assert.equal((await failure.GET()).status,503);
 const robots=compile('app/robots.ts',{'@/lib/seo-origin':origin}).default();assert(robots.rules.disallow.includes('/api/'));assert(robots.rules.disallow.includes('/w/'));assert.equal(robots.sitemap,'https://axly.test/sitemap.xml');
 console.log('PASS SEO: canonical language routes, header spoofing, protected uploads, true 404s, anonymous public-only SSR, identity redaction, workspace isolation, paginated bilingual sitemaps and transient failure handling.');
})().catch(error=>{console.error(error);process.exit(1)});
