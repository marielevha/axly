// Isolated SQLite regression for historical badge rows with unknown creation dates.
process.env.DB_PROVIDER='sqlite';process.env.SQLITE_PATH=':memory:';process.env.AXLY_MAIL_ENABLED='false';process.env.AXLY_MAIL_PROVIDER='disabled';
const assert=require('node:assert/strict'),path=require('node:path');
const {load,root}=require('./lib/load-typescript.cjs'),mod=file=>load(path.join(root,file));
const {getIdentityPool,db}=mod('lib/db.ts'),engine=mod('lib/badge-engine.ts');
const {badgeDefinitions,badgeDesigns,badgeRuleSets}=mod('db/schema.ts');const {eq}=require('drizzle-orm');
(async()=>{
 const pool=getIdentityPool(),email='historic-badges@test.invalid';
 await mod('lib/auth/internal.ts').ensureInternalAuth();
 await pool.query('INSERT INTO internal_users (id,email,name,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)',['historic-badges',email,'Contributor','fixture','Contributeur',new Date().toISOString()]);
 await engine.ensureBadgeCatalog();
 await pool.query('UPDATE badge_rule_sets SET created_at=NULL');await pool.query('UPDATE badge_designs SET created_at=NULL');
 await pool.query("UPDATE badge_designs SET primary_color='#123456' WHERE badge_id=(SELECT id FROM badge_definitions WHERE key='first_prompt')");
 // Reproduce the previous ORM nullification despite existing rule/design IDs.
 const previous=await db.select({def:badgeDefinitions,design:badgeDesigns,rules:badgeRuleSets}).from(badgeDefinitions).leftJoin(badgeDesigns,eq(badgeDesigns.badgeId,badgeDefinitions.id)).leftJoin(badgeRuleSets,eq(badgeRuleSets.badgeId,badgeDefinitions.id));
 assert(previous.length>=5);assert(previous.every(row=>row.rules===null&&row.design===null));
 const loaded=await engine.loadBadges();assert(loaded.every(row=>row.tree.children.length>0));assert.equal(loaded.find(row=>row.key==='first_prompt').design.primaryColor,'#123456');
 for(let i=0;i<8;i++)await pool.query("INSERT INTO prompts (title,body,author_email,author_name,status,visibility,published_at) VALUES ($1,$2,$3,$4,'published','team',$5)",['Published '+i,'Text',email,'Contributor',new Date().toISOString()]);
 for(const [status,visibility]of [['draft','team'],['published','private'],['archived','team']])await pool.query('INSERT INTO prompts (title,body,author_email,author_name,status,visibility) VALUES ($1,$2,$3,$4,$5,$6)',['Excluded prompt','Text',email,'Contributor',status,visibility]);
 const before=await engine.getMemberCatalog(email,'en');assert.equal(before.find(row=>row.key==='first_prompt').progress,1);assert.equal(before.find(row=>row.key==='top_contributor').progress,1);assert(before.every(row=>!row.earned));
 const granted=await engine.evaluateUsers([email],{trigger:'regression',lang:'en'});assert.deepEqual(granted.get(email).sort(),['first_prompt','top_contributor']);
 const repeat=await engine.evaluateUsers([email],{trigger:'regression',lang:'en'});assert.equal(repeat.get(email)?.length??0,0);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM badge_assignments WHERE user_email=$1',[email])).rows[0].n),2);
 const after=await engine.getMemberCatalog(email,'fr');assert(after.find(row=>row.key==='first_prompt').earned);assert(after.find(row=>row.key==='top_contributor').earned);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM badge_rule_sets WHERE created_at IS NULL')).rows[0].n),5);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM badge_designs WHERE created_at IS NULL')).rows[0].n),5);
 await pool.query("INSERT INTO badge_definitions (key,name,created_by,status) VALUES ('missing-rules','Missing rules','fixture','active')");
 const orphan=(await engine.loadBadges()).find(row=>row.key==='missing-rules');assert.equal(orphan.tree.children.length,0);
 const safe=await engine.evaluateUsers([email],{trigger:'regression',lang:'en'});assert.equal(safe.get(email)?.length??0,0);
 console.log('PASS badges: legacy NULL dates reproduce ORM failure; rules/designs load correctly; eight public prompts earn first_prompt/top_contributor; private/draft/archived content excluded; repeats idempotent; historical dates unchanged; missing rules never auto-awarded.');
 await pool.end();
})().catch(error=>{console.error(error);process.exitCode=1;});
