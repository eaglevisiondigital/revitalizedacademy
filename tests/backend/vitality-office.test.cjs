'use strict';
const { test, before, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomBytes, randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { JSDOM } = require('jsdom');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE)
  throw Error('Local disposable database required');
const db = new Client();
const query = (sql, params) => db.query(sql, params);
const row = async (sql, params) => (await query(sql, params)).rows[0];
const value = async (sql, params) => Object.values(await row(sql, params))[0];
const hash = () => randomBytes(32).toString('hex');
const identity = {
  first_name:'Synthetic', last_name:'Roadmap', phone:'0000000000',
  referral_source:'Friend / Family', email:'intake@example.invalid'
};
const migration = readFileSync('supabase/environment-migrations/advocate-office/20261231105839_vitality_verified_referral.sql', 'utf8');

async function makeAdvocate(code) {
  const user = randomUUID(), session = randomUUID(), email = user+'@example.invalid';
  const contact = await value("insert into public.contacts(first_name,email) values ('Fixture',$1) returning id",[email]);
  await query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[user,email]);
  await query('insert into auth.sessions(id,user_id) values ($1,$2)',[session,user]);
  const profile = await value(`insert into public.referral_profiles(contact_id,user_id,referral_code,status)
    values ($1,$2,$3,'active') returning id`,[contact,user,code]);
  const digest = require('node:crypto').createHash('sha256').update('Fixture').digest('hex');
  const template = await value(`insert into public.agreement_templates(agreement_key,name,version,content_text,
    content_hash,status,audience,document_type) values ($1,'Fixture','1','Fixture',$2,'published','staff','coach_nda')
    returning id`,[code,digest]);
  const nda = await value(`insert into public.staff_agreements(staff_user_id,agreement_template_id,agreement_key,
    template_version,content_hash,rendered_content_text,rendered_content_hash,status,required,signed_at)
    values ($1,$2,$3,'1',$4,'Fixture',$4,'signed',true,now()) returning id`,[user,template,code,digest]);
  const acceptance = await value(`insert into public.staff_agreement_acceptances(staff_agreement_id,staff_user_id,
    signer_name,accepted_terms,content_hash,signed_at) values ($1,$2,'Fixture',true,$3,now()) returning id`,[nda,user,digest]);
  await query(`insert into private.affiliate_access_policies(policy_key,revision,status,nda_template_id,nda_template_version,
    nda_template_hash,training_mode,training_reference,approved_by,approved_at,approval_reference)
    values ($1,1,'approved',$2,'1',$3,'not_required','fixture',$4,now(),'fixture')`,[code,template,digest,user]);
  await query(`insert into private.affiliate_memberships(user_id,contact_id,referral_profile_id,status,policy_key,
    policy_revision,nda_acceptance_id,role_classification_reference,role_classification_actor_reference,
    release_authorization_reference,release_authorization_actor_reference,access_granted_by,access_granted_at)
    values ($1,$2,$3,'active',$4,1,$5,'fixture','fixture','fixture','fixture',$1,now())`,
    [user,contact,profile,code,acceptance]);
  assert.equal(await value('select private.affiliate_referral_authority($1)',[user]),true);
  return { user, session, profile, code };
}

let first, other;
before(async () => {
  await db.connect();
  await query(readFileSync('tests/backend/vitality-office-fixture.sql','utf8'));
  await query(migration);
  await query('begin');
  await query(`insert into public.journey_definitions(journey_key,name,audience)
      values('assessment_first','Synthetic assessment','lead') on conflict do nothing;
    insert into public.journey_step_definitions(journey_key,step_key,step_order,name,step_type)
      values('assessment_first','vitality_assessment',1,'Synthetic Vitality','assessment') on conflict do nothing`);
  // The recovered onboarding trigger references a field absent on staff_agreements.
  // Seed existing signed NDAs without the unrelated onboarding callback, then restore it.
  await query('alter table public.staff_agreements disable trigger staff_agreements_sync_onboarding');
  first = await makeAdvocate('RVA-1111111111');
  other = await makeAdvocate('RVA-2222222222');
  await query('alter table public.staff_agreements enable trigger staff_agreements_sync_onboarding');
});
beforeEach(() => query('savepoint isolated'));
afterEach(() => query('rollback to isolated; release isolated'));
after(async () => { await query('rollback'); await db.end(); });

