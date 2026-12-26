// PGBIN=/path/to/postgresql/17/bin node --test scripts/staging/recovery/db.test.mjs
// Always creates an isolated socket-only cluster. No connection string accepted.
import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import pg from 'pg';

const root = mkdtempSync('/tmp/recovery26-');
const cluster = join(root, 'db');
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const project = 'nqijwrtgnivvkocwqkmh';
const bin = process.env.PGBIN || '/usr/lib/postgresql/17/bin';
const run = (name, ...args) => execFileSync(join(bin, name), args, {
  cwd: root, env: {PATH:'/usr/bin:/bin', LC_ALL:'C', HOME:root}, encoding:'utf8'
});
const admin = new pg.Client({host:root, port:5432, database:'postgres', user:'postgres', ssl:false});
const client = () => new pg.Client({host:root, port:5432, database:'postgres', user:'postgres', ssl:false});
const rpc = async (action, actor=null, data={}, connection=admin) => (await connection.query(
  'select public.rva_recovery26($1,$2,$3) as value', [action,actor,data])).rows[0].value;
const scalar = async (sql, args=[]) => (await admin.query('select '+sql+' as value',args)).rows[0].value;
let up = false;

before(async () => {
  assert.match(run('postgres','--version'),/PostgreSQL\) 17\./);
  run('initdb','-D',cluster,'--encoding=UTF8','--no-locale','-U','postgres','--auth-local=trust','--auth-host=reject');
  run('pg_ctl','-D',cluster,'-l',join(root,'server.log'),'-o',"-k "+root+" -c listen_addresses='' -c unix_socket_permissions=0700",'-w','start');
  up = true;
  await admin.connect();
  await admin.query('create role service_role; create role anon; create role authenticated;');
  await assert.rejects(admin.query(schema), /wrong_recovery_target/);
  await admin.query("begin; set local recovery26.project_ref='"+project+"';"+schema+readFileSync(new URL('./clock.sql',import.meta.url),'utf8')+"commit;");
  // Exercise the two rollback-only evidence scripts under the real clock first.
  await admin.query("create schema cron; create table cron.job(jobname text);");
  for (const proof of ['continuity-proof.sql','rollback-proof.sql']) {
    await admin.query(readFileSync(new URL('./'+proof, import.meta.url), 'utf8'));
    assert.equal(await scalar('(select count(*)::int from recovery26.accounts)'),0);
  }
  // Clock substitution is private to the disposable cluster and unavailable
  // through the RPC or the original installer.
  await admin.query(`
    create table fixture_clock (t timestamptz);
    insert into fixture_clock values('2027-01-31 12:00:00Z');
    create or replace function recovery26.wall_time() returns timestamptz language sql volatile
      set search_path='' as $$select t from public.fixture_clock$$;
  `);
});
after(async () => {
  await admin.end();
  if (up) run('pg_ctl','-D',cluster,'-m','fast','-w','stop');
  rmSync(root,{recursive:true,force:true});
});

let i = 1000000;
const tick = seconds => admin.query("update fixture_clock set t=t+make_interval(secs=>$1)", [seconds]);
async function fixture(accelerated=true, offset=0) {
  const member=randomUUID(), staff=randomUUID();
  const invoice=await scalar("recovery26.provision($1,$2,recovery26.wall_time()+make_interval(secs=>$3),$4)",[member,staff,offset,accelerated]);
  return {member,staff,invoice};
}
const arm = f => scalar('recovery26.arm($1)',[f.member]);
const permit = (f,kind,prior=null) => scalar('recovery26.permit($1,$2,$3)',[f.member,kind,prior]);
const replace = (f,version=0,request_id=randomUUID()) => rpc('replace_claim',f.member,{version,request_id,consent:true});
const card = (id,expiry='2032-03') => ({id,status:'success',vault_id:'fixture-'+(++i),initial_transaction:String(++i),last4:'5678',expiry});
const addCard = async (f,version=0,expiry) => rpc('replace_finish',null,card((await replace(f,version)).id,expiry));
const auto = f => rpc('claim',null,{kind:'auto',invoice_id:f.invoice});
const status = f => rpc('status',f.member);
const decline = (id,category='soft',code='202') => rpc('finish',null,{id,status:'declined',category,code});
const success = id => ({id,status:'success',amount_cents:9900,currency:'CAD',query_verified:true,transaction_id:String(++i)});
const action = (f,prior_decline,kind='manual') => ({kind,invoice_id:f.invoice,prior_decline});
const resend = (f,prior_decline) => rpc('resend',f.staff,{prior_decline});
const count = table => scalar('(select count(*)::int from recovery26.'+table+')');
const finishMail = async (kind) => {
  const claim=await rpc('mail_claim');
  assert.equal(claim.kind,kind);
  assert.equal(claim.recipient,'test_inbox');
  const data={id:claim.id,status:'sent',message_id:randomUUID()};
  assert.deepEqual(await rpc('mail_finish',null,data),{ok:true});
  assert.equal((await rpc('mail_finish',null,data)).duplicate,true);
  await assert.rejects(rpc('mail_finish',null,{id:claim.id,status:'unknown'}),/mail_conflict/);
  return claim;
};

