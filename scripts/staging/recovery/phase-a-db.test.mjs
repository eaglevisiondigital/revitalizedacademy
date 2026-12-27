// PGBIN=/path/to/postgresql/17/bin node --test scripts/staging/recovery/phase-a-db.test.mjs
// Every row is fabricated in this process's private Unix-socket cluster.
// No HTTP, network extensions, external database URL, actual clock job or sender.
import test, {after, before, beforeEach, afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import pg from 'pg';

const root = mkdtempSync('/tmp/rva456-');
const bin = process.env.PGBIN || '/usr/lib/postgresql/17/bin';
const cluster = join(root,'data');
const run = (name,...args) => execFileSync(join(bin,name),args,{
  cwd:root, env:{PATH:'/usr/bin:/bin',LC_ALL:'C',HOME:root}, encoding:'utf8',
});
const db = new pg.Client({host:root,port:5432,database:'postgres',user:'postgres',ssl:false});
const sql = (query,args) => db.query(query,args);
const value = async (expr,args) => (await sql('select '+expr+' as value',args)).rows[0].value;
const source = file => readFileSync(new URL(file,import.meta.url),'utf8');
const overlay = source('phase-a.sql');
const project = 'nqijwrtgnivvkocwqkmh';
const build = {exercise_id:randomUUID(),head:'b'.repeat(40),deploy:'a'.repeat(24)};
const scope = op => ({...build,op,request_id:randomUUID()});
let started = false;

before(async () => {
  assert.match(run('postgres','--version'),/PostgreSQL\) 17\./);
  run('initdb','-D',cluster,'--encoding=UTF8','--no-locale','-U','postgres','--auth-local=trust','--auth-host=reject');
  run('pg_ctl','-D',cluster,'-l',join(root,'log'),'-o',"-k "+root+" -c listen_addresses='' -c unix_socket_permissions=0700",'-w','start');
  started=true;
  await db.connect();
  assert.equal(await value("current_setting('listen_addresses')='' and inet_server_addr() is null"),true);
  await sql(`create role anon; create role authenticated; create role service_role;
    create schema cron; create table cron.job(jobname text,command text);
    set recovery26.project_ref='${project}'; set timezone='UTC';`);
  await sql(source('schema.sql'));
  await sql(source('clock.sql'));
  for(const setup of [
    '', "set app.settings.supabase_url='https://other.invalid'",
    `set app.settings.supabase_url='https://${project}.supabase.co'; set recovery26.project_ref='other'`,
    `set recovery26.project_ref='${project}'; insert into cron.job values ('rva-recovery456','offline')`,
  ]) {
    if(setup) await sql(setup);
    await assert.rejects(sql(overlay),/review_target_not_empty_or_unverified/);
    await sql('rollback');
    assert.equal(await value("to_regclass('recovery26.exercises') is null"),true);
  }
  await sql('delete from cron.job');
  await sql(overlay);
});
after(async () => {
  try {await db.end();}
  finally {
    if(started) run('pg_ctl','-D',cluster,'-m','fast','-w','stop');
    rmSync(root,{recursive:true,force:true});
  }
});
beforeEach(async () => {await sql('begin');});
afterEach(async () => {await sql('rollback');});

// The caller always sees the restricted service boundary, including on error.
// Savepoints let the same transaction check whether denied attempts changed state.
async function rpc(s,action,data={},actor=null) {
  await sql('savepoint attempt; set local role service_role');
  try {
    const result=await value('public.rva_recovery456($1,$2,$3,$4)',[s,action,actor,data]);
    await sql('reset role; release savepoint attempt');
    return result;
  } catch(e) {
    await sql('rollback to savepoint attempt; release savepoint attempt');
    throw e;
  }
}
const denied = (call,code='P0001') => assert.rejects(call,{code});
const step = (s,name,id=null,lookup=null) => rpc(s,'authorize',{id,step:name,lookup});
async function exercise() {
  await sql(`insert into recovery26.exercises
    (id,head,deploy,starts_at,expires_at,identity_until,identity_attested,callback_isolated,enabled)
    values($1,$2,$3,now()-interval '1 minute',now()+interval '20 minutes',
      now()+interval '2 minutes',true,true,true)`,[build.exercise_id,build.head,build.deploy]);
}

