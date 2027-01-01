'use strict';
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {stripTypeScriptTypes}=require('node:module');
const {runInNewContext}=require('node:vm');
const assert=require('node:assert/strict');

// Exercise the staff dispatcher against a local conditional-write fixture.
// No provider or hosted API is contacted.
const source=readFileSync('supabase/functions/notification-delivery/index.ts','utf8')
  .replace(/^import .*$/gm,'');

for(const change of [{status:'cancelled'},{status:'processing'},{scheduled_for:'infinity'}]){
  test('staff dispatch skips an obsolete job after the list read '+JSON.stringify(change),async()=>{
    const channel=source.includes('.eq("channel","sms")')?'sms':'email';
    const candidate={id:'fixture-job',channel,attempt_count:0,status:'queued',
      client_agreement_id:null,signer_invitation_id:null,scheduled_for:'2000-01-01'};
    const updated={...candidate,...change};
    let handler,claims=0,external=0;
    const admin={
      auth:{getUser:async()=>({data:{user:{id:'owner'}}})},
      from(table){
        const filters=[];
        return {
          select(){return this;},
          order(){return this;},
          eq(key,value){filters.push(row=>row[key]===value);return this;},
          is(key,value){return this.eq(key,value);},
          lte(key,value){filters.push(row=>row[key]<=value);return this;},
          limit:async()=>({data:[candidate]}),
          update(values){assert.equal(values.status,'processing');claims++;return this;},
          async maybeSingle(){
            if(table==='staff_access')return {data:{role:'owner',status:'active',onboarding_status:'complete'}};
            return {data:filters.every(test=>test(updated))?updated:null};
          },
        };
      },
    };
    runInNewContext(stripTypeScriptTypes(source),{
      Deno:{env:{get:()=> JSON.stringify({default:'fixture'})},serve:fn=>{handler=fn;}},
      createClient:()=>admin,Request,Response,URL,
      fetch:async()=>{external++;throw Error('Unexpected delivery');},
    });
    const response=await handler(new Request('http://localhost/delivery',{
      method:'POST',body:JSON.stringify({action:'process'}),
    }));
    assert.equal(response.status,200);
    assert.equal((await response.json()).processed,0);
    assert.equal(claims,1);
    assert.equal(external,0);
  });
}
