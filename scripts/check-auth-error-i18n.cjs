const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {load,root}=require('./lib/load-typescript.cjs');
const {translate}=load(path.join(root,'lib/translations/index.ts'));
let authenticated=false,duplicate=null,verificationLanguage=null;
const mocks={
 '@/lib/auth/error-response':load(path.join(root,'lib/auth/error-response.ts')),
 '@/lib/mcp-localization':load(path.join(root,'lib/mcp-localization.ts')),
 '@/lib/public-routes':load(path.join(root,'lib/public-routes.ts')),
 '@/lib/request-origin':{isSameOrigin:req=>req.headers.get('origin')==='https://axly.test',requestOrigin:()=> 'https://axly.test',publicUrl:p=>'https://axly.test'+p},
 '@/lib/auth/internal':{authenticate:async()=>authenticated?{sub:'fixture',email:'fixture@example.invalid',name:'Fixture'}:null,createUser:async()=>{if(duplicate)throw duplicate;},ensureInternalAuth:async()=>{},tokenHash:()=> 'fixture'},
 '@/lib/auth/session-policy':{sessionPolicy:()=>({absolute:600})},
 '@/lib/auth/session':{signSession:async()=> 'fixture-session',SESSION_COOKIE:'app_session'},
 '@/lib/logger':{logger:{warn(){},info(){}},requestFields:()=>({})},
 '@/lib/db':{getIdentityPool:()=>({query:async()=>({rows:[{n:1}]})})},
 '@/lib/auth/security':{requestAccountLink:async(_purpose,_email,_limit,lang)=>{verificationLanguage=lang;return true;}},
};
function compile(file){const module={exports:{}};const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',code)(name=>name in mocks?mocks[name]:require(name),module,module.exports);return module.exports;}
const login=compile('app/api/auth/login/route.ts'),register=compile('app/api/auth/register/route.ts'),logout=compile('app/api/auth/logout/route.ts');
function req(lang,body={},headers={},route='login') {return new Request('https://axly.test/api/auth/'+route,{method:'POST',headers:{origin:'https://axly.test','content-type':'application/json',...(lang?{cookie:'axly-lang='+lang}:{}),...headers},body:typeof body==='string'?body:JSON.stringify(body)});}
async function error(response,lang,status,key){assert.equal(response.status,status);assert.equal(response.headers.get('content-language'),lang);assert(response.headers.get('cache-control').includes('no-store'));assert.equal((await response.json()).error,translate(lang,key));}
(async()=>{
 for(const lang of ['fr','en']){
  for(const route of [login,register]){
   await error(await route.POST(req(lang,{}, {origin:'https://other.test'})),lang,403,'auth.errors.origin');
   await error(await route.POST(req(lang,{}, {'content-length':'8193'})),lang,413,'auth.errors.payload');
   await error(await route.POST(req(lang,'{')),lang,400,'auth.errors.request');
  }
  await error(await login.POST(req(lang,{})),lang,400,'auth.errors.credentials');
  await error(await login.POST(req(lang,{email:'fixture@example.invalid',password:'Wrong credentials'})),lang,401,'auth.errors.denied');
  await error(await register.POST(req(lang,{})),lang,400,'auth.errors.registration');
  for(const reason of [{code:'23505'},{errcode:2067},{errcode:1555}]){
   duplicate=reason;await error(await register.POST(req(lang,{name:'Fixture user',email:'fixture@example.invalid',password:'FixturePassword123!'})),lang,409,'auth.errors.creation');
  }
  duplicate=null;
  assert.equal((await register.POST(req(lang,{name:'Fixture user',email:'fixture@example.invalid',password:'FixturePassword123!'}))).status,201);
  assert.equal(verificationLanguage,lang);
  await error(await logout.POST(req(lang,{}, {origin:'https://other.test'})),lang,403,'auth.errors.origin');
 }
 await error(await login.POST(req(null,{})), 'en',400,'auth.errors.credentials');
 await error(await login.POST(req(null,{}, {'accept-language':'es, fr;q=0.9, en;q=0.5'})), 'fr',400,'auth.errors.credentials');
 await error(await login.POST(req('en',{}, {'accept-language':'fr'})), 'en',400,'auth.errors.credentials');
 await error(await login.POST(req('fr',{}, {'accept-language':'en'})), 'fr',400,'auth.errors.credentials');
 authenticated=true;const success=await login.POST(req('en',{email:'fixture@example.invalid',password:'FixturePassword123!'}));assert.equal(success.status,200);assert(success.headers.get('set-cookie').includes('HttpOnly'));
 console.log('PASS auth errors: FR/EN validation, malformed JSON, size/origin protection, generic denied/duplicate errors, cookie priority, default English and unchanged success/session behavior. No real users or emails.');
})().catch(error=>{console.error(error);process.exit(1);});