test('deny legacy commands, private helpers and table access after the empty overlay',async()=>{
  assert.equal(await value(`not exists(select from pg_class where relnamespace='recovery26'::regnamespace
    and relkind='r' and not relrowsecurity)`),true);
  for(const name of ['exercises','preparations','cases','slots','sale_evidence','tick_requests','clock','accounts','permits','attempts','outbox','postings']) {
    assert.equal(await value('not exists(select from recovery26.'+name+')'),true,name);
  }
  for(const role of ['anon','authenticated','service_role']) {
    assert.equal(await value("has_schema_privilege($1,'recovery26','usage')",[role]),false);
    assert.equal(await value(`exists(select from pg_proc where pronamespace='recovery26'::regnamespace
      and has_function_privilege($1,oid,'execute'))`,[role]),false);
    for(const name of ['rva_recovery26(text,uuid,jsonb)','rva_recovery26_tick(text,text)']) {
      assert.equal(await value("has_function_privilege($1,$2,'execute')",[role,'public.'+name]),false);
    }
    assert.equal(await value("has_function_privilege($1,'public.rva_recovery456(jsonb,text,uuid,jsonb)','execute')",
      [role]),role==='service_role');
  }
  await denied(rpc(scope('identity'),'identity'),'P0002');
});

test('deny unpinned, future, expired, unverified, disabled or stopped exercises',async()=>{
  await exercise();
  const s=scope('identity');
  await denied(rpc({...s,exercise_id:randomUUID()},'identity'),'P0002');
  for(const mismatch of [{head:'c'.repeat(40)},{deploy:'c'.repeat(24)},
    {op:'fields'},{request_id:null},{extra:true}]) await denied(rpc({...s,...mismatch},'identity'));
  for(const change of ['enabled=false','stopped_at=now()',"starts_at=now()+interval '5 seconds'",
    "expires_at=now()-interval '5 seconds'","identity_until=now()-interval '5 seconds'",
    'identity_until=null',"identity_until=expires_at+interval '1 minute'",'identity_attested=false']) {
    await sql('savepoint fixture; update recovery26.exercises set '+change);
    await denied(rpc(s,'identity'));
    await sql('rollback to savepoint fixture; release savepoint fixture');
  }
  assert.equal(await value('(select identity_request is null from recovery26.exercises)'),true);
  await sql('update recovery26.config set enabled=false');
  await denied(rpc(s,'identity'));
});

test('deny out-of-order identity checks, crossing requests, replays and transaction escalation',async()=>{
  await exercise();
  const s=scope('identity');
  await denied(step(s,'test_mode_status'));
  await denied(rpc(s,'identity_finish'));
  assert.equal(await rpc(s,'identity'),true);
  await denied(rpc(s,'identity'));
  await denied(rpc(scope('identity'),'identity'));
  await denied(step(s,'profile'));
  await denied(step(scope('identity'),'test_mode_status'));
  assert.equal(await step(s,'test_mode_status'),true);
  await denied(step(s,'test_mode_status'));
  await denied(step(s,'sale'));
  await denied(rpc(s,'identity_finish'));
  await sql("update recovery26.exercises set identity_until=now()-interval '1 second'");
  await denied(step(s,'profile'));
  assert.equal(await value('(select verified_at is null from recovery26.exercises)'),true);
});

