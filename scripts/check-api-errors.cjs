const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync('lib/api-request.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(require,mod,mod.exports);
const {readApi,ApiError}=mod.exports;
const stalled=async(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
(async()=>{
 assert.deepEqual(await readApi(async()=>Response.json({ok:true}),'/test'),{ok:true});
 await assert.rejects(readApi(async()=>new Response('PRIVATE DATABASE ERROR',{status:500}),'/test'),e=>e instanceof ApiError&&e.status===500&&!e.message.includes('PRIVATE'));
 await assert.rejects(readApi(async()=>Response.json({error:'Not allowed'},{status:403}),'/test'),e=>e.status===403);
 await assert.rejects(readApi(async()=>Response.json({error:'invalid_scope',error_description:'Les droits accordés ne permettent pas cette action.'},{status:403}),'/test'),e=>e.status===403&&e.message.startsWith('Les droits'));
 await assert.rejects(readApi(async()=>Response.json({error:'temporarily_unavailable',error_description:'PRIVATE SQL ERROR'},{status:503}),'/test'),e=>e.status===503&&!e.message.includes('PRIVATE'));
 await assert.rejects(readApi(async()=>new Response('<html>broken</html>'),'/test'),e=>e.status===502);
 await assert.rejects(readApi(async()=>{throw TypeError('Network');},'/test'),e=>e.status===0);
 const hold=setTimeout(()=>{},1000);
 await assert.rejects(readApi(stalled,'/test',{},25),e=>e.status===408);
 await assert.rejects(readApi(stalled,'/test',{method:'POST'},25),e=>e.status===408&&e.message.includes('action'));
 const c=new AbortController();const pending=readApi(stalled,'/test',{signal:c.signal});c.abort();await assert.rejects(pending,e=>e.name==='AbortError');clearTimeout(hold);
 console.log('PASS API failure handling: success, sanitized 500, forbidden, invalid JSON, network, GET/POST timeouts and intentional cancellation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
