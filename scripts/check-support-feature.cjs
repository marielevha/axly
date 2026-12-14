const assert=require('node:assert/strict'),path=require('node:path');
const {NextRequest}=require('next/server'),{load,root}=require('./lib/load-typescript.cjs');
const flags=load(path.join(root,'lib/app-features.ts')),proxy=load(path.join(root,'proxy.ts')).proxy;
(async()=>{
 process.env.AXLY_COMMUNITY_ONLY='false';delete process.env.AXLY_SUPPORT_ENABLED;assert.equal(flags.supportEnabled(),false);
 process.env.AXLY_SUPPORT_ENABLED='false';
 for(const route of ['/support','/support/thanks','/contributions','/api/support','/api/support/checkout','/api/support/admin'])assert.equal((await proxy(new NextRequest('https://axly.test'+route))).status,404,route);
 const callback=await proxy(new NextRequest('https://axly.test/api/support/webhooks/paypal',{method:'POST'}));assert.equal(callback.headers.get('x-middleware-next'),'1','Financial webhook must reach its signature verifier');
 assert.notEqual((await proxy(new NextRequest('https://axly.test/teams/create'))).status,404,'Teams must remain enabled');
 process.env.AXLY_SUPPORT_ENABLED='true';assert.equal(flags.supportEnabled(),true);assert.equal((await proxy(new NextRequest('https://axly.test/support'))).headers.get('x-middleware-next'),'1');
 process.env.AXLY_COMMUNITY_ONLY='true';assert.equal(flags.supportEnabled(),false);assert.equal((await proxy(new NextRequest('https://axly.test/support'))).status,404);
 console.log('PASS support flag: disabled by default, public/admin/API routes hidden, Teams unaffected, explicit re-enable and signed webhook reconciliation preserved.');
})().catch(e=>{console.error(e);process.exitCode=1;});