// Fabricate only the database state of an unresolved attempt. No validate,
// charge or approval function is ever invoked to create these rows.
async function pending() {
  await exercise();
  const member=randomUUID(), tick=scope('tick'), id=randomUUID(), card=randomUUID();
  await sql(`update recovery26.exercises set identity_request=gen_random_uuid(),identity_stage='verified',
    verified_at=now()-interval '50 seconds'`);
  await sql("insert into recovery26.accounts(member,first_due,day_seconds) values($1,now()-interval '10 seconds',60)",[member]);
  await sql("insert into recovery26.actors values($1,$1,'member',true),($2,$1,'staff',true)",[member,randomUUID()]);
  const invoice=(await sql("insert into recovery26.invoices(member,cycle,due_at) values($1,2,now()-interval '10 seconds') returning id",[member])).rows[0].id;
  await sql("update recovery26.invoices set arm_until=now()+interval '10 minutes'");
  await sql(`insert into recovery26.cases(exercise_id,label,member,invoice_id,enabled,payment_consent_at,
      decline_fixture_confirmed,clock_until) values($1,'B',$2,$3,true,now()-interval '35 seconds',
      true,now()+interval '11 minutes')`,[build.exercise_id,member,invoice]);
  await sql(`insert into recovery26.replacements
    (id,invoice_id,member,request_id,base_version,consent_at,expires_at,status)
    values($1,$2,$3,gen_random_uuid(),0,now()-interval '30 seconds',now()+interval '1 minute','success')`,
    [card,invoice,member]);
  await sql(`insert into recovery26.cards
    values($1,1,$2,'offline-vault','7001','0000',date_trunc('month',now()+interval '1 year'))`,[member,card]);
  await sql(`insert into recovery26.slots(exercise_id,invoice_id,slot,actor,version,expires_at,
    request_id,claim_id,claimed_at,claim_until,stage,transaction_id)
    values($1,$2,'replace0',$3,0,now()+interval '5 minutes',gen_random_uuid(),$4,now()-interval '25 seconds',
      now()+interval '1 minute','finished','7001'),
      ($1,$2,'day0',null,1,now()+interval '5 minutes',$5,$6,now()-interval '3 seconds',
      now()+interval '1 minute','transaction','7002')`,[build.exercise_id,invoice,member,card,tick.request_id,id]);
  await sql(`with permit as (
    insert into recovery26.permits(invoice_id,member,version,kind,slot,approved_at,expires_at)
    values($1,$2,1,'auto',0,now()-interval '15 seconds',now()+interval '5 minutes') returning id)
    insert into recovery26.attempts(id,invoice_id,member,version,permit_id,started_at)
    select $3,$1,$2,1,id,now()-interval '3 seconds' from permit`,[invoice,member,id]);
  await sql('insert into recovery26.sale_evidence(claim_id) values($1)',[id]);
  await sql(`insert into recovery26.clock(deploy,expires_at,ticket,ticket_expires,invoice_id)
    values($1,now()+interval '10 minutes',sha256(convert_to('offline','UTF8')),now()+interval '20 seconds',$2)`,
    [build.deploy,invoice]);
  await sql(`insert into recovery26.tick_requests(request_id,invoice_id,expires_at,selected,claimed)
    values($1,$2,now()+interval '20 seconds',true,true)`,[tick.request_id,invoice]);
  const evidence={id,status:'declined',code:'202',transaction_id:'7002',amount_cents:9900,currency:'CAD'};
  const readback={...evidence,category:'soft',linked:true,query_verified:true};
  const event={...evidence,event_id:randomUUID(),merchant:'1376550',processor:'ccprocessora',
    signed_at:new Date().toISOString()};
  return {
    id, tick, member, invoice,
    event: patch => rpc(scope('webhook'),'webhook',{...event,...patch}),
    query: patch => rpc(tick,'finish',{...readback,...patch}),
  };
}

async function stillHeld(status='processing') {
  assert.equal(await value('(select status from recovery26.attempts)'),status);
  assert.equal(await value('(select frozen from recovery26.sale_evidence)'),status==='unknown');
  assert.equal(await value(`(select posted_at is null from recovery26.sale_evidence)
    and (select locked and next_day=0 and state='current' from recovery26.current_cycle)
    and not exists(select from recovery26.eligible)
    and not exists(select from recovery26.postings)
    and not exists(select from recovery26.outbox)`),true);
}

