// Isolated queue and fake Resend transport: no real messages or database changes.
const assert=require('node:assert/strict'),path=require('node:path'),crypto=require('node:crypto');
Object.assign(process.env,{DB_PROVIDER:'sqlite',SQLITE_PATH:':memory:',NODE_ENV:'test',AXLY_COMMUNITY_ONLY:'false',AXLY_MAIL_PROVIDER:'resend',AXLY_MAIL_ENABLED:'true',AXLY_MAIL_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64'),RESEND_API_KEY:'fixture',NEXT_PUBLIC_APP_URL:'https://axly.test'});
const {load,root}=require('./lib/load-typescript.cjs'),source=name=>load(path.join(root,'lib',name+'.ts'));
(async()=>{
 const ws=source('workspaces');await ws.ensureWorkspaces();const pool=source('db').getIdentityPool(),user={id:crypto.randomUUID(),email:'owner@test.invalid'};
 await pool.query('INSERT INTO internal_users(id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)',[user.id,user.email,'Owner','fixture','Contributeur',new Date().toISOString()]);
 const first=await ws.createWorkspace(user,{name:'Studio <b>privé</b>',slug:'mail-fr',plan:'team'},'fr');
 assert.equal(first.subscription_status,'configuration_pending');
 let jobs=(await pool.query('SELECT * FROM internal_mail_outbox')).rows;assert.equal(jobs.length,1);assert.equal(jobs[0].kind,'transactional');assert.equal(jobs[0].organization_id,first.id);assert.equal(jobs[0].user_id,user.id);
 const message=source('mail-delivery').decryptMail(jobs[0].id,jobs[0].payload);
 assert.equal(message.subject,'Votre workspace Axly est créé !');assert(message.html.includes('lang="fr"'));assert(message.html.includes('&lt;b&gt;privé&lt;/b&gt;'));assert(!message.html.includes('Studio <b>privé</b>'));assert(message.text.includes('https://axly.test/w/mail-fr/billing'));assert(message.text.includes('ni une confirmation de paiement'));
 assert(await source('workspace-created-mail').notifyWorkspaceCreated(user,first,'fr'));assert.equal((await pool.query('SELECT count(*) AS n FROM internal_mail_outbox')).rows[0].n,1,'Repeated submission must be deduplicated');
 await assert.rejects(ws.createWorkspace(user,{name:'Duplicate',slug:'mail-fr',plan:'team'},'fr'));assert.equal((await pool.query('SELECT count(*) AS n FROM internal_mail_outbox')).rows[0].n,1);
 await assert.rejects(ws.createWorkspace(user,{name:'x',slug:'invalid',plan:'team'},'fr'));assert.equal((await pool.query('SELECT count(*) AS n FROM internal_mail_outbox')).rows[0].n,1);
 let sent=0;const fetcher=async()=>{sent++;return Response.json({id:crypto.randomUUID()});};
 await source('mail-queue').processMailQueue(10,fetcher);assert.equal(sent,1,'Creation confirmation is transactional and does not require marketing opt-in');
 const second=await ws.createWorkspace(user,{name:'English workspace',slug:'mail-en',plan:'starter'},'en');
 const english=(await pool.query('SELECT * FROM internal_mail_outbox WHERE organization_id=$1',[second.id])).rows[0];assert.equal(source('mail-delivery').decryptMail(english.id,english.payload).subject,'Your Axly workspace is ready!');
 await pool.query("UPDATE organization_memberships SET status='revoked' WHERE organization_id=$1",[second.id]);
 await source('mail-queue').processMailQueue(10,fetcher);assert.equal(sent,1,'Do not send a private workspace email after access is revoked');
 assert.equal((await pool.query('SELECT status FROM internal_mail_outbox WHERE id=$1',[english.id])).rows[0].status,'canceled');
 process.env.AXLY_MAIL_ENABLED='false';const third=await ws.createWorkspace(user,{name:'Mail unavailable',slug:'mail-disabled',plan:'starter'},'fr');assert.equal(third.slug,'mail-disabled');assert.equal((await pool.query('SELECT count(*) AS n FROM internal_mail_outbox')).rows[0].n,2);
 await pool.end();console.log('PASS workspace creation mail: committed creation, FR/EN content, escaping, owner recipient, payment distinction, deduplication, transactional delivery, revoked access and non-blocking mail failure. No real emails sent.');
})().catch(e=>{console.error(e);process.exitCode=1;});
