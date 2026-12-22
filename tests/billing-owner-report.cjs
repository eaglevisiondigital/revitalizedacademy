'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const migration=read('supabase/environment-migrations/billing-preview-336/20261222142131_rva_350_owner_test_billing_report.sql');
const origin='https://deploy-preview-350--revitalizedacademy.netlify.app';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const entry={at:'2026-12-22T11:00:00.000000Z',book:'TEST online payments',category:'Invoice',
  event:'Charge',status:'succeeded',amount:8900,net:8900,currency:'CAD',plan:'No linked plan',source:'Unrecorded'};
const example={test_only:true,under_review:0,failed_reversals:0,failed_charges:1,excluded_simulations:2,
  rows:[{kind:'total',label:'Period total',clients:1,incoming:8900,refunds:0,voids:0,net:8900,currency:'CAD'}],
  ledger:[entry]};

async function browser(t,{env={},data=example}={}){
  const dom=new JSDOM(read('portal/index.html'),{url:origin+'/portal/',runScripts:'outside-only'});
  const w=dom.window,d=w.document,calls=[],downloads=[];
  t.after(()=>w.close());
  w.RVA_ENV={environment:'staging',appOrigin:origin,paymentMode:'synthetic',...env};
  w.RA_PORTAL={
    authClient:{rpc:async(name,args)=>{calls.push([name,{...args}]);return {data};}},
    hasPermission:()=>true,currentStaffRole:()=>'owner',captureStaffSession:()=>({}),
    createAuthenticatedTaskGuard:()=>({begin:()=>1,current:()=>true,cancel:()=>{}})
  };
  w.URL.createObjectURL=blob=>{downloads.push(blob);return 'blob:test';};
  w.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download);};
  w.eval(read('portal/portal-executive.js'));
  d.dispatchEvent(new w.Event('ra:dashboard-loaded'));
  const el=id=>d.getElementById('executive-billing-'+id);
  el('from').value='2026-12-01';
  el('through').value='2026-12-22';
  el('form').requestSubmit();
  await tick();
  return {calls,downloads,el,w};
}

test('TEST Owner report and separately authorized CSV use the same dated RPC',async t=>{
  const {calls,downloads,el,w}=await browser(t);
  assert.match(el('results').textContent,/2 simulated receipt entries and 1 failed charge\./);
  assert.match(el('results').textContent,/TEST totals by currency/);
  assert.match(el('status').textContent,/TEST ledger/);
  assert.equal(el('export').hidden,false);
  el('export').click();
  await tick();
  assert.deepEqual(calls,[false,true].map(p_export=>['owner_billing_report',{
    p_from:'2026-12-01',p_through:'2026-12-22',p_export
  }]));
  assert.equal(downloads[1],'test-billing-2026-12-01-to-2026-12-22.csv');
  const csv=await new Promise(resolve=>{
    const reader=new w.FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.readAsText(downloads[0]);
  });
  assert.match(csv,/"TEST online payments","Charge","succeeded","CAD","8900","8900"/);
  assert.doesNotMatch(csv,/provider|attempt|transaction_id|member_id|@/i);
});

test('A TEST response cannot render or export in an unrelated environment or on an invalid summary',async t=>{
  for(const options of [{env:{environment:'production'}},{env:{paymentMode:'existing'}},
      {env:{appOrigin:'https://example.invalid'}},{data:{...example,excluded_simulations:-1}}]){
    const {el,downloads}=await browser(t,options);
    assert.equal(el('results').textContent,'');
    assert.match(el('status').textContent,/unavailable/);
    assert.equal(el('export').hidden,true);
    assert.equal(downloads.length,0);
  }
});

