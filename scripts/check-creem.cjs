const assert=require('node:assert/strict'),path=require('node:path'),{createHmac}=require('node:crypto');
Object.assign(process.env,{DB_PROVIDER:'sqlite',SQLITE_PATH:':memory:',BILLING_PROVIDER:'creem',CREEM_ENVIRONMENT:'test',CREEM_API_KEY:'creem_test_fixture',CREEM_WEBHOOK_SECRET:'fixture-secret',CREEM_STARTER_MONTHLY_PRODUCT_ID:'prod_starter',CREEM_TEAM_MONTHLY_PRODUCT_ID:'prod_team',NEXT_PUBLIC_APP_URL:'http://localhost:3100',AXLY_MAIL_ENABLED:'false'});
if(process.env.AXLY_CREEM_PG_TEST==='1'){
 if(!/^\/axly_test_creem_[a-f0-9]{24}$/.test(new URL(process.env.DATABASE_URL).pathname))throw Error('Unsafe PostgreSQL fixture database');
 process.env.DB_PROVIDER='postgres';
}
const {load,root}=require('./lib/load-typescript.cjs'),source=name=>load(path.join(root,'lib',name+'.ts'));
const ws=source('workspaces'),billing=source('creem-billing'),config=source('creem-config');
const pool=source('db').getIdentityPool();
let creates=0,upgrades=0,remoteStatus='active',txStatus='paid',productId='prod_starter',remoteMode='test',priceOverride=null,failCreate=false,failRead=false;
const checkouts=new Map();let current;
let time=Date.now();const tick=()=>++time;
const subscription=()=>({id:'sub_fixture',mode:remoteMode,customer:'cust_fixture',product:productId,status:remoteStatus,items:[{product_id:productId,units:1}],last_transaction_id:'tran_fixture',current_period_end_date:'2030-01-01T00:00:00Z',updated_at:new Date(time).toISOString(),metadata:current?.metadata});
global.fetch=async(url,opts={})=>{
 const u=new URL(url),route=u.pathname;assert.equal(u.origin,'https://test-api.creem.io');assert.equal(opts.headers['x-api-key'],'creem_test_fixture');
 if(failRead&&opts.method==='GET')throw new Error('fixture provider outage');
 let data;
 if(route.startsWith('/v1/products/')){const id=route.split('/').pop();data={id,mode:remoteMode,status:'active',billing_type:'recurring',billing_period:'every-month',recurring_interval:'month',recurring_interval_count:1,price:priceOverride??(id==='prod_starter'?499:999),currency:'USD'};}
 else if(route==='/v1/checkouts'&&opts.method==='POST'){
  creates++;const b=JSON.parse(opts.body);assert.equal(b.units,1);assert(!('custom_price'in b));assert.equal(b.customer.name,'Owner from account');assert.equal(new URL(b.success_url).searchParams.get('checkout'),'complete');
  if(failCreate)throw new Error('fixture ambiguous timeout');
  current={...b,id:'ch_'+creates,mode:'test',product:b.product_id,status:'pending',checkout_url:'https://creem.io/test/checkout/ch_'+creates,customer:'cust_fixture'};checkouts.set(current.id,current);data=current;
 }
 else if(route==='/v1/checkouts'){assert(u.searchParams.get('checkout_id'));const {checkout_url,...snapshot}=checkouts.get(u.searchParams.get('checkout_id'));data=snapshot;}
 else if(route==='/v1/subscriptions'){assert.equal(u.searchParams.get('subscription_id'),'sub_fixture');data=subscription();}
 else if(route==='/v1/transactions'){assert.equal(u.searchParams.get('transaction_id'),'tran_fixture');data={id:'tran_fixture',mode:'test',subscription:'sub_fixture',customer:'cust_fixture',status:txStatus,amount_paid:499,refunded_amount:txStatus==='refunded'?499:txStatus==='partialRefund'?100:0};}
 else if(route==='/v1/customers/billing'){const b=JSON.parse(opts.body);assert.equal(b.customer_id,'cust_fixture');data={customer_portal_link:'https://creem.io/portal/session/fixture'};}
 else if(route==='/v1/subscriptions/sub_fixture/upgrade'){upgrades++;productId=JSON.parse(opts.body).product_id;data=subscription();}
 else throw new Error('Unexpected route '+route);
 return Response.json(data);
};
const event=(id,type='subscription.update',when=tick())=>({id:'evt_'+id,eventType:type,created_at:when,object:type==='refund.created'||type==='dispute.created'?{id:'ref_fixture',transaction:'tran_fixture',subscription:'sub_fixture'}:{id:'sub_fixture'}});
const getSub=async w=>(await pool.query('SELECT * FROM subscriptions WHERE organization_id=$1',[w.id])).rows[0];
(async()=>{
 assert(config.creemConfiguration().ready);delete process.env.CREEM_ENVIRONMENT;assert.throws(()=>config.creemConfiguration());process.env.CREEM_ENVIRONMENT='test';
 await ws.ensureWorkspaces();const at=new Date().toISOString(),user={id:'owner',email:'owner@test.invalid',name:'  Owner from account  '},req=new Request('http://localhost:3100',{headers:{'accept-language':'en'}});
 await pool.query('INSERT INTO internal_users(id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)',[user.id,user.email,'Owner','fixture','Contributeur',at]);
 const w=await ws.createWorkspace(user,{name:'Creem fixture',slug:'creem-fixture',plan:'starter'});
 assert.equal((await ws.plans())[0].monthly_price_id,'prod_starter');
 const checkout=()=>billing.openCreemBilling(req,w,user,{action:'checkout',plan:'starter',name:'Untrusted browser name',customer:{name:'Untrusted browser name'}});
 await assert.rejects(billing.openCreemBilling(req,w,{id:'other',email:'other@test.invalid'},{action:'checkout',plan:'starter'}),e=>e.status===403);
 priceOverride=1;await assert.rejects(checkout(),e=>e.status===409);assert.equal(creates,0);priceOverride=null;
 const first=await checkout();assert.equal(first.url,'https://creem.io/test/checkout/ch_1');assert.equal((await getSub(w)).status,'configuration_pending');assert.equal((await getSub(w)).provider_mode,'creem:test');
 const resumed=await checkout();assert.equal(resumed.url,first.url,'Resume uses the saved URL when Creem retrieval omits checkout_url');assert.equal(creates,1,'Resuming must not create a second payable checkout');
 const originalRequest=current.request_id;current.request_id='different-intent';await assert.rejects(checkout(),e=>e.status===409);current.request_id=originalRequest;
 await pool.query('UPDATE creem_checkout_intents SET checkout_url=$1 WHERE checkout_id=$2',['https://attacker.invalid/checkout',current.id]);await assert.rejects(checkout(),e=>e.status===502);
 await pool.query('UPDATE creem_checkout_intents SET checkout_url=$1 WHERE checkout_id=$2',[first.url,current.id]);
 await assert.rejects(billing.openCreemBilling(req,w,user,{action:'checkout',plan:'team'}),e=>e.status===409);
 await assert.rejects(billing.openCreemBilling(req,w,user,{action:'cancel-checkout'}),e=>e.status===409);
 current.status='completed';current.subscription='sub_fixture';current.order={status:'paid'};
 const wrong=current.metadata.organization_id;current.metadata.organization_id='wrong';
 await assert.rejects(billing.consumeCreemEvent({...event('wrong','checkout.completed'),object:{id:current.id}}),e=>e.status===409);current.metadata.organization_id=wrong;
 // A webhook recovers a successful provider call even when its local response was lost.
 await pool.query("UPDATE creem_checkout_intents SET checkout_id=NULL,status='creating'");
 const paid={...event('paid','checkout.completed'),object:{id:current.id}};await billing.consumeCreemEvent(paid);await billing.consumeCreemEvent(paid);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM creem_events')).rows[0].n),1);assert.equal((await getSub(w)).status,'active');
 assert.equal((await pool.query('SELECT status FROM creem_checkout_intents')).rows[0].status,'confirmed');
 const overview=await source('workspace-actions').workspaceOverview(await ws.workspaceFor(w.slug,user.id),user.id);assert.equal(overview.billing.provider,'creem');assert(overview.billingReady);
 assert((await billing.openCreemBilling(req,w,user,{action:'portal',customer_id:'cust_attacker'})).url.startsWith('https://creem.io/portal/'));
 await assert.rejects(billing.openCreemBilling(req,w,user,{action:'change-plan',plan:'team',currentPlan:'starter'}),e=>e.status===409);
 await billing.openCreemBilling(req,w,user,{action:'change-plan',plan:'team',currentPlan:'starter',confirm:true});assert.equal(upgrades,1);assert.equal((await getSub(w)).plan_key,'starter');
 await assert.rejects(billing.openCreemBilling(req,w,user,{action:'change-plan',plan:'team',currentPlan:'starter',confirm:true}),e=>e.status===409);assert.equal(upgrades,1);
 await billing.consumeCreemEvent(event('upgrade'));assert.equal((await getSub(w)).plan_key,'team');
 assert.equal((await pool.query('SELECT status FROM creem_plan_changes')).rows[0].status,'confirmed');
 remoteStatus='scheduled_cancel';await billing.consumeCreemEvent(event('scheduled'));let row=await getSub(w);assert.equal(row.status,'active');assert.equal(row.cancel_at_period_end,1);
 remoteStatus='past_due';await billing.consumeCreemEvent(event('past'));assert.equal((await getSub(w)).status,'past_due');
 remoteStatus='trialing';await billing.consumeCreemEvent(event('trial'));assert.equal((await getSub(w)).status,'trialing');
 remoteStatus='active';txStatus='partialRefund';await billing.consumeCreemEvent(event('partial','refund.created'));assert.equal((await getSub(w)).status,'active');
 txStatus='refunded';await billing.consumeCreemEvent(event('full','refund.created'));assert.equal((await getSub(w)).status,'unpaid');
 txStatus='paid';await billing.consumeCreemEvent(event('renew'));assert.equal((await getSub(w)).status,'active');
 remoteStatus='paused';await billing.consumeCreemEvent(event('paused'));assert.equal((await getSub(w)).status,'paused');
 remoteStatus='canceled';await billing.consumeCreemEvent(event('cancel'));assert.equal((await getSub(w)).status,'canceled');
 remoteStatus='active';await billing.consumeCreemEvent(event('stale','subscription.update',time-100000));assert.equal((await getSub(w)).status,'canceled');
 await pool.query("UPDATE subscriptions SET status='active',current_period_end='2020-01-01T00:00:00Z' WHERE organization_id=$1",[w.id]);assert.equal((await ws.workspaceFor(w.slug,user.id)).subscription_status,'unpaid');
 await pool.query("UPDATE subscriptions SET provider_mode='paddle:sandbox',provider_customer_id='ctm_other' WHERE organization_id=$1",[w.id]);await assert.rejects(checkout(),e=>e.status===409);
 await pool.query("UPDATE subscriptions SET provider_mode='creem:live',provider_customer_id='cust_fixture' WHERE organization_id=$1",[w.id]);await assert.rejects(checkout(),e=>e.status===409);
 await pool.query("UPDATE subscriptions SET provider_mode='creem:test' WHERE organization_id=$1",[w.id]);
 const other=await ws.createWorkspace(user,{name:'Another workspace',slug:'creem-other',plan:'starter'});
 await pool.query("UPDATE subscriptions SET provider_mode='creem:test',provider_customer_id='cust_fixture' WHERE organization_id=$1",[other.id]);
 await pool.query("UPDATE organization_memberships SET role='viewer' WHERE organization_id=$1",[other.id]);await assert.rejects(billing.openCreemBilling(req,w,user,{action:'portal'}),e=>e.status===403);
 // Ambiguous requests cannot cause a second external checkout.
 const uncertain=await ws.createWorkspace(user,{name:'Uncertain checkout',slug:'creem-uncertain',plan:'starter'});failCreate=true;
 await assert.rejects(billing.openCreemBilling(req,uncertain,user,{action:'checkout',plan:'starter'}));const count=creates;
 failCreate=false;await assert.rejects(billing.openCreemBilling(req,uncertain,user,{action:'checkout',plan:'starter'}),e=>e.status===409);assert.equal(creates,count);
 const raw=Buffer.from(JSON.stringify(event('signature'))),sig=createHmac('sha256','fixture-secret').update(raw).digest('hex');
 assert(billing.verifyCreemSignature(raw,sig,'fixture-secret'));assert(!billing.verifyCreemSignature(Buffer.concat([raw,Buffer.from(' ')]),sig,'fixture-secret'));assert(!billing.verifyCreemSignature(raw,'bad','fixture-secret'));
 assert.throws(()=>billing.creemHostedUrl('https://creem.io.evil.test/test/checkout/a'));assert.throws(()=>billing.creemHostedUrl('https://creem.io/checkout/a'));
 const minimal=billing.minimalCreemEvent({...event('minimal'),object:{id:'sub_fixture',email:'private@example.com',card:'never-store'}});assert(!JSON.stringify(minimal).includes('private'));
 const queued=event('queued');await pool.query('INSERT INTO creem_webhook_inbox(id,environment,payload,next_attempt_at,created_at,updated_at) VALUES ($1,$2,$3,$4,$4,$4)',[queued.id,'test',JSON.stringify(queued),at]);
 failRead=true;await billing.processCreemInbox();let inbox=(await pool.query('SELECT * FROM creem_webhook_inbox')).rows[0];assert.equal(inbox.status,'pending');assert.equal(inbox.attempts,1);failRead=false;
 await pool.query('UPDATE creem_webhook_inbox SET next_attempt_at=$1',[at]);await billing.processCreemInbox();inbox=(await pool.query('SELECT * FROM creem_webhook_inbox')).rows[0];assert.equal(inbox.status,'processed');assert.equal(inbox.payload,'{}');
 const env=source('admin-environment');assert.equal(env.validateEnvironmentChanges({BILLING_PROVIDER:'creem',CREEM_ENVIRONMENT:'test'}).BILLING_PROVIDER,'creem');assert(!env.environmentSummary(process.env).find(x=>x.name==='CREEM_API_KEY').value);
 // Exercise the actual route: unsigned/tampered deliveries fail, duplicates remain one inbox row.
 const Module=require('node:module'),originalLoad=Module._load;
 Module._load=function(name,...args){if(name==='next/server')return {after(){}};return originalLoad.call(this,name,...args);};
 let route;try{route=load(path.join(root,'app/api/billing/creem/webhook/route.ts'));}finally{Module._load=originalLoad;}
 const post=async(text,signature)=>route.POST(new Request('http://localhost:3100/api/billing/creem/webhook',{method:'POST',headers:signature?{'creem-signature':signature}:{},body:text}));
 const signedEvent=JSON.stringify({...event('http'),object:{id:'sub_fixture',email:'must-not-be-stored@example.com'}}),signature=createHmac('sha256','fixture-secret').update(signedEvent).digest('hex');
 assert.equal((await post(signedEvent)).status,400);assert.equal((await post(signedEvent+' ',signature)).status,400);
 assert.equal((await post(signedEvent,signature)).status,200);assert.equal((await post(signedEvent,signature)).status,200);
 const delivered=(await pool.query('SELECT payload FROM creem_webhook_inbox WHERE id=$1',['evt_http'])).rows;assert.equal(delivered.length,1);assert(!delivered[0].payload.includes('must-not-be-stored'));
 const unknown=JSON.stringify({...event('ignore'),eventType:'future.event'});assert.equal((await post(unknown,createHmac('sha256','fixture-secret').update(unknown).digest('hex'))).status,200);
 const tooLarge='x'.repeat(1000001);assert.equal((await post(tooLarge,'bad')).status,413);
 const realSecret=process.env.CREEM_WEBHOOK_SECRET;delete process.env.CREEM_WEBHOOK_SECRET;assert.equal((await post(signedEvent,signature)).status,503);process.env.CREEM_WEBHOOK_SECRET=realSecret;
 console.log('PASS Creem: owner authorization, environment/provider isolation, product validation, duplicate checkout prevention, ambiguous-call recovery, webhook-only activation, plan changes, scheduled cancellation, unpaid/refunded states, stale/duplicate events, private portal binding, expired access and durable inbox retries.');
 await pool.end();
})().catch(e=>{console.error(e);process.exitCode=1;});
