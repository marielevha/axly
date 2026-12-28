const assert=require('node:assert/strict'),path=require('node:path'),{randomUUID}=require('node:crypto');
Object.assign(process.env,{DB_PROVIDER:'sqlite',SQLITE_PATH:':memory:',AXLY_MAIL_ENABLED:'false',NEXT_PUBLIC_APP_URL:'https://axly.test'});
const {load,root}=require('./lib/load-typescript.cjs'),source=p=>load(path.join(root,p));
const {paginationSettings,pageSizeFor}=source('lib/pagination-config.ts');
const { validateEnvironmentChanges, environmentSummary } = source('lib/admin-environment.ts');
for(const [key,[name,fallback]] of Object.entries(paginationSettings)){
 assert.equal(pageSizeFor(key,{}),fallback);
 for(const raw of ['','0','-1','1.5','bad'])assert.equal(pageSizeFor(key,{[name]:raw}),fallback);
 assert.equal(pageSizeFor(key,{[name]:'999'}),100);assert.equal(pageSizeFor(key,{[name]:'3'}),3);
 process.env[name]='3';
 assert.equal(environmentSummary({}).find(row=>row.name===name).editable,true);
 assert.equal(validateEnvironmentChanges({[name]:'3'})[name],'3');
 for(const raw of ['0','101','-1','abc','2.5'])assert.throws(()=>validateEnvironmentChanges({[name]:raw}));
}
const pool=source('lib/db.ts').getIdentityPool(),auth=source('lib/auth/internal.ts'),queries=source('lib/queries.ts');
const request=(url,cookie)=>new Request('https://axly.test'+url,{headers:{cookie:cookie?'app_session='+cookie:''}});
const get=async(file,url,cookie,id)=>{
 const r=await source(file).GET(request(url,cookie),{params:Promise.resolve({id})});
 assert.equal(r.status,200,await r.clone().text());return r.json();
};
(async()=>{try{
 await auth.createUser('pagination-admin@example.invalid','Page Admin','FixturePassword123!');
 await auth.createUser('pagination-owner@example.invalid','Page Owner','FixturePassword123!');
 await auth.createUser('pagination-other@example.invalid','Page Other','FixturePassword123!');
 await pool.query("UPDATE internal_users SET role='Administrateur' WHERE email='pagination-admin@example.invalid'");
 const owner=(await pool.query("SELECT id FROM internal_users WHERE email='pagination-owner@example.invalid'")).rows[0].id;
 const admin=(await pool.query("SELECT id FROM internal_users WHERE email='pagination-admin@example.invalid'")).rows[0].id;
 const other=(await pool.query("SELECT id FROM internal_users WHERE email='pagination-other@example.invalid'")).rows[0].id;
 const cookies={owner:await auth.issueSession(owner),admin:await auth.issueSession(admin),other:await auth.issueSession(other)};
 await source('lib/seed.ts').ensureSeeded();
 const ids=[];
 for(let i=0;i<9;i++){
  const id=randomUUID();ids.push(id);
  await pool.query('INSERT INTO prompts(id,title,body,author_email,author_name,status,visibility) VALUES ($1,$2,$3,$4,$5,$6,$7)',[id,'List pagination '+i,'Fixture body','pagination-owner@example.invalid','Owner',i<7?'published':'archived','team']);
  if(i<7)await pool.query('INSERT INTO favorites(prompt_id,user_email) VALUES ($1,$2)',[id,'pagination-owner@example.invalid']);
 }
 const mine='app/api/prompts/route.ts';
 const explored=await get(mine,'/api/prompts?page=1&pageSize=999&search=List%20pagination',cookies.owner);
 assert.equal(explored.pagination.pageSize,3);assert.equal(explored.prompts.length,3,'Clients cannot override the configured page size');
 const first=await get(mine,'/api/prompts?scope=mine&status=published&page=1',cookies.owner),second=await get(mine,'/api/prompts?scope=mine&status=published&page=2',cookies.owner);
 assert.equal(first.pagination.total,7);assert.equal(first.pagination.pageSize,3);assert.equal(first.prompts.length,3);assert(!second.prompts.some(p=>first.prompts.some(q=>q.id===p.id)));assert.equal(first.counts.archived,2);
 assert.equal((await get(mine,'/api/prompts?scope=mine&status=archived&page=1',cookies.owner)).prompts.length,2);
 const fav=await get(mine,'/api/prompts?scope=favorites&page=99',cookies.owner);assert.equal(fav.pagination.page,3);assert.equal(fav.prompts.length,1);
 assert.equal((await get(mine,'/api/prompts?scope=mine&page=1')).pagination.total,0);
 console.log('PASS personal prompts, archives, counts, favorites, bounds and anonymous access');
 const collection=randomUUID();await pool.query("INSERT INTO collections(id,name,owner_email,owner_name,is_shared) VALUES ($1,'Pagination collection','pagination-owner@example.invalid','Owner',false)",[collection]);
 for(const id of ids)await pool.query('INSERT INTO collection_prompts(collection_id,prompt_id) VALUES ($1,$2)',[collection,id]);
 const contents=await get('app/api/collections/[id]/route.ts',`/api/collections/${collection}?page=1`,cookies.owner,collection);assert.equal(contents.pagination.total,9);assert.equal(contents.prompts.length,3);
 const denied=await source('app/api/collections/[id]/route.ts').GET(request(`/api/collections/${collection}?page=1`,cookies.other),{params:Promise.resolve({id:collection})});assert.equal(denied.status,404);
 const picker=await get('app/api/collections/[id]/route.ts',`/api/collections/${collection}?mode=picker&page=1&search=List%20pagination`,cookies.owner,collection);assert.equal(picker.prompts.length,3);assert.equal(picker.includedIds.length,3);
 const list=await get('app/api/collections/route.ts','/api/collections?page=1',cookies.owner);assert.equal(list.pagination.pageSize,3);assert(list.collections.length<=3);
 console.log('PASS collection list, paged contents, picker membership and private collection authorization');
 const promptId=ids[0],rootIds=[];
 for(let i=0;i<7;i++){const id=randomUUID();rootIds.push(id);await pool.query("INSERT INTO comments(id,prompt_id,author_email,author_name,body,created_at) VALUES ($1,$2,'pagination-owner@example.invalid','Owner','Root',$3)",[id,promptId,new Date(Date.now()+i*1000).toISOString()]);}
 const reply=randomUUID();await pool.query("INSERT INTO comments(id,prompt_id,parent_id,author_email,author_name,body) VALUES ($1,$2,$3,'pagination-owner@example.invalid','Owner','Reply')",[reply,promptId,rootIds[0]]);
 await pool.query("INSERT INTO comments(prompt_id,parent_id,author_email,author_name,body) VALUES ($1,$2,'pagination-owner@example.invalid','Owner','Nested reply')",[promptId,reply]);
 const comments=await get('app/api/prompts/[id]/comments/route.ts',`/api/prompts/${promptId}/comments?page=1`,cookies.owner,promptId);
 assert.equal(comments.pagination.total,7);assert.equal(comments.comments.length,3);assert.equal(comments.totalComments,9);assert.equal(comments.comments[0].replies[0].replies.length,1);
 for(let i=0;i<7;i++)await pool.query('INSERT INTO reviews(prompt_id,user_email,user_name,rating) VALUES ($1,$2,$3,$4)',[promptId,`review-${i}@example.invalid`,'Review',5]);
 const reviews=await get('app/api/prompts/[id]/reviews/route.ts',`/api/prompts/${promptId}/reviews?page=2`,cookies.owner,promptId);assert.equal(reviews.reviews.length,3);assert.equal(reviews.distribution.reduce((a,b)=>a+b,0),7);
 console.log('PASS paged root conversations include nested replies; review totals remain global');
 for(let i=0;i<7;i++)await pool.query("INSERT INTO notifications(user_email,type,title,body,is_read) VALUES ('pagination-owner@example.invalid','comment','Pagination notification','Fixture',false)");
 const notifications=await get('app/api/notifications/route.ts','/api/notifications?page=3',cookies.owner);assert.equal(notifications.notifications.length,1);assert.equal(notifications.unread,7);assert.equal(notifications.pagination.total,7);
 const accounts=await get('app/api/accounts/route.ts','/api/accounts?page=1&search=pagination-',cookies.admin);assert.equal(accounts.pagination.total,3);assert.equal(accounts.users.length,3);assert(Number(accounts.stats.total)>=3);
 const blocked=await source('app/api/accounts/route.ts').GET(request('/api/accounts?page=1',cookies.owner));assert.equal(blocked.status,403);
 const club=await get('app/api/community/route.ts','/api/community?page=2&membersPage=2',cookies.owner);assert.equal(club.pagination.pageSize,3);assert.equal(club.membersPagination.pageSize,3);assert(club.activity.length<=3);assert(club.members.length<=3);
 const assignments=await get('app/api/studio/assignments/route.ts','/api/studio/assignments?page=1&historyPage=1',cookies.admin);assert.equal(assignments.pagination.pageSize,3);assert.equal(assignments.historyPagination.pageSize,3);
 console.log('PASS notification global unread count, account search/admin authorization, Club and Badge Studio pagination');
}finally{await pool.end();}})().catch(e=>{console.error(e);process.exitCode=1;});