test('empty install, TEST pin, RLS and RPC grants', async () => {
  assert.equal(await count('accounts'),0);
  assert.equal(await count('permits'),0);
  assert.equal(await scalar("not exists(select from pg_class where relnamespace='recovery26'::regnamespace and relkind='r' and not relrowsecurity)"),true);
  for (const role of ['anon','authenticated','service_role']) {
    assert.equal(await scalar("has_schema_privilege($1,'recovery26','usage')",[role]),false);
    assert.equal(await scalar("has_function_privilege($1,'public.rva_recovery26(text,uuid,jsonb)','execute')",[role]),role==='service_role');
    await admin.query('set role '+role);
    try {
      await assert.rejects(admin.query('select * from recovery26.accounts'),/permission denied/);
      await assert.rejects(admin.query('select recovery26.arm(gen_random_uuid())'),/permission denied/);
      if (role==='service_role') assert.equal(await rpc('due'),null);
      else await assert.rejects(rpc('due'),/permission denied/);
    } finally { await admin.query('reset role'); }
  }
  await assert.rejects(admin.query("update recovery26.config set merchant='other'"),/check constraint/);
});

test('armed TEST invoice respects original day 0, 3, 7 and one charge after replacement',async () => {
  const f=await fixture(true,5);
  await arm(f);
  await addCard(f,0,'2027-02');
  const orig=await status(f);
  assert.equal(orig.card.version,1);
  assert.equal(orig.card.expiry,'2027-02');
  assert.equal(orig.state,'current');
  assert.equal(await auto(f),null);
  assert.equal((await rpc('screen_expiry')).queued,1);
  assert.equal((await rpc('screen_expiry')).queued,0);
  await finishMail('expiry');
  await tick(5);
  assert.equal((await rpc('due')).invoice_id,f.invoice);
  let prior=null;
  for(const day of [0,3,7]) {
    const charge=await auto(f);
    assert.equal(charge.amount_cents,9900);
    assert.equal(charge.merchant,'1376550');
    assert.equal(charge.currency,'CAD');
    assert.equal(charge.prior_decline,prior);
    assert.equal(await auto(f),null);
    assert.equal((await status(f)).state,'review');
    await decline(charge.id);
    assert.equal((await decline(charge.id)).duplicate,true);
    const snapshot=await status(f);
    assert.equal(snapshot.state,day===7?'past_due':'grace');
    assert.equal(snapshot.paid_access,day<7);
    assert.equal((await rpc('paid',f.member)).paid_access,day<7);
    assert.equal(snapshot.prior_decline,charge.id);
    assert.equal(snapshot.can_recover,false);
    assert.equal((await rpc('status',f.staff)).can_retry,day<7);
    assert.equal(snapshot.history[0].status,'declined');
    assert.equal(snapshot.history[0].receipt_id,null);
    prior=charge.id;
    await finishMail(day===7?'past_due':'failure');
    if (day<7) {
      const until=(day===0?3:4)*60;
      assert.equal(Date.parse(snapshot.next_retry_at)-Date.parse(orig.due_at),(day===0?3:7)*60000);
      await tick(until-1);
      assert.equal(await auto(f),null);
      await tick(1);
    } else assert.equal(snapshot.next_retry_at,null);
  }
  await resend(f,prior);
  await assert.rejects(resend(f,prior),/resend_conflict/);
  await finishMail('resend');
  await addCard(f,1);
  assert.equal((await status(f)).paid_access,false);
  assert.equal((await status(f)).can_recover,true);
  await assert.rejects(rpc('claim',f.staff,action(f,prior)),/not_eligible/);
  const recovery=await rpc('claim',f.member,action(f,prior,'recover'));
  const paid=success(recovery.id);
  await rpc('finish',null,paid);
  assert.equal((await rpc('finish',null,paid)).duplicate,true);
  await assert.rejects(decline(recovery.id),/attempt_conflict/);
  await assert.rejects(rpc('claim',f.member,action(f,prior,'recover')),/forbidden/);
  const s=await status(f);
  assert.equal(s.paid_access,true);
  assert.equal(s.state,'current');
  assert.equal(s.history.length,4);
  assert.equal(s.history[0].receipt_id,(await finishMail('success')).receipt_id);
  assert.equal(s.history[0].invoice_id,f.invoice);
  assert.equal(s.prior_decline,null);
  assert.equal(await count('postings'),1);
  assert.equal(await rpc('mail_claim'),null);
  assert.equal(Date.parse(s.due_at),Date.parse('2027-02-28T12:00:05Z'));
  assert.doesNotMatch(JSON.stringify(s),/transaction|vault|fixture-|test_inbox/);
});