test('deny a second transaction, switched request, reused validation reference or incomplete linkage',async()=>{
  const f=await pending();
  await denied(step(f.tick,'sale',f.id));
  await denied(step(f.tick,'transaction',f.id,'7002'));
  await denied(step(scope('tick'),'transaction',f.id,'7002'),'P0002');
  await denied(rpc(f.tick,'claim',{kind:'auto',invoice_id:f.invoice,prior_decline:null}));
  for(const bad of [{linked:null},{linked:false},{query_verified:'true'},{query_verified:false},
    {transaction_id:'7001'},{transaction_id:'7003'},{currency:'USD'},{amount_cents:'9900'}]) {
    await denied(f.query(bad));
  }
  for(const bad of [{code:'100'},{processor:'ccprocessorb'},{merchant:'other'},{signed_at:'2000-01-01T00:00:00Z'},
    {signed_at:'2099-01-01T00:00:00Z'},{currency:'USD'},{amount_cents:1}]) await denied(f.event(bad));
  assert.equal(await value('(select event_id is null and query_result is null from recovery26.sale_evidence)'),true);
  await stillHeld();
});

for(const first of ['event','query']) {
  test('deny duplicate '+first+', posting on one source and conflicting second evidence',async()=>{
    const f=await pending();
    const other=first==='event'?'query':'event';
    const result=await f[first]();
    assert.equal(result.pending,true);
    await denied(f[first]());
    await stillHeld();
    // Both halves look retryable in isolation. The disagreement must make
    // the attempt unknown, with no retry, receipt, paid posting or mail.
    assert.equal((await f[other]({code:'264'})).ok,false);
    await stillHeld('unknown');
    await denied(f[other]());
    await denied(f[first]());
    await stillHeld('unknown');
  });
}

test('deny different transaction IDs even when the order, account, amount and status agree',async()=>{
  const f=await pending();
  assert.equal((await f.query()).pending,true);
  assert.equal((await f.event({transaction_id:'7003'})).ok,false);
  await stillHeld('unknown');
});

test('deny proceeding after a stop and retain the unresolved claim while revoking slots and clock',async()=>{
  const f=await pending();
  await value('recovery26.stop_exercise($1)',[build.exercise_id]);
  for(const table of ['slots','permits']) {
    assert.equal(await value('(select bool_and(revoked) from recovery26.'+table+')'),true);
  }
  assert.equal(await value(`(select stopped_at is not null and not enabled from recovery26.exercises)
    and (select not enabled and clock_until is null from recovery26.cases)
    and (select ticket is null and ticket_expires is null and expires_at<=clock_timestamp() from recovery26.clock)
    and not recovery26.clock_allowed($1)`,[build.deploy]),true);
  await denied(f.query());
  await denied(f.event());
  await denied(rpc(scope('status'),'status',{},f.member));
  await stillHeld();
});

test('deny stale approval, withdrawn consent and mismatched replacement on both incoming paths',async()=>{
  const f=await pending();
  for(const invalid of [
    'exercises set callback_isolated=false','cases set payment_consent_at=null',
    'cases set decline_fixture_confirmed=false','accounts set manual_hold=true',
    'accounts set agreement_current=false','accounts set mandate_active=false',
    'permits set revoked=true',"slots set claim_until=now()-interval '1 second' where slot='day0'",
    "slots set transaction_id='7003' where slot='replace0'",
    "slots set revoked=true where slot='day0'",
  ]) {
    await sql('savepoint revoke; update recovery26.'+invalid);
    await denied(f.event());
    await denied(f.query());
    await sql('rollback to savepoint revoke; release savepoint revoke');
  }
  await stillHeld();
});

test('deny job release on a worker request or for an unreconciled attempt even with a selected job',async()=>{
  const f=await pending();
  await denied(rpc(f.tick,'mail_select'));
  await denied(rpc(scope('deliver'),'mail_select'),'P0002');
  await sql(`with queued as (
    insert into recovery26.outbox(invoice_id,member,version,attempt_id,kind,queued_at)
    values($1,$2,1,$3,'failure',now()) returning id)
    insert into recovery26.slots(exercise_id,invoice_id,slot,version,job_id,expires_at)
    select $4,$1,'mail_day0',1,id,now()+interval '1 minute' from queued`,
    [f.invoice,f.member,f.id,build.exercise_id]);
  await denied(rpc(scope('deliver'),'mail_select'),'P0002');
  await denied(rpc(scope('deliver'),'mail_claim'),'P0002');
  assert.equal(await value(`(select status='queued' and claimed_at is null from recovery26.outbox)
    and (select request_id is null from recovery26.slots where slot='mail_day0')`),true);
});

