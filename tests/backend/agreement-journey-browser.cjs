// Run with node scripts/test-payment-database.cjs tests/backend/agreement-journey-browser.cjs
// Requires Playwright (RVA_PLAYWRIGHT_PATH or NODE_PATH) and local Chromium.
// Offline synthetic contracts, Auth confirmation and mailbox. Real owner assignment,
// delivery lease, member claim, hash-bound acceptance and access RPCs on loopback.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync,existsSync} = require('node:fs');
const {randomUUID, createHash} = require('node:crypto');
const {Client} = require('pg');
const {chromium} = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
const {createHandler} = require('../../supabase/functions/member-enrollment-signup/handler.ts');
const {PGHOST, PGDATABASE, RVA_TEST_DATABASE} = process.env;
if (PGHOST !== '127.0.0.1' || PGDATABASE !== RVA_TEST_DATABASE || !/^rva_gate_\d+_\d+$/.test(PGDATABASE))
  throw Error('Use only the disposable PostgreSQL test harness.');

const db = new Client();
const query = (sql, args) => db.query(sql, args);
const scalar = async (sql, args) => Object.values((await query(sql, args)).rows[0])[0];
const src = file => readFileSync(file, 'utf8');
const origin = 'http://localhost:3000';
const email = 'test-member-signing-fixture@example.invalid';
global.Deno = {env:{get:key=>({
  RVA_ENVIRONMENT:'local', RVA_PAYMENT_MODE:'synthetic', RVA_APP_ORIGIN:origin,
  SUPABASE_URL:'http://localhost:54321', RVA_SYNTHETIC_EMAIL_ALLOWLIST:email
})[key]}};