test('member and assigned staff are distinct, explicitly scoped and revocable',async () => {
  const f=await fixture(), g=await fixture();
  assert.equal((await status(f)).accelerated,true);
  assert.equal((await rpc('status',f.staff)).role,'staff');
  assert.equal((await status(g)).invoice_id,g.invoice);
  for(const denied of [
    () => rpc('status',null), () => rpc('status',randomUUID()),
    () => rpc('status',g.member,{member:f.member}), () => rpc('paid',f.staff),
    () => rpc('claim',f.member,{kind:'auto'}), () => rpc('due',f.staff),
    () => rpc('mail_claim',f.staff), () => rpc('screen_expiry',f.member),
    () => rpc('replace_claim',f.staff,{consent:true,request_id:randomUUID(),version:0}),
    () => rpc('finish',f.member,{id:randomUUID(),status:'success'}),
    () => rpc('arm',f.member), () => rpc('permit',f.staff),
    () => rpc('claim',null,{kind:'auto',amount_cents:1}), () => rpc('status',f.member,{now:'2099-01-01'})
  ]) await assert.rejects(denied,/forbidden/);
  await admin.query('update recovery26.actors set enabled=false where actor=$1',[f.staff]);
  await assert.rejects(rpc('status',f.staff),/forbidden/);
  await assert.rejects(scalar('recovery26.provision($1,$2,now())',[f.staff,g.member]),/unique/);
});

test('card replacement requires consent, a new request and a new processor credential',async () => {
  const f=await fixture();
  const request_id=randomUUID();
  for(const consent of [false,'true',null]) {
    await assert.rejects(rpc('replace_claim',f.member,{consent,version:0,request_id}),/card_conflict/);
  }
  await assert.rejects(rpc('replace_claim',f.member,{consent:true,version:0,request_id,last4:'1111'}),/forbidden/);
  const x=await replace(f,0,request_id);
  const d=card(x.id);
  await assert.rejects(replace(f),/card_conflict/);
  await assert.rejects(rpc('replace_finish',null,{...d,expiry:'2024-12'}),/bad_card/);
  await assert.rejects(rpc('replace_finish',null,{...d,expiry:'2030-13'}),/bad_card/);
  await assert.rejects(rpc('replace_finish',null,{...d,last4:'AAA'}),/check constraint/);
  await rpc('replace_finish',null,d);
  assert.equal((await rpc('replace_finish',null,d)).duplicate,true);
  await assert.rejects(replace(f,1,request_id),/card_conflict/);
  await assert.rejects(replace(f,0),/card_conflict/);
  const second=await replace(f,1);
  await assert.rejects(rpc('replace_finish',null,{...card(second.id),vault_id:d.vault_id}),/bad_card/);
  await rpc('replace_finish',null,{id:second.id,status:'declined'});
  assert.equal((await status(f)).card.version,1);
  await addCard(f,1);
  await arm(f);
  assert.equal((await auto(f)).version,2);
  await assert.rejects(replace(f,2),/card_conflict/);
});

