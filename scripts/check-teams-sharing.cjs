const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const base = process.env.TEST_URL || 'http://localhost:3100';
async function main() {
  assert.equal(process.env.SQLITE_PATH, '.tools/integration.sqlite');
  assert.equal((await fetch(base+'/api/auth/register')).headers.get('x-axly-integration'), '1');
  const state = JSON.parse(readFileSync('.tools/teams-test-state.json','utf8'));
  async function call(path, body, cookie=state.cookie, expected=200, method=body?'POST':'GET') {
    const r=await fetch(base+path,{method,headers:{Origin:base,Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
    const data=await r.json(); assert.equal(r.status,expected,JSON.stringify(data)); return data;
  }
  const slug=state.a.slug, scoped='/api/w/'+slug;
  await call('/api/workspaces/'+slug,{action:'settings',name:state.a.name,accent:'#EB6739',allowPublicSharing:false});
  await call('/api/workspaces/'+slug+'/publish',{promptId:state.secretId,confirmPublication:true,reviewNote:'Reviewed and approved for public distribution'},undefined,403);
  await call('/api/workspaces/'+slug,{action:'settings',name:state.a.name,accent:'#EB6739',allowPublicSharing:true});
  await call('/api/workspaces/'+slug+'/publish',{promptId:state.secretId,reviewNote:'Reviewed and approved for public distribution'},undefined,400);
  const publication=await call('/api/workspaces/'+slug+'/publish',{promptId:state.secretId,confirmPublication:true,reviewNote:'Reviewed and approved for public distribution'},undefined,201);
  assert.notEqual(publication.id,state.secretId);
  await call('/api/prompts/'+publication.id);
  await call('/api/prompts/'+state.secretId,undefined,undefined,404);
  await call(scoped+'/prompts/'+state.secretId);
  const imported=await call('/api/workspaces/'+slug+'/import',{promptId:publication.id,confirmAttribution:true},undefined,201);
  const again=await call('/api/workspaces/'+slug+'/import',{promptId:publication.id,confirmAttribution:true},undefined,201);
  assert.equal(imported.id,again.id);
  const provenance=await call('/api/workspaces/'+slug+'/provenance/'+imported.id);
  assert.ok(JSON.stringify(provenance).includes(publication.id));
  await call('/api/workspaces/'+slug+'/publish',{promptId:imported.id,confirmPublication:true,reviewNote:'Reviewed and approved for public distribution'},undefined,400);
  const secret=await call(scoped+'/prompts',{title:'Secret screening',body:'password=do-not-publish-this',status:'published',visibility:'team'},undefined,201);
  await call('/api/workspaces/'+slug+'/publish',{promptId:secret.id,confirmPublication:true,reviewNote:'Reviewed and approved for public distribution'},undefined,400);
  await call('/api/community/catalog',undefined,'');
  await call('/api/workspaces/'+slug+'/billing',{action:'checkout',plan:'team'},undefined,503);
  const db=new DatabaseSync(process.env.SQLITE_PATH);
  const invite=await call('/api/workspaces/'+slug,{action:'invite',email:'expired-'+Date.now()+'@test.invalid',role:'contributor'});
  db.prepare("UPDATE organization_invitations SET expires_at='2000-01-01T00:00:00.000Z' WHERE organization_id=? AND accepted_at IS NULL").run(state.a.id);
  await call('/api/invitations/'+invite.invitationLink.split('/').pop(),undefined,undefined,410);
  const colleague=db.prepare('SELECT user_id FROM organization_memberships WHERE organization_id=? AND status=? LIMIT 1').get(state.a.id,'revoked');
  const quotaBefore=db.prepare("SELECT seat_limit FROM subscription_plans WHERE key='team'").get().seat_limit;
  try {
    db.prepare("UPDATE subscription_plans SET seat_limit=1 WHERE key='team'").run();
    await call('/api/workspaces/'+slug,{action:'member',userId:colleague.user_id,role:'contributor',status:'active'},undefined,409);
  } finally {db.prepare("UPDATE subscription_plans SET seat_limit=? WHERE key='team'").run(quotaBefore);db.close();}
  console.log('Explicit public copies, confidentiality gates, attributed idempotent import, public catalog, disabled billing, expired invitations, reactivation quota: PASS');
}
main().catch(error=>{console.error(error);process.exitCode=1});
