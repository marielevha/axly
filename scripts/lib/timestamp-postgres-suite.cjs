const assert=require('node:assert/strict');
const ns='workspace_0123456789abcdef0123456789abcdef';
exports.prepare=async pool=>{
 await pool.query(`CREATE SCHEMA ${ns};
 CREATE TABLE ${ns}.profiles (id text PRIMARY KEY,name text,created_at timestamptz);
 INSERT INTO ${ns}.profiles VALUES ('old','Old profile','2025-03-01T10:00:00Z');
 CREATE TABLE ${ns}.collection_prompts (id text PRIMARY KEY,added_at timestamptz);
 INSERT INTO ${ns}.collection_prompts VALUES ('old','2025-04-01T10:00:00Z');
 CREATE TABLE ${ns}.team_memberships (team_id text,user_id text,PRIMARY KEY(team_id,user_id));
 INSERT INTO ${ns}.team_memberships VALUES ('old','old');
 CREATE TABLE ${ns}.badge_assignments (id text PRIMARY KEY,awarded_at timestamptz,revoked_at timestamptz);
 INSERT INTO ${ns}.badge_assignments VALUES ('old','2025-03-01T10:00:00Z','2025-04-01T10:00:00Z');
 ALTER TABLE ${ns}.profiles ENABLE ROW LEVEL SECURITY;
 ALTER TABLE ${ns}.profiles FORCE ROW LEVEL SECURITY;
 CREATE POLICY deny_scope ON ${ns}.profiles USING (false);`);
};
exports.run=async (pool,connectionString)=>{
 let checks=0;const check=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;};
 const iso=value=>value?.toISOString()??null;
 const role=(await pool.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];
 check(role.rolsuper,false,'test runtime is not superuser');check(role.rolbypassrls,false,'test runtime cannot bypass RLS');
 check(Number((await pool.query(`SELECT count(*) FROM ${ns}.profiles`)).rows[0].count),0,'RLS still hides workspace rows after migration');
 check((await pool.query('SELECT relforcerowsecurity FROM pg_class WHERE oid=$1::regclass',[ns+'.profiles'])).rows[0].relforcerowsecurity,true,'FORCE RLS restored');
 const client=await pool.connect();
 try{
  await client.query('BEGIN');await client.query(`ALTER TABLE ${ns}.profiles NO FORCE ROW LEVEL SECURITY`);
  let profile=(await client.query(`SELECT * FROM ${ns}.profiles WHERE id='old'`)).rows[0];
  check(iso(profile.created_at),'2025-03-01T10:00:00.000Z','creation date preserved');
  check(iso(profile.updated_at),iso(profile.created_at),'historical update derived from known creation');
  const updated=(await client.query(`UPDATE ${ns}.profiles SET name='Edited profile' WHERE id='old' RETURNING *`)).rows[0];
  assert(updated.updated_at>profile.updated_at);checks++;
  check(iso(updated.created_at),iso(profile.created_at),'update does not change creation');
  const noop=(await client.query(`UPDATE ${ns}.profiles SET name=name WHERE id='old' RETURNING *`)).rows[0];
  check(iso(noop.updated_at),iso(updated.updated_at),'no-op update does not invent activity');
  profile=(await client.query(`INSERT INTO ${ns}.profiles(id,name) VALUES ('new','New profile') RETURNING *`)).rows[0];
  assert(profile.updated_at instanceof Date);checks++;
  await client.query('ROLLBACK');
 }finally{client.release();}
 let row=(await pool.query(`SELECT * FROM ${ns}.collection_prompts`)).rows[0];
 check(iso(row.created_at),iso(row.added_at),'added_at retained and reused');
 row=(await pool.query(`SELECT * FROM ${ns}.team_memberships WHERE team_id='old'`)).rows[0];
 check(row.created_at,null,'unknown historical creation remains unknown');
 row=(await pool.query(`INSERT INTO ${ns}.team_memberships(team_id,user_id) VALUES ('new','new') RETURNING *`)).rows[0];
 assert(row.created_at instanceof Date);checks++;
 row=(await pool.query(`SELECT * FROM ${ns}.badge_assignments`)).rows[0];
 check(iso(row.created_at),iso(row.awarded_at),'award time retained');check(iso(row.updated_at),iso(row.revoked_at),'revocation time retained');
 const columns=(await pool.query("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public'")).rows;
 for(const table of ['profiles','internal_users','categories','ai_models','collections','organizations','teams','subscription_plans','support_settings','internal_mail_preferences']){
  for(const column of ['created_at','updated_at'])check(columns.some(r=>r.table_name===table&&r.column_name===column),true,table+'.'+column);
 }
 check(columns.some(r=>r.table_name==='prompt_versions'&&r.column_name==='updated_at'),false,'versions stay immutable');
 check(columns.filter(r=>r.column_name==='deleted_at').map(r=>r.table_name).sort(),['collections','prompts'],'trash columns limited to recoverable content');
 await pool.query("INSERT INTO subscription_plans(key,name,monthly_amount,currency) VALUES ('clock-test','Clock test',100,'USD')");
 const plan=(await pool.query("SELECT * FROM subscription_plans WHERE key='clock-test'")).rows[0];
 assert(plan.created_at instanceof Date&&plan.updated_at instanceof Date);checks++;
 await pool.query("UPDATE subscription_plans SET name='Clock changed' WHERE key='clock-test'");
 const changed=(await pool.query("SELECT * FROM subscription_plans WHERE key='clock-test'")).rows[0];assert(changed.updated_at>=plan.updated_at);checks++;
 // Installer is also used when provisioning future workspaces, and is idempotent.
 await pool.query('SELECT public.axly_install_entity_timestamps($1,$2,$3,$4,$5)',[ns,'collection_prompts','added_at',['created_at'],false]);
 check(iso((await pool.query(`SELECT created_at FROM ${ns}.collection_prompts`)).rows[0].created_at),'2025-04-01T10:00:00.000Z','repeated installation preserves history');
 if(!/^\/axly_test_[a-f0-9]{24}$/.test(new URL(connectionString).pathname))throw Error('Refusing workspace test outside temporary database');
 Object.assign(process.env,{DB_PROVIDER:'postgres',DATABASE_URL:connectionString});
 const path=require('node:path'),{randomUUID}=require('node:crypto'),{load,root}=require('./load-typescript.cjs');
 const {workspacePool}=load(path.join(root,'lib/workspace-pools.ts'));
 const {inWorkspace}=load(path.join(root,'lib/workspace-context.ts'));
 const {getIdentityPool}=load(path.join(root,'lib/db.ts'));
 const organization=randomUUID(),user=randomUUID(),email='timestamp@test.invalid';
 await pool.query("INSERT INTO internal_users(id,email,name,password_hash,role,created_at) VALUES ($1,$2,'Timestamp','fixture','Contributeur',$3)",[user,email,new Date().toISOString()]);
 await pool.query("INSERT INTO organizations(id,name,slug,created_at) VALUES ($1,'Timestamp','timestamp',$2)",[organization,new Date().toISOString()]);
 await pool.query("INSERT INTO organization_memberships(organization_id,user_id,role,joined_at) VALUES ($1,$2,'owner',$3)",[organization,user,new Date().toISOString()]);
 try{
  const started=Date.now(),workspace=await workspacePool(organization);
  console.log('New workspace provisioned in '+(Date.now()-started)+' ms');
  await inWorkspace({id:organization,slug:'timestamp',name:'Timestamp',role:'owner',userId:user,email,pool:workspace,teamIds:[]},async()=>{
   const inserted=(await workspace.query("INSERT INTO profiles(email,name) VALUES ($1,'Before') RETURNING created_at,updated_at",[email])).rows[0];
   assert(inserted.created_at&&inserted.updated_at);checks++;
   const changed=(await workspace.query("UPDATE profiles SET name='After' WHERE email=$1 RETURNING created_at,updated_at",[email])).rows[0];
   check(iso(changed.created_at),iso(inserted.created_at),'future workspace creation timestamp stays unchanged');
   assert(changed.updated_at>=inserted.updated_at);checks++;
  });
 }finally{await getIdentityPool().end();}
 console.log(`PASS entity timestamps PostgreSQL: ${checks} checks; legacy backfills, unknown dates, automatic updates, defaults, no-op updates and forced workspace RLS.`);
};