test('manual and scheduled claims race for a single invoice, including at the day 3 boundary',async () => {
  const f=await fixture();
  await addCard(f);
  await arm(f);
  const original=await auto(f);
  await decline(original.id,'soft','264');
  await finishMail('failure');
  await assert.rejects(rpc('claim',f.staff,action(f,randomUUID())),/forbidden/);
  await assert.rejects(rpc('claim',f.member,action(f,original.id)),/forbidden/);
  await assert.rejects(rpc('claim',f.staff,{...action(f,original.id),invoice_id:randomUUID()}),/forbidden/);
  await assert.rejects(permit(f,'manual',randomUUID()),/permit_ineligible/);
  await tick(180);
  const other=client();
  await other.connect();
  try {
    await other.query('begin;set local role service_role');
    const won=await rpc('claim',f.staff,action(f,original.id),other);
    // A second real connection skips a locked account while the winner has not committed.
    assert.equal(await auto(f),null);
    await other.query('commit');
    assert.equal(await auto(f),null);
    assert.equal(won.prior_decline,original.id);
    await decline(won.id);
    await finishMail('failure');
    await assert.rejects(rpc('claim',f.staff,action(f,original.id)),/forbidden/);
    assert.equal((await rpc('status',f.staff)).can_retry,false);
    await tick(240);
    const [a,b]=await Promise.all([auto(f),rpc('claim',null,{kind:'auto',invoice_id:f.invoice},other)]);
    assert.equal([a,b].filter(Boolean).length,1);
    assert.equal((a||b).prior_decline,won.id);
    await rpc('finish',null,success((a||b).id));
    const [m,n]=await Promise.all([rpc('mail_claim'),rpc('mail_claim',null,{},other)]);
    assert.equal([m,n].filter(Boolean).length,1);
    await rpc('mail_finish',null,{id:(m||n).id,status:'unknown'});
    assert.equal(await rpc('mail_claim'),null);
    assert.equal((await status(f)).history.length,3);
  } finally { await other.end(); }
});

test('unknown outcomes cannot recycle a claim or be released by the server role',async () => {
  const f=await fixture();
  await addCard(f);
  await arm(f);
  const charge=await auto(f);
  const before=await count('postings');
  await rpc('finish',null,{id:charge.id,status:'unknown'});
  assert.equal((await status(f)).state,'review');
  assert.equal((await status(f)).paid_access,true);
  await assert.rejects(replace(f,1),/card_conflict/);
  await assert.rejects(permit(f,'auto'),/permit_ineligible/);
  await tick(901);
  assert.equal(await auto(f),null);
  assert.equal(await rpc('mail_claim'),null);
  assert.equal(await count('postings'),before);
  const paid=success(charge.id);
  await assert.rejects(rpc('finish',null,paid),/attempt_conflict/);
  await admin.query('set role service_role');
  try {
    await assert.rejects(scalar("recovery26.complete('finish',$1,true)",[paid]),/permission denied/);
  } finally { await admin.query('reset role'); }
  await scalar("recovery26.complete('finish',$1,true)",[paid]);
  assert.equal(await count('postings'),before+1);
  assert.equal((await status(f)).state,'current');
  await finishMail('success');

  const g=await fixture();
  const x=await replace(g);
  await rpc('replace_finish',null,{id:x.id,status:'unknown'});
  await assert.rejects(replace(g),/card_conflict/);
  await assert.rejects(rpc('replace_finish',null,card(x.id)),/replacement_conflict/);
  assert.equal((await status(g)).card,null);
});

test('refuse stale credentials, invalid outcomes, unverified amounts and duplicate settlements',async () => {
  const f=await fixture();
  await addCard(f);
  await arm(f);
  const charge=await auto(f);
  const paid=success(charge.id);
  for (const bad of [{amount_cents:1},{amount_cents:'9900'},{currency:'USD'},{query_verified:false},
    {query_verified:null},{query_verified:'true'},{additional:true},{transaction_id:charge.initial_transaction}]) {
    await assert.rejects(rpc('finish',null,{...paid,...bad}),/payment_mismatch/);
  }
  await assert.rejects(rpc('finish',null,{...paid,transaction_id:'0'}),/check constraint/);
  for (const code of ['201','200','203','250','nmi_202']) {
    await assert.rejects(decline(charge.id,'soft',code),/invalid_decline/);
  }
  await assert.rejects(decline(charge.id,'hard','250'),/invalid_decline/);
  await rpc('finish',null,paid);
  await finishMail('success');
  const g=await fixture();
  await addCard(g);
  await arm(g);
  const other=await auto(g);
  await assert.rejects(rpc('finish',null,{...paid,id:other.id}),/unique constraint/);
  assert.equal((await status(g)).state,'review');
});

