import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createClient} from '@supabase/supabase-js';
import {eligible} from '../supabase/functions/member-enrollment-signup/eligibility.ts';
import {createHandler as privateInvitation} from '../supabase/functions/client-lifecycle-delivery/handler.ts';
import {scheduledDelivery} from '../supabase/functions/notification-delivery/scheduled.ts';
import proof from '../scripts/backend/notification-proof.cjs';

const recipient = 'member@example.invalid';
function fixture(t) {
  const config = {
    RVA_ENVIRONMENT:'local', RVA_APP_ORIGIN:'http://127.0.0.1:3000', RVA_PAYMENT_MODE:'synthetic',
    SUPABASE_URL:'http://127.0.0.1:54321', RVA_SYNTHETIC_EMAIL_ALLOWLIST:recipient,
    RVA_NOTIFICATION_SCHEDULE_ENABLED:'true', REVITALIZED_EMAIL_FROM:'sender@example.invalid',
    RESEND_API_KEY:'test-only',
  };
  globalThis.Deno = {env:{get:key=>config[key]}};
  t.after(()=>delete globalThis.Deno);
  const ticket = randomUUID();
  const job = {id:randomUUID(), lease_id:randomUUID(), recipient, subject:'Agreement completed',body:'Synthetic TEST contract'};
  const seen = [], acknowledgments = [];
  const deps = {
    async claim(value) {
      if (value !== ticket || seen.length) return null;
      seen.push(value);
      return [job];
    },
    async finish(...args) { acknowledgments.push(args); return true; },
    async fetcher(){ throw Error('No external transport'); },
  };
  const run = (changes={})=>scheduledDelivery({action:'scheduled',ticket,...changes},deps);
  return {job,config,deps,run,seen,acknowledgments};
}

test('the isolated proof emits no network transport or live data references',()=>{
  assert.doesNotMatch(proof.setup, /\b(?:net|vault|auth|private|public)\.|https?:\/\//i);
  assert.match(proof.setup,/cron\.schedule\('rva-test-31170207-notification-delivery'/);
  assert.match(proof.setup,/insert into \w+\.simulated_mailbox/);
  assert.match(proof.setup,/set status='signed'/);
  assert.doesNotMatch(proof.setup,/^select \w+\.notification_dispatch_tick\(\)/m);
  assert.match(proof.cleanup,/cron\.unschedule/);
});

test('one-use wake reaches the real Edge mail worker with a loopback-only provider', async t=>{
  const f=fixture(t), captured=[];
  const server=createServer(async (req,res)=>{
    let raw='';
    for await(const chunk of req) raw+=chunk;
    captured.push({method:req.method, key:req.headers['idempotency-key'],message:JSON.parse(raw)});
    res.writeHead(200,{'Content-Type':'application/json'}).end('{"id":"simulated:loopback"}');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  f.deps.fetcher=(url,opts)=>{
    assert.equal(url,'https://api.resend.com/emails');
    return fetch('http://127.0.0.1:'+server.address().port+'/',opts);
  };
  const attempts=await Promise.all([f.run(),f.run()]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[204,403]);
  assert.deepEqual(captured,[{method:'POST',key:'revitalized-notification-'+f.job.id,message:{
    from:'sender@example.invalid',to:[recipient],subject:'Agreement completed',text:'Synthetic TEST contract',
  }}]);
  assert.deepEqual(f.acknowledgments,[[f.job.id,f.job.lease_id,'simulated:loopback']]);
});

test('disabled switch, malformed requests and unknown tickets cannot claim jobs',async t=>{
  const f=fixture(t);
  for(const changes of [{ticket:null},{ticket:randomUUID()},{action:'process'},{limit:100},{recipient}])
    assert.equal((await f.run(changes)).status,403);
  delete f.config.RVA_NOTIFICATION_SCHEDULE_ENABLED;
  assert.equal((await f.run()).status,503);
  assert.deepEqual(f.seen,[]);
  assert.deepEqual(f.acknowledgments,[]);
});

test('missing acceptance, rate limits and network failure do not mark a job sent',async t=>{
  for(const response of [()=>Response.json({}),()=>Response.json({}, {status:429}),
    ()=>Response.json({}, {status:500}),()=>{throw Error('Connection failed');}]){
    const f=fixture(t);
    f.deps.fetcher=response;
    assert.equal((await f.run()).status,502);
    assert.deepEqual(f.acknowledgments,[]);
  }
});

test('a permanent provider rejection records failure and staging refuses non-fixtures',async t=>{
  const f=fixture(t);
  f.deps.fetcher=()=>Response.json({}, {status:422});
  assert.equal((await f.run()).status,502);
  assert.deepEqual(f.acknowledgments,[[f.job.id,f.job.lease_id,null]]);
  const second=fixture(t);
  second.job.recipient='different@example.invalid';
  let sends=0;
  second.deps.fetcher=()=>{sends++;return Response.json({id:'wrong'});};
  assert.equal((await second.run()).status,502);
  assert.equal(sends,0);
  assert.deepEqual(second.acknowledgments,[]);
});

test('a signed agreement alone cannot reissue the original account signup invitation', async t=>{
  const {config}=fixture(t);
  const created_at='2026-12-30T12:00:00.000Z';
  const rows={
    journey_access_links:{contact_id:'contact',journey_id:'journey',created_at},
    contacts:{email:recipient},client_access:{membership_id:'membership',needs_onboarding_claim:true},
    notification_delivery_jobs:{recipient,client_agreement_id:'agreement'},
    client_memberships:{activation_id:'activation'},journey_enrollment_activations:{id:'activation'},
    client_agreements:{activation_id:'activation',status:'signed'},
  };
  const db=createClient(config.SUPABASE_URL,'synthetic',{global:{fetch:async input=>{
    const url=new URL(input);
    assert.equal(url.origin,config.SUPABASE_URL);
    const table=url.pathname.split('/').pop();
    const filters=url.searchParams;
    if(table==='client_agreements'){
      if(filters.get('sent_at')==='gt.'+created_at)return Response.json([]);
      if(!filters.get('status').includes(rows[table].status))return Response.json([]);
    }
    return Response.json([rows[table]]);
  }}});
  assert.equal(await eligible(db,recipient,'synthetic',false,true),false);
  rows.client_agreements.status='sent';
  assert.equal(await eligible(db,recipient,'synthetic',false,true),true);
  let invoked=false;
  const handler=privateInvitation({user:async()=>{invoked=true;return null;}});
  const response=await handler(new Request(config.RVA_APP_ORIGIN,{method:'POST',headers:{origin:config.RVA_APP_ORIGIN}}));
  assert.equal(response.status,503);
  assert.equal(invoked,false);
});