let browser;
before(async () => {
  await db.connect();
  assert.equal(await scalar('select current_database()'), PGDATABASE);
  browser = await chromium.launch({headless:true,executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
});
after(async () => { await browser?.close(); await db.end(); });

async function rpc(id, sql, args = []) {
  const role = id ? 'authenticated' : 'service_role';
  await query('set local role ' + role);
  await query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role',$2,true)",[id || '',role]);
  const data = await scalar('select public.'+sql,args);
  await query('reset role');
  await query("select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
  return data;
}

const cases = [
  ['holistic-foundations','holistic_foundations_monthly_99',9900,1],
  ['holistic-foundations','holistic_foundations_3_month',26700,3],
  ['holistic-foundations','holistic_foundations_6_month',47400,6],
  ['holistic-foundations','holistic_foundations_annual',82800,12],
  ['total-wellness-12','total_wellness_12_annual',3000000,12],
  ['vitality-accelerator',null,200000,null],
  ['total-wellness-6',null,900000,6]
];

async function prepare(program, code, cents, months, market, currency, staff, r2) {
  const foundations = program === 'holistic-foundations';
  const choice = foundations ? 'monthly' : 'one_time';
  const cadence = foundations ? 'monthly' : 'annual';
  const minimum = foundations ? Math.max(3,months) : months;
  const total = months === 1 ? cents*3 : cents;
  const name = foundations ? 'Holistic Foundations' : program === 'total-wellness-12' ?
    'TEST 12-Month Intensive' : program === 'vitality-accelerator' ? 'Vitality Accelerator' : '6-Month Wellness Intensive';
  // The historical schema omits business data. Prepare only one synthetic market
  // per rollback, without changing any active agreement or using a customer record.
  await query(`
    INSERT INTO journey_definitions(journey_key,name,audience) VALUES ('direct_membership','TEST membership','client')
      ON CONFLICT DO NOTHING;
    INSERT INTO journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
      VALUES ('direct_membership','application_capture',1,'Contact','form',true),
        ('direct_membership','payment_agreement',2,'Agreement','form',true) ON CONFLICT DO NOTHING;
    INSERT INTO staff_permission_catalog(permission_key,label,category)
      SELECT k,k,'Finance' FROM unnest(ARRAY['finance.manage','finance.view','crm.view']) k ON CONFLICT DO NOTHING;
    INSERT INTO staff_role_permission_defaults(role,permission_key,allowed)
      SELECT 'owner',k,true FROM unnest(ARRAY['finance.manage','finance.view','crm.view']) k
      ON CONFLICT(role,permission_key) DO UPDATE SET allowed=true;
    UPDATE app_runtime_config SET config_value='{"status":"released"}' WHERE config_key='production_client_agreement_publication';
    UPDATE private.payment_configuration SET provider_mode='sandbox' WHERE singleton;
  `);
  await query("insert into auth.users(id,email,email_confirmed_at) values($1,'owner@example.invalid',now())",[staff]);
  await query(`insert into staff_access(user_id,role,status,onboarding_status,contact_scope)
    values($1,'owner','active','complete','all')`,[staff]);
  await query("update staff_access set onboarding_status='complete' where user_id=$1",[staff]);
  const contact = await scalar(`INSERT INTO contacts(first_name,last_name,email,country,record_kind)
    VALUES ('TEST','Adult',$1,$2,'crm') RETURNING id`,[email,market]);
  await query(`INSERT INTO program_catalog(program_code,name,program_type,default_commitment_months,pricing)
    VALUES($1,$2,'coaching',$3,$4) ON CONFLICT DO NOTHING`,[program,name,minimum,{one_time_cents:cents,currency}]);
  if (code) {
    await query(`INSERT INTO program_product_plans(plan_code,program_code,display_name,billing_cadence,
        minimum_commitment_months,minimum_contract_amount_cents,coverage_months,post_commitment_behavior,active)
      VALUES ($1,$2,$1,$3,$4,$5,$6,$7,true) ON CONFLICT DO NOTHING`,
      [code,program,cadence,minimum,total,foundations ? null : 12, foundations ? 'continues_month_to_month' : 'ends']);
    await query(`INSERT INTO program_plan_prices(plan_code,market_code,country_code,currency,
        amount_cents,merchant_route,checkout_state,metadata)
      SELECT $1,market_code,country_code,currency,$3,route_key,'sandbox_ready',$4
      FROM payment_merchant_routes WHERE market_code=$2
      ON CONFLICT (plan_code,market_code,currency) DO UPDATE SET amount_cents=excluded.amount_cents,
        checkout_state=excluded.checkout_state,metadata=excluded.metadata`,
      [code,market,cents,foundations ? {nmi_billing_interval_months:months} : {}]);
  }
  // #480 supplies its own synthetic R2 pair. Isolate the merge fixture from
  // those exact synthetic rows in the combined test restore.
  if (program === 'total-wellness-12' && !r2) await query(`DELETE FROM program_agreement_requirements r
    USING agreement_templates t WHERE t.id=r.agreement_template_id
    AND t.name LIKE 'TEST ONLY 12-Month Intensive %' AND r.program_code='total-wellness-12'`);
  const required = ['client_name','program_name','currency','term_duration','appendix_a_plan_structure',
    'payment_schedule','good_faith_deposit',
    ...(foundations ? ['billing_interval_months','adjusted_billing_payment','monthly_fee'] : [])];
  const body = 'TEST ONLY\n'+required.map(key=>key+' {{'+key+'}}').join('\n');
  const template = r2 ? await scalar(`SELECT id FROM agreement_templates
    WHERE name='TEST ONLY 12-Month Intensive '||$1 AND version='MK7-12-MONTH-INTENSIVE-'||$1||'-R2'`,
    [currency]) : await scalar(`INSERT INTO agreement_templates
    (agreement_key,name,version,content_text,content_hash,audience,document_type,status,merge_schema,published_at)
    VALUES($1,'TEST agreement','local',$2,$3,'client','client_contract','published',$4,now()) RETURNING id`,
    [randomUUID(),body,createHash('sha256').update(body).digest('hex'),{required}]);
  if (!r2) await query(`INSERT INTO program_agreement_requirements
    (program_code,plan_code,billing_choice,currency,agreement_template_id,required,active)
    VALUES($1,$2,$3,$4,$5,true,true)`,[program,code,choice,currency,template]);
  const key = code || 'catalog:'+program+':one_time';
  const schedule = {currency,p_expected_total_cents:cents,p_threshold_cents:cents,p_deposit_cents:0,
    p_deposit_frequency:'monthly',p_deposit_installment_count:1,p_deposit_first_due_date:'2028-01-15',p_installment_count:0};
  let state;
  if (!code && await scalar("select to_regprocedure('public.enroll_with_external_schedule(uuid,text,jsonb,boolean)') is not null")) {
    state = await rpc(staff,'enroll_with_external_schedule($1,$2,$3,false)',[contact,key,schedule]);
  } else {
    state = await rpc(staff,'save_production_client_plan_intent($1,$2)',[contact,key]);
    if (!code) state = await rpc(staff,`record_external_enrollment_deposit(
      $1,$2,$3,0,null,0,null,$4,'monthly',1,'2028-01-15',$4)`,[contact,state.activation_id,key,cents]);
  }
  assert.deepEqual(state.agreement_template_ids,[template]);
  assert.equal(state.currency,currency);
  assert.equal(state.amount_cents,cents);
  if (code) {
    assert.equal(state.minimum_contract_amount_cents,total);
    assert.equal(state.commitment_months,minimum);
    assert.equal(state.billing_choice,choice);
    assert.equal(state.billing_cadence,cadence);
    if (!foundations) assert.equal(state.coverage_months,12);
    // A stale quote cannot reintroduce a retired rate or give a mismatched
    // plan a new agreement. Tamper with a copy only, never the saved snapshot.
    await query('savepoint mismatch');
    await assert.rejects(query(`select private.enrollment_contract_values(
      jsonb_populate_record(a,jsonb_build_object('amount_cents',$2::int)),'{"monthly_fee":"WRONG"}')
      from journey_enrollment_activations a where id=$1`,[state.activation_id,foundations ? 8900 : 1000000]),
      {code:'22023'});
    await query('rollback to mismatch');
  }
  const fields = {client_name:'TEST Adult',currency:'WRONG',monthly_fee:'WRONG',term_duration:'WRONG',
    adjusted_billing_payment:'WRONG',good_faith_deposit:'WRONG',payment_schedule:'WRONG',appendix_a_plan_structure:'WRONG'};
  const agreement = await rpc(staff,'assign_enrollment_agreement($1,$2,$3,true)',[contact,template,fields]);
  const job = await rpc(null,'claim_production_agreement_delivery($1,$2)',[staff,agreement]);
  const invite = job.body.match(/#enroll=([a-f0-9]{64})/)?.[1];
  assert.ok(invite);
  await rpc(null,'finish_production_agreement_delivery($1,$2,$3)',[staff,job.id,'simulated-mailbox']);
  assert.equal(await scalar('select position(\'#enroll=\' in body) from notification_delivery_jobs where id=$1',[job.id]),0);
  return {invite,agreement,contact,activation:state.activation_id};
}

async function notifications(member,activation) {
  return (await query(`select
      count(*) filter (where n.notification_type='account_active')::int as welcome,
      count(*) filter (where n.notification_type='account_active' and d.status='queued'
        and d.recipient=$2 and d.sent_at is null and d.provider_message_id is null)::int as queued,
      count(*) filter (where n.notification_type='billing_access_restored')::int as access_notice,
      (select count(*)::int from private.external_enrollment_receipts where activation_id=$3) as recorded,
      (select count(*)::int from private.payment_receipt_outbox) as receipt_outbox
    from public.member_notifications n left join public.notification_delivery_jobs d
      on d.notification_id=n.id and d.channel='email' where n.user_id=$1`,
    [member,email,activation])).rows[0];
}

async function intensivePayment(next,contact,member,staff,activation,agreement,currency) {
  // Only when the Intensive migration and its local synthetic R2 pair are present.
  await query(src('tests/backend/intensive-provision.sql'));
  await query(src('supabase/tests/intensive/fixtures.sql'));
  await query(src('supabase/tests/intensive/signing.sql'));
  const f = {member_id:member,contact_id:contact,staff_id:staff,activation_id:activation,agreement_id:agreement,email};
  await query('savepoint signed');
  const paid = await scalar('select pg_temp.prove_signing($1)',[f]);
  assert.equal(paid.CAD_cents,currency==='USD'?1441237:1000000);
  assert.equal(paid.credit_cents,1000000);
  assert.equal(paid.balance_cents,2000000);
  assert.equal(paid.full_access_after,true);
  assert.equal(paid.refund_gated,true);
  const notices = await notifications(member,activation);
  assert.equal(notices.welcome,1);
  assert.equal(notices.queued,1);
  console.log(currency,'gateway, replay and refund',notices);
  assert.equal(await rpc(member,'member_paid_access_allowed()'),false);
  if (currency==='USD') {
    await query('rollback to signed');
    const terminal = await scalar('select pg_temp.prove_terminal($1)',[f]);
    assert.equal(terminal.signing_credit_cents,1000000);
    assert.equal(terminal.balance_cents,2000000);
    assert.equal(terminal.duplicate_rejected,true);
    assert.equal(terminal.full_access_after,true);
    const replay = await notifications(member,activation);
    assert.equal(replay.welcome,1);
    assert.equal(replay.queued,1);
    console.log(currency,'terminal and replay',replay);
    assert.equal((await rpc(member,'my_onboarding_context()')).full_access,true);
    await Promise.all([next.waitForURL(origin+'/member/app/'),next.click('#refresh')]);
  }
}

async function walk(program,code,cents,months,market,currency,r2=false) {
  const staff = randomUUID(), member = randomUUID();
  const {invite,agreement,contact,activation} = await prepare(program,code,cents,months,market,currency,staff,r2);
  const sandbox = await browser.newContext({viewport:{width:market==='CA'?390:1280,height:850}});
  const calls = [];
  const account = {id:member,email,email_confirmed_at:new Date().toISOString()};
  let confirmation;
  const handler = createHandler({
    // Substitute a local mailbox lookup for PostgREST. The separate agreement-sign-flow
    // suite exercises the real eligibility function, including resend and expiry handling.
    reserve: (address,digest) => scalar(`select exists(
      select from journey_access_links l join notification_delivery_jobs d
      on d.contact_id=l.contact_id and d.created_at=l.created_at
      join client_agreements g on g.id=d.client_agreement_id and g.sent_at=d.created_at
      where d.status='sent' and d.recipient=$1 and l.active and l.expires_at>now()
        and l.token_hash=$2 and g.id=$3 and g.status='sent')`,[address,digest,agreement]),
    generate: async address => {
      await query('insert into auth.users(id,email) values($1,$2)',[member,address]);
      return 'local-otp';
    },
    mail: async (_,message) => {confirmation=message.text.match(/http:\/\/localhost:3000\/\S+/)?.[0];}
  });
  try {
    await sandbox.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin === origin && u.pathname === '/member/onboarding/') {
        const html = src('member/onboarding/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,'');
        return route.fulfill({contentType:'text/html',body:html});
      }
      if (u.origin === origin && u.pathname === '/member/app/')
        return route.fulfill({contentType:'text/html',body:'TEST redirect target'});
      return route.abort();
    });
    async function open(link) {
      const page = await sandbox.newPage();
      page.setDefaultTimeout(12000);
      await page.exposeFunction('requestSignup',async body=>{
        const response = await handler(new Request(origin,{method:'POST',headers:{origin,'Content-Type':'application/json'},
          body:JSON.stringify(body)}));
        return {data:await response.json(),error:!response.ok};
      });
      await page.exposeFunction('confirmSignup',async ({token_hash,type})=>{
        assert.equal(type,'signup');
        assert.equal(token_hash,'local-otp');
        await query("update auth.users set email_confirmed_at=now()+interval '1 second' where id=$1",[member]);
        return {data:{session:{user:account},user:account}};
      });
      await page.exposeFunction('memberRpc',async (name,args)=>{
        if (name==='my_program_packages') return {data:[]};
        calls.push(name);
        if (name==='claim_onboarding_enrollment') return {data:await rpc(member,name+'($1)',[args.p_token])};
        if (name==='my_onboarding_context') return {data:await rpc(member,name+'()')};
        assert.equal(name,'sign_client_agreement_atomic');
        return {data:await rpc(member,name+'($1,$2,$3,$4)',[args.p_client_agreement_id,
          JSON.stringify(args.p_signatures),args.p_expected_content_hash,args.p_user_agent])};
      });
      await page.goto(link);
      await page.evaluate(() => {
        window.RVA_ENV={appOrigin:location.origin};
        let user=null;
        window.supabase={createClient:()=>({
          functions:{invoke:(_,request)=>window.requestSignup(request.body)},
          auth:{getUser:async()=>({data:{user}}),onAuthStateChange(){},getSession:async()=>({data:{session:null}}),
            verifyOtp:async args=>{const res=await window.confirmSignup(args);user=res.data.user;return res;}},
          rpc:(name,args)=>window.memberRpc(name,args)
        })};
      });
      await page.addStyleTag({content:src('member/onboarding/onboarding.css')});
      await page.addScriptTag({content:src('js/foundations-pricing.js')});
      await page.addScriptTag({content:src('member/onboarding/onboarding.js')});
      assert.equal(await page.evaluate(()=>location.hash),'');
      return page;
    }
    const first = await open(origin+'/member/onboarding/#enroll='+invite);
    await first.fill('#email',email);
    await first.fill('#password','local-only-password');
    await first.click('#create-account');
    await first.waitForSelector('#signup-confirmation');
    assert.ok(confirmation);
    await first.close();
    const next=await open(confirmation);
    await next.waitForSelector('#agreements form');
    const text=await next.textContent('.agreement-copy');
    assert.doesNotMatch(text,/WRONG|\{\{|89\.00|Flexible monthly/);
    assert.ok(text.includes(currency+' '+(cents/100).toFixed(2)));
    assert.ok(!text.includes(currency==='CAD'?'USD':'CAD'));
    if (program==='holistic-foundations') {
      assert.ok(text.includes('billing_interval_months '+months+'\n'));
      assert.ok(text.includes(months===1?'3-month minimum':'monthly_fee Not applicable'));
    }
    if (r2) assert.ok(text.includes('Signing amount 10000.00'));
    else if (program==='total-wellness-12') {
      assert.ok(text.includes('Due at signing: '+currency+' 10000.00'));
      assert.ok(text.includes('Remaining after signing payment: '+currency+' 20000.00'));
    }
    await next.fill('#agreements input:not([type=checkbox])','TEST Adult');
    await next.click('#agreements button');
    assert.ok(!calls.includes('sign_client_agreement_atomic'));
    await next.check('#agreements input[type=checkbox]');
    await next.click('#agreements button');
    await next.getByText('Agreement Signed',{exact:true}).waitFor();
    assert.deepEqual(calls,['claim_onboarding_enrollment','my_onboarding_context','sign_client_agreement_atomic','my_onboarding_context']);
    assert.equal(await rpc(member,'member_paid_access_allowed()'),false);
    assert.equal((await notifications(member,activation)).welcome,0);
    if (r2) await intensivePayment(next,contact,member,staff,activation,agreement,currency);
    if (!code) {
      const receipt = [contact,activation,cents,randomUUID()];
      await rpc(staff,'record_external_enrollment_receipt($1,$2,$3,$4)',receipt);
      const activated = await notifications(member,activation);
      assert.equal(activated.welcome,1);
      assert.equal(activated.queued,1);
      assert.equal(activated.recorded,1);
      assert.equal(await rpc(member,'member_paid_access_allowed()'),true);
      await rpc(staff,'record_external_enrollment_receipt($1,$2,$3,$4)',receipt);
      assert.deepEqual(await notifications(member,activation),activated);
      console.log(program,currency,'first activation and replay',activated);
      await Promise.all([next.waitForURL(origin+'/member/app/'),next.click('#refresh')]);
      assert.equal((await rpc(member,'my_onboarding_context()')).full_access,true);
    }
    assert.equal(await scalar(`select count(*)::int from agreement_acceptances s join client_agreements a
      on a.id=s.client_agreement_id where a.id=$1 and a.status='signed' and s.signed_by_user_id=$2
      and s.accepted_terms and s.content_hash=a.rendered_content_hash and s.content_hash=$3`,
      [agreement,member,createHash('sha256').update(text).digest('hex')]),1);
    await query('set constraints all immediate');
    return text.replaceAll(currency,'CCY');
  } finally { await sandbox.close(); }
}

function pair(spec,r2=false) {
 return test((spec[1] || spec[0])+(r2?' R2 payments':'')+' · Chrome signup, verified claim and signature match CAD / USD',async () => {
  const texts=[];
  for (const [market,currency] of [['CA','CAD'],['US','USD']]) {
    await query('begin');
    try { texts.push(await walk(...spec,market,currency,r2)); }
    finally { await query('rollback'); }
  }
  assert.equal(texts[0],texts[1]);
});
}
for (const spec of cases) pair(spec);
if (existsSync('tests/backend/intensive-provision.sql')) pair(cases.find(([program])=>program==='total-wellness-12'),true);
