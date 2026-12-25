const path=require('node:path'),{spawn}=require('node:child_process'),{randomBytes}=require('node:crypto');
const {Pool}=require('pg'),{drizzle}=require('drizzle-orm/node-postgres'),{migrate}=require('drizzle-orm/node-postgres/migrator');
const root=path.resolve(__dirname,'..');require('@next/env').loadEnvConfig(root,true,{info(){},error(){}});
const name='axly_test_contact_'+randomBytes(12).toString('hex');let admin,pool,created=false;
(async()=>{
 if(!process.env.DATABASE_URL)throw Error('Configure DATABASE_URL first.');
 const source=new URL(process.env.DATABASE_URL),target=new URL(source);target.pathname='/'+name;
 if(!/^axly_test_contact_[a-f0-9]{24}$/.test(name)||target.pathname===source.pathname)throw Error('Unsafe test database');
 admin=new Pool({connectionString:source.toString(),connectionTimeoutMillis:5000});
 await admin.query('CREATE DATABASE "'+name+'"');created=true;
 pool=new Pool({connectionString:target.toString(),connectionTimeoutMillis:5000});
 await migrate(drizzle(pool),{migrationsFolder:path.join(root,'db/migrations')});
 console.log('Applied migrations to isolated contact PostgreSQL database.');
 const code=await new Promise((resolve,reject)=>{const child=spawn(process.execPath,[path.join(__dirname,'check-contact.cjs')],{cwd:root,windowsHide:true,env:{...process.env,DATABASE_URL:target.toString(),AXLY_CONTACT_PG_TEST:'1'},stdio:'inherit'});child.once('exit',resolve);child.once('error',reject);});
 if(code!==0)throw Error('contact PostgreSQL fixture failed.');
})().catch(error=>{console.error('PostgreSQL contact verification failed: '+(error.code??error.message));process.exitCode=1;}).finally(async()=>{
 try{if(pool)await pool.end();if(created){await admin.query('DROP DATABASE "'+name+'" WITH (FORCE)');console.log('Removed isolated contact database. Application databases unchanged.');}}
 catch{console.error('Temporary database cleanup failed: '+name);process.exitCode=1;}finally{if(admin)await admin.end();}
});
