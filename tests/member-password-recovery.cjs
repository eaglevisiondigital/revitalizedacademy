const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');

const repoRoot=path.resolve(__dirname,'..');
const assetRoot=process.env.RVA_MEMBER_ASSET_ROOT?path.resolve(process.env.RVA_MEMBER_ASSET_ROOT):repoRoot;
const html=fs.readFileSync(path.join(assetRoot,'member/index.html'),'utf8');
const source=fs.readFileSync(path.join(assetRoot,'member/onboarding/onboarding.js'),'utf8');
const reset=fs.readFileSync(path.join(assetRoot,'member/password-reset.html'),'utf8');
const {createHandler}=require('../supabase/functions/member-password-reset/handler.ts');
const manifest=require(path.join(repoRoot,'config/public-files.json'));

test('member login exposes branded non-enumerating password recovery',()=>{
  assert.match(html,/id="open-recovery"[^>]*>Forgot Your Password\?/);
  assert.match(html,/id="recovery-panel"[^>]*hidden/);
  assert.match(html,/Email My Reset Link/);
  assert.match(html,/id="recovery-confirmation"[^>]*hidden/);
  assert.match(html,/Check your email/);
  assert.match(html,/If that email belongs to an eligible member account/);
  assert.doesNotMatch(source,/auth\.resetPasswordForEmail/);
});

test('member recovery toggles cleanly and sends only the entered email',async t=>{
  const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://synthetic.invalid/member/'});
  t.after(()=>dom.window.close());
  const w=dom.window, get=id=>w.document.getElementById(id);
  const calls=[];
  const auth={getUser:async()=>({data:{user:null}}),onAuthStateChange:()=>{}};
  w.RVA_ENV={supabaseUrl:'https://synthetic.invalid',supabaseKey:'synthetic'};
  w.supabase={createClient:()=>({auth,functions:{invoke:async(name,options)=>{
    calls.push({name,options});
    return {data:{ok:true}};
  }}})};
  w.eval(source);
  await new Promise(resolve=>setImmediate(resolve));
  get('email').value='MEMBER@EXAMPLE.INVALID';
  get('open-recovery').click();
  assert(get('auth-panel').hidden && !get('recovery-panel').hidden);
  assert.equal(get('recovery-email').value,'MEMBER@EXAMPLE.INVALID');
  get('recovery-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(JSON.stringify(calls),JSON.stringify([{name:'member-password-reset',options:{body:{email:'member@example.invalid'}}}]));
  assert.match(get('recovery-confirmation').textContent,/eligible member account/);
  assert(get('recovery-panel').hidden && !get('recovery-confirmation').hidden);
  get('recovery-confirmation-back').click();
  assert(!get('auth-panel').hidden && get('recovery-confirmation').hidden);
});

test('member reset page exchanges and scrubs the one-time recovery credential',()=>{
  assert(manifest.includes('member/password-reset.html'));
  assert.match(reset,/name="referrer" content="no-referrer"/);
  assert.match(reset,/persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"rva-member-password-recovery"/);
  assert.match(reset,/history\.replaceState\(\{\},document\.title,location\.pathname\);[\s\S]*verifyButton\.addEventListener\("click"[\s\S]*client\.auth\.verifyOtp/);
  assert.match(reset,/verifyOtp\(\{token_hash:tokenHash,type:"recovery"\}\)/);
  assert.doesNotMatch(reset,/auth\.getSession\(\)/);
  assert.match(reset,/auth\.updateUser\(\{password\}\)/);
  assert.match(reset,/location\.replace\("\/member\/"\)/);
  assert.doesNotMatch(reset,/staff_invite|complete_my_staff_invitation/);
});

test('the production recovery handler refuses non-production bindings before any lookup',async t=>{
  const old=global.Deno;
  t.after(()=>{if(old) global.Deno=old; else delete global.Deno;});
  const env={RVA_APP_ORIGIN:'https://beta.revitalizedacademy.com',RVA_ENVIRONMENT:'staging',
    RVA_PAYMENT_MODE:'synthetic',SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co'};
  global.Deno={env:{get:name=>env[name]}};
  let lookups=0;
  const handler=createHandler({begin:async()=>{lookups++;}});
  const response=await handler(new Request('https://synthetic.invalid/',{
    method:'POST',headers:{origin:env.RVA_APP_ORIGIN},body:JSON.stringify({email:'member@example.invalid'})
  }));
  assert.equal(response.status,503);
  assert.equal(lookups,0);
  assert.doesNotMatch(await response.text(),/token_hash|member@example/);
});