test('deny unapproved, expired or already consumed case preparation without creating an account',async()=>{
  await exercise();
  await sql("update recovery26.exercises set identity_stage='verified',verified_at=now()");
  await sql(`insert into recovery26.preparations(exercise_id,label,member,due_at,expires_at)
    values($1,'A',gen_random_uuid(),now(),now()+interval '1 minute')`,[build.exercise_id]);
  for(const change of ["enabled=false","enabled=true,expires_at=now()","enabled=true,consumed_at=now()"]) {
    await sql('savepoint preparation; update recovery26.preparations set '+change);
    await denied(value("recovery26.prepare_case($1,'A')",[build.exercise_id]));
    await sql('rollback to savepoint preparation; release savepoint preparation');
  }
  assert.equal(await value('not exists(select from recovery26.accounts)'),true);
});

test('deny missing, wrong, revoked and already claimed card permissions before validation',async()=>{
  await exercise();
  const member=randomUUID(),invoice=randomUUID();
  await sql("update recovery26.exercises set identity_stage='verified',verified_at=now()");
  await sql("insert into recovery26.accounts(member,first_due,day_seconds) values($1,now(),60)",[member]);
  await sql("insert into recovery26.actors values($1,$1,'member',true)",[member]);
  await sql("insert into recovery26.invoices(id,member,cycle,due_at) values($1,$2,2,now())",[invoice,member]);
  await sql(`insert into recovery26.cases(exercise_id,label,member,invoice_id,enabled)
    values($1,'A',$2,$3,true)`,[build.exercise_id,member,invoice]);
  const field=scope('fields');
  await denied(rpc(field,'fields',{},member),'P0002');
  await sql(`insert into recovery26.slots(exercise_id,invoice_id,slot,actor,version,expires_at)
    values($1,$2,'fields0',$3,0,now()+interval '1 minute'),
          ($1,$2,'replace0',$3,0,now()+interval '1 minute')`,[build.exercise_id,invoice,member]);
  for(const invalid of ['revoked=true','expires_at=now()','actor=null','version=1','request_id=gen_random_uuid()']) {
    await sql('savepoint held; update recovery26.slots set '+invalid);
    await denied(rpc(field,'fields',{},member));
    await sql('rollback to savepoint held; release savepoint held');
  }
  const data={consent:true,version:0,request_id:randomUUID()};
  await denied(rpc(scope('replace'),'replace_claim',data,member));
  // Spend the reservation only, never release a widget or perform a validation.
  assert.equal(await rpc(field,'fields',{},member),true);
  await denied(rpc(field,'fields',{},member));
  await denied(rpc(scope('fields'),'fields',{},member));
  await denied(rpc(field,'authorize',{id:null,step:'fields',lookup:null},member));
  await denied(rpc(scope('replace'),'replace_claim',data,member));
  assert.equal(await value('not exists(select from recovery26.replacements)'),true);
});

test('deny repeat sale authorizations, a stale ticket and the wrong order before any I/O', async()=>{
  const f=await pending();
  for(const invalidate of ["slots set revoked=true where slot='day0'",
    "tick_requests set expires_at=now()", "tick_requests set claimed=false",
    "permits set revoked=true", "accounts set active=false", "cases set clock_until=now()"]){
    await sql("savepoint revoked; update recovery26.slots set stage='profile',transaction_id=null where slot='day0'");
    await sql('update recovery26.'+invalidate);
    await denied(step(f.tick,'sale',f.id));
    await sql('rollback to savepoint revoked; release savepoint revoked');
  }
  await sql("update recovery26.slots set stage='sale',transaction_id=null where slot='day0'");
  await denied(step(f.tick,'sale',f.id));
  await denied(step(f.tick,'transaction',randomUUID(),'7002'));
  await denied(step(f.tick,'transaction',f.id,'7001'));
  await denied(step(f.tick,'vault',f.id,'offline-vault'));
  await stillHeld();
});
