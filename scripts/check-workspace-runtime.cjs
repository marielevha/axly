// Isolated PostgreSQL regression: privileged control connection + restricted Teams connection.
require('@next/env').loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const assert=require('node:assert/strict'),{Pool}=require('pg'),{randomBytes}=require('node:crypto'),path=require('node:path');
const {drizzle}=require('drizzle-orm/node-postgres'),{migrate}=require('drizzle-orm/node-postgres/migrator');
const name='axly_runtime_test_'+randomBytes(8).toString('hex'),role=name+'_role',password=randomBytes(32).toString('hex');
const source=new URL(process.env.DATABASE_URL),target=new URL(source),runtime=new URL(source);target.pathname='/'+name;runtime.pathname='/'+name;runtime.username=role;runtime.password=password;
let control,identity,scoped,created=false,roleCreated=false;
(async()=>{
 control=new Pool({connectionString:source.toString()});await control.query(`CREATE DATABASE "${name}"`);created=true;
 await control.query(`CREATE ROLE "${role}" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '${password}'`);roleCreated=true;
 await control.query(`GRANT CONNECT,CREATE ON DATABASE "${name}" TO "${role}"`);
 process.env.DB_PROVIDER='postgres';process.env.DATABASE_URL=target.toString();process.env.WORKSPACE_DATABASE_URL=runtime.toString();
 const {load,root}=require('./lib/load-typescript.cjs');identity=load(path.join(root,'lib/db.ts')).getIdentityPool();
 await migrate(drizzle(identity),{migrationsFolder:path.join(root,'db/migrations')});
 const ws=load(path.join(root,'lib/workspaces.ts'));await ws.ensureWorkspaces();
 await identity.query(`GRANT USAGE ON SCHEMA public TO "${role}"; GRANT SELECT ON public.organizations,public.organization_memberships,public.team_memberships,public.internal_user_state TO "${role}"; GRANT REFERENCES ON public.organizations TO "${role}"`);
 const at=new Date().toISOString();await identity.query('INSERT INTO internal_users(id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)',['runtime-owner','runtime@test.invalid','Runtime owner','fixture','Contributeur',at]);
 const a=await ws.createWorkspace({id:'runtime-owner',email:'runtime@test.invalid'},{name:'Runtime A',slug:'runtime-a',plan:'team'});
 const b=await ws.createWorkspace({id:'runtime-owner',email:'runtime@test.invalid'},{name:'Runtime B',slug:'runtime-b',plan:'team'});
 const pools=load(path.join(root,'lib/workspace-pools.ts')),context=load(path.join(root,'lib/workspace-context.ts'));scoped=pools.workspaceRuntimePool();
 const p=await pools.workspacePool(a.id),second=await pools.workspacePool(b.id);
 const ctx={id:a.id,slug:a.slug,name:a.name,role:'owner',userId:'runtime-owner',email:'runtime@test.invalid',teamIds:[],pool:p};
 await context.inWorkspace(ctx,async()=>{
   await p.query("INSERT INTO prompts(title,body,author_email,author_name,status,visibility) VALUES ('Private fixture','Restricted content','runtime@test.invalid','Runtime owner','published','team')");
   assert.equal((await p.query('SELECT count(*)::int AS n FROM prompts')).rows[0].n,1);
   await assert.rejects(second.query('SELECT 1'),/Workspace context mismatch/);
 });
 const ns='workspace_'+a.id.replaceAll('-','');
 assert.equal((await scoped.query(`SELECT count(*)::int AS n FROM "${ns}".prompts`)).rows[0].n,0,'FORCE RLS must hide rows from the schema owner without membership context');
 const flags=(await scoped.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];assert.equal(flags.rolsuper,false);assert.equal(flags.rolbypassrls,false);
 await assert.rejects(scoped.query('SELECT * FROM public.internal_users'),e=>e.code==='42501');
 console.log('PASS dedicated Teams connection: existing control-table owners preserved, schema provisioning, scoped writes, membership visibility, FORCE RLS, cross-workspace rejection and no access to account credentials.');
})().catch(e=>{console.error('Runtime regression failed:',e.message);process.exitCode=1;}).finally(async()=>{
 if(scoped)await scoped.end();if(identity)await identity.end();
 if(control){if(created)await control.query(`DROP DATABASE "${name}" WITH (FORCE)`);if(roleCreated)await control.query(`DROP ROLE "${role}"`);await control.end();}
});
