const assert=require('node:assert/strict'),path=require('node:path');
const {load,root}=require('./lib/load-typescript.cjs');
const {analyticsPage,isAnalyticsPublicPrompt,readAnalyticsConsent,ANALYTICS_CONSENT_DAYS}=load(path.join(root,'lib/analytics-policy.ts'));
const {analyticsConfiguration}=load(path.join(root,'lib/analytics-config.ts'));
for(const source of ['/en','/fr/explore','/en/explore/writing?search=private-email@example.test#token','/en/pricing','/login?next=/w/private/billing','/register']){
 const page=analyticsPage(source);assert(page,source);assert(!/[?#@]/.test(page.path));
}
const id='11111111-1111-4111-8111-111111111111';
for(const source of ['/w/private/explore','/settings','/accounts?tab=environment','/lab','/gems','/new','/forgot-password','/reset-password?token=secret','/verify-email?token=secret','/api/prompts','/oauth/authorize','/mcp/confirm/secret','https://evil.test/','//evil.test/','/en/prompts/'+id])assert.equal(analyticsPage(source),null,source);
assert.equal(analyticsPage('/en/prompts/'+id,true).path,'/en/prompts');assert(!analyticsPage('/en/prompts/'+id,true).path.includes(id));assert.equal(analyticsPage('/w/private/prompts/'+id,true),null);
assert.equal(analyticsPage('/register',false,'fr').language,'fr');
assert(isAnalyticsPublicPrompt({contentScope:'community',status:'published',visibility:'team',organizationId:null}));
for(const p of [{status:'published',visibility:'team'}, {contentScope:'personal_private',status:'published',visibility:'private'},{contentScope:'organization',status:'published',visibility:'team',organizationId:id},{contentScope:'community',status:'draft',visibility:'team'}])assert(!isAnalyticsPublicPrompt(p));
for(const choice of ['granted','denied'])assert.equal(readAnalyticsConsent(JSON.stringify({version:1,choice,expiresAt:Date.now()+ANALYTICS_CONSENT_DAYS*86400000})),choice);
for(const raw of [null,'broken','{}',JSON.stringify({version:1,choice:'granted',expiresAt:Date.now()-1}),JSON.stringify({version:0,choice:'granted',expiresAt:Date.now()+10000})])assert.equal(readAnalyticsConsent(raw),null);
const env={NODE_ENV:'production',NEXT_PUBLIC_GA_ENABLED:'true',NEXT_PUBLIC_GA_MEASUREMENT_ID:'G-AXLYTEST1',GA_ENHANCED_MEASUREMENT_DISABLED:'true'};
assert(analyticsConfiguration(env).enabled);assert(!analyticsConfiguration({...env,NODE_ENV:'development'}).enabled);assert(!analyticsConfiguration({...env,NEXT_PUBLIC_GA_MEASUREMENT_ID:'GTM-EXAMPLE'}).enabled);assert(!analyticsConfiguration({...env,GA_ENHANCED_MEASUREMENT_DISABLED:'false'}).enabled);assert(!analyticsConfiguration({...env,NEXT_PUBLIC_GA_ENABLED:'false'}).enabled);
console.log('PASS analytics: public allowlist, private/Teams exclusion, URL redaction, explicit prompt scope, consent expiry, feature flag and development defaults');