test('issuer hard declines require replacement, stop instructions block new claims, manual access holds survive',async () => {
  for (const [category,code] of [['hard','201'],['stop','250']]) {
    const f=await fixture();
    await arm(f);
    await addCard(f);
    const original=await auto(f);
    await decline(original.id,category,code);
    await finishMail('failure');
    await tick(180);
    assert.equal(await auto(f),null);
    assert.equal((await status(f)).next_retry_at,null);
    assert.equal((await rpc('status',f.staff)).can_retry,false);
    await assert.rejects(permit(f,'manual',original.id),/permit_ineligible/);
    if (category==='stop') {
      assert.equal((await status(f)).state,'review');
      await assert.rejects(replace(f,1),/card_conflict/);
    } else {
      await addCard(f,1);
      assert.equal((await status(f)).can_recover,true);
      const charge=await rpc('claim',f.member,action(f,original.id,'recover'));
      await admin.query('update recovery26.accounts set manual_hold=true where member=$1',[f.member]);
      await rpc('finish',null,success(charge.id));
      await finishMail('success');
      assert.equal((await status(f)).state,'current');
      assert.equal((await status(f)).paid_access,false);
    }
  }
});

test('a normal clock needs fresh, independent permits and respects mandate revocation and missed cycles',async () => {
  const f=await fixture(false);
  await addCard(f);
  assert.equal((await status(f)).accelerated,false);
  await assert.rejects(arm(f),/arm_ineligible/);
  assert.equal(await auto(f),null);
  await permit(f,'auto');
  await tick(900);
  assert.equal(await auto(f),null);
  await permit(f,'auto');
  await admin.query('update recovery26.accounts set mandate_active=false where member=$1',[f.member]);
  assert.equal(await auto(f),null);
  await assert.rejects(replace(f,1),/card_conflict/);
  await admin.query('update recovery26.accounts set mandate_active=true where member=$1',[f.member]);
  await addCard(f,1);
  assert.equal(await auto(f),null);
  await permit(f,'auto');
  const original=await auto(f);
  assert.equal(original.version,2);
  await decline(original.id);
  await finishMail('failure');
  const s=await status(f);
  assert.equal(Date.parse(s.next_retry_at)-Date.parse(s.due_at),3*86400000);
  await assert.rejects(permit(f,'auto',original.id),/permit_ineligible/);
  await tick(3*86400-901);
  await permit(f,'auto',original.id);
  assert.equal(await auto(f),null);
  await tick(1);
  const day3=await auto(f);
  await decline(day3.id);
  await finishMail('failure');
  await tick(40*86400);
  await assert.rejects(permit(f,'auto',day3.id),/permit_ineligible/);
  assert.equal(await auto(f),null);
});

test('the operator clock rejects a different build, replay and elapsed tickets even with the service role',async()=>{
  const deploy='1'.repeat(24);
  const ticket=(randomUUID()+randomUUID()).replaceAll('-','');
  await admin.query('begin');
  try {
    await admin.query(`insert into recovery26.clock(deploy,expires_at,ticket,ticket_expires)
      values($1,clock_timestamp()+interval '2 minutes',sha256(convert_to($2,'UTF8')),clock_timestamp()+interval '25 seconds')`,[deploy,ticket]);
    await admin.query('set local role service_role');
    const tick=id=>scalar('public.rva_recovery26_tick($1,$2)',[ticket,id]);
    assert.equal(await tick('2'.repeat(24)),false);
    assert.equal(await tick(deploy),true);
    assert.equal(await tick(deploy),false);
    await admin.query('reset role');
    assert.equal(await scalar('(select received from recovery26.clock)'),1);
    await admin.query(`update recovery26.clock set ticket=sha256(convert_to($1,'UTF8')),
      ticket_expires=clock_timestamp()-interval '1 second'`,[ticket]);
    assert.equal(await tick(deploy),false);
    for (const role of ['anon','authenticated','service_role']){
      assert.equal(await scalar("has_function_privilege($1,'public.rva_recovery26_tick(text,text)','execute')",[role]),role==='service_role');
      assert.equal(await scalar("has_function_privilege($1,'recovery26.start_clock(text)','execute')",[role]),false);
    }
  }finally{await admin.query('rollback');}
});
