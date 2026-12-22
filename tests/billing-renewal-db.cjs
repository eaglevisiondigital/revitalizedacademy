'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {Client} = require('pg');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const bin = process.env.RVA_TEST_POSTGRES_BIN;

// Disposable PostgreSQL 17 with a private Unix socket only. Restore the same
// audited fixtures as scripts/test-payment-database.cjs. No external transport.
test('TEST renewal claims bind the original, prior decline, staff access and exact due cycle atomically',
  {skip:bin ? false : 'Set RVA_TEST_POSTGRES_BIN for disposable PostgreSQL 17'},async t => {
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rva-cycle-'));
    const cluster=path.join(dir,'pg');
    const run=(tool,args)=>execFileSync(path.join(bin,tool),args,{env:{PATH:process.env.PATH,LC_ALL:'C.UTF-8'}});
    run('initdb',['-D',cluster,'-U','postgres','--auth-local=trust','--auth-host=reject','--no-sync']);
    run('pg_ctl',['-D',cluster,'-l',path.join(dir,'log'),'-o',"-c listen_addresses='' -k "+dir,'-w','start']);
    const db=new Client({host:dir,port:5432,database:'postgres',user:'postgres',ssl:false});
    t.after(async()=>{
      try { await db.end(); } finally {
        run('pg_ctl',['-D',cluster,'-m','fast','-w','stop']);
        fs.rmSync(dir,{recursive:true,force:true});
      }
    });
    await db.connect();
    const q=(sql,args)=>db.query(sql,args);
    const one=async(sql,args)=>Object.values((await q(sql,args)).rows[0])[0];
    for(const source of ['tests/backend/platform.sql','supabase/baselines/2026-09-26/schema.sql']) {
      await q(execFileSync('git',['show','018c7441e318b6bde72d8001b796c7d587de7b61:'+source],
        {cwd:root,encoding:'utf8',maxBuffer:8*1024*1024}));
    }
    await q('alter table auth.users add column if not exists email_confirmed_at timestamptz');
    for(const file of fs.readdirSync(path.join(root,'supabase/migrations')).sort()) {
      if (!file.endsWith('.sql') || /^20261202(155250|230427)_/.test(file)) continue;
      if(file==='20261007224150_production_client_lifecycle_v1.sql') await q(
        "insert into public.program_catalog(program_code,name,program_type,default_commitment_months) values('holistic-foundations','Test','membership',6) on conflict do nothing");
      await q(read('supabase/migrations/'+file));
    }

    // Isolate the environment predicate and installation receipt on this
    // fresh local schema. Use the repository command, triggers and ledger.
    await q(`
      update public.app_runtime_config set active=true,config_value=jsonb_build_object('origin','https://deploy-preview-350--revitalizedacademy.netlify.app')
        where config_key='client_onboarding';
      create schema supabase_migrations;
      create table supabase_migrations.schema_migrations(name text);
      insert into supabase_migrations.schema_migrations values('preview_20261221045600_rva_350_simulated_receipt_guard');
      alter table private.nmi_payment_attempts add constraint preview_attempt_mode check(provider_mode='sandbox');
      alter table private.nmi_payment_ledger add constraint preview_ledger_mode check(provider_mode='sandbox');
      alter table private.nmi_webhook_inbox add constraint preview_webhook_mode check(provider_mode='sandbox');
      create function private.billing_test_receipt_enabled() returns boolean language sql as 'select true';
      create function private.billing_test_simulated_receipt(uuid) returns boolean language sql as 'select false';
    `);
    await q(read('scripts/billing/preview-350-renewal-claim.sql'));
    const payer='payer@example.invalid', actor=randomUUID(), fixture={provider_mode:'sandbox',sandbox_recipients:[payer]};
    await q("insert into auth.users(id,email,email_confirmed_at) values($1,'owner@example.invalid',now())",[actor]);
    await q("insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,'owner','active','complete','all')",[actor]);
    await q("update public.staff_access set onboarding_status='complete' where user_id=$1",[actor]);
    for (const key of ['finance.view','finance.manage','crm.view']) {
      await q("insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance') on conflict do nothing",[key]);
      await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values ('owner',$1,true) on conflict(role,permission_key) do update set allowed=excluded.allowed",[key]);
    }
    await q("update private.payment_configuration set enabled=true,provider_mode='sandbox'");
    const contact=await one("insert into public.contacts(first_name,email,country,state) values ('Test',$1,'Canada','Ontario') returning id",[payer]);
    const membership=await one("insert into public.client_memberships(primary_contact_id,program_code,currency) values($1,'holistic-foundations','CAD') returning id",[contact]);
    const plan=await one("insert into public.billing_plans(plan_key,name,program_code,amount_cents,billing_interval,interval_count) values('cycle-test','Monthly','holistic-foundations',9900,'monthly',1) returning id");
    const core=(action,data)=>one('select public.nmi_billing_subscription_command($1,$2)',[action,{...fixture,...data}]);
    const outcome=(attempt,data)=>one("select public.nmi_payment_command('outcome',$1)",[
      {reference:attempt.reference,provider_mode:'sandbox',currency:'CAD',amount_cents:9900,...data}]);
    const token_hash='f'.repeat(64);
    const {subscription_id}=await core('staff_assign',{membership_id:membership,billing_plan_id:plan,actor_id:actor,token_hash});
    const {attempt}=await core('token_claim',{token_hash,recurring_consent:true,consent_cents:9900,consent_interval_months:1});
    await outcome(attempt,{status:'paid',provider_transaction_id:'1001',vault_id:'offline-vault'});
    const claim=(action='due_claim',prior=null,cents=9900,user=actor)=>one(
      "select public.billing_test_claim_renewal($1,$2,$3,$4,2,$5,$6,now()+interval '10 minutes')",
      [action,action==='due_claim'?fixture:{...fixture,actor_id:user,subscription_id},subscription_id,attempt.id,cents,prior]);
    await q('set role authenticated');
    await assert.rejects(claim(),/permission denied/);
    await q('set role service_role');
    assert.equal(await claim(),null);
    await q('reset role');
    await q("update private.nmi_billing_schedules set period_due_at=now()-interval '1 minute' where subscription_id=$1",[subscription_id]);
    await q("update public.membership_subscriptions set next_charge_at=now()-interval '1 minute' where id=$1",[subscription_id]);
    await assert.rejects(claim(),/billing_subscription_unavailable/);
    await one("select public.nmi_payment_command('webhook',$1)",[
      {event_id:'fixture-sale',operation:'sale',status:'paid',reference:attempt.reference,provider_mode:'sandbox',
        currency:'CAD',amount_cents:9900,provider_transaction_id:'1001'}]);
    await q('set role service_role');
    await assert.rejects(claim('staff_charge_due',null,9900,randomUUID()),/Financial management permission required/);
    await assert.rejects(claim('staff_charge_due',null,26700),/billing_subscription_not_due/);
    await q('begin');
    assert.equal((await claim('staff_charge_due')).attempt.membership_cycle,2);
    await q('rollback');
    const first=await claim();
    assert.equal(first.vault_id,'offline-vault');
    assert.equal(first.initial_transaction_id,'1001');
    assert.equal(await claim(),null);
    await outcome(first.attempt,{status:'failed',failure_code:'nmi_202'});
    await assert.rejects(claim('staff_retry',randomUUID()),/billing_subscription_not_due/);
    const retry=await claim('staff_retry',first.attempt.id);
    assert.notEqual(retry.attempt.id,first.attempt.id);
    // Fork the disposable fixture after one decline to exercise recovery
    // and a second decline without granting a second retry in either case.
    await q('begin');
    await outcome(retry.attempt,{status:'paid',provider_transaction_id:'1002'});
    const recovered={event_id:'fixture-recovery',operation:'sale',status:'paid',
      reference:retry.attempt.reference,provider_mode:'sandbox',currency:'CAD',
      amount_cents:9900,provider_transaction_id:'1002'};
    for (let i=0;i<2;i++) await one("select public.nmi_payment_command('webhook',$1)",[recovered]);
    assert.equal(await claim(),null);
    await q('reset role');
    assert.equal(await one('select status from public.membership_subscriptions where id=$1',[subscription_id]),'active');
    assert.equal(await one("select count(*) from private.nmi_payment_ledger where attempt_id=$1 and status='succeeded'",[retry.attempt.id]),'1');
    assert.equal(await one("select count(*) from private.payment_invoices"),'2');
    assert.equal(await one(`select cycle=3 and period_due_at>now() and vault_id='offline-vault'
      and initial_transaction_id='1001' from private.nmi_billing_schedules where subscription_id=$1`,[subscription_id]),true);
    await q('rollback');
    await outcome(retry.attempt,{status:'failed',failure_code:'nmi_202'});
    await assert.rejects(claim('staff_retry',first.attempt.id),/billing_subscription_not_due/);
    await assert.rejects(claim('staff_retry',retry.attempt.id),/billing_subscription_not_due/);
    await q('reset role');
    assert.equal(await one("select count(*) from private.nmi_payment_attempts where membership_cycle=2"),'2');
    assert.equal(await one("select count(*) from private.payment_invoices"),'1');
  });
