const assert=require('node:assert/strict'),path=require('node:path');
const {load,root}=require('./lib/load-typescript.cjs');
const {createWorkspaceAndOpenCheckout}=load(path.join(root,'lib/workspace-onboarding.ts'));
(async()=>{
 for(const plan of ['starter','team']) {
   let creates=0,payments=0;const workspace={slug:'fixture-'+plan,plan_key:plan};
   const url=await createWorkspaceAndOpenCheckout(async()=>{creates++;return {workspace};},async selected=>{payments++;assert.equal(selected.plan_key,plan);assert.equal(selected.slug,workspace.slug);return {url:'https://axly.example/paddle-checkout?_ptxn=txn_fixture'};});
   assert.equal(url,'https://axly.example/paddle-checkout?_ptxn=txn_fixture');assert.equal(creates,1);assert.equal(payments,1);
 }
 for(const fail of [async()=>{throw Error('Provider unavailable');},async()=>({})]){
   let creates=0;const url=await createWorkspaceAndOpenCheckout(async()=>{creates++;return {workspace:{slug:'already-created',plan_key:'team'}};},fail);
   assert.equal(url,'/w/already-created/billing?created=1&checkout=unavailable');assert.equal(creates,1,'A checkout error must not recreate the workspace');
 }
 const embedded=await createWorkspaceAndOpenCheckout(async()=>({workspace:{slug:'creem-fixture',plan_key:'starter'}}),async()=>({provider:'creem',url:'https://creem.io/test/checkout/ch_fixture'}));
 assert.equal(embedded,'/w/creem-fixture/billing?created=1&checkout=embedded','Creem onboarding stays in Axly before opening the embedded session');
 let payments=0;await assert.rejects(createWorkspaceAndOpenCheckout(async()=>{throw Error('Creation failed');},async()=>{payments++;return {url:'never'};}),/Creation failed/);assert.equal(payments,0);
 console.log('PASS onboarding: Starter/Team open their selected checkout immediately; creation failures never charge; checkout failures retain the existing workspace and resume URL.');
})().catch(e=>{console.error(e);process.exitCode=1;});
