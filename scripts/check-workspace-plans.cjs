const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs'), ts = require('typescript');
process.env.DB_PROVIDER = 'sqlite'; process.env.SQLITE_PATH = ':memory:';
const {load,root}=require('./lib/load-typescript.cjs');
const {getIdentityPool}=load(path.join(root,'lib/db.ts'));
const workspaces=load(path.join(root,'lib/workspaces.ts'));
const policy=load(path.join(root,'lib/workspace-plans.ts'));
let plan='team';
const file=path.join(root,'lib/workspace-dispatch.ts'),mod={exports:{}};
const scopedRoutes=['analytics','prompts'].map(part=>({parts:[part],load:async()=>({GET:async()=>new Response('id\nfixture\n',{headers:{'content-type':'text/csv'}})})}));
const requireRoute=name=>{
 if(name==='@/lib/workspaces')return {...workspaces,identity:async()=>({id:'user',email:'user@test.invalid'}),workspaceFor:async()=>({id:'workspace',slug:'fixture',name:'Fixture',role:'owner',plan_key:plan,subscription_status:'active'})};
 if(name==='@/lib/workspace-pools')return {workspacePool:async()=>({})};
 if(name==='@/lib/workspace-route-map')return {scopedRoutes};
 return load(path.join(root,name.slice(2)+'.ts'));
};
new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(requireRoute,mod,mod.exports);
(async()=>{
 await workspaces.ensureWorkspaces();const pool=getIdentityPool();
 assert.deepEqual((await workspaces.plans()).map(p=>[p.key,p.monthly_amount]),[['starter',499],['team',999]]);
 assert.equal(policy.validPlan('business'),false);assert.equal(policy.validPlan('team'),true);assert.equal(policy.canExportWorkspaceCsv('starter'),false);assert.equal(policy.canExportWorkspaceCsv('unknown'),false);
 await pool.query("INSERT INTO subscription_plans(key,name,monthly_amount,currency,monthly_price_id) VALUES ('business','Business',1499,'USD','price_legacy')");
 assert.deepEqual((await workspaces.plans()).map(p=>p.key),['starter','team']);assert((await workspaces.plans(true)).some(p=>p.key==='business'&&p.monthly_price_id==='price_legacy'));
 await assert.rejects(workspaces.createWorkspace({id:'user',email:'user@test.invalid'},{name:'Test workspace',slug:'test-workspace',plan:'business'}),error=>error.status===400);
 for(const [key,status] of [['starter',402],['team',200],['business',200],['unknown',402]]){plan=key;const response=await mod.exports.dispatchWorkspace(new Request('https://axly.test/api/w/fixture/prompts?format=csv'),'fixture',['prompts']);assert.equal(response.status,status,key);if(status===200)assert.equal(response.headers.get('content-type'),'text/csv');}
 assert.equal((await pool.query("SELECT count(*) AS n FROM subscription_plans WHERE key='business'")).rows[0].n,1);await pool.end();
 console.log('PASS two plans: Starter/Team catalog and prices, Business not purchasable, legacy billing preserved, Team CSV allowed and Starter/unknown plans denied.');
})().catch(error=>{console.error(error);process.exitCode=1});
