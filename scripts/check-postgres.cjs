// Real HTTP integration suite. Uses a freshly created database and its own Next.js instance.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),http=require('node:http');
const {spawn}=require('node:child_process');const {once}=require('node:events');const {randomBytes}=require('node:crypto');
const {Pool}=require('pg');const {drizzle}=require('drizzle-orm/node-postgres');const {migrate}=require('drizzle-orm/node-postgres/migrator');
const root=path.resolve(__dirname,'..');require('@next/env').loadEnvConfig(root,true,{info(){},error(){}});
const {parseArgs}=require('node:util');
const {values}=parseArgs({options:{port:{type:'string',default:'3102'},'security-only':{type:'boolean',default:false},'mcp-only':{type:'boolean',default:false},'mail-only':{type:'boolean',default:false},'timestamps-only':{type:'boolean',default:false},'trash-only':{type:'boolean',default:false},'prompt-writes-only':{type:'boolean',default:false}}});
const mailTestConfig={AXLY_MAIL_PROVIDER:values['mail-only']?'resend':'http',AXLY_MAIL_ENABLED:'true',AXLY_MAIL_ENCRYPTION_KEY:randomBytes(32).toString('base64'),RESEND_API_KEY:'re_test_no_live_delivery',RESEND_WEBHOOK_SECRET:'whsec_'+randomBytes(32).toString('base64')};
// Next.js canonicalizes loopback URLs to localhost for origin checks.
const port=Number(values.port),base=`http://localhost:${port}`;
const name='axly_test_'+randomBytes(12).toString('hex');
const environmentFile=path.join(root,'.tools','postgres-tests',name+'.env');
const generatedFiles=['next-env.d.ts','tsconfig.json'].map(file=>({file:path.join(root,file),original:fs.readFileSync(path.join(root,file),'utf8')}));
let child,admin,pool,created=false,log,stopping=false,serverFailure,testRole;
let mailServer,mailUrl;const mail={messages:[],fail:false};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function stop(){
 if(!child)return;const previous=child;child=undefined;stopping=true;
 if(process.platform==='win32'){
   await new Promise(resolve=>{const killer=spawn('taskkill',['/pid',String(previous.pid),'/t','/f'],{stdio:'ignore',windowsHide:true});killer.once('exit',resolve);killer.once('error',resolve);});
   if(previous.exitCode===null)await Promise.race([once(previous,'exit'),sleep(5000)]);
 }
 else {previous.kill('SIGTERM');await Promise.race([once(previous,'exit'),sleep(5000)]);if(previous.exitCode===null)previous.kill('SIGKILL');}
 stopping=false;
}
async function start(connectionString){
 serverFailure=undefined;
 child=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port',String(port)],{cwd:root,windowsHide:true,env:{...process.env,...mailTestConfig,NODE_ENV:'development',DB_PROVIDER:'postgres',DATABASE_URL:connectionString,WORKSPACE_DATABASE_URL:connectionString,AXLY_TEST_RUN:'1',AXLY_TEST_DATABASE:name,AXLY_TEST_ENV_FILE:environmentFile,AXLY_COMMUNITY_ONLY:values['mcp-only']||values['mail-only']||values['trash-only']||values['prompt-writes-only']?'false':'true',NEXT_PUBLIC_APP_URL:base,AXLY_MAIL_URL:mailUrl,AXLY_MAIL_TOKEN:'integration-mail-only'},stdio:['ignore','pipe','pipe']});
 const launched=child;
 launched.stdout.pipe(log,{end:false});launched.stderr.pipe(log,{end:false});
 launched.on('error',e=>{if(child===launched)serverFailure=e.code??'SERVER_ERROR';});
 launched.on('exit',code=>{if(child===launched&&!stopping&&code!==null)serverFailure='Server exited ('+code+')';});
 const deadline=Date.now()+180000;
 while(Date.now()<deadline){if(serverFailure)throw Error(serverFailure);try{const r=await fetch(base+'/api/auth/register',{signal:AbortSignal.timeout(3000)});if(r.headers.get('x-axly-postgres-test')===name)return;}catch{}await sleep(500);}
 throw Error('Isolated server did not confirm its PostgreSQL database; no test account was created.');
}
async function main(){
 if(!process.env.DATABASE_URL)throw Error('Configure DATABASE_URL in .env first.');
 if(!Number.isInteger(port)||port<1024||port>65535||port===3100)throw Error('Choose an available test port other than the normal application port 3100.');
 await new Promise((resolve,reject)=>{const probe=net.createServer();probe.once('error',()=>reject(Error('Test port is already occupied.')));probe.listen(port,'127.0.0.1',()=>probe.close(resolve));});
 const source=new URL(process.env.DATABASE_URL);if(!['postgres:','postgresql:'].includes(source.protocol))throw Error('PostgreSQL URL required.');
 const target=new URL(source);target.pathname='/'+name;
 if(!/^axly_test_[a-f0-9]{24}$/.test(name)||target.pathname===source.pathname)throw Error('Unsafe test database name.');
 const logDirectory=path.join(root,'.tools','postgres-tests');fs.mkdirSync(logDirectory,{recursive:true});
 const logFile=path.join(logDirectory,name+'.log');log=fs.createWriteStream(logFile,{flags:'wx'});
 fs.writeFileSync(environmentFile,Object.entries(mailTestConfig).map(([key,value])=>key+'='+JSON.stringify(value)).join('\n')+'\n',{mode:0o600});
 admin=new Pool({connectionString:source.toString(),connectionTimeoutMillis:5000});
 if(values['mcp-only']||values['timestamps-only']||values['trash-only']||values['prompt-writes-only']) {
   const role=(await admin.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];
   if(role.rolsuper||role.rolbypassrls) {
     const proposed='axly_mcp_test_'+randomBytes(12).toString('hex'),password=randomBytes(32).toString('hex');
     await admin.query('CREATE ROLE "'+proposed+'" LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD \''+password+'\'');
     testRole=proposed;target.username=testRole;target.password=password;
   }
 }
 await admin.query('CREATE DATABASE "'+name+'"');created=true;console.log('Created isolated test database '+name);
 if(testRole) await admin.query('ALTER DATABASE "'+name+'" OWNER TO "'+testRole+'"');
 pool=new Pool({connectionString:target.toString(),connectionTimeoutMillis:5000});
 if(values['timestamps-only'])await require('./lib/timestamp-postgres-suite.cjs').prepare(pool);
 await migrate(drizzle(pool),{migrationsFolder:path.join(root,'db/migrations')});
 if(values['timestamps-only']){await require('./lib/timestamp-postgres-suite.cjs').run(pool,target.toString());return;}
 mailServer=http.createServer(async(req,res)=>{
   if(req.headers.authorization!=='Bearer integration-mail-only'){res.writeHead(401).end();return;}
   let body='';for await(const part of req){body+=part;if(body.length>65536){res.writeHead(413).end();return;}}
   try{mail.messages.push(JSON.parse(body));res.writeHead(mail.fail?503:200,{'Content-Type':'application/json'}).end('{}');}catch{res.writeHead(400).end();}
 });
 await new Promise(resolve=>mailServer.listen(0,'127.0.0.1',resolve));mailUrl='http://127.0.0.1:'+mailServer.address().port;
 console.log('Applied PostgreSQL migrations; starting isolated server on '+base);
 await start(target.toString());
 if(values['prompt-writes-only']){await require('./lib/prompt-writes-postgres-suite.cjs')({base,pool,database:name});return;}
 if(values['trash-only']){await require('./lib/trash-postgres-suite.cjs')({base,pool});return;}
 if(values['mail-only']) {
   const mailResult=await require('./lib/mail-postgres-suite.cjs')({base,pool,connectionString:target.toString(),configuration:mailTestConfig});
   console.log('PASS mail PostgreSQL: '+mailResult.checks+' checks; no real emails sent; normal application database untouched.');
   return;
 }
 if(values['mcp-only']) {
   const mcp=await require('./lib/mcp-oauth-suite.cjs')({base,pool,restart:async()=>{await stop();await start(target.toString());}});
   console.log('PASS MCP OAuth: '+mcp.checks+' HTTP checks; normal application database untouched.');
   return;
 }
 let result;
 if(values['security-only']){
   const account={email:'bootstrap@test.invalid',name:'Test Admin',password:randomBytes(24).toString('hex')};
   const options={method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(account)};
   if((await fetch(base+'/api/auth/register',options)).status!==201)throw Error('Test administrator creation failed.');
   const login=await fetch(base+'/api/auth/login',options);if(login.status!==200)throw Error('Test administrator login failed.');
   result={adminCookie:login.headers.get('set-cookie')?.split(';')[0]};
 }else{
   result=await require('./lib/community-postgres-suite.cjs')({base,database:name,pool,restart:async()=>{console.log('Restarting test server to verify persistence...');await stop();await start(target.toString());}});
   console.log('PASS PostgreSQL Community: '+result.checks+' HTTP checks; normal application database untouched.');
 }
 const security=await require('./lib/account-security-suite.cjs')({base,pool,mail,adminCookie:result.adminCookie});
 console.log('PASS account security: '+security.checks+' HTTP checks; messages captured locally, no external email sent.');
}
main().catch(error=>{console.error('FAIL PostgreSQL Community:',error.code==='ERR_ASSERTION'?error.message:error.code??error.cause?.code??error.message);process.exitCode=1;}).finally(async()=>{
 try{await stop();if(pool)await pool.end();if(created){await admin.query('DROP DATABASE "'+name+'" WITH (FORCE)');console.log('Removed isolated test database '+name);}if(testRole){await admin.query('DROP ROLE "'+testRole+'"');console.log('Removed isolated PostgreSQL runtime role.');}}
 catch(error){console.error('Cleanup failed:',error.code??'CLEANUP_ERROR','Temporary database:',name);process.exitCode=1;}
 finally{
   if(admin)await admin.end();if(log)log.end();if(mailServer)await new Promise(resolve=>mailServer.close(resolve));
   if(fs.existsSync(environmentFile))fs.unlinkSync(environmentFile);
   for(const {file,original} of generatedFiles) if(fs.readFileSync(file,'utf8').includes('.tools/next-postgres-test')) fs.writeFileSync(file,original);
 }
});