// The Edge handler can record both simulated deliveries concurrently. Serialize
// role changes on the single disposable connection, as two separate requests.
let pending = Promise.resolve();
function scoped(role, run) {
  const op = pending.then(async () => {
    await query('savepoint request; set local role '+role);
    try {
      const result = await run();
      await query('reset role; release request');
      return result;
    } catch(error) {
      await query('rollback to request; release request');
      throw error;
    }
  });
  pending = op.catch(()=>{});
  return op;
}
const service = (sql,args) => scoped('service_role',()=>value(sql,args));
const click = data => service('select public.affiliate_referral_touch($1)',[data]);
async function issue(advocate=first) {
  const token = hash();
  const {state} = await click({code:advocate.code,destination_key:'vitality-roadmap',next_hash:token});
  assert.equal(state,'issued');
  return token;
}
const cmd = (action, current, next, payload, touch=null) => service(
  'select public.affiliate_vitality_command($1,$2,$3,$4,$5)',[action,current,next,payload,touch]);
const start = (touch, data=identity, next=hash()) => cmd('start',null,next,data,touch);
const office = (actor,action='contacts.list',input={},key=null) => scoped('authenticated',async()=>{
  await query(`select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,
    [actor.user, {role:'authenticated',sub:actor.user,session_id:actor.session,exp:Math.floor(Date.now()/1000)+3600}]);
  return value('select public.affiliate_friday_operation($1,$2,$3)',[action,input,key]);
});
const chain = () => row(`select d.status, d.verified_at, f.state as pin, x.state as conversion, o.affiliate_user_id as owner,
    t.token_hash, o.source_surface, c.sales_rep_name, c.assigned_to, c.id as contact_id, x.id as receipt
  from private.vitality_assessment_drafts d join public.contacts c on c.id=d.contact_id
  left join private.affiliate_form_pins f on f.source_surface='vitality-roadmap' and f.source_record_id=d.id
  left join private.affiliate_touches t on t.id=f.touch_id and t.affiliate_user_id=f.affiliate_user_id
  left join private.affiliate_conversions x on x.form_pin_id=f.id and x.source_record_id=d.id and x.contact_id=c.id
    and x.source_surface=f.source_surface and x.affiliate_user_id=f.affiliate_user_id
  left join private.affiliate_lead_owners o on o.contact_id=c.id and o.affiliate_user_id=x.affiliate_user_id
    and o.first_conversion_id=x.id where c.email=$1`,[identity.email]);

test('fresh accepted start grants only the issuing advocate a contact before verification',async()=>{
  const token = await issue();
  const response = await start(token);
  assert.deepEqual(Object.keys(response).sort(),['mail_id','recipient','start_identity']);
  const result = await chain();
  assert.equal(result.status,'draft');
  assert.equal(result.verified_at,null);
  assert.equal(result.token_hash,token);
  assert.equal(result.pin,'converted');
  assert.equal(result.conversion,'assigned');
  assert.equal(result.owner,first.user);
  assert.equal(result.source_surface,'vitality-roadmap');
  assert.equal(result.sales_rep_name,null);
  assert.equal(result.assigned_to,null);
  const list = await office(first);
  assert.equal(list.items.length,1);
  assert.equal(list.items[0].id,result.contact_id);
  assert.deepEqual((await office(other)).items,[]);
  await assert.rejects(office(other,'contacts.read',{contact_id:result.contact_id}),/contact_not_found/);
});

test('issued Office link to browser start, signed proxy, Edge, PostgreSQL, Office screen and completion', async t=>{
  const config = require('../../config/production.json');
  const site = config.appOrigin;
  const referral = (await import('../../netlify/functions/affiliate-friday-referral.mjs')).default;
  const {createAffiliateVitalityHandler,vitalityRpc} = await import('../../supabase/functions/vitality-resume/affiliate-referral.ts');
  const {connectLiveAffiliateOffice} = await import('../../portal/affiliate-office/live-office.mjs');
  const officeHandler = (await import('../../netlify/functions/affiliate-friday-office.mjs')).default;
  const secret = hash();
  const env = {RVA_ENVIRONMENT:'production', RVA_APP_ORIGIN:site, SUPABASE_URL:config.supabaseUrl,
    RVA_AFFILIATE_ORIGIN:site, RVA_AFFILIATE_REFERRALS_ENABLED:'true', RVA_AFFILIATE_FORM_PROXY_SECRET:secret,
    RVA_HHL_SUPABASE_SERVICE_ROLE_KEY:'synthetic-only', RVA_AFFILIATE_OFFICE_ENABLED:'true',
    RVA_AFFILIATE_OFFICE_SUPABASE_URL:'https://office.invalid', RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY:'synthetic'};
  const saved = {Netlify:globalThis.Netlify, Deno:globalThis.Deno};
  globalThis.Netlify = globalThis.Deno = {env:{get:key=>env[key]}};
  t.after(()=>Object.assign(globalThis,saved));
  let resume, leads=0, mail=0, final=0;
  const handler = createAffiliateVitalityHandler({
    rpc:async(...params)=>{
      const {name,args} = vitalityRpc(true,...params);
      assert.equal(name,'affiliate_vitality_command');
      return cmd(args.p_action,args.p_hash,args.p_next_hash,args.p_payload,args.p_touch_hash);
    },
    mail:async(_,url)=>{mail++; resume=new URL(url).hash.split('=')[1]; return {state:'accepted'};},
    lead:async()=>{leads++; return {state:'accepted'};},
    final:async()=>{final++;},
  },{enabled:true,secret});
  // No network. Route real handler requests to PostgreSQL and emulate GoTrue for the seeded actor.
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const u = new URL(url);
    if (u.origin==='https://office.invalid') {
      if (u.pathname==='/auth/v1/user') return Response.json({id:first.user,email_confirmed_at:'2026-01-01'});
      assert.equal(u.pathname,'/rest/v1/rpc/affiliate_friday_operation');
      const {p_action,p_input,p_idempotency_key} = JSON.parse(options.body);
      return Response.json(await office(first,p_action,p_input,p_idempotency_key));
    }
    assert.equal(u.origin,config.supabaseUrl);
    if (u.pathname==='/rest/v1/rpc/affiliate_referral_touch')
      return Response.json(await click(JSON.parse(options.body).p_data));
    assert.equal(u.pathname,'/functions/v1/vitality-resume');
    return handler(new Request(url,options));
  });
  const link = await office(first,'links.issue',{destination_path:'/consult.html'},randomUUID());
  const context = {site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'}, deploy:{context:'production'},
    params:{code:new URL(link.url).pathname.split('/').pop()}};
  const redirect = await referral(new Request(link.url),context);
  assert.equal(redirect.status,303);
  assert.equal(redirect.headers.get('Location'),'/consult.html');
  const cookie = redirect.headers.get('Set-Cookie');
  assert.match(cookie,/HttpOnly/);
  const page = new JSDOM(readFileSync('consult.html','utf8'),{url:site+'/consult.html',runScripts:'outside-only'});
  const w = page.window;
  t.after(()=>w.close());
  w.RVA_ENV = {...config,edgeBaseUrl:config.supabaseUrl+'/functions/v1'};
  w.RVA_PUBLIC_CONFIG = {affiliateReferralsEnabled:true};
  w.scrollTo = w.HTMLElement.prototype.scrollIntoView = ()=>{};
  w.CSS={escape:value=>String(value).replace(/[^a-zA-Z0-9_-]/g,c=>'\\'+c)};
  let requests=0;
  w.fetch = async (url,options)=>{
    requests++;
    const request = new Request(new URL(url,site),options);
    assert.equal(request.url,site+'/api/affiliate-referral/vitality');
    request.headers.set('Origin',site);
    request.headers.set('Cookie',cookie.split(';')[0]);
    return referral(request,context);
  };
  for (const file of ['vitality-child.js','vitality55.js','vitality-resume.js']) w.eval(readFileSync('js/'+file,'utf8'));
  const form = w.document.querySelector('[data-vitality-lead-form]');
  for (const [field,data] of Object.entries(identity)) form.elements[field].value=data;
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  const panel=w.document.querySelector('[data-start-confirmation]');
  for(let i=0; i<250 && panel.hidden; i++) await new Promise(done=>setTimeout(done,10));
  assert.equal(panel.hidden,false);
  assert.deepEqual([requests,mail,leads],[1,1,1]);
  const initial = await chain();
  assert.equal(initial.owner,first.user);
  assert.equal(initial.status,'draft');
  assert.equal(initial.token_hash,require('node:crypto').createHash('sha256').update(cookie.split(';')[0].split('=')[1]).digest('hex'));

  const {window} = new JSDOM('<section id="office"></section>',{url:site+'/portal/?workspace=affiliate',pretendToBeVisual:true});
  const host = window.document.querySelector('#office');
  const connection = connectLiveAffiliateOffice({
    doc:window.document, win:window, host, onAccessLost:assert.fail,
    getSession:async()=>({user:{id:first.user},access_token:'local-fixture-only'}),
    fetchImpl:(url,options)=>officeHandler(new Request(url,options),{params:{}})
  });
  t.after(()=>{connection.dispose();window.close();});
  await connection.ready;
  for(let i=0; i<200 && host.textContent.includes('Loading'); i++) await new Promise(done=>setTimeout(done,10));
  assert.match(host.textContent,/Synthetic Roadmap/);
  assert.equal(host.querySelectorAll('[data-affiliate-action="open-contact"]').length,1);
  const send = async data=>{
    const response = await handler(new Request(config.supabaseUrl+'/functions/v1/vitality-resume',{
      method:'POST',headers:{Origin:site,'Content-Type':'application/json'},body:JSON.stringify(data)}));
    assert.equal(response.status,200);
    return response.json();
  };
  const draft=await send({action:'redeem',token:resume});
  assert.equal(draft.status,'draft');
  const completed=await send({action:'finalize',token:draft.token,revision:draft.revision,draft_id:draft.draft_id,
    form:new URLSearchParams({'form-name':'vitality-assessment',email:identity.email,assessment_summary:'Private answer'}).toString()});
  assert.equal(completed.status,'completed');
  assert.equal(final,1);
  assert.equal((await chain()).receipt,initial.receipt);
  assert.equal(await value('select count(*)::int from private.affiliate_conversions'),1);
  assert.doesNotMatch(JSON.stringify(await office(first)),/Private answer|snapshot|token_hash|final_form|verified_at/);
});

test('a later advocate click retains a valid first touch without extending expiry',async()=>{
  const token = await issue();
  const expiry = await value('select expires_at from private.affiliate_touches');
  const click2 = await click({code:other.code,destination_key:'vitality-roadmap',prior_hash:token,next_hash:hash()});
  assert.equal(click2.state,'retained');
  assert.equal(Date.parse(click2.expires_at),expiry.valueOf());
  await start(token);
  assert.equal((await chain()).owner,first.user);
  assert.equal(await value('select count(*)::int from private.affiliate_touches'),1);
});

test('a retry, recovery and later touch cannot replace a receipt',async()=>{
  const token = await issue(), later = await issue(other);
  await start(token);
  const before = await chain();
  assert.deepEqual(await start(later),{});
  await query("update private.vitality_resume_rate_limits set last_request=now()-interval '2 minutes'");
  const recovery = await cmd('recover',null,hash(),{email:identity.email},later);
  assert.ok(recovery.mail_id);
  assert.deepEqual(await chain(),before);
  for (const name of ['form_pins','conversions','lead_owners'])
    assert.equal(await value('select count(*)::int from private.affiliate_'+name),1);
});

test('an empty first pin stays empty even if the form or a later request claims a valid touch',async()=>{
  const token = await issue();
  await start(null,{...identity,affiliate_touch_hash:token,p_touch_hash:token,_inserted_lead:true,affiliate_user_id:first.user});
  await start(token);
  assert.equal((await chain()).pin,'pending');
  assert.equal((await chain()).token_hash,null);
  assert.equal(await value('select count(*)::int from private.affiliate_lead_owners'),0);
});

test('the original service endpoint cannot assign a lead using submitted fields',async()=>{
  const token = await issue();
  const response = await service('select public.vitality_resume_command($1,$2,$3,$4)',
    ['start',null,hash(),{...identity,affiliate_touch_hash:token,p_touch_hash:token}]);
  assert.deepEqual(Object.keys(response).sort(),['mail_id','recipient','start_identity']);
  assert.equal((await chain()).pin,null);
  assert.deepEqual((await office(first)).items,[]);
});

for (const [name,invalidate] of [
  ['expired', "update private.affiliate_touches set created_at=now()-interval '32 days',expires_at=now()-interval '2 days'"],
  ['revoked', 'update private.affiliate_touches set revoked_at=now()'],
  ['suspended', "update private.affiliate_memberships set status='suspended'"],
  ['profile mismatch', 'update private.affiliate_touches set referral_profile_id=$1'],
  ['paused profile', "update public.referral_profiles set status='paused'"],
  ['unconfirmed account', 'update auth.users set email_confirmed_at=null'],
  ['unissued', null]
]) test(name+' cannot grant Office access or prevent ordinary intake',async()=>{
  const token = await issue();
  if (invalidate) await query(invalidate,invalidate.includes('$1')?[other.profile]:[]);
  const result = await start(invalidate?token:hash());
  assert.equal(result.recipient,identity.email);
  assert.equal((await chain()).token_hash,null);
  assert.equal(await value('select count(*)::int from private.affiliate_conversions'),0);
  assert.equal(await value('select count(*)::int from private.affiliate_lead_owners'),0);
});

test('a new draft for an existing contact requires the original verified completion gate',async()=>{
  await query('insert into public.contacts(email) values ($1)',[identity.email]);
  const mail = hash(), session = hash(), ticket = hash(), touch = await issue();
  await start(touch,{...identity,_inserted_lead:true},mail);
  const draft = await chain();
  assert.equal(draft.token_hash,touch);
  assert.equal(draft.pin,'pending');
  assert.deepEqual((await office(first)).items,[]);
  await cmd('redeem',mail,session,{});
  await cmd('prepare_final',session,ticket,{revision:0,form:'private test assessment'});
  assert.deepEqual((await office(first)).items,[]);
  await cmd('finish_final',session,ticket,{},await issue(other));
  assert.equal((await chain()).owner,first.user);
  assert.deepEqual((await office(other)).items,[]);
});

test('an existing Office owner is retained at start and after verified completion',async()=>{
  const id=await value('insert into public.contacts(email) values ($1) returning id',[identity.email]);
  await query("insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface) values ($1,$2,'manual')",
    [id,other.user]);
  const mail=hash(), session=hash(), ticket=hash();
  await start(await issue(),identity,mail);
  assert.deepEqual((await office(first)).items,[]);
  await cmd('redeem',mail,session,{});
  await cmd('prepare_final',session,ticket,{revision:0,form:'private test assessment'});
  await cmd('finish_final',session,ticket,{});
  assert.deepEqual((await office(first)).items,[]);
  assert.equal((await office(other)).items[0].id,id);
  assert.equal((await chain()).conversion,'existing_owner');
});

test('the owner, conversion, pin, draft and new contact roll back together on failure',async()=>{
  await query(`create function private.simulate_error() returns trigger language plpgsql
      as $$begin raise exception 'synthetic conflict'; end;$$;
    create trigger fixture_stop before insert on private.affiliate_lead_owners
    for each row execute function private.simulate_error()`);
  await assert.rejects(start(await issue()),/synthetic conflict/);
  for (const table of ['affiliate_conversions','affiliate_form_pins','affiliate_lead_owners','vitality_assessment_drafts'])
    assert.equal(await value('select count(*)::int from private.'+table),0);
  assert.equal(await value('select count(*)::int from public.contacts where email=$1',[identity.email]),0);
});

test('anonymous visitors and signed-in advocates have no direct intake or conversion authority',async()=>{
  for(const role of ['anon','authenticated']) {
    for(const routine of ['public.affiliate_vitality_command(text,text,text,jsonb,text)',
      'private.vitality_resume_command(text,text,text,jsonb)','public.vitality_resume_command(text,text,text,jsonb)',
      'private.affiliate_finish_conversion(uuid,uuid,uuid)','private.affiliate_pin_form(text,uuid,text)'])
      assert.equal(await value("select has_function_privilege($1,$2,'execute')",[role,routine]),false);
  }
  await assert.rejects(office({...first,session:randomUUID()}),/affiliate_access_unavailable/);
});

test('a changed intake definition blocks replacement',async()=>{
  await query('savepoint drift');
  try { await assert.rejects(query(migration),/Review the current definition/); }
  finally { await query('rollback to drift; release drift'); }
});
