// Read-only by default. Explicit --create-webhook registers a sandbox endpoint and saves its secret locally.
const path=require('node:path');
const {load,root}=require('./lib/load-typescript.cjs');
require('@next/env').loadEnvConfig(root,process.env.NODE_ENV==='development',{info(){},error(){}});
const {creemConfiguration}=load(path.join(root,'lib/creem-config.ts'));
const {creemRequest,assertCreemMode}=load(path.join(root,'lib/creem-billing.ts'));
const {readEnvironmentFile,writeEnvironmentFile}=load(path.join(root,'lib/admin-environment-file.ts'));
const events=['checkout.completed','subscription.active','subscription.paid','subscription.canceled','subscription.scheduled_cancel','subscription.past_due','subscription.unpaid','subscription.expired','subscription.trialing','subscription.paused','subscription.update','refund.created','dispute.created'];
(async()=>{
 const c=creemConfiguration(),create=process.argv.includes('--create-webhook');
 console.log('Creem environment: '+c.environment);
 if(!c.apiKey){console.error('Set CREEM_API_KEY in .env first. Do not paste the key into chat or commit it.');process.exitCode=1;return;}
 const keyMatches=c.environment==='test'?c.apiKey.startsWith('creem_test_'):c.apiKey.startsWith('creem_')&&!c.apiKey.startsWith('creem_test_');
 if(!keyMatches)throw Error('API key does not match CREEM_ENVIRONMENT.');
 for(const [plan,id]of Object.entries(c.products)){
  if(!/^prod_[A-Za-z0-9]+$/.test(id))throw Error('Missing product ID for '+plan);
  const product=await creemRequest('products/'+encodeURIComponent(id));assertCreemMode(product);
  if(product.status!=='active'||product.billing_type!=='recurring'||product.billing_period!=='every-month'||product.price!==(plan==='starter'?499:999)||product.currency!=='USD')throw Error('Unexpected '+plan+' product. Review the catalog before continuing.');
  console.log('Verified '+plan+' monthly product: '+id);
 }
 const position=process.argv.indexOf('--webhook-url');
 const destination=position>=0?process.argv[position+1]:new URL('/api/billing/creem/webhook',c.appUrl).toString();
 const u=new URL(destination);
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/api/billing/creem/webhook'||['localhost','127.0.0.1','::1'].includes(u.hostname))throw Error('Supply a public HTTPS --webhook-url ending in /api/billing/creem/webhook. No tunnel is opened by this script.');
 let endpoint;let page=1;
 do{const result=await creemRequest('webhooks?page_size=100&page_number='+page);endpoint=result.items?.find(x=>x.url===destination);if(endpoint||!result.pagination?.next_page)break;page=result.pagination.next_page;}while(page<100);
 if(create){
  if(c.environment!=='test')throw Error('Automatic webhook setup is sandbox-only. Live activation requires a separate, explicit decision.');
  if(!endpoint)endpoint=await creemRequest('webhooks',{url:destination,name:'Axly Teams sandbox',delivery_mode:'http',events});
  if(endpoint.status!=='enabled'||endpoint.delivery_mode!=='http'||(endpoint.events.length&&events.some(e=>!endpoint.events.includes(e))))throw Error('Existing endpoint is disabled or missing events. Update it in Creem; it was not replaced.');
  const result=endpoint.secret?endpoint:await creemRequest('webhooks/'+encodeURIComponent(endpoint.id)+'/secret');
  if(typeof result.secret!=='string'||!result.secret)throw Error('Webhook secret unavailable. Configure it in the dashboard.');
  const file=await readEnvironmentFile();
  await writeEnvironmentFile({CREEM_WEBHOOK_SECRET:result.secret},file.revision);
  console.log('Sandbox webhook ready. Signing secret saved to .env without displaying it. Restart the application and worker.');
 }else{
  console.log('Matching webhook: '+(endpoint?.status??'not configured'));
  if(!endpoint||endpoint.status!=='enabled'||endpoint.delivery_mode!=='http'||(endpoint.events.length&&events.some(e=>!endpoint.events.includes(e))))throw Error('Configure an enabled webhook receiving the documented events.');
  if(!c.secret)throw Error('CREEM_WEBHOOK_SECRET is missing.');
  if(!c.ready)throw Error('Complete the environment configuration.');
  console.log('Configuration checks passed. A completed sandbox payment and signed webhook are still required for end-to-end confirmation.');
 }
})().catch(error=>{console.error(error?.upstreamStatus?'Creem API returned HTTP '+error.upstreamStatus+'. Check the key permissions in the dashboard.':error instanceof TypeError?'Creem connection or public URL unavailable.':error.message);process.exitCode=1;});
