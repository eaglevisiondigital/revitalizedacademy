'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {randomUUID,createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {Client} = require('pg');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const bin = process.env.RVA_TEST_POSTGRES_BIN;

// Disposable PostgreSQL 17 with a private Unix socket only. Restore the same
// audited fixtures as scripts/test-payment-database.cjs. No external transport.
test('A single cent is reserved once across six TEST originals and posts only to the correct managed cycle',
  {skip:bin ? false : 'Set RVA_TEST_POSTGRES_BIN for disposable PostgreSQL 17'},async t => {
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rva-cent-'));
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
      if (file==='20261215130500_owner_billing_report.sql' || !file.endsWith('.sql') || /^20261202(155250|230427)_/.test(file)) continue;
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
      create function private.billing_test_simulated_receipt(uuid) returns boolean language sql
        as $$select coalesce(current_setting('fixture.simulation',true)='on',false)$$;
      create schema if not exists cron;
      create table cron.job(jobname text,active boolean);
      insert into cron.job values ('rva-350-managed-due',false);
    `);
    const payer='payer@example.invalid', actor=randomUUID(), fixture={provider_mode:'sandbox',sandbox_recipients:[payer]};
    const reviewer=randomUUID();
    await q("insert into auth.users(id,email,email_confirmed_at) values($1,'finance@example.invalid',now()),($2,'owner@example.invalid',now())",[actor,reviewer]);
    await q("insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,'financial','active','complete','assigned'),($2,'owner','active','complete','all')",[actor,reviewer]);
    await q("update public.staff_access set onboarding_status='complete' where user_id in ($1,$2)",[actor,reviewer]);
    for (const key of ['finance.view','finance.manage','crm.view','analytics.view','people.export']) {
      await q("insert into public.staff_permission_catalog(permission_key,label,category) values($1,$1,'Finance') on conflict do nothing",[key]);
      await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values ('owner',$1,true) on conflict(role,permission_key) do update set allowed=excluded.allowed",[key]);
      if (['finance.view','finance.manage','crm.view'].includes(key))
        await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values ('financial',$1,true) on conflict(role,permission_key) do update set allowed=excluded.allowed",[key]);
    }
    await q("update private.payment_configuration set enabled=true,provider_mode='sandbox'");
    const contact=await one("insert into public.contacts(first_name,email,country,state,assigned_to) values ('Test',$1,'Canada','Ontario',$2) returning id",[payer,actor]);

    const digest=value=>createHash('sha256').update(value).digest('hex');
    const command=(action,data)=>one('select public.nmi_billing_subscription_command($1,$2)',[action,{...fixture,...data}]);
    const record=(step,data)=>one('select public.nmi_payment_command($1,$2)',[step,{provider_mode:'sandbox',currency:'CAD',...data}]);
    const sales=[];
    const amounts=[9900,10000,26700,47400,82800,94800];
    for (const [index,amountCents] of amounts.entries()) {
      const membership_id=await one("insert into public.client_memberships(primary_contact_id,program_code,currency) values($1,'holistic-foundations','CAD') returning id",[contact]);
      const billing_plan_id=await one("insert into public.billing_plans(plan_key,name,program_code,amount_cents,billing_interval,interval_count) values($1,$1,'holistic-foundations',$2,'monthly',1) returning id",['local-'+index,amountCents]);
      const token_hash=digest(randomUUID()),transactionId=String(1001+index);
      const {subscription_id}=await command('staff_assign',{membership_id,billing_plan_id,actor_id:actor,token_hash});
      const {attempt}=await command('token_claim',{token_hash,recurring_consent:true,consent_cents:amountCents,consent_interval_months:1});
      const result={reference:attempt.reference,status:'paid',amount_cents:amountCents,provider_transaction_id:transactionId};
      await record('outcome',{...result,vault_id:'offline-'+index});
      await record('webhook',{...result,event_id:'fixture-sale-'+index,operation:'sale'});
      sales.push({attemptId:attempt.id,order:attempt.reference,amountCents,transactionId,subscriptionId:subscription_id});
    }
    const migration=name=>read('supabase/environment-migrations/billing-preview-336/'+name+'.sql');
    const guard=migration('20261221045600_rva_350_simulated_receipt_guard');
    await q(guard.slice(guard.indexOf('create or replace function private.initial_billing_invoice_snapshot'),guard.lastIndexOf('commit;')));
    // Preserve the exact production of pins. Substitute only locally-generated
    // fixture digests in the SQL loaded into this empty disposable database.
    const adapter=read('netlify/nmi-billing-preview-functions/test-reversal-350.mts');
    const paid=JSON.parse(adapter.match(/const pins\s*=\s*(\[[^\]]+\])/)[1]);
    const delivery=read('netlify/nmi-billing-preview-functions/_shared/delivery.mts');
    const ids={
      actor:digest(adapter.match(/const actor\s*=\s*'([^']+)'/)[1]),
      contact:digest(adapter.match(/const contact\s*=\s*'([^']+)'/)[1]),
      payer:delivery.match(/const payerHash\s*=\s*'([^']+)'/)[1]
    };
    let install=read('scripts/billing/preview-350-cent-refund.sql');
    assert.equal(paid.length,7);
    assert.ok(!install.includes(paid[0]));
    const bind=(pin,value)=>{
      assert.equal(install.split(pin).length,2);
      install=install.replace(pin,digest(value));
    };
    sales.forEach((row,i)=>bind(paid[i+1],JSON.stringify(row)));
    bind(ids.actor,actor); bind(ids.contact,contact); bind(ids.payer,payer);
    const inputs=sales.map(s=>({...fixture,actor_id:actor,contact_id:contact,subscription_id:s.subscriptionId,
      attempt_id:s.attemptId,purpose:'refund',currency:'CAD',amount_cents:1,sale:JSON.stringify(s)}));
    const signature=()=>one(`select jsonb_agg(fingerprint) from (
      select md5(string_agg(to_jsonb(a)::text,'' order by a.id)) fingerprint from private.nmi_payment_attempts a
      union all select md5(string_agg(to_jsonb(l)::text,'' order by l.attempt_id)) from private.nmi_payment_ledger l
      union all select md5(string_agg(to_jsonb(w)::text,'' order by w.event_id)) from private.nmi_webhook_inbox w
      union all select md5(string_agg(to_jsonb(i)::text,'' order by i.id)) from private.payment_invoices i
      union all select md5(string_agg(to_jsonb(h)::text,'' order by h.id)) from private.nmi_billing_history h
      union all select md5(string_agg(to_jsonb(s)::text,'' order by s.subscription_id)) from private.nmi_billing_schedules s
    ) t`);
    const baseline=await signature();
    const tentative=install.slice(0,install.lastIndexOf('commit;'));
    await q(tentative);
    assert.equal(await one("select to_regprocedure('private.owner_test_billing_report(date,date,boolean)') is null"),true);
    assert.deepEqual(await signature(),baseline);
    await q('rollback');
    await q('begin');
    await command('staff_refund_claim',{...inputs[1],reason:'Existing TEST request'});
    await assert.rejects(q(tentative.slice(tentative.indexOf('set local search_path'))),/prior reversal attempts/);
    await q('rollback');
    await assert.rejects(q(tentative.replace('partial_cent then payment.amount_cents-1','partial_cent then payment.amount_cents-2')),
      /Incomplete TEST invoice projection/);
    await q('rollback');
    // Use the optional TEST report's real body and auth checks with a local session fixture.
    if (!await one("select to_regprocedure('private.active_staff_session()') is not null"))
      await q('create function private.active_staff_session() returns boolean language sql as $$select true$$');
    const report=migration('20261222142131_rva_350_owner_test_billing_report');
    await q(report.slice(report.indexOf('create function private.owner_test_billing_report'),report.indexOf('create function public.owner_billing_report')));
    await assert.rejects(q(tentative.replace('l.amount_cents=1 and original','l.amount_cents=2 and original')),/Incomplete TEST owner projection/);
    await q('rollback');
    await q(install);
    assert.deepEqual(await signature(),baseline);
    const execute=(step,input,connection=db)=>connection.query('select public.preview_350_cent_refund($1,$2) as result',
      [step,input]).then(r=>r.rows[0].result);
    const settled={condition:'complete',settleAction:true};
    const claim=(i,changes={},connection=db)=>execute('claim',{...inputs[i],...settled,...changes},connection);
    const refuse=promise=>assert.rejects(promise,/reversal_not_available/);
    const receipt=i=>execute('receipt',inputs[i]);
    for(const role of ['anon','authenticated']) {
      await q('set role '+role);
      await assert.rejects(claim(0),/permission denied/);
      await q('reset role');
    }
    await q("update cron.job set active=true");
    await refuse(claim(0));
    await q("update cron.job set active=false");
    await q("set fixture.simulation='on'");
    await refuse(claim(0));
    await q("set fixture.simulation='off'");
    await q('set role service_role');
    for (const [index,input] of inputs.entries()) {
      const context=await execute('context',input);
      assert.equal(context.payer_email,payer);
      assert.equal(context.amount_cents,amounts[index]);
    }
    for (const bad of [{condition:'pendingsettlement'},{settleAction:false},{settleAction:'true'},
      {settleAction:undefined},{actor_id:randomUUID()},{contact_id:randomUUID()},{attempt_id:sales[1].attemptId},
      {amount_cents:0},{amount_cents:9900},{amount_cents:2},{purpose:'void'},{provider_mode:'live'},{currency:'USD'},
      {sale:inputs[1].sale},{sale:inputs[0].sale+' '},{subscription_id:sales[1].subscriptionId},{unexpected:true},
      {sandbox_recipients:[payer,'other@example.invalid']}]) await refuse(claim(0,bad));
    await refuse(receipt(0));
    await refuse(command('staff_refund_claim',{...inputs[1],reason:'TEST full amount refused'}));
    // The following rolled-back forks check that ambiguous and failed outcomes
    // consume the singleton. No attempt from a fork survives into the race.
    for (const status of ['review','failed']) {
      await q('begin');
      const r=await claim(2);
      await record('outcome',{reference:r.reference,status,amount_cents:1});
      await refuse(claim(3));
      await q('rollback');
    }
    const peer=new Client({host:dir,port:5432,database:'postgres',user:'postgres',ssl:false});
    await peer.connect();
    try {
      await peer.query('set role service_role');
      const result=await Promise.allSettled([claim(0),claim(1,{},peer)]);
      assert.equal(result.filter(e=>e.status==='fulfilled').length,1);
      assert.match(result.find(e=>e.status==='rejected').reason.message,/reversal_not_available/);
      const i=result.findIndex(e=>e.status==='fulfilled'),child=result[i].value;
      const original=sales[i];
      assert.equal(child.reversal_actor_id,actor);
      assert.equal(child.amount_cents,1);
      assert.equal(child.original_transaction_id,original.transactionId);
      assert.equal(child.original_attempt_id,original.attemptId);
      assert.equal(child.billing_subscription_id,original.subscriptionId);
      for(let j=0;j<6;j++) await refuse(claim(j));
      await refuse(receipt(i));
      const reply={amount_cents:1,status:'refunded',provider_transaction_id:'2101',reference:child.reference};
      await record('outcome',reply);
      await refuse(receipt(i));
      const event={...reply,event_id:'refund-1',operation:'refund',reference:original.order};
      await assert.rejects(record('webhook',{...event,amount_cents:2}),/transaction_mismatch/);
      for(let repeat=0;repeat<2;repeat++) assert.equal((await record('webhook',event)).matched,true);
      const verified=await receipt(i);
      assert.deepEqual(verified,{job:child.id,original:original.attemptId,reversalTransactionId:'2101',
        amountCents:1,status:'succeeded',matches:1,postings:1,net:amounts[i]-1,operation:'refund'});
      assert.deepEqual(await receipt(i),verified);
      await refuse(receipt(1-i));
      await refuse(claim(i));
      await q('reset role');
      assert.equal(await one("select count(*)::int from private.nmi_payment_attempts where original_attempt_id is not null"),1);
      assert.equal(await one("select sum(signed_amount_cents)::int from private.nmi_payment_ledger where purpose='refund'"),-1);
      const snapshot=await one('select private.initial_billing_invoice_snapshot(i,null::private.payment_requests) from private.payment_invoices i join private.nmi_billing_history h on h.id=i.subscription_payment_id where h.attempt_id=$1',[original.attemptId]);
      assert.equal(snapshot.status,'partially_refunded');
      assert.equal(snapshot.ledger_paid_cents,amounts[i]-1);
      assert.equal(snapshot.can_checkout,false);
      await q("select set_config('request.jwt.claim.sub',$1,false)",[reviewer]);
      await q("select set_config('request.headers',$1,false)",[JSON.stringify({origin:'https://deploy-preview-350--revitalizedacademy.netlify.app'})]);
      const owner=await one('select private.owner_test_billing_report(current_date,current_date,false)');
      const total=owner.rows.find(r=>r.kind==='total');
      assert.equal(total.refunds,1);
      assert.equal(total.net,amounts.reduce((s,n)=>s+n,0)-1);
      assert.equal(owner.ledger.filter(r=>r.event==='Refund' && r.net===-1).length,1);
    } finally {await peer.end();}
  });
