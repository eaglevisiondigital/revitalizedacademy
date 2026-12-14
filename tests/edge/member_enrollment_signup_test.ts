import { createHandler } from '../../supabase/functions/member-enrollment-signup/handler.ts';
import assert from 'node:assert/strict';

const origin='https://revitalizedacademy.com', email='adult@example.invalid', password='fixture-only';
const enroll='a'.repeat(64), token='test-confirmation';
function withConfig(run:()=>Promise<void>){
  return async()=>{
    const get=Deno.env.get;
    Deno.env.get=(name:string)=>new Map([
      ['RVA_ENVIRONMENT','production'],['RVA_APP_ORIGIN',origin],
      ['SUPABASE_URL','https://voalfpxiyznnqfcqcymd.supabase.co'],
    ]).get(name);
    try{await run();}finally{Deno.env.get=get;}
  };
}
function request(body:unknown,site=origin){
  return new Request(origin,{method:'POST',headers:{origin:site,'content-type':'application/json'},body:JSON.stringify(body)});
}

Deno.test('signup requires an invitation and the allowed origin before contacting Auth',withConfig(async()=>{
  const deny=async()=>{throw Error('unexpected provider call');};
  const invoke=createHandler({reserve:deny,generate:deny,mail:deny});
  for(const args of [{},{enroll:'short'},{invite:enroll,enroll},{enroll,password:'short'},{enroll,email:'bad'}]){
    assert.equal((await invoke(request({email,password,...args}))).status,400);
  }
  assert.equal((await invoke(request({email,password,enroll},'https://foreign.invalid'))).status,403);
}));

for(const secondary of [false,true])Deno.test('branded confirmation preserves the correct signing role '+secondary,withConfig(async()=>{
  let message='';
  const invoke=createHandler({
    reserve:async(address,digest,other)=>{
      assert.equal(address,email);assert.equal(other,secondary);assert.notEqual(digest,enroll);
      assert.match(digest,/^[0-9a-f]{64}$/);return true;
    },
    generate:async(address,secret)=>{assert.equal(address,email);assert.equal(secret,password);return token;},
    mail:async(address,body)=>{
      assert.equal(address,email);
      assert.match(body.subject,/ReVitalized Academy/);
      assert(body.html.includes(origin+'/assets/images/revitalized-logo-dark-approved-v69.png'));
      assert(body.html.includes(origin+'/member/onboarding/#confirm='+token));
      assert(!body.html.includes('outside.invalid'));
      assert.equal(body.text.includes('&invite='+enroll),secondary);
      assert.equal(body.text.includes('&enroll='+enroll),!secondary);
      assert(!body.text.includes(password));
      const target=new URL(body.text.split('\n')[3]);
      assert.equal(target.search,'');assert(!target.pathname.includes(enroll));
      message=body.html;
    },
  });
  const result=await invoke(request({email:email.toUpperCase(),password,redirect:'https://outside.invalid',
    ...(secondary?{invite:enroll}:{enroll})}));
  assert.deepEqual(await result.json(),{ok:true});assert(message.includes('Confirm My Email'));
}));

Deno.test('ineligible, duplicate and delivery failures never disclose the password, token or provider response',withConfig(async()=>{
  for(const state of ['ineligible','duplicate','unavailable']){
    let generated=false,mailed=false;
    const invoke=createHandler({
      reserve:async()=>state!=='ineligible',
      generate:async()=>{generated=true;return state==='duplicate'?null:token;},
      mail:async()=>{mailed=true;throw Error('provider '+password+token);},
    });
    const res=await invoke(request({email,password,enroll}));
    assert.equal(generated,state!=='ineligible');assert.equal(mailed,state==='unavailable');
    assert.equal(res.status,mailed?503:200);assert.deepEqual(await res.json(),{ok:!mailed});
  }
}));