test('Report migration is isolated and has no write, live fallback or new table permission',()=>{
  assert.match(migration,/preview_20261221045600_rva_350_simulated_receipt_guard/);
  assert.match(migration,/private\.billing_test_receipt_enabled\(\) is not true/g);
  assert.match(migration,/private\.billing_test_simulated_receipt\(a\.original_attempt_id\)/);
  assert.match(migration,/where l\.provider_mode='sandbox'/);
  assert.doesNotMatch(migration,/\b(insert|update|delete|drop|alter|truncate|live'|replace)\b|grant (?!execute)/i);
  assert.match(migration,/stable security definer set search_path=''/);
  assert.match(migration,/stable security invoker set search_path=''/);
});

// Opt in by pointing RVA_TEST_POSTGRES_BIN at local PostgreSQL 17 binaries.
// Only a new private Unix socket is used. No existing database is opened.
// The synthetic schema below models just the columns the report reads.
const bin=process.env.RVA_TEST_POSTGRES_BIN;
test('Disposable PostgreSQL reconciles the TEST books and enforces the Owner boundary',
  {skip:bin?false:'Set RVA_TEST_POSTGRES_BIN for an isolated database run'},async t=>{
    const {execFileSync}=require('node:child_process');
    const {Client}=require('pg');
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rva-report-'));
    const cluster=path.join(dir,'new');
    const run=(tool,args)=>execFileSync(path.join(bin,tool),args,{env:{PATH:process.env.PATH,LC_ALL:'C.UTF-8'}});
    run('initdb',['-D',cluster,'-U','postgres','--auth-local=trust','--auth-host=reject','--no-sync']);
    run('pg_ctl',['-D',cluster,'-l',path.join(dir,'server.log'),'-o',"-c listen_addresses='' -k "+dir,'-w','start']);
    const db=new Client({host:dir,port:5432,database:'postgres',user:'postgres',ssl:false});
    t.after(async()=>{
      try{await db.end();}finally{
        run('pg_ctl',['-D',cluster,'-m','fast','-w','stop']);
        fs.rmSync(dir,{recursive:true,force:true});
      }
    });
    await db.connect();
    const q=(sql,args)=>db.query(sql,args);
    await q(`
      create role anon; create role authenticated; create role service_role;
      create schema private; create schema auth; create schema supabase_migrations;
      grant usage on schema private to authenticated;
      create table supabase_migrations.schema_migrations(name text);
      insert into supabase_migrations.schema_migrations values ('preview_20261221045600_rva_350_simulated_receipt_guard');
      create table public.staff_access(user_id uuid,status text,role text,contact_scope text);
      create table public.contacts(id int primary key,referral_source text);
      create table public.billing_plans(plan_key text,name text,amount_cents int,currency text);
      create table private.payment_requests(id int,contact_id int,currency text,provider_mode text,product text,plan_code text);
      create table private.nmi_billing_history(id int,attempt_id uuid,action text,subscription_id int);
      create table private.payment_invoices(id int,contact_id int,payment_request_id int,subscription_payment_id int,
        description text,total_cents int,currency text);
      create table private.nmi_webhook_inbox(provider_mode text constraint preview_webhook_mode check(provider_mode='sandbox'));
      create table private.nmi_payment_attempts(
        id uuid primary key,contact_id int,payment_request_id int,installment_id int,membership_id int,
        status text,purpose text,provider_transaction_id text,amount_cents int,currency text,occurred_at timestamptz,
        provider_mode text constraint preview_attempt_mode check(provider_mode='sandbox'),original_attempt_id uuid,
        billing_subscription_id int,simulated boolean);
      create table private.nmi_payment_ledger(
        attempt_id uuid primary key,contact_id int,payment_request_id int,installment_id int,membership_id int,
        status text,purpose text,provider_transaction_id text,amount_cents int,currency text,occurred_at timestamptz,
        provider_mode text constraint preview_ledger_mode check(provider_mode='sandbox'),
        signed_amount_cents int generated always as (case when status<>'succeeded' then 0
          when purpose in ('void','refund') then -amount_cents else amount_cents end) stored);
      create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
      create function private.active_staff_session() returns boolean language sql as $$select true$$;
      create function private.staff_has_permission(uuid,text) returns boolean language sql
        as $$select $2 is distinct from current_setting('fixture.reject',true)$$;
      create function private.staff_can_access_contact(uuid,int) returns boolean language sql
        as $$select $2::text is distinct from current_setting('fixture.outside',true)$$;
      create function private.billing_test_receipt_enabled() returns boolean language sql
        as $$select current_setting('fixture.disabled',true) is distinct from 'yes'$$;
      create function private.billing_test_simulated_receipt(uuid) returns boolean language sql strict
        as $$select simulated from private.nmi_payment_attempts where id=$1$$;
      insert into public.staff_access values(auth.uid(),'active','owner','all');
      insert into public.contacts values(1,'Facebook'),(2,'private text');
      insert into public.billing_plans values('rva_coaching_monthly','Coaching',9900,'CAD');
      insert into private.payment_requests values (1,1,'CAD','sandbox','custom',null),(2,2,'USD','sandbox','custom',null);
      insert into private.payment_invoices values (1,1,1,null,'private invoice note',2400,'CAD'),(2,1,null,7,'Coaching',9900,'CAD');
    `);
    await q(migration);
    const {randomUUID}=require('node:crypto');
    async function payment(cents,purpose='sale',state='succeeded',parent=null,currency='CAD',managed=false,simulation=false,date='2026-12-22'){
      const id=randomUUID(),contact=currency==='CAD'?1:2;
      await q(`insert into private.nmi_payment_attempts values
        ($1,$2,$3,$3,null,$4,$5,'private_tx',$6,$7,$8,'sandbox',$9,$10,$11)`,
        [id,contact,managed?null:contact,state,purpose,cents,currency,date+'T23:59:59.999999Z',parent,managed?13:null,simulation]);
      return id;
    }
    const sale=await payment(2400);
    await payment(2400,'void','succeeded',sale);
    const old=await payment(1600,'sale','succeeded',null,'CAD',false,false,'2026-12-21');
    await payment(1600,'refund','succeeded',old);
    const usd=await payment(8900,'sale','succeeded',null,'USD');
    await payment(8900,'refund','failed',usd,'USD');
    await payment(4300,'sale','failed');
    await payment(4800,'sale','review');
    const monthly=await payment(9900,'membership_renewal','succeeded',null,'CAD',true);
    await q("insert into private.nmi_billing_history values(7,$1,'payment_succeeded',13)",[monthly]);
    const receipt=await payment(9900,'membership_start','succeeded',null,'CAD',true,true);
    await payment(9900,'refund','succeeded',receipt,'CAD',true);
    await payment(9900,'void','succeeded',receipt,'CAD',true);
    await q(`insert into private.nmi_payment_ledger
      select id,contact_id,payment_request_id,installment_id,membership_id,status,purpose,provider_transaction_id,
        amount_cents,currency,occurred_at,provider_mode from private.nmi_payment_attempts`);
    const report=async(exporting=false)=>{
      const result=await q("select public.owner_billing_report('2026-12-22','2026-12-22',$1) report",[exporting]);
      return result.rows[0].report;
    };
    const denied={code:'42501'};
    await q('set role authenticated');
    await assert.rejects(report(),denied);
    await q("select set_config('request.headers',$1,false)",[JSON.stringify({origin:origin.replace('350','336')})]);
    await assert.rejects(report(),denied);
    await q("select set_config('request.headers',$1,false)",[JSON.stringify({origin})]);
    const result=await report();
    assert.deepEqual(result,await report(true));
    assert.equal(result.test_only,true);
    assert.equal(result.excluded_simulations,3);
    assert.equal(result.under_review,1);
    assert.equal(result.failed_charges,1);
    assert.equal(result.failed_reversals,1);
    assert.equal(result.ledger.length,8);
    assert.doesNotMatch(JSON.stringify(result),/private|provider|@|_id|merchant|sandbox|nmi/i);
    assert.equal(result.ledger.find(r=>r.plan==='Monthly coaching').net,9900);
    // Older TEST contacts have only attribution fields, never a referral.
    // Keep all amounts and classifications intact and leave the source unknown.
    await q('begin; reset role');
    try {
      await q('alter table public.contacts rename column referral_source to first_source');
      await q('set role authenticated');
      const older=await report();
      assert.deepEqual(older,await report(true));
      assert.deepEqual(older.ledger,result.ledger.map(row=>({...row,source:'Unrecorded'})));
      assert.deepEqual(older.rows.filter(r=>r.kind!=='source'),result.rows.filter(r=>r.kind!=='source'));
    } finally {
      await q('rollback');
    }
    for(const [currency,incoming,refunds,voids,net] of [['CAD',12300,1600,2400,8300],['USD',8900,0,0,8900]]){
      const rows=result.rows.filter(row=>row.currency===currency);
      for(const kind of ['total','day','category','book','source','plan']){
        const sum=field=>rows.filter(r=>r.kind===kind).reduce((n,r)=>n+r[field],0);
        assert.deepEqual(['incoming','refunds','voids','net'].map(sum),[incoming,refunds,voids,net]);
      }
      assert.equal(result.ledger.filter(r=>r.currency===currency).reduce((n,r)=>n+r.net,0),net);
    }
    await assert.rejects(q("select public.owner_billing_report('2026-01-01','2027-01-02')"),{code:'22023'});
    await assert.rejects(q("select * from private.nmi_payment_ledger"),denied);
    // A nonempty plan code still links the sale even when its display name
    // isn't on the report's allowlist. Keep private codes out of both views.
    for (const [code,label] of [
      ['test-family-plan-17','Other program plan'],
      ['holistic_foundations_3_month','Holistic Foundations, three months'],
      ['  ','No linked plan'],[null,'No linked plan']
    ]) {
      await q('begin; reset role');
      try {
        await q("update private.payment_requests set product='program_plan',plan_code=$1 where id=2",[code]);
        await q('set role authenticated');
        const panel=await report();
        assert.deepEqual(panel,await report(true));
        const plans=panel.rows.filter(r=>r.kind==='plan'&&r.currency==='USD');
        assert.deepEqual(plans.map(p=>[p.label,p.net]),[[label,8900]]);
        assert.deepEqual(panel.ledger.filter(r=>r.currency==='USD').map(r=>r.plan),[label,label]);
        assert.doesNotMatch(JSON.stringify(panel),/test-family-plan-17/);
      } finally {
        await q('rollback');
      }
    }
    // A ledger-only scan misses these rows entirely. Use separate local
    // transactions so the normal access-control cases keep the same baseline.
    async function isolatedChange(change, shouldReject) {
      await q('begin; reset role');
      try {
        await change();
        await q('set role authenticated');
        if (shouldReject) {
          await assert.rejects(report(shouldReject==='export'),denied);
        } else {
          assert.deepEqual(await report(),result);
        }
      } finally {
        await q('rollback');
      }
    }
    for (const state of ['succeeded','failed','review']) {
      for (const target of ['panel','export']) {
        await isolatedChange(()=>payment(4100,'sale',state),target);
      }
    }
    await isolatedChange(()=>q("update private.nmi_payment_ledger set occurred_at=occurred_at+interval '1 microsecond' where attempt_id=$1",[sale]),'panel');
    await isolatedChange(()=>q("update private.nmi_payment_attempts set occurred_at=null where id=$1",[usd]),'export');
    await isolatedChange(async()=>{
      await payment(4100,'sale','processing');
      await payment(4100,'sale','succeeded',null,'CAD',false,false,'2026-12-21');
      await payment(4100,'sale','failed',null,'CAD',false,false,'2026-12-23');
      await payment(9900,'refund','succeeded',receipt,'CAD',true);
      await payment(9900,'membership_start','succeeded',null,'CAD',true,true);
    },false);
    await q("set fixture.reject='people.export'");
    await assert.rejects(report(true),denied);
    assert.deepEqual(await report(),result);
    await q("set fixture.reject='finance.manage'");
    await assert.rejects(report(),denied);
    await q("set fixture.reject=''; set fixture.outside='2'");
    await assert.rejects(report(),denied);
    await q("set fixture.outside=''; set fixture.disabled='yes'");
    await assert.rejects(report(),denied);
    await q("reset role; set fixture.disabled=''; update public.staff_access set role='financial'; set role authenticated");
    await assert.rejects(report(),denied);
    await q("reset role; update public.staff_access set role='owner'; update private.nmi_payment_ledger set amount_cents=1 where currency='USD'; set role authenticated");
    await assert.rejects(report(),denied);
    for(const role of ['anon','service_role']){
      await q('reset role; set role '+role);
      await assert.rejects(report(),denied);
    }
  });
