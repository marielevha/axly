const assert=require('node:assert/strict');const {randomBytes,createHash}=require('node:crypto');
module.exports=async function({base,pool,mail,adminCookie}){
 let checks=0;
 async function request(path,{cookie,body,method=body?'POST':'GET',origin=base}={}){const r=await fetch(base+path,{method,redirect:'manual',signal:AbortSignal.timeout(60000),headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const data=await r.json();return{status:r.status,data,cookie:r.headers.get('set-cookie')?.split(';')[0],path};}
 function expect(r,status){checks++;assert.equal(r.status,status,r.path+': '+JSON.stringify(r.data).slice(0,200));return r.data;}
 const hash=token=>createHash('sha256').update(token).digest('hex');
 const password=()=>randomBytes(24).toString('hex');
 function link(email,kind){const message=mail.messages.filter(m=>m.to===email&&m.text.includes('/'+kind+'#token=')).at(-1);assert.ok(message,'Expected local test email');const token=message.text.match(/#token=([A-Za-z0-9_-]{43})/)[1];assert.ok(!message.text.includes('?token='));return token;}
 async function login(email,pwd){const r=await request('/api/auth/login',{body:{email,password:pwd}});expect(r,200);return r.cookie;}
 async function account(){const email='security-'+randomBytes(8).toString('hex')+'@test.invalid',pwd=password();expect(await request('/api/auth/register',{body:{email,name:'Security Tester',password:pwd}}),201);return{email,pwd,cookie:await login(email,pwd)};}
 async function forgot(email){
   const before=mail.messages.filter(m=>m.to===email&&m.text.includes('/reset-password#token=')).length;
   const response=await request('/api/auth/forgot-password',{body:{email}});
   if(response.status===200)for(let i=0;i<40;i++){if(mail.messages.filter(m=>m.to===email&&m.text.includes('/reset-password#token=')).length>before){await new Promise(r=>setTimeout(r,200));break;}await new Promise(r=>setTimeout(r,50));}
   return response;
 }
 async function reset(token,pwd){return request('/api/auth/reset-password',{body:{token,password:pwd}});}
 const user=await account();
 expect(await request('/api/auth/security'),401);expect(await request('/api/auth/change-password',{body:{currentPassword:user.pwd,password:password()}}),401);
 let status=expect(await request('/api/auth/security',{cookie:user.cookie}),200);assert.equal(status.emailVerifiedAt,null);assert.equal(status.mailReady,true);
 const verification=link(user.email,'verify-email');
 const tokenRow=(await pool.query('SELECT * FROM internal_auth_tokens WHERE token_hash=$1',[hash(verification)])).rows[0];assert.ok(tokenRow);assert.notEqual(tokenRow.token_hash,verification);assert.equal(tokenRow.purpose,'verify');
 expect(await request('/api/auth/verify-email',{body:{token:verification},origin:'https://other.invalid'}),403);
 expect(await reset(verification,password()),400);
 const page=await fetch(base+'/verify-email');assert.equal(page.status,200);assert.equal((await pool.query('SELECT used_at FROM internal_auth_tokens WHERE token_hash=$1',[hash(verification)])).rows[0].used_at,null,'GET/scanners must not consume a token');
 expect(await request('/api/auth/verify-email',{body:{token:verification}}),200);
 status=expect(await request('/api/auth/security',{cookie:user.cookie}),200);assert.ok(status.emailVerifiedAt);
 expect(await request('/api/auth/verify-email',{body:{token:verification}}),400);
 const previousMail=mail.messages.length;expect(await request('/api/auth/verify-email/request',{cookie:user.cookie,body:{}}),200);assert.equal(mail.messages.length,previousMail);
 console.log('PASS email verification: registration mail, hashed/purpose-bound token, explicit confirmation, replay, CSRF and idempotent resend.');
 const known=expect(await forgot(user.email),200),unknown=expect(await forgot('unknown-'+randomBytes(4).toString('hex')+'@test.invalid'),200);assert.deepEqual(known,unknown);
 const resetToken=link(user.email,'reset-password');assert.ok(!JSON.stringify(known).includes(resetToken));
 expect(await request('/api/auth/verify-email',{body:{token:resetToken}}),400);
 expect(await reset(resetToken,'short'),400);
 const replacement=password();expect(await reset(resetToken,replacement),200);
 assert.equal(expect(await request('/api/auth/session',{cookie:user.cookie}),200).authenticated,false);
 expect(await request('/api/auth/login',{body:{email:user.email,password:user.pwd}}),401);
 user.pwd=replacement;user.cookie=await login(user.email,user.pwd);expect(await reset(resetToken,password()),400);
 expect(await forgot(user.email),200);const expired=link(user.email,'reset-password');await pool.query('UPDATE internal_auth_tokens SET expires_at=$1 WHERE token_hash=$2',['2000-01-01T00:00:00.000Z',hash(expired)]);expect(await reset(expired,password()),400);
 expect(await forgot(user.email),200);const concurrent=link(user.email,'reset-password'),a=password(),b=password();
 const outcomes=await Promise.all([reset(concurrent,a),reset(concurrent,b)]);assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,400]);checks+=2;user.pwd=outcomes[0].status===200?a:b;user.cookie=await login(user.email,user.pwd);
 console.log('PASS recovery: generic account response, password validation, expiration, purpose separation, old-session invalidation and atomic concurrent consumption.');
 expect(await forgot(user.email),200);const pending=link(user.email,'reset-password'),otherSession=await login(user.email,user.pwd),next=password();
 expect(await request('/api/auth/change-password',{cookie:user.cookie,body:{currentPassword:'incorrect',password:next}}),403);
 expect(await request('/api/auth/change-password',{cookie:user.cookie,body:{currentPassword:user.pwd,password:next},origin:'https://other.invalid'}),403);
 expect(await request('/api/auth/change-password',{cookie:user.cookie,body:{currentPassword:user.pwd,password:next}}),200);
 for(const cookie of [user.cookie,otherSession])assert.equal(expect(await request('/api/auth/session',{cookie}),200).authenticated,false);
 expect(await reset(pending,password()),400);expect(await request('/api/auth/login',{body:{email:user.email,password:user.pwd}}),401);
 user.pwd=next;user.cookie=await login(user.email,user.pwd);assert.ok(expect(await request('/api/auth/security',{cookie:user.cookie}),200).emailVerifiedAt);
 assert.equal(expect(await request('/api/me',{cookie:user.cookie}),200).role,'Contributeur');
 console.log('PASS password changes: current-password proof, CSRF, all sessions revoked, pending tokens invalidated, role and verification preserved.');
 const limited=await account();for(let i=0;i<5;i++)expect(await forgot(limited.email),200);expect(await forgot(limited.email),429);
 for(let i=0;i<6;i++)expect(await request('/api/auth/change-password',{cookie:limited.cookie,body:{currentPassword:'incorrect',password:password()}}),403);
 expect(await request('/api/auth/change-password',{cookie:limited.cookie,body:{currentPassword:'incorrect',password:password()}}),429);
 const failed=await account();mail.fail=true;const failedResponse=expect(await forgot(failed.email),200);mail.fail=false;assert.deepEqual(failedResponse,known);expect(await reset(link(failed.email,'reset-password'),password()),400);
 const verifyExpired=link(failed.email,'verify-email');await pool.query('UPDATE internal_auth_tokens SET expires_at=$1 WHERE token_hash=$2',['2000-01-01T00:00:00.000Z',hash(verifyExpired)]);expect(await request('/api/auth/verify-email',{body:{token:verifyExpired}}),400);
 expect(await request('/api/auth/verify-email/request',{body:{email:failed.email}}),401);
 expect(await request('/api/auth/verify-email/request',{cookie:failed.cookie,body:{email:user.email}}),200);const freshVerify=link(failed.email,'verify-email');assert.notEqual(freshVerify,verifyExpired);
 expect(await forgot(failed.email),200);const stale=link(failed.email,'reset-password');const id=(await pool.query('SELECT id FROM internal_users WHERE email=$1',[failed.email])).rows[0].id;
 expect(await request('/api/accounts',{cookie:adminCookie,method:'PATCH',body:{id,action:'reset-password',password:password()}}),200);expect(await reset(stale,password()),400);
 const audit=expect(await request('/api/accounts',{cookie:adminCookie}),200);for(const secret of [verification,resetToken,pending,concurrent,user.pwd])assert.ok(!JSON.stringify(audit).includes(secret));
 console.log('PASS persisted abuse limits, failed delivery, verification expiry, authenticated resend, admin reset invalidation and secret-free audits.');
 return{checks};
};
