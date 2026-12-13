/** Read-only by default. --apply updates the existing matching destination; never deletes entities. */
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const args=process.argv.slice(2),apply=args.includes('--apply'),index=args.indexOf('--url');
const environment=process.env.PADDLE_ENVIRONMENT;
if(!['sandbox','production'].includes(environment))throw Error('Set PADDLE_ENVIRONMENT explicitly.');
const base=environment==='sandbox'?'https://sandbox-api.paddle.com':'https://api.paddle.com';
async function api(route,body){const r=await fetch(base+'/'+route,{method:body?'PATCH':'GET',headers:{Authorization:'Bearer '+process.env.PADDLE_API_KEY,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error(`Paddle ${route.split('/')[0]}: HTTP ${r.status}`);return(await r.json()).data;}
(async()=>{
 const origin=new URL(index>=0?args[index+1]:process.env.NEXT_PUBLIC_APP_URL).origin;
 if(!origin.startsWith('https://'))throw Error('A public HTTPS application URL is required.');
 for(const key of ['STARTER','TEAM']){const price=await api('prices/'+encodeURIComponent(process.env['PADDLE_'+key+'_MONTHLY_PRICE_ID']||''));console.log(key,JSON.stringify({id:price.id,status:price.status,amount:price.unit_price,cadence:price.billing_cycle,trial:price.trial_period}));}
 const destinations=await api('notification-settings');
 const destination=destinations.find(d=>d.endpoint_secret_key===process.env.PADDLE_WEBHOOK_SECRET);
 if(!destination)throw Error('No destination matches PADDLE_WEBHOOK_SECRET. Existing entities were left unchanged.');
 console.log('DESTINATION',JSON.stringify({id:destination.id,url:destination.destination,active:destination.active,secretMatches:true}));
 const checkout=await fetch(origin+'/paddle-checkout',{redirect:'manual',signal:AbortSignal.timeout(15000)});
 const webhook=await fetch(origin+'/api/billing/paddle/webhook',{method:'POST',body:'{}',headers:{'content-type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(15000)});
 const ready=checkout.status===200&&webhook.status===400;
 console.log('PUBLIC_ROUTES',JSON.stringify({origin,checkout:checkout.status,webhook:webhook.status,ready}));
 if(apply){
  if(!ready)throw Error('Deploy Paddle routes before updating the destination. No settings changed.');
  const required=['transaction.completed','transaction.canceled','transaction.payment_failed','transaction.updated','subscription.created','subscription.updated','subscription.activated','subscription.trialing','subscription.canceled','subscription.paused','subscription.resumed','subscription.past_due'];
  const events=[...new Set([...(destination.subscribed_events||[]).map(e=>typeof e==='string'?e:e.name),...required])];
  await api('notification-settings/'+destination.id,{destination:origin+'/api/billing/paddle/webhook',subscribed_events:events});
  await api('settings/checkout-url',{default_url:origin+'/paddle-checkout'});
  console.log('Existing sandbox/production destination and checkout URL updated. No payment/tax/currency settings changed.');
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
