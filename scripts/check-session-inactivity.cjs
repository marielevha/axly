const assert=require('node:assert/strict'),path=require('node:path');
Object.assign(process.env,{DB_PROVIDER:'sqlite',SQLITE_PATH:':memory:',AXLY_MAIL_ENABLED:'false',AUTH_SESSION_IDLE_SECONDS:'7200',AUTH_SESSION_REMEMBER_IDLE_SECONDS:'86400',AUTH_SESSION_MAX_AGE_SECONDS:'604800'});
if(process.env.AXLY_SESSION_PG_TEST==='1'){
 if(!/^\/axly_test_sessions_[a-f0-9]{24}$/.test(new URL(process.env.DATABASE_URL).pathname))throw Error('Unsafe PostgreSQL fixture database');
 process.env.DB_PROVIDER='postgres';
}
const {load,root}=require('./lib/load-typescript.cjs'),source=n=>load(path.join(root,n));
const auth=source('lib/auth/internal.ts'),sessions=source('lib/auth/session.ts'),{sessionPolicy}=source('lib/auth/session-policy.ts'),pool=source('lib/db.ts').getIdentityPool();
const realNow=Date.now;let time=realNow();Date.now=()=>time;
const hour=3600000,day=24*hour,base=time;
(async()=>{try{
 await auth.ensureInternalAuth();
 await pool.query('INSERT INTO internal_users(id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)',['fixture','fixture@example.invalid','Fixture','unused','Contributeur',new Date(time).toISOString()]);
 const normal=await auth.issueSession('fixture',false),remembered=await auth.issueSession('fixture',true);
 assert(await sessions.verifySession(normal));time=base+hour;assert(await sessions.verifySession(normal));
 assert.equal((await pool.query('SELECT last_activity_at FROM internal_sessions WHERE token_hash=$1',[auth.tokenHash(normal)])).rows[0].last_activity_at,new Date(base).toISOString(),'Polling must not renew inactivity');
 time=base+2*hour;assert.equal(await sessions.verifySession(normal),null);assert.equal(await sessions.verifySession(normal,true),null,'Activity cannot revive an expired session');assert(await sessions.verifySession(remembered));
 time=base+23*hour;assert(await sessions.verifySession(remembered,true));
 time=base+46*hour;assert(await sessions.verifySession(remembered));
 time=base+47*hour;assert.equal(await sessions.verifySession(remembered),null,'Remembered sessions expire after 24 hours idle');
 time=base;const continuous=await auth.issueSession('fixture',true);
 for(let h=12;h<168;h+=12){time=base+h*hour;assert(await sessions.verifySession(continuous,true));}
 time=base+7*day;assert.equal(await sessions.verifySession(continuous,true),null,'Absolute lifetime cannot slide');
 time=base;const revoked=await auth.issueSession('fixture');await pool.query('DELETE FROM internal_sessions WHERE token_hash=$1',[auth.tokenHash(revoked)]);assert.equal(await sessions.verifySession(revoked,true),null);
 const legacy='a'.repeat(43);await pool.query('INSERT INTO internal_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,$3)',[auth.tokenHash(legacy),'fixture',new Date(base+7*day).toISOString()]);assert.equal(await sessions.verifySession(legacy,true),null,'Legacy sessions without activity data must reauthenticate');
 const valid=await auth.issueSession('fixture');await pool.query("INSERT INTO internal_user_state(user_id,status) VALUES ('fixture','suspended')");assert.equal(await sessions.verifySession(valid,true),null);await pool.query("UPDATE internal_user_state SET status='active' WHERE user_id='fixture'");
 const route=source('app/api/auth/activity/route.ts');
 const req=(method,origin='http://localhost:3100')=>new Request('http://localhost:3100/api/auth/activity',{method,headers:{cookie:'app_session='+valid,origin}});
 time=base+hour;assert.equal((await route.POST(req('POST','https://attacker.invalid'))).status,403);
 const before=(await pool.query('SELECT last_activity_at FROM internal_sessions WHERE token_hash=$1',[auth.tokenHash(valid)])).rows[0].last_activity_at;
 assert.equal((await route.GET(req('GET'))).status,200);assert.equal((await pool.query('SELECT last_activity_at FROM internal_sessions WHERE token_hash=$1',[auth.tokenHash(valid)])).rows[0].last_activity_at,before);
 const touched=await route.POST(req('POST'));assert.equal(touched.status,200);assert.equal((await touched.json()).expiresAt,time+2*hour);
 time+=2*hour;const expired=await route.POST(req('POST'));assert.equal(expired.status,401);assert(expired.headers.get('set-cookie').includes('app_session='));
 process.env.AUTH_SESSION_IDLE_SECONDS='300';assert.equal(sessionPolicy().idle,300);process.env.AUTH_SESSION_IDLE_SECONDS='NaN';assert.throws(sessionPolicy);process.env.AUTH_SESSION_IDLE_SECONDS='7200';
 const env=source('lib/admin-environment.ts');assert.equal(env.validateEnvironmentChanges({AUTH_SESSION_IDLE_SECONDS:'7200'}).AUTH_SESSION_IDLE_SECONDS,'7200');assert.throws(()=>env.validateEnvironmentChanges({AUTH_SESSION_IDLE_SECONDS:'0'}));
 const password='Session fixture password 123!';await pool.query('UPDATE internal_users SET password_hash=$1 WHERE id=$2',[await auth.passwordHash(password),'fixture']);
 const login=source('app/api/auth/login/route.ts');
 for(const remember of [false,true]){
  const response=await login.POST(new Request('http://localhost:3100/api/auth/login',{method:'POST',headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({email:'fixture@example.invalid',password,remember})}));
  assert.equal(response.status,200);const cookie=response.headers.get('set-cookie');assert.equal(cookie.includes('Max-Age=604800'),remember,'Only remembered sessions persist their cookie');
  const token=cookie.match(/app_session=([^;]+)/)[1];assert.equal((await pool.query('SELECT remembered FROM internal_sessions WHERE token_hash=$1',[auth.tokenHash(token)])).rows[0].remembered,remember?1:0);
 }
 console.log('PASS session inactivity: 2h/24h idle, 7d absolute cap, explicit activity, polling isolation, revoked/legacy/disabled sessions, CSRF, expired-cookie removal and configurable limits.');
}finally{Date.now=realNow;await pool.end();}})().catch(e=>{console.error(e);process.exitCode=1;});
