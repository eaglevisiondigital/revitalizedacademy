const {test,before,after,beforeEach,afterEach}=require('node:test');
const assert=require('node:assert/strict');const {randomUUID,randomBytes,createHash}=require('node:crypto');const {Client}=require('pg');
const { resolve } = require('node:path');
const baselineMetadata = resolve(process.env.RVA_BACKEND_FIXTURE_ROOT || resolve(__dirname, '../..'),
  'supabase/baselines/2026-09-26/metadata.json');
if(!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||'')||process.env.PGHOST!=='127.0.0.1')throw Error('Disposable local database required');
const db=new Client(),q=(s,p=[])=>db.query(s,p),value=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0];
let owner,admin,coach,member,other,contact,program;
async function actor(uid,sql,args=[],role='authenticated'){
 await q('savepoint lifecycle_actor');
 try{await q('set local role '+role);await q("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role',$2,true)",[uid||'',role]);const r=await q(sql,args);await q('reset role');await q("select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");await q('release lifecycle_actor');return r;}
 catch(e){await q('rollback to lifecycle_actor');await q('release lifecycle_actor');throw e;}
}
async function user(role,email){const id=randomUUID();await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,email||id+'@example.invalid']);if(role){await q("insert into staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,$2,'active','complete',$3)",[id,role,role==='coach'?'assigned':'all']);await q("update staff_access set onboarding_status='complete' where user_id=$1",[id]);}return id;}
async function seedPermissions(){const m=require(baselineMetadata);for(const r of m.permission_catalog){const k=Object.keys(r);await q('insert into staff_permission_catalog('+k.join(',')+') values('+k.map((_,i)=>'$'+(i+1)).join(',')+') on conflict do nothing',Object.values(r));}for(const r of m.permission_defaults)await q('insert into staff_role_permission_defaults(role,permission_key,allowed) values($1,$2,$3) on conflict do nothing',[r.role,r.permission_key,r.allowed]);}
before(()=>db.connect());
after(()=>db.end());beforeEach(async()=>{await q('begin');await seedPermissions();owner=await user('owner');admin=await user('admin');coach=await user('coach');member=await user();other=await user();contact=await value("insert into contacts(first_name,last_name,email,country) values('Local','Client',$1,'CA') returning id",['client-'+randomUUID()+'@example.invalid']);program='holistic-foundations';await q("insert into program_catalog(program_code,name,program_type,default_commitment_months) values($1,'Local Foundations','membership',6) on conflict(program_code) do nothing",[program]);await q("insert into journey_definitions(journey_key,name,audience) values('direct_membership','Local membership','client') on conflict do nothing");await q("insert into journey_step_definitions(journey_key,step_key,step_order,name,step_type,required) values('direct_membership','application_capture',1,'Contact','form',true),('direct_membership','payment_agreement',2,'Agreement','form',true) on conflict do nothing");});afterEach(()=>q('rollback'));
// This suite models the original three-offer catalog and a publication hold.
// Remove only the disposable upgrade seed, inside each test's rollback. Keep
// the current schema, all triggers and the original actor and permission checks.
beforeEach(async () => {
  assert.equal(await value('select current_database()'),process.env.RVA_TEST_DATABASE);
  assert.equal(await value('select provider_mode from private.payment_configuration where singleton'),'sandbox');
  await q(`DELETE FROM program_agreement_requirements r USING agreement_templates t
    WHERE t.id=r.agreement_template_id AND t.name LIKE 'TEST ONLY 12-Month Intensive %'
      AND r.program_code='total-wellness-12';
    DELETE FROM program_plan_prices WHERE plan_code='total_wellness_12_annual';
    DELETE FROM program_product_plans WHERE plan_code='total_wellness_12_annual';
    DELETE FROM program_catalog WHERE program_code='total-wellness-12' AND name='TEST 12-Month Intensive';
    UPDATE app_runtime_config SET config_value=config_value||'{"status":"held"}'::jsonb
      WHERE config_key='production_client_agreement_publication';
    UPDATE program_plan_prices SET checkout_state='sandbox_ready' WHERE market_code='CA'
      AND plan_code IN ('holistic_foundations_monthly_flex','holistic_foundations_3_month',
        'holistic_foundations_annual_established')`);
});

const create='select public.create_production_client($1,$2) id',save='select public.save_production_client_plan_intent($1,$2) state';
// Reconstruct a historical unscheduled enrollment for legacy read, receipt
// and signature tests. First prove a current authenticated save is refused
// and rolled back. Only the disposable test owner can stage the old data.
// The original enrollment logic checks the same actor and contact. No grants
// change and the deferred constraint still prevents an invalid commit.
async function historicalSelection(staff, client, code) {
  assert.match(code, /^catalog:/);
  assert.equal(await value("select has_function_privilege('authenticated','private.save_enrollment_terms(uuid,text)','EXECUTE')"),false);
  const snapshot = `select coalesce(jsonb_agg(to_jsonb(a) order by id),'[]'::jsonb) from journey_enrollment_activations a where contact_id=$1`;
  const prior = await value(snapshot,[client]);
  await assert.rejects(actor(staff,save,[client,code]), /checkout-ready price or saved external payment schedule/);
  assert.deepEqual(await value(snapshot,[client]),prior);
  await q("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[staff]);
  const result=await q('select private.save_enrollment_terms($1,$2) state',[client,code]);
  await q("select set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
  return result;
}
const payload=()=>({first_name:'Local',last_name:'Client',email:'MixedCase-'+randomUUID()+'@EXAMPLE.INVALID',phone:'+1 (819) 598-3893',source:'manual_staff_entry',referral_source:'Sales Rep',sales_rep_name:'Local Rep'});
async function saveEnrollment(){return (await actor(owner,save,[contact,'holistic_foundations_3_month'])).rows[0].state;}
test('creation normalizes email/phone, keeps source/Sales Rep, retry reuses exact contact without duplicate audit',async()=>{const p=payload(),r=randomUUID(),a=(await actor(owner,create,[r,p])).rows[0].id,b=(await actor(owner,create,[r,p])).rows[0].id;assert.equal(a,b);const c=(await q('select * from contacts where id=$1',[a])).rows[0];assert.equal(c.email,p.email.toLowerCase());assert.equal(c.phone,'8195983893');assert.equal(c.sales_rep_name,'Local Rep');assert.equal(c.first_source,'manual_staff_entry');assert.equal(await value("select count(*)::int from contact_activity where contact_id=$1 and activity_type='production_client_record_prepared'",[a]),1);});
test('existing contact reused and original referral/Sales Rep attribution preserved',async()=>{await q("update contacts set phone='8195983893',first_source='original',referral_source='Sales Rep',sales_rep_name='Original Rep' where id=$1",[contact]);const email=await value('select email from contacts where id=$1',[contact]),p={...payload(),email,referral_source:'Other',referral_source_other:'Later source'};assert.equal((await actor(owner,create,[randomUUID(),p])).rows[0].id,contact);const c=(await q('select * from contacts where id=$1',[contact])).rows[0];assert.equal(c.first_source,'original');assert.equal(c.sales_rep_name,'Original Rep');assert.equal(c.referral_source,'Sales Rep');assert.equal(c.referral_source_other,null);});
test('phone collision with different email rejects without duplicate or identity overwrite',async()=>{await q("update contacts set phone='+1 819 598 3893' where id=$1",[contact]);await assert.rejects(actor(owner,create,[randomUUID(),payload()]),/different email/);assert.equal(await value("select count(*)::int from contacts where phone='+1 819 598 3893'"),1);});
test('creation rejects member/Coach/anonymous, unsupported fields, missing conditional values and request reuse',async()=>{for(const u of [member,coach])await assert.rejects(actor(u,create,[randomUUID(),payload()]),/Authorized/);await assert.rejects(actor(null,create,[randomUUID(),payload()],'anon'),/permission denied/);await assert.rejects(actor(owner,create,[randomUUID(),{...payload(),status:'active'}]),/Unsupported/);await assert.rejects(actor(owner,create,[randomUUID(),{...payload(),sales_rep_name:''}]),/conditional/);const r=randomUUID(),p=payload();await actor(owner,create,[r,p]);await assert.rejects(actor(owner,create,[r,{...p,last_name:'Changed'}]),/details changed/);});
test('Owner/Admin enrollment resolves catalog price/route/commitment without mail or payment and retry reuses identity',async()=>{const s=await saveEnrollment();assert.equal(s.program_code,program);assert.equal(s.plan_code,'holistic_foundations_3_month');assert.equal(s.amount_cents,8900);assert.equal(s.currency,'CAD');assert.equal(s.market_code,'CA');assert.equal(s.merchant_route,'CA_AUTHORIZE_NET');assert.equal(s.commitment_months,3);assert.equal(s.payment_status,'pending');assert.equal(s.member_access,'onboarding');assert.equal(s.invitation,null);assert.equal(s.agreement_mapping_ready,false);await actor(admin,save,[contact,'holistic_foundations_3_month']);assert.equal(await value('select count(*)::int from journey_enrollment_activations where contact_id=$1',[contact]),1);assert.equal(await value('select count(*)::int from payment_records'),0);});
test('enrollment rejects member/Coach/anonymous/inactive/out-of-scope Admin and invalid plan',async()=>{for(const u of [member,coach])await assert.rejects(actor(u,save,[contact,'holistic_foundations_3_month']),/Authorized/);await assert.rejects(actor(null,save,[contact,'holistic_foundations_3_month'],'anon'),/permission denied/);await q("update staff_access set contact_scope='assigned' where user_id=$1",[admin]);await assert.rejects(actor(admin,save,[contact,'holistic_foundations_3_month']),/scope/);await assert.rejects(actor(owner,save,[contact,'unknown']),/Active program and approved plan/);await q("update staff_access set status='inactive' where user_id=$1",[owner]);await assert.rejects(saveEnrollment(),/Authorized/);});
test('payment holds deny manual paid/waived state, URL, ledger writes, even zero-price full access',async()=>{await saveEnrollment();for(const s of ['paid','waived','partially_paid'])await assert.rejects(actor(owner,'update journey_enrollment_activations set payment_status=$1 where contact_id=$2',[s,contact]),/Payments v1/);await assert.rejects(actor(owner,"update journey_enrollment_activations set payment_url='https://example.invalid/pay' where contact_id=$1",[contact]),/Payments v1/);await assert.rejects(actor(owner,"insert into payment_records(contact_id,amount_cents,payment_method,recorded_by) values($1,8900,'cash',$2)",[contact,owner]),/permission denied/);await q('savepoint held_ledger');await assert.rejects(q("insert into payment_records(contact_id,amount_cents,payment_method,recorded_by) values($1,8900,'cash',$2)",[contact,owner]),/payment recording/);await q('rollback to held_ledger');await q('release held_ledger');await q('update journey_enrollment_activations set amount_cents=0 where contact_id=$1',[contact]);assert.equal(await value('select private.enrollment_payment_satisfied(a) from journey_enrollment_activations a where contact_id=$1',[contact]),false);assert.equal((await actor(member,'select public.member_paid_access_allowed() ok')).rows[0].ok,false);});
test('production origin configured and no beta recipient registry or synthetic recorder promoted',async()=>{assert.deepEqual(await value("select config_value from app_runtime_config where config_key='client_onboarding'"),{origin:'https://revitalizedacademy.com'});assert.equal(await value("select to_regprocedure('public.record_enrollment_payment(uuid,integer,text,text,text,text)') is not null"),false);assert.equal(await value("select to_regclass('private.beta_test_recipients') is not null"),false);});
test('new private request table RLS enabled and browser/service cannot read cached identity',async()=>{assert.equal(await value("select relrowsecurity from pg_class where oid='private.production_client_creation_requests'::regclass"),true);for(const role of ['authenticated','anon','service_role'])await assert.rejects(actor(member,'select * from private.production_client_creation_requests',[],role),/permission denied/);});
test('wrong/unverified/modified invitation cannot claim existing enrollment; verified intended user can',async()=>{await saveEnrollment();const email=await value('select email from contacts where id=$1',[contact]);const intended=await user(null,email),token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex');await q("insert into journey_access_links(contact_id,journey_id,token_hash,expires_at) select contact_id,journey_id,$2,now()+interval '1 day' from journey_enrollment_activations where contact_id=$1",[contact,hash]);await assert.rejects(actor(other,'select public.claim_onboarding_enrollment($1)',[token]),/unavailable/);await q('update auth.users set email_confirmed_at=null where id=$1',[intended]);await assert.rejects(actor(intended,'select public.claim_onboarding_enrollment($1)',[token]),/verified/);await q('update auth.users set email_confirmed_at=now() where id=$1',[intended]);await actor(intended,'select public.claim_onboarding_enrollment($1)',[token]);const c=(await actor(intended,'select public.my_onboarding_context() c')).rows[0].c;assert.equal(c.full_access,false);assert.equal(c.enrollments.length,1);assert.equal(c.enrollments[0].payment_url,null);assert.equal((await actor(other,'select public.my_onboarding_context() c')).rows[0].c.enrollments.length,0);});

async function agreementFixture(){
 await saveEnrollment();const email=await value('select email from contacts where id=$1',[contact]);const client=await user(null,email);
 await q('update client_access set user_id=$2,needs_onboarding_claim=false where contact_id=$1',[contact,client]);
 await q("update app_runtime_config set config_value='{\"status\":\"released\",\"reason\":\"local_test_only\"}' where config_key='production_client_agreement_publication'");
 const text='Local disposable contract for {{client_name}}',h=createHash('sha256').update(text).digest('hex');
 const template=await value("insert into agreement_templates(agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema) values($1,'Local contract','local',$2,$3,'published','client','client_contract','{\"required\":[\"client_name\"],\"optional\":[]}') returning id",['local-'+randomUUID(),text,h]);
 await q("insert into program_agreement_requirements(program_code,agreement_template_id,required,active,billing_choice,currency,plan_code) values($1,$2,true,true,'monthly','CAD','holistic_foundations_3_month')",[program,template]);
 const id=(await actor(owner,'select public.prepare_client_contract($1,$2,$3,true) id',[contact,template,{client_name:'Local Adult'}])).rows[0].id;
 const a=(await q('select * from client_agreements where id=$1',[id])).rows[0];return {client,a,template};
}
test('authorized contract preparation queues production-only mail, immutable authenticated signature is idempotent, paid access remains denied',async()=>{
 const {client,a}=await agreementFixture(),args=[a.id,JSON.stringify([{signer_role:'primary_client',signer_name:'Local Adult'}]),a.rendered_content_hash];
 const job=(await q('select recipient,body from notification_delivery_jobs where client_agreement_id=$1',[a.id])).rows[0];assert.ok(job.body.includes('https://revitalizedacademy.com/member/onboarding/'));assert.ok(!job.body.includes('beta.revitalizedacademy.com'));
 const first=(await actor(client,'select public.sign_client_agreement_atomic($1,$2,$3) id',args)).rows[0].id;
 const before=(await q('select * from agreement_acceptances where id=$1',[first])).rows[0];
 assert.equal((await actor(client,'select public.sign_client_agreement_atomic($1,$2,$3) id',args)).rows[0].id,first);assert.deepEqual((await q('select * from agreement_acceptances where id=$1',[first])).rows[0],before);
 await assert.rejects(actor(owner,"update client_agreements set rendered_content_text='tampered' where id=$1",[a.id]),/immutable/);
 assert.equal((await actor(client,'select public.member_paid_access_allowed() ok')).rows[0].ok,false);
});
test('agreement signing denies unrelated, stale-hash, double-signature and unverified requests; browser cannot forge acceptance',async()=>{
 const {client,a}=await agreementFixture(),sig=[{signer_role:'primary_client',signer_name:'Local Adult'}];
 await assert.rejects(actor(other,'select public.sign_client_agreement_atomic($1,$2,$3)',[a.id,JSON.stringify(sig),a.rendered_content_hash]),/not found/);
 await assert.rejects(actor(client,'select public.sign_client_agreement_atomic($1,$2,$3)',[a.id,JSON.stringify(sig),'stale']),/content changed/);
 await assert.rejects(actor(client,'select public.sign_client_agreement_atomic($1,$2,$3)',[a.id,JSON.stringify([...sig,...sig]),a.rendered_content_hash]),/Exactly one/);
 await q('update auth.users set email_confirmed_at=null where id=$1',[client]);await assert.rejects(actor(client,'select public.sign_client_agreement_atomic($1,$2,$3)',[a.id,JSON.stringify(sig),a.rendered_content_hash]),/Verified/);
 await assert.rejects(actor(client,"insert into agreement_acceptances(client_agreement_id,contact_id,signed_by_user_id,signer_name,accepted_terms,content_hash) values($1,$2,$3,'Forged',true,$4)",[a.id,contact,client,a.rendered_content_hash]),/permission denied/);
 assert.equal(await value('select count(*)::int from agreement_acceptances'),0);
});
test('contract preparation denies Coach/member/out-of-scope Admin and missing mapping',async()=>{
 const {a,template}=await agreementFixture();for(const who of [coach,member])await assert.rejects(actor(who,'select public.prepare_client_contract($1,$2,$3,false)',[contact,template,{client_name:'Local Adult'}]),/Authorized/);
 await q("update staff_access set contact_scope='assigned' where user_id=$1",[admin]);await assert.rejects(actor(admin,'select public.prepare_client_contract($1,$2,$3,false)',[contact,template,{client_name:'Local Adult'}]),/scope/);
 await q('delete from program_agreement_requirements where program_code=$1',[program]);await assert.rejects(actor(owner,'select public.prepare_client_contract($1,$2,$3,false)',[contact,template,{client_name:'Local Adult'}]),/mapping required/);
});
test('tampered beta onboarding origin cannot issue production invitation',async()=>{
 const {a, template}=await agreementFixture();
 await q("UPDATE client_agreements SET status='viewed' WHERE id=$1",[a.id]);
 await q("update app_runtime_config set config_value='{\"origin\":\"https://beta.revitalizedacademy.com\"}' where config_key='client_onboarding'");
 await assert.rejects(actor(owner,"update client_agreements set sent_at=now()+interval '1 second' where id=$1",[a.id]),{code:'42501'});
 await assert.rejects(actor(owner,'select public.prepare_client_contract($1,$2,$3,true)',[contact,template,{client_name:'Local Adult'}]),/approved HTTPS/);
});

test('three approved plans resolve from country while annual remains eligibility-gated',async()=>{
 await assert.rejects(actor(owner,save,[contact,'unknown']),/Active program and approved plan/);await assert.rejects(actor(owner,save,[contact,'holistic_foundations_annual_established']),/six qualifying months/);
 await actor(owner,save,[contact,'holistic_foundations_monthly_flex']);let s=(await actor(owner,'select public.production_client_enrollment_state($1) s',[contact])).rows[0].s;assert.equal(s.amount_cents,10000);assert.equal(s.commitment_months,1);
 await actor(owner,save,[contact,'holistic_foundations_3_month']);s=(await actor(owner,'select public.production_client_enrollment_state($1) s',[contact])).rows[0].s;assert.equal(s.amount_cents,8900);assert.equal(s.minimum_contract_amount_cents,26700);assert.equal(s.commitment_months,3);
});
test('legal gate stores enrollment but blocks publication, mapping, preparation and delivery fail closed',async()=>{
 const s=await saveEnrollment();assert.equal(s.agreement_publication_status,'held');assert.equal(s.agreement_mapping_ready,false);assert.equal(s.agreement_count,0);
 const text='Held local contract for {{client_name}}',h=createHash('sha256').update(text).digest('hex');
 const draft=await value("insert into agreement_templates(agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema) values($1,'Held contract','local',$2,$3,'draft','client','client_contract','{\"required\":[\"client_name\"],\"optional\":[]}') returning id",['held-'+randomUUID(),text,h]);
 await assert.rejects(actor(owner,"update agreement_templates set status='published' where id=$1",[draft]),/publication is held/);
 await assert.rejects(actor(owner,"insert into program_agreement_requirements(program_code,agreement_template_id,required,active,billing_choice,currency,plan_code) values($1,$2,true,true,'monthly','CAD','holistic_foundations_3_month')",[program,draft]),/publication is held/);
 await assert.rejects(actor(owner,'select public.prepare_client_contract($1,$2,$3,true)',[contact,draft,{client_name:'Local Adult'}]),/publication is held/);
 assert.equal(await value('select count(*)::int from notification_delivery_jobs'),0);
});
test('plan-specific agreement mapping cannot cross Holistic Foundations plans',async()=>{
 await q("update app_runtime_config set config_value='{\"status\":\"released\",\"reason\":\"local_test_only\"}' where config_key='production_client_agreement_publication'");
 await actor(owner,save,[contact,'holistic_foundations_monthly_flex']);
 const text='Three-month-only local contract for {{client_name}}',h=createHash('sha256').update(text).digest('hex');
 const template=await value("insert into agreement_templates(agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema) values($1,'Three month contract','local',$2,$3,'published','client','client_contract','{\"required\":[\"client_name\"],\"optional\":[]}') returning id",['three-'+randomUUID(),text,h]);
 await assert.rejects(actor(owner,"insert into program_agreement_requirements(program_code,agreement_template_id,required,active,billing_choice,currency,plan_code) values($1,$2,true,true,'monthly','CAD','holistic_foundations_3_month')",[program,template]),/plan-specific/);
 // The newer browser guard rejects raw writes earlier. Verify the underlying
 // plan isolation trigger independently using the disposable fixture role.
 await q('savepoint sibling_mapping');
 await assert.rejects(q("insert into program_agreement_requirements(program_code,agreement_template_id,required,active,billing_choice,currency,plan_code) values($1,$2,true,true,'monthly','CAD','holistic_foundations_3_month')",[program,template]),/plan-specific/);
 await q('rollback to sibling_mapping');
 await q('release sibling_mapping');
 const state=(await actor(owner,'select public.production_client_enrollment_state($1) s',[contact])).rows[0].s;assert.equal(state.agreement_mapping_ready,false);assert.equal(state.agreement_count,0);
 await assert.rejects(actor(owner,'select public.prepare_client_contract($1,$2,$3,false)',[contact,template,{client_name:'Local Adult'}]),/plan-specific|billing-specific/);
});
test('service-only agreement dispatch preserves contact scope, leases once, redacts private link after provider acceptance',async()=>{
 const {a}=await agreementFixture();const claim='select public.claim_production_agreement_delivery($1,$2) job';
 for(const role of ['anon','authenticated'])await assert.rejects(actor(owner,claim,[owner,a.id],role),/permission denied/);
 await assert.rejects(actor(null,claim,[member,a.id],'service_role'),/Owner\/Admin/);
 await q("update staff_access set contact_scope='assigned' where user_id=$1",[admin]);await assert.rejects(actor(null,claim,[admin,a.id],'service_role'),/scope/);
 const job=(await actor(null,claim,[owner,a.id],'service_role')).rows[0].job;assert.ok(job.body.includes('https://revitalizedacademy.com'));
 assert.equal((await actor(null,claim,[owner,a.id],'service_role')).rows[0].job,null);
 await actor(null,'select public.finish_production_agreement_delivery($1,$2,$3)',[owner,job.id,'local-message-id'],'service_role');
 const row=(await q('select * from notification_delivery_jobs where id=$1',[job.id])).rows[0];assert.equal(row.status,'sent');assert.equal(row.provider_message_id,'local-message-id');assert.ok(!row.body.includes('https://'));assert.equal(row.attempt_count,1);
});
test('recovery reservations are service-only, normalized, persistent, non-enumerating and minute/hour limited',async()=>{
 const call='select public.reserve_production_member_recovery($1) ok',email='Local-Recovery@example.invalid';
 for(const role of ['anon','authenticated'])await assert.rejects(actor(member,call,[email],role),/permission denied/);
 assert.equal((await actor(null,call,[email],'service_role')).rows[0].ok,true);
 assert.equal((await actor(null,call,[email.toLowerCase()],'service_role')).rows[0].ok,false);
 assert.equal(await value('select count(*)::int from private.production_member_recovery_limits'),1);
 for(let i=1;i<6;i++){await q("update private.production_member_recovery_limits set last_requested=now()-interval '2 minutes'");assert.equal((await actor(null,call,[email],'service_role')).rows[0].ok,true);}
 await q("update private.production_member_recovery_limits set last_requested=now()-interval '2 minutes'");assert.equal((await actor(null,call,[email],'service_role')).rows[0].ok,false);
 await assert.rejects(actor(null,'select * from private.production_member_recovery_limits',[],'service_role'),/permission denied/);
});
test('assigned Coach scope and private-health permission remain independent; member/anonymous admin mutation denied',async()=>{
 await q('update contacts set assigned_to=$2 where id=$1',[contact,coach]);const unseen=await value("insert into contacts(first_name,last_name,email) values('Other','Client',$1) returning id",['other-'+randomUUID()+'@example.invalid']);
 assert.equal((await actor(coach,'select public.staff_action_allowed($1,$2) ok',['health.private.view',contact])).rows[0].ok,true);
 assert.equal((await actor(coach,'select public.staff_action_allowed($1,$2) ok',['health.private.view',unseen])).rows[0].ok,false);
 await q("insert into staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,'health.private.view',false,$1) on conflict(user_id,permission_key) do update set allowed=false",[coach]);
 assert.equal((await actor(coach,'select public.staff_action_allowed($1,$2) ok',['health.private.view',contact])).rows[0].ok,false);
 await assert.rejects(actor(member,save,[contact,'holistic_foundations_3_month']),/Authorized/);
});
test('exact approved six program defaults are inherited without granting paid access or enabling unfinished modules',async()=>{
 const keys=['biometrics','fitness_plans','habit_builder','nutrition_plans','platform_access','tracking'];
 assert.deepEqual((await q("select entitlement_key from program_entitlement_templates where program_code=$1 and active order by entitlement_key",[program])).rows.map(r=>r.entitlement_key),keys);
 await saveEnrollment();const id=await value('select membership_id from client_access where contact_id=$1',[contact]);
 assert.deepEqual((await q("select entitlement_key from membership_entitlements where membership_id=$1 and status='active' order by entitlement_key",[id])).rows.map(r=>r.entitlement_key),keys);
 assert.equal(await value('select private.full_member_access()'),false);
});
test('plan options resolve three catalog plans for Canada and keep annual ineligible before six months',async()=>{
 const result=(await actor(owner,'select public.production_client_plan_options($1) p',[contact])).rows[0].p;assert.equal(result.market_code,'CA');assert.equal(result.plans.length,3);assert.deepEqual(result.plans.map(p=>[p.plan_code,p.amount_cents,p.currency,p.merchant_route]),[
  ['holistic_foundations_monthly_flex',10000,'CAD','CA_AUTHORIZE_NET'],['holistic_foundations_3_month',8900,'CAD','CA_AUTHORIZE_NET'],['holistic_foundations_annual_established',94800,'CAD','CA_AUTHORIZE_NET']]);assert.equal(result.plans[2].eligibility.eligible,false);assert.equal(result.plans[2].eligibility.required_months,6);
});
test('annual override is Owner/Admin-only, reasoned, audited and never enables payment or agreements',async()=>{
 await assert.rejects(actor(coach,'select public.set_program_plan_eligibility_override($1,$2,true,$3,null)',[contact,'holistic_foundations_annual_established','Qualified exception evidence']),/Authorized/);
 await assert.rejects(actor(owner,'select public.set_program_plan_eligibility_override($1,$2,true,$3,null)',[contact,'holistic_foundations_annual_established','short']),/meaningful/);
 const e=(await actor(owner,'select public.set_program_plan_eligibility_override($1,$2,true,$3,null) e',[contact,'holistic_foundations_annual_established','Documented legacy participation exception'])).rows[0].e;assert.equal(e.eligible,true);assert.equal(e.override_active,true);
 const s=(await actor(owner,save,[contact,'holistic_foundations_annual_established'])).rows[0].state;assert.equal(s.amount_cents,94800);assert.equal(s.billing_cadence,'annual');assert.equal(s.coverage_months,12);assert.equal(s.agreement_mapping_ready,false);assert.equal(await value('select count(*)::int from payment_records'),0);assert.equal(await value("select count(*)::int from contact_activity where contact_id=$1 and activity_type='program_plan_eligibility_override'",[contact]),1);
});
test('six authoritative active months establish annual eligibility without combining pending/test history',async()=>{
 await saveEnrollment();await q("update client_memberships set status='active',starts_at=now()-interval '7 months',metadata='{}' where primary_contact_id=$1",[contact]);let result=(await actor(owner,'select public.production_client_plan_options($1) p',[contact])).rows[0].p;assert.equal(result.plans.find(p=>p.plan_code==='holistic_foundations_annual_established').eligibility.eligible,true);
 await q("update client_memberships set metadata='{\"synthetic\":true}' where primary_contact_id=$1",[contact]);result=(await actor(owner,'select public.production_client_plan_options($1) p',[contact])).rows[0].p;assert.equal(result.plans.find(p=>p.plan_code==='holistic_foundations_annual_established').eligibility.eligible,false);
});
test('US and GB use isolated explicit currencies/routes and GBP stays configuration pending',async()=>{
 await q("update contacts set country='United States' where id=$1",[contact]);let result=(await actor(owner,'select public.production_client_plan_options($1) p',[contact])).rows[0].p;assert.equal(result.market_code,'US');assert.ok(result.plans.every(p=>p.currency==='USD'&&p.merchant_route==='US_AUTHORIZE_NET'&&p.checkout_state==='held'));
 await q("update contacts set country='United Kingdom' where id=$1",[contact]);result=(await actor(owner,'select public.production_client_plan_options($1) p',[contact])).rows[0].p;assert.equal(result.market_code,'GB');assert.ok(result.plans.every(p=>p.currency==='GBP'&&p.merchant_route==='GB_PAYMENT_PROVIDER_PENDING'&&p.checkout_state==='configuration_pending'));
 await q("update contacts set country=null where id=$1",[contact]);
 const missing=await enrollmentOptions();
 assert.equal(missing.country_required,true);
 assert.deepEqual(missing.plans,[]);
 await assert.rejects(saveEnrollment(),/Set the client country/);
});
test('catalog tables are not directly readable or writable by browsers and all routes remain disabled',async()=>{
 for(const table of ['program_product_plans','program_plan_prices','payment_merchant_routes','program_plan_eligibility_overrides'])for(const role of ['anon','authenticated'])await assert.rejects(actor(member,'select * from public.'+table,[],role),/permission denied/);
 assert.equal(await value('select count(*)::int from payment_merchant_routes where payment_enabled'),0);assert.equal(await value("select config_value->>'status' from app_runtime_config where config_key='production_client_agreement_publication'"),'held');assert.equal(await value("select count(*)::int from program_agreement_requirements where program_code='holistic-foundations' and active"),0);
});

const setCountry = 'SELECT public.set_enrollment_country($1,$2)';
async function enrollmentOptions() {
  return (await actor(owner, 'SELECT public.production_client_plan_options($1) AS options', [contact])).rows[0].options;
}
async function enrollmentState() {
  return (await actor(owner, 'SELECT public.production_client_enrollment_state($1) AS state', [contact])).rows[0].state;
}
async function catalogFixture() {
  await q(`INSERT INTO program_catalog(program_code,name,program_type,default_commitment_months,pricing,metadata) VALUES
    ('vitality-accelerator-cohort','TEST Vitality Accelerator Cohort','cohort',null,'{"one_time_cents":100000}','{"duration_days":40}'),
    ('vitality-accelerator','TEST Vitality Accelerator','coaching',null,'{"one_time_cents":200000}','{"duration_days":40}'),
    ('total-wellness-6','TEST 6-Month Wellness Intensive','coaching',6,'{}','{}'),
    ('total-wellness-12','TEST 12-Month Total Wellness Intensive','coaching',12,'{}','{}'),
    ('test-recurring','TEST Recurring','membership',4,'{"weekly_cents":2000,"monthly_cents":7900,"currency":"CAD"}','{}')`);
}

test('Unsupported country blocks assignment until authorized staff set a market on this record', async () => {
  await catalogFixture();
  await q("UPDATE contacts SET country='Unknown' WHERE id=$1", [contact]);
  const missing = await enrollmentOptions();
  assert.equal(missing.country_required, true);
  assert.equal(missing.market_code, null);
  assert.equal(missing.programs.length, 6);
  assert.deepEqual(missing.plans, []);
  await assert.rejects(actor(owner, save, [contact, 'catalog:total-wellness-6:coach']), /Set the client country/);
  for (const country of ['AU', '', null]) await assert.rejects(actor(owner, setCountry, [contact, country]), { code: '22023' });
  for (const id of [member, coach]) await assert.rejects(actor(id, setCountry, [contact, 'CA']), { code: '42501' });
  await assert.rejects(actor(null, setCountry, [contact, 'CA'], 'anon'), { code: '42501' });
  await q("UPDATE staff_access SET contact_scope='assigned' WHERE user_id=$1", [admin]);
  await assert.rejects(actor(admin, setCountry, [contact, 'CA']), /scope/);
  await q("INSERT INTO staff_permission_overrides(user_id,permission_key,allowed,updated_by) VALUES($1,'crm.manage',false,$1)", [owner]);
  await assert.rejects(actor(owner, setCountry, [contact, 'CA']), /Manage People & CRM/);
  assert.equal(await value('SELECT country FROM contacts WHERE id=$1', [contact]), 'Unknown');
  await q("DELETE FROM staff_permission_overrides WHERE user_id=$1 AND permission_key='crm.manage'", [owner]);
  await actor(owner, setCountry, [contact, 'CA']);
  await assert.rejects(actor(owner, setCountry, [contact, 'GB']), { code: '40001' });
  assert.equal(await value('SELECT country FROM contacts WHERE id=$1', [contact]), 'CA');
  assert.equal(await value("SELECT count(*)::int FROM contact_activity WHERE contact_id=$1 AND activity_type='enrollment_country_set' AND actor_user_id=$2", [contact, owner]), 1);
  const available = await enrollmentOptions();
  assert.equal(available.country_required, false);
  assert.deepEqual(available.plans.filter(p => p.program_code === program).map(p => p.display_name), [
    'Holistic Foundations Monthly Flex', 'Holistic Foundations 3-Month Commitment', 'Established Member Annual',
  ]);
  assert.equal((await saveEnrollment()).currency, 'CAD');
});

test('Catalog choices save and read back per program without a payment, agreement or paid access', async () => {
  await catalogFixture();
  const options = await enrollmentOptions();
  assert.equal(options.programs.length, 6);
  assert.equal(options.plans.length, 9);
  for (const [code, cadence, cents, days, months] of [
    ['vitality-accelerator-cohort', 'one_time', 100000, 40, null],
    ['vitality-accelerator', 'one_time', 200000, 40, null],
    ['total-wellness-6', 'coach', null, null, 6],
    ['total-wellness-12', 'coach', null, null, 12],
    ['test-recurring', 'weekly', 2000, null, 4],
    ['test-recurring', 'monthly', 7900, null, 4],
  ]) {
    const key = 'catalog:' + code + ':' + cadence;
    const choice = options.plans.find(p => p.plan_code === key);
    assert.equal(choice.program_code, code);
    assert.equal(choice.catalog_cents, cents);
    assert.equal(choice.duration_days, days);
    assert.equal(choice.minimum_commitment_months, months);
    assert.equal(choice.payment_enabled, false);
    const saved = (await historicalSelection(admin, contact, key)).rows[0].state;
    const state = await enrollmentState();
    assert.deepEqual(state, saved);
    assert.equal(state.program_code, code);
    assert.equal(state.enrollment_created, true);
    assert.deepEqual(state.enrollment_plan, choice);
    assert.equal(state.billing_choice, cadence);
    assert.equal(state.amount_cents, choice.currency === 'CAD' ? cents : null);
    assert.equal(state.plan_code, null);
    assert.equal(state.plan_price_id, null);
    assert.equal(state.merchant_route, null);
    assert.equal(state.activation_status, 'pending');
    assert.equal(state.membership_status, 'pending');
    assert.equal(state.member_access, 'onboarding');
    assert.equal(state.ready_for_access, false);
    assert.equal(state.agreement_mapping_ready, false);
    assert.equal(state.payment_satisfied, false);
    assert.equal(state.agreement_count, 0);
  }
  await historicalSelection(owner, contact, 'catalog:test-recurring:monthly');
  assert.equal(await value("SELECT count(*)::int FROM contact_activity WHERE contact_id=$1 AND activity_type='production_plan_intent_configured'", [contact]), 6);
  assert.equal(await value('SELECT count(*)::int FROM private.payment_requests WHERE contact_id=$1', [contact]), 0);
  assert.equal(await value('SELECT count(*)::int FROM payment_records WHERE contact_id=$1', [contact]), 0);
  assert.equal(await value('SELECT count(*)::int FROM notification_delivery_jobs'), 0);
});

test('Inactive, fabricated, cross-program and restricted payment choices cannot be saved', async () => {
  await catalogFixture();
  await q("UPDATE program_catalog SET active=false WHERE program_code='vitality-accelerator'");
  await q("UPDATE program_plan_prices SET active=false WHERE market_code='CA' AND plan_code='holistic_foundations_monthly_flex'");
  const options = await enrollmentOptions();
  assert.equal(options.programs.some(p => p.program_code === 'vitality-accelerator'), false);
  assert.equal(options.plans.some(p => p.program_code === 'vitality-accelerator'), false);
  for (const code of ['catalog:vitality-accelerator:one_time', 'catalog:total-wellness-6:one_time',
    'catalog:holistic-foundations:monthly', 'catalog:vitality-accelerator-cohort:coach', 'holistic_foundations_monthly_flex', null]) {
    await assert.rejects(actor(owner, save, [contact, code]), /Active program and approved plan/);
  }
  await assert.rejects(actor(member, save, [contact, 'catalog:test-recurring:monthly']), /Authorized/);
  assert.equal((await enrollmentState()).enrollment_created, false);
});

test('Pending reassignment updates the linked membership and entitlements without duplicating the activation', async () => {
  await catalogFixture();
  const first = await saveEnrollment();
  const membership = await value('SELECT membership_id FROM client_access WHERE contact_id=$1', [contact]);
  for (const code of ['catalog:vitality-accelerator:one_time', 'holistic_foundations_3_month']) {
    const state = (await (code.startsWith('catalog:') ? historicalSelection(owner,contact,code) : actor(owner,save,[contact,code]))).rows[0].state;
    assert.equal(state.activation_id, first.activation_id);
    assert.equal(state.enrollment_plan.plan_code, code);
    const { rows } = await q(`SELECT m.*, ca.membership_id FROM client_memberships m
      JOIN client_access ca ON ca.membership_id=m.id WHERE m.primary_contact_id=$1`, [contact]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].membership_id, membership);
    assert.deepEqual(rows[0].metadata.enrollment_plan, state.enrollment_plan);
    for (const field of ['program_code', 'plan_code', 'plan_price_id', 'merchant_route', 'amount_cents',
      'currency', 'market_code', 'billing_choice', 'billing_cadence', 'commitment_months', 'minimum_contract_amount_cents']) {
      assert.equal(rows[0][field], state[field], field);
    }
    assert.equal(await value("SELECT count(*)::int FROM membership_entitlements WHERE membership_id=$1 AND status='active'", [membership]),
      code === 'holistic_foundations_3_month' ? 6 : 0);
  }
  assert.equal(await value('SELECT count(*)::int FROM journey_enrollment_activations WHERE contact_id=$1', [contact]), 1);
});

test('Retired product remains readable and a pending enrollment can switch to a current choice', async () => {
  await catalogFixture();
  const initial = await saveEnrollment();
  await q('UPDATE program_product_plans SET active=false WHERE plan_code=$1', [initial.plan_code]);
  const read = await enrollmentState();
  assert.deepEqual(read.enrollment_plan, initial.enrollment_plan);
  assert.equal(read.eligibility, null);
  assert.equal((await enrollmentOptions()).plans.some(p => p.plan_code === initial.plan_code), false);
  const next = (await actor(owner, save, [contact, 'holistic_foundations_monthly_flex'])).rows[0].state;
  assert.equal(next.activation_id, initial.activation_id);
  assert.equal(next.plan_code, 'holistic_foundations_monthly_flex');
});

test('First assignment leaves existing protected access intact even without a previous activation', async () => {
  await q("INSERT INTO client_access(contact_id,status) VALUES($1,'inactive')", [contact]);
  for (const status of ['inactive','suspended','payment_suspended','active','ready']) {
    await q('UPDATE client_access SET status=$2 WHERE contact_id=$1', [contact, status]);
    await assert.rejects(saveEnrollment(), /terms are locked/);
    assert.equal(await value('SELECT status FROM client_access WHERE contact_id=$1', [contact]), status);
    assert.equal((await enrollmentState()).enrollment_created, false);
  }
});

const intensivePlan = 'catalog:total-wellness-6:one_time';
const signAgreement = 'SELECT public.sign_client_agreement_atomic($1,$2,$3)';
const primary = JSON.stringify([{signer_role:'primary_client', signer_name:'TEST Client'}]);

async function correctedEnrollment() {
  await catalogFixture();
  await q(`UPDATE program_catalog SET pricing='{"one_time_cents":900000,"currency":"CAD"}'
    WHERE program_code='total-wellness-6'`);
  const {a, client} = await agreementFixture();
  const state = (await historicalSelection(admin, contact, intensivePlan)).rows[0].state;
  return {a, client, state};
}

test('correcting a sent contract withdraws signing and delivery, audits both terms and keeps one membership', async () => {
  const {a, client, state} = await correctedEnrollment();
  assert.equal(state.activation_id, a.activation_id);
  assert.equal(state.fixed_total_cents, 900000);
  assert.equal(state.agreement_status, 'not_sent');
  assert.equal(state.terms_locked, false);
  assert.match(state.signing_blocker, /mapping/);
  assert.equal(state.last_correction.from_program, 'Holistic Foundations');
  assert.match(state.last_correction.to_program, /6-Month Wellness Intensive/);
  assert.match(state.last_correction.to_plan, /One time/);
  const audit = (await q(`SELECT actor_user_id,created_at,metadata FROM contact_activity
    WHERE contact_id=$1 AND activity_type='enrollment_terms_corrected'`, [contact])).rows;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actor_user_id, admin);
  assert.equal(audit[0].metadata.previous.plan_code, 'holistic_foundations_3_month');
  assert.equal(audit[0].metadata.replacement.plan_code, intensivePlan);
  assert.equal(Date.parse(state.last_correction.changed_at), audit[0].created_at.getTime());
  assert.equal(await value('SELECT membership_id FROM client_access WHERE contact_id=$1',[contact]), a.membership_id);
  assert.equal(await value('SELECT status FROM notification_delivery_jobs WHERE client_agreement_id=$1',[a.id]),'cancelled');
  assert.equal(await value('SELECT rendered_content_hash FROM client_agreements WHERE id=$1',[a.id]), null);
  await assert.rejects(actor(owner,"UPDATE client_agreements SET status='sent' WHERE id=$1",[a.id]),{code:'42501'});
  await assert.rejects(actor(coach,'UPDATE client_access SET needs_onboarding_claim=false WHERE contact_id=$1',[contact]),{code:'42501'});
  await assert.rejects(actor(client, signAgreement, [a.id,primary,a.rendered_content_hash]), /cannot be signed|not found/);
  await assert.rejects(actor(owner,`UPDATE journey_enrollment_activations SET amount_cents=1 WHERE id=$1`,
    [a.activation_id]),{code:'42501'});
  await assert.rejects(actor(owner,`UPDATE client_memberships SET program_code='holistic-foundations' WHERE id=$1`,
    [a.membership_id]),{code:'42501'});
  assert.deepEqual((await historicalSelection(owner, contact, intensivePlan)).rows[0].state, state);
});

test('first adult signature locks the enrollment even while the second signature is outstanding', async () => {
  await catalogFixture();
  const {a,client} = await agreementFixture();
  await q('UPDATE client_agreements SET required_client_signatures=2 WHERE id=$1', [a.id]);
  await actor(client,signAgreement,[a.id,primary,a.rendered_content_hash]);
  const initial=await enrollmentState();
  assert.equal(initial.terms_locked,true);
  assert.match(initial.signing_blocker,/second adult/);
  await assert.rejects(actor(owner,save,[contact,'catalog:total-wellness-6:coach']),/terms are locked/);
  assert.deepEqual(await enrollmentState(),initial);
});

async function assignedIntensive() {
  const {client, state} = await correctedEnrollment();
  const text='TEST agreement for {{client_name}} — {{program_name}}\n{{appendix_a_plan_structure}}';
  const template=await value(`INSERT INTO agreement_templates
    (agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema)
    VALUES($1,'TEST Wellness agreement','local',$2,$3,'published','client','client_contract',
      '{"required":["client_name","program_name","appendix_a_plan_structure"]}') RETURNING id`,
    [randomUUID(),text,createHash('sha256').update(text).digest('hex')]);
  await q(`INSERT INTO program_agreement_requirements(program_code,agreement_template_id,required,active,currency)
    VALUES('total-wellness-6',$1,true,true,'CAD')`, [template]);
  assert.match((await enrollmentState()).signing_blocker,/not been assigned/);
  const id = (await actor(owner,'SELECT public.assign_enrollment_agreement($1,$2,$3,false) AS id',
    [contact,template,{client_name:'TEST Client',program_name:'Wrong',appendix_a_plan_structure:'1.00'}])).rows[0].id;
  assert.equal(await value('SELECT count(*)::int FROM notification_delivery_jobs WHERE client_agreement_id=$1',[id]),0);
  const context=async()=> (await actor(client,'SELECT public.my_onboarding_context() AS c')).rows[0].c;
  const first=(await context()).agreements;
  assert.equal(first.length,1);
  assert.equal(first[0].client_agreement_id,id);
  assert.match(first[0].content_text,/6-Month Wellness Intensive.*\n.*9000\.00/);
  return {id,client,context,initial:first[0],activation:state.activation_id};
}

for (const phased of [false,true]) test(phased
  ? 'signature before threshold waits for receipts, then activates automatically without changing the accepted copy'
  : 'assignment before deposit invalidates the stale hash, then signing unlocks intake without checkout', async () => {
  const {id, client, context, initial, activation} = await assignedIntensive();
  const record = `SELECT public.record_external_enrollment_deposit(
    $1,$2,$3,$4,'monthly',5,'2027-01-01',NULL,$5,$6,$7) AS state`;
  const params = [contact,activation,intensivePlan,...(phased ? [100000,'weekly',2,'2026-12-15'] : [300000,null,0,null])];
  const saved=(await actor(owner,record,params)).rows[0].state;
  assert.equal(saved.payment_satisfied,!phased);
  assert.equal(saved.member_access,'onboarding');
  assert.equal(saved.signing_blocker,null);
  const presented=await context(), agreement=presented.agreements[0], ext=presented.enrollments[0].external_payment;
  assert.equal(ext.threshold_cents,300000);
  assert.equal(ext.schedule.length,5);
  assert.ok(ext.schedule.every(x=>x.amount_cents===120000));
  assert.equal(presented.enrollments[0].payment_url,null);
  assert.equal(presented.full_access,false);
  assert.match(agreement.content_text,/2027-01-01 · CAD 1200.00/);
  assert.match(agreement.content_text,/2027-05-01 · CAD 1200.00/);
  if(phased) assert.match(agreement.content_text,/2026-12-22 · CAD 1000.00/);
  await assert.rejects(actor(client,signAgreement,[id,primary,initial.content_hash]),/content changed/);
  await actor(client,signAgreement,[id,primary,agreement.content_hash]);
  await assert.rejects(actor(owner,save,[contact,'holistic_foundations_3_month']),/terms are locked/);
  if(phased) {
    assert.equal((await context()).full_access,false);
    const receipt='SELECT public.record_external_enrollment_receipt($1,$2,100000,$3) AS state';
    const first=[contact,activation,randomUUID()];
    await actor(admin,receipt,first);
    await actor(admin,receipt,first);
    assert.equal((await context()).enrollments[0].external_payment.paid_cents,200000);
    assert.equal((await context()).full_access,false);
    await actor(owner,receipt,[contact,activation,randomUUID()]);
  }
  const active=await context();
  assert.equal(active.full_access,true);
  assert.equal(active.agreements[0].content_hash,agreement.content_hash);
  assert.equal(active.enrollments[0].external_payment.threshold_met,true);
  assert.deepEqual(active.enrollments[0].external_payment.schedule,ext.schedule);
  assert.equal((await actor(client,'SELECT public.member_paid_access_allowed() AS allowed')).rows[0].allowed,true);
  assert.equal(await value('SELECT count(*)::int FROM private.payment_requests WHERE activation_id=$1',[activation]),0);
});

async function assignedAccountFixture(verified, createAfterIssue = false) {
  const email = await value('SELECT email FROM contacts WHERE id=$1', [contact]);
  let client = createAfterIssue ? null : await user(null, email);
  if (client && !verified) await q('UPDATE auth.users SET email_confirmed_at=NULL WHERE id=$1', [client]);
  await saveEnrollment();
  await q(`UPDATE app_runtime_config SET config_value='{"status":"released"}'
    WHERE config_key='production_client_agreement_publication'`);
  const text = 'Synthetic enrollment agreement for {{client_name}}';
  const template = await value(`INSERT INTO agreement_templates
    (agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema)
    VALUES($1,'TEST account assignment','local',$2,$3,'published','client','client_contract',
      '{"required":["client_name"],"optional":[]}') RETURNING id`,
    [randomUUID(), text, createHash('sha256').update(text).digest('hex')]);
  await q(`INSERT INTO program_agreement_requirements
    (program_code,agreement_template_id,required,active,billing_choice,currency,plan_code)
    VALUES($1,$2,true,true,'monthly','CAD','holistic_foundations_3_month')`, [program, template]);
  const id = (await actor(owner, 'SELECT public.prepare_client_contract($1,$2,$3,true) AS id',
    [contact, template, {client_name:'TEST Adult'}])).rows[0].id;
  if (createAfterIssue) {
    assert.equal(await value('SELECT user_id FROM client_access WHERE contact_id=$1',[contact]),null);
    await q("UPDATE notification_delivery_jobs SET status='sent',provider_message_id='local' WHERE client_agreement_id=$1",[id]);
    client = randomUUID();
    await q('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1,$2,NULL)',[client,email]);
  }
  const context = async (who = client) => (await actor(who, 'SELECT public.my_onboarding_context() AS c')).rows[0].c;
  const state = async () => (await actor(owner, 'SELECT public.production_client_enrollment_state($1) AS s', [contact])).rows[0].s;
  return { client, id, context, state };
}

test('a staff assignment reaches a verified member without email delivery, then fails closed on account drift', async () => {
  const { client, id, context, state } = await assignedAccountFixture(true);
  const initial = await context();
  assert.equal(initial.full_access, false);
  assert.equal(initial.agreements.length, 1);
  assert.equal(initial.agreements[0].client_agreement_id, id);
  assert.equal(initial.agreements[0].signer_role, 'primary_client');
  assert.deepEqual((await context(other)).agreements, []);
  assert.equal((await state()).account_claimed, true);
  assert.equal((await state()).signing_blocker, null);
  for (const sql of ['SELECT private.bind_assigned_enrollment(NULL)', 'SELECT private.claim_assigned_enrollment()']) {
    await assert.rejects(actor(client, sql), {code:'42501'});
  }
  await q('UPDATE auth.users SET email=$2 WHERE id=$1', [client, randomUUID()+'@example.invalid']);
  assert.match((await state()).signing_blocker, /does not match/i);
  assert.equal((await actor(client,'SELECT id FROM client_agreements WHERE id=$1',[id])).rowCount,0);
  await assert.rejects(actor(owner,`UPDATE client_agreements SET required_client_signatures=1,
    rendered_content_text='New terms' WHERE id=$1`,[id]),{code:'42501'});
  assert.deepEqual((await context()).agreements, []);
  await assert.rejects(actor(client, 'SELECT public.sign_client_agreement_atomic($1,$2,$3)',
    [id, JSON.stringify([{signer_role:'primary_client',signer_name:'TEST Adult'}]), initial.agreements[0].content_hash]),
    {code:'42501'});
});

test('later verification finds a delivered agreement for the verified address only', async () => {
  const { client, id, context, state } = await assignedAccountFixture(false);
  assert.match((await state()).signing_blocker, /verify/i);
  assert.deepEqual((await context()).agreements, []);
  await q("UPDATE auth.users SET email_confirmed_at=now()+interval '1 second' WHERE id=$1", [client]);
  await q("UPDATE notification_delivery_jobs SET status='sent',provider_message_id='local' WHERE client_agreement_id=$1", [id]);
  await q("UPDATE notification_delivery_jobs SET recipient='different@example.invalid' WHERE client_agreement_id=$1",[id]);
  assert.deepEqual((await context()).agreements, []);
  assert.equal((await state()).account_claimed, false);
  await q(`UPDATE notification_delivery_jobs SET recipient=(SELECT upper(email) FROM auth.users WHERE id=$2)
    WHERE client_agreement_id=$1`,[id,client]);
  assert.deepEqual((await context(other)).agreements, []);
  assert.equal((await context()).agreements[0].client_agreement_id, id);
  assert.equal((await state()).account_claimed, true);
  assert.equal((await context()).full_access, false);
});

test('an account created after issue sees the agreement only after confirming the recipient email',async()=>{
  const {client,id,context,state}=await assignedAccountFixture(false,true);
  assert.deepEqual((await context()).agreements,[]);
  assert.equal((await state()).account_claimed,false);
  await q('UPDATE auth.users SET email_confirmed_at=clock_timestamp() WHERE id=$1',[client]);
  assert.deepEqual((await context(other)).agreements,[]);
  const result=await context();
  assert.equal(result.agreements.length,1);
  assert.equal(result.agreements[0].client_agreement_id,id);
  assert.equal(result.agreements[0].signer_role,'primary_client');
  assert.equal(result.full_access,false);
  assert.equal((await state()).account_claimed,true);
  assert.equal((await context()).agreements[0].client_agreement_id,id);
  assert.equal(await value(`SELECT count(*)::int FROM contact_activity
    WHERE contact_id=$1 AND activity_type='assigned_enrollment_linked'`,[contact]),1);
});

test('legacy assignment recovery requires the current verified recipient and one live, delivered invitation', async () => {
  const { client, id, context, state } = await assignedAccountFixture(false);
  // Reproduce a pre-fix account already verified at issue, but still awaiting its claim.
  await q("UPDATE auth.users SET email_confirmed_at=now()-interval '1 day' WHERE id=$1", [client]);
  assert.deepEqual((await context()).agreements, []);
  await q("UPDATE notification_delivery_jobs SET status='sent',provider_message_id='local' WHERE client_agreement_id=$1", [id]);
  await q('UPDATE journey_access_links SET active=false WHERE contact_id=$1', [contact]);
  assert.deepEqual((await context()).agreements, []);
  assert.match((await state()).signing_blocker, /revoked/i);
  await q("UPDATE journey_access_links SET active=true,expires_at=now()-interval '1 day' WHERE contact_id=$1", [contact]);
  assert.deepEqual((await context()).agreements, []);
  await q("UPDATE journey_access_links SET expires_at=now()+interval '1 day' WHERE contact_id=$1", [contact]);
  assert.deepEqual((await context(other)).agreements, []);
  assert.equal((await state()).account_claimed, false);
  assert.equal((await context()).agreements[0].client_agreement_id, id);
  assert.equal((await state()).account_claimed, true);
  assert.equal((await context()).full_access, false);
  assert.equal(await value(`SELECT count(*)::int FROM contact_activity
    WHERE contact_id=$1 AND activity_type='assigned_enrollment_linked'`, [contact]), 1);
});

test('Owner price edits affect future choices and preserve the saved snapshot without cross-market billing', async () => {
  await catalogFixture();
  const key = 'catalog:test-recurring:monthly';
  await historicalSelection(owner, contact, key);
  const original = await enrollmentState();
  assert.equal(original.amount_cents, 7900);
  const revision = await value("SELECT updated_at::text FROM program_catalog WHERE program_code='test-recurring'");
  await actor(owner, `SELECT public.staff_update_program(
    'test-recurring',$1,'TEST Recurring','membership',true,4,null,2000,8100,null)`, [revision]);
  assert.equal((await enrollmentOptions()).plans.find(p => p.plan_code === key).catalog_cents, 8100);
  assert.deepEqual(await enrollmentState(), original);
  const second = await value(`INSERT INTO contacts(first_name,last_name,email,country)
    VALUES('TEST','US Client',$1,'US') RETURNING id`, [randomUUID() + '@example.invalid']);
  const state = (await historicalSelection(owner, second, key)).rows[0].state;
  assert.equal(state.enrollment_plan.catalog_cents, 8100);
  assert.equal(state.enrollment_plan.currency, 'CAD');
  assert.equal(state.currency, 'USD');
  assert.equal(state.amount_cents, null);
  assert.equal(state.merchant_route, null);
  assert.equal(state.payment_satisfied, false);
});

test('Staff program descriptions and ordered inclusions are separate from plan terms and prices', async () => {
  await catalogFixture();
  const before = await enrollmentOptions();
  const description = 'TEST program description';
  const inclusions = ['TEST check-in', 'TEST coaching session'];
  const revision = await value("SELECT updated_at::text FROM program_catalog WHERE program_code='test-recurring'");
  await actor(owner, `SELECT public.staff_update_program(
    'test-recurring',$1,'TEST Recurring','membership',true,4,null,2000,7900,null,$2,$3)`, [revision, description, inclusions]);
  const after = await enrollmentOptions();
  assert.deepEqual(after.programs.find(row => row.program_code === 'test-recurring'), {
    program_code: 'test-recurring', name: 'TEST Recurring', description, inclusions,
  });
  assert.deepEqual(after.plans, before.plans);
  await assert.rejects(actor(member, 'SELECT public.production_client_plan_options($1)', [contact]), { code: '42501' });
});

test('Public package copy exposes only the four active public codes and saved text fields', async () => {
  await catalogFixture();
  const publicCopy = 'SELECT public.public_program_packages() AS packages';
  assert.deepEqual((await actor(null, publicCopy, [], 'anon')).rows[0].packages, []);
  await q(`UPDATE program_catalog SET metadata=metadata || jsonb_build_object(
    'description', 'TEST '||program_code, 'inclusions', jsonb_build_array('TEST B','TEST A'),
    'unrelated', 'private data')`);
  const expected = ['holistic-foundations','total-wellness-12','total-wellness-6','vitality-accelerator']
    .map(program_code => ({ program_code, description: 'TEST ' + program_code, inclusions: ['TEST B', 'TEST A'] }));
  for (const [id, role] of [[null, 'anon'], [member, 'authenticated']]) {
    assert.deepEqual((await actor(id, publicCopy, [], role)).rows[0].packages, expected);
    await assert.rejects(actor(id, "SELECT private.program_package_copy('x','{}')", [], role), { code: '42501' });
  }
  await assert.rejects(actor(null, 'SELECT * FROM program_catalog', [], 'anon'), { code: '42501' });
  await q("UPDATE program_catalog SET active=false WHERE program_code='holistic-foundations'");
  await q(`UPDATE program_catalog SET metadata='{"description":{"internal":true},"inclusions":[{"internal":true}]}'
    WHERE program_code='total-wellness-12'`);
  await q(`UPDATE program_catalog SET metadata='{"description":"","inclusions":[]}' WHERE program_code='total-wellness-6'`);
  assert.deepEqual((await actor(null, publicCopy, [], 'anon')).rows[0].packages, [
    { program_code: 'total-wellness-6', description: '', inclusions: [] }, expected[3],
  ]);
});

test('Claimed clients read only their own assigned internal package, never a suspended or unrelated one', async () => {
  await catalogFixture();
  const mine = 'SELECT public.my_program_packages() AS packages';
  const packages = async id => (await actor(id, mine)).rows[0].packages;
  await assert.rejects(actor(null, mine, [], 'anon'), { code: '42501' });
  await assert.rejects(actor(null, 'SELECT private.my_program_packages()', [], 'anon'), { code: '42501' });
  await q(`UPDATE program_catalog SET metadata=metadata || jsonb_build_object(
    'description', 'TEST internal '||program_code, 'inclusions', jsonb_build_array('TEST check-in'), 'internal_id', 23)
    WHERE program_code IN ('vitality-accelerator-cohort','test-recurring')`);
  assert.deepEqual((await actor(null, 'SELECT public.public_program_packages() AS packages', [], 'anon')).rows[0].packages, []);
  await historicalSelection(owner, contact, 'catalog:vitality-accelerator-cohort:one_time');
  const second = await value(`INSERT INTO contacts(first_name,last_name,email,country)
    VALUES('TEST','Other Client',$1,'CA') RETURNING id`, [randomUUID() + '@example.invalid']);
  await historicalSelection(owner, second, 'catalog:test-recurring:monthly');
  await q('UPDATE client_access SET user_id=$2,needs_onboarding_claim=true WHERE contact_id=$1', [contact, member]);
  await q('UPDATE client_access SET user_id=$2,needs_onboarding_claim=false WHERE contact_id=$1', [second, other]);
  const expected = program_code => [{ program_code, description: 'TEST internal ' + program_code, inclusions: ['TEST check-in'] }];
  assert.deepEqual(await packages(member), []);
  assert.deepEqual(await packages(other), expected('test-recurring'));
  assert.deepEqual(await packages(owner), []);
  await q('UPDATE client_access SET needs_onboarding_claim=false WHERE contact_id=$1', [contact]);
  assert.deepEqual(await packages(member), expected('vitality-accelerator-cohort'));
  assert.equal((await actor(member, 'SELECT public.member_paid_access_allowed() AS paid')).rows[0].paid, false);
  for (const status of ['suspended', 'inactive', 'payment_suspended']) {
    await q('UPDATE client_access SET status=$2 WHERE contact_id=$1', [contact, status]);
    assert.deepEqual(await packages(member), []);
  }
  assert.deepEqual(await packages(other), expected('test-recurring'));
});

test('Market billing intervals preserve both the charge amount and the period across assignment', async () => {
  await q(`UPDATE program_plan_prices SET amount_cents=26700,
    metadata=metadata || '{"nmi_billing_interval_months":3}'::jsonb
    WHERE market_code='CA' AND plan_code='holistic_foundations_3_month'`);
  const option=(await enrollmentOptions()).plans.find(p=>p.plan_code==='holistic_foundations_3_month');
  assert.equal(option.billing_interval_months,3);
  assert.equal(option.amount_cents,26700);
  const state=await saveEnrollment();
  assert.equal(state.billing_interval_months,3);
  assert.equal(state.amount_cents,26700);
  assert.deepEqual(await enrollmentState(),state);
  for(const routine of ['enrollment_market_options','enrollment_gate_state']) {
    await assert.rejects(actor(owner, 'SELECT private.' + routine + '($1)', [contact]), {code:'42501'});
  }
});

test('Country preview is scoped, read-only and cannot substitute for a saved country', async () => {
  await catalogFixture();
  await q('UPDATE contacts SET country=NULL WHERE id=$1',[contact]);
  const preview='SELECT public.preview_enrollment_plans($1,$2) AS options';
  const original=await value('SELECT to_jsonb(c) FROM contacts c WHERE id=$1',[contact]);
  for (const [market,currency] of [['CA','CAD'],['US','USD'],['GB','GBP']]) {
    const {options}=(await actor(owner,preview,[contact,market])).rows[0];
    assert.equal(options.country_required,true);
    assert.equal(options.market_code,market);
    assert.equal(options.plans.filter(p=>p.program_code===program && p.currency===currency).length,3);
    await assert.rejects(saveEnrollment(), /Set the client country/);
  }
  assert.deepEqual(original,await value('SELECT to_jsonb(c) FROM contacts c WHERE id=$1',[contact]));
  assert.equal((await enrollmentState()).enrollment_created,false);
  for(const value of [null,'AU'])await assert.rejects(actor(owner,preview,[contact,value]),{code:'22023'});
  await assert.rejects(actor(member,preview,[contact,'CA']),{code:'42501'});
  await assert.rejects(actor(null,preview,[contact,'CA'],'anon'),{code:'42501'});
  await q("UPDATE staff_access SET contact_scope='assigned' WHERE user_id=$1", [admin]);
  await assert.rejects(actor(admin,preview,[contact,'CA']),{code:'42501'});
  await actor(owner,setCountry,[contact,'CA']);
  await assert.rejects(actor(owner,preview,[contact,'US']),{code:'22023'});
});

test('Installed market restrictions and display copy survive the program picker',async()=>{
  await q(`CREATE OR REPLACE FUNCTION private.enrollment_market_options(p_contact_id uuid)
    RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
      SELECT '{"plans":[{"plan_code":"holistic_foundations_3_month","display_name":"TEST offer",
        "description":"TEST description","eligibility":{"eligible":false,"reason":"TEST hold"},
        "payment_enabled":false,"checkout_state":"held"},
        {"plan_code":"holistic_foundations_monthly_flex","amount_cents":1}]}'::jsonb
    $$`);
  const {plans}=await enrollmentOptions();
  assert.equal(plans.length,1);
  assert.equal(plans[0].display_name,'TEST offer');
  assert.equal(plans[0].description,'TEST description');
  assert.equal(plans[0].eligibility.eligible,false);
  assert.equal(plans[0].payment_enabled,false);
  assert.equal(plans[0].checkout_state,'held');
  await assert.rejects(saveEnrollment(),{code:'22023'});
});

const externalPreview = 'SELECT public.preview_external_enrollment_deposit($1,$2,$3,$4,$5,$6,$7) AS payment';
const externalSave = 'SELECT public.record_external_enrollment_deposit($1,$2,$3,$4,$5,$6,$7) AS state';

async function fixedEnrollment() {
  await q(`INSERT INTO program_catalog(program_code,name,program_type,default_commitment_months,pricing) VALUES
    ('total-wellness-6','6-Month Wellness Intensive','coaching',6,'{"one_time_cents":900000,"currency":"CAD"}'),
    ('total-wellness-12','12-Month Total Wellness Intensive','coaching',12,'{"one_time_cents":1300000,"currency":"CAD"}')`);
  const plan = 'catalog:total-wellness-6:one_time';
  const state = (await historicalSelection(owner, contact, plan)).rows[0].state;
  return [contact, state.activation_id, plan];
}

test('External deposit covers only the initial payment, preserving the fixed total and exact monthly remainder', async () => {
  const args = [...await fixedEnrollment(), 300000, 'monthly', 5, '2027-01-01'];
  const quote = (await actor(owner, externalPreview, args)).rows[0].payment;
  assert.equal(await value('SELECT count(*)::int FROM private.external_enrollment_deposits'), 0);
  assert.equal((await enrollmentState()).payment_satisfied, false);
  assert.deepEqual(quote, {
    total_cents:900000, currency:'CAD', deposit_cents:300000,
    paid_cents:300000, threshold_cents:300000, threshold_met:true, deposit_frequency:null,
    deposit_first_due_date:null, deposit_schedule:[], deposit_installment_cents:0, deposit_installment_count:0,
    installment_cents:120000, installment_count:5, frequency:'monthly', first_due_date:'2027-01-01',
    schedule:Array.from({length:5}, (_, i) => ({due_date:`2027-0${i+1}-01`, amount_cents:120000})),
  });
  await assert.rejects(actor(owner,
    'SELECT public.record_external_enrollment_deposit($1,$2,$3,$4,$5,$6,$7,p_expected_total_cents=>950000)',args),
    {code:'40001'});
  const state = (await actor(owner, externalSave, args)).rows[0].state;
  assert.equal(state.amount_cents, 900000);
  assert.equal(state.payment_satisfied, true);
  assert.equal(state.ready_for_access, false);
  assert.equal(state.member_access, 'onboarding');
  assert.deepEqual(state.external_payment, quote);
  assert.deepEqual((await actor(admin, externalSave, args)).rows[0].state.external_payment, quote);
  assert.equal(await value('SELECT private.enrollment_initial_net_paid(a)::int FROM journey_enrollment_activations a WHERE id=$1', [args[1]]), 300000);
  assert.equal(await value(`SELECT count(*)::int FROM contact_activity
    WHERE actor_user_id=$1 AND activity_type='external_enrollment_deposit' AND metadata @> $2::jsonb`, [owner,{deposit_cents:300000,schedule:quote.schedule}]), 1);
  assert.equal(await value('SELECT count(*)::int FROM private.payment_requests'), 0);
  assert.equal(await value('SELECT count(*)::int FROM payment_records'), 0);
  await assert.rejects(actor(owner, externalSave, [...args.slice(0,3), 300001, ...args.slice(4)]), /already been recorded/);
});

test('Preview payment terms independently of program duration, cadence, rounding and end-of-month date changes', async () => {
  const identity = await fixedEnrollment();
  for (const [deposit,frequency,count] of [
    [450000,'biweekly',10], [300000,'monthly',9], [300001,'weekly',7], [323456,'monthly',8], [450000,'monthly',7]
  ]) {
    const terms = (await actor(admin, externalPreview, [...identity,deposit,frequency,count,'2028-01-31'])).rows[0].payment;
    const amounts = terms.schedule.map(p => p.amount_cents);
    assert.equal(amounts.length,count);
    assert.equal(amounts.reduce((a,b) => a+b, deposit),900000);
    assert.ok(Math.max(...amounts)-Math.min(...amounts)<=1);
    assert.equal(amounts[0],Math.ceil((900000-deposit)/count));
    assert.equal(amounts.at(-1),Math.floor((900000-deposit)/count));
    assert.equal(terms.schedule[1].due_date, {monthly:'2028-02-29',biweekly:'2028-02-14',weekly:'2028-02-07'}[frequency]);
    if (frequency==='monthly') assert.equal(terms.schedule[2].due_date,'2028-03-31');
    if (count===9) assert.equal(terms.schedule.at(-1).due_date,'2028-09-30');
  }
  const state = (await actor(owner,externalSave,[...identity,900000,null,0,null])).rows[0].state;
  assert.equal(state.payment_satisfied,true);
  assert.equal(state.commitment_months,6);
  assert.deepEqual(state.external_payment.schedule,[]);
  assert.equal(state.external_payment.installment_count,0);
  assert.equal(state.external_payment.first_due_date,null);
});

test('Only authorized staff can record an external receipt, on the displayed fixed-price enrollment', async () => {
  const id = await fixedEnrollment();
  const valid = [300000,'monthly',5,'2027-01-01'];
  for (const [amount,frequency,n,date] of [
    [0,...valid.slice(1)], [-1,...valid.slice(1)], [null,...valid.slice(1)], [900001,null,0,null],
    [900000,'monthly',1,valid[3]], [899999,'weekly',2,valid[3]], [1,'yearly',5,valid[3]],
    [1,null,5,valid[3]], [1,'biweekly',0,valid[3]], [1,'weekly',521,valid[3]], [1,'monthly',5,null],
    [1,'monthly',5,'infinity'], [1,'monthly',5,'9999-12-31']
  ]) {
    await assert.rejects(actor(owner,externalSave,[...id,amount,frequency,n,date]), {code:'22023'});
  }
  await q("UPDATE staff_access SET contact_scope='assigned' WHERE user_id=$1",[admin]);
  for (const rpc of [externalSave,externalPreview]) {
    for (const who of [member,coach,admin]) await assert.rejects(actor(who,rpc,[...id,...valid]), {code:'42501'});
    for (const role of ['anon','service_role']) await assert.rejects(actor(null,rpc,[...id,...valid],role), {code:'42501'});
    await assert.rejects(actor(owner,rpc,[contact,randomUUID(),id[2],...valid]), {code:'40001'});
    await assert.rejects(actor(owner,rpc,[contact,id[1],'other',...valid]), {code:'40001'});
  }
  for (const role of ['anon','authenticated','service_role']) {
    await assert.rejects(actor(owner,'SELECT * FROM private.external_enrollment_deposits',[],role), {code:'42501'});
    await assert.rejects(actor(owner,'UPDATE private.external_enrollment_deposits SET terms=NULL',[],role), {code:'42501'});
  }
  await assert.rejects(actor(owner,'UPDATE journey_enrollment_activations SET amount_cents=1 WHERE id=$1',[id[1]]), {code:'42501'});
  await q("UPDATE contacts SET country='US' WHERE id=$1",[contact]);
  await assert.rejects(actor(owner,externalSave,[...id,...valid]), {code:'40001'});
  const foreign = (await historicalSelection(owner, contact, id[2])).rows[0].state;
  await assert.rejects(actor(owner,externalSave,[contact,foreign.activation_id,id[2],...valid]), /fixed total/);
  assert.equal(await value('SELECT count(*)::int FROM private.external_enrollment_deposits'),0);
});

test('Pre-sign correction keeps money received, recomputes the schedule and never moves the receipt to a cheaper plan', async () => {
  const id = await fixedEnrollment();
  await actor(owner,externalSave,[...id,300000,'monthly',5,'2027-01-01']);
  const corrected = (await actor(owner,save,[contact,'catalog:total-wellness-12:one_time'])).rows[0].state;
  assert.equal(corrected.activation_id,id[1]);
  assert.equal(corrected.external_payment.total_cents,1300000);
  assert.equal(corrected.external_payment.deposit_cents,300000);
  assert.equal(corrected.external_payment.installment_cents,200000);
  assert.equal(corrected.payment_satisfied,true);
  await assert.rejects(saveEnrollment(),/covering the recorded deposit/);
  assert.deepEqual((await enrollmentState()).external_payment, corrected.external_payment);
  assert.equal(await value('SELECT recorded_by FROM private.external_enrollment_deposits WHERE activation_id=$1',[id[1]]),owner);
});

test('External payment disables processor link issuance even with local gateway controls enabled', async () => {
  const state = await saveEnrollment();
  await actor(owner,externalSave,[contact,state.activation_id,state.plan_code,8900,'monthly',2,'2027-01-01']);
  await q("UPDATE private.payment_configuration SET enabled=true,provider_mode='sandbox',canadian_currency_verified=true");
  await q("UPDATE public.payment_merchant_routes SET configuration_state='live_ready',payment_enabled=true WHERE route_key='CA_AUTHORIZE_NET'");
  await q("UPDATE public.program_plan_prices SET checkout_state='live_ready' WHERE market_code='CA'");
  const request = { product:'program_plan',plan_code:state.plan_code,activation_id:state.activation_id,
    plan:'monthly',currency:'CAD',country:'CA',schedule:[{amount_cents:8900,due_at:new Date().toISOString()}] };
  await assert.rejects(actor(owner,'SELECT public.staff_create_payment_request($1,$2,$3,$4)',
    [contact,request,randomBytes(32).toString('hex'),randomUUID()]), /external deposit/i);
  assert.equal(await value('SELECT count(*)::int FROM private.payment_requests WHERE activation_id=$1',[state.activation_id]),0);
});

const phasedSave = 'SELECT public.record_external_enrollment_deposit($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS state';
const receipt = 'SELECT public.record_external_enrollment_receipt($1,$2,$3,$4) AS state';

test('A signed enrollment starts only at the deposit threshold and keeps the agreed installment dates and hash', async () => {
  const client = await user(null, await value('SELECT email FROM contacts WHERE id=$1',[contact]));
  const id = await fixedEnrollment();
  const args = [...id,100000,'monthly',5,'2027-02-01',null,'weekly',2,'2027-01-01'];
  const state = (await actor(owner,phasedSave,args)).rows[0].state;
  assert.equal(state.payment_satisfied,false);
  assert.equal(state.external_payment.threshold_cents,300000);
  assert.equal(state.external_payment.threshold_met,false);
  assert.deepEqual(state.external_payment.deposit_schedule,[
    {due_date:'2027-01-01',amount_cents:100000}, {due_date:'2027-01-08',amount_cents:100000}
  ]);
  assert.equal(state.external_payment.installment_cents,120000);
  await q(`UPDATE app_runtime_config SET config_value='{"status":"released"}' WHERE config_key='production_client_agreement_publication'`);
  const content = 'TEST contract {{client_name}} {{appendix_a_plan_structure}}';
  const template = await value(`INSERT INTO agreement_templates(agreement_key,name,version,content_text,content_hash,
    status,audience,document_type,merge_schema) VALUES ($1,'TEST fixed program','local',$2,$3,
    'published','client','client_contract','{"required":["client_name","appendix_a_plan_structure"]}') RETURNING id`,
    [randomUUID(),content,createHash('sha256').update(content).digest('hex')]);
  await q(`INSERT INTO program_agreement_requirements(program_code,agreement_template_id,required,active,billing_choice,currency)
    VALUES('total-wellness-6',$1,true,true,'one_time','CAD')`,[template]);
  const contract = (await actor(owner,'SELECT public.assign_enrollment_agreement($1,$2,$3,false) AS id',
    [contact,template,{client_name:'TEST Client',appendix_a_plan_structure:'Ignore my browser price'}])).rows[0].id;
  const read = async () => (await actor(client,'SELECT public.my_onboarding_context() AS c')).rows[0].c;
  const unsigned = (await read()).agreements.find(g => g.client_agreement_id===contract);
  assert.match(unsigned.content_text,/2027-01-08.*1000\.00/);
  assert.match(unsigned.content_text,/2027-02-01.*1200\.00/);
  assert.doesNotMatch(unsigned.content_text,/browser price/);
  await actor(client,'SELECT public.sign_client_agreement_atomic($1,$2,$3)',[
    contract,JSON.stringify([{signer_role:'primary_client',signer_name:'TEST Client'}]),unsigned.content_hash]);
  assert.equal((await read()).full_access,false);
  const first = [contact,id[1],100000,randomUUID()];
  await actor(owner,receipt,first);
  await actor(owner,receipt,first);
  assert.equal((await read()).full_access,false);
  assert.equal((await read()).enrollments[0].external_payment.paid_cents,200000);
  assert.equal((await read()).enrollments[0].payment_url,null);
  await assert.rejects(actor(owner,receipt,[contact,id[1],100001,first[3]]), /already been recorded/);
  const active = (await actor(admin,receipt,[contact,id[1],100000,randomUUID()])).rows[0].state;
  assert.equal(active.payment_satisfied,true);
  assert.equal(active.member_access,'active');
  assert.equal(active.external_payment.threshold_met,true);
  assert.equal(active.external_payment.paid_cents,300000);
  assert.equal((await read()).full_access,true);
  assert.deepEqual(active.external_payment.schedule,state.external_payment.schedule);
  await actor(owner,receipt,[contact,id[1],120000,randomUUID()]);
  assert.equal((await read()).enrollments[0].external_payment.paid_cents,420000);
  assert.equal(await value('SELECT rendered_content_hash FROM client_agreements WHERE id=$1',[contract]),unsigned.content_hash);
  assert.equal(await value(`SELECT count(*)::int FROM private.external_enrollment_receipts WHERE activation_id=$1`,[id[1]]),3);
  assert.equal(await value(`SELECT count(*)::int FROM contact_activity WHERE contact_id=$1 AND activity_type='external_enrollment_receipt'`,[contact]),3);
  await assert.rejects(actor(owner,receipt,[contact,id[1],480001,randomUUID()]), /exceeds/);
  await assert.rejects(actor(owner,save,[contact,'catalog:total-wellness-12:one_time']), /locked/);
});

test('Zero upfront payment and a custom threshold track actual receipts, deny overlapping phases and prevent unauthorized writes', async () => {
  const id = await fixedEnrollment();
  const plan = [...id,0,'monthly',9,'2027-03-01',250001,'biweekly',3,'2027-01-01'];
  for (const amount of [0,-1,900001]) {
    await assert.rejects(actor(owner,phasedSave,[...plan.slice(0,7),amount,...plan.slice(8)]), {code:'22023'});
  }
  await assert.rejects(actor(owner,phasedSave,[...plan.slice(0,6),'2027-01-28',...plan.slice(7)]), /last scheduled deposit/);
  const state = (await actor(owner,phasedSave,plan)).rows[0].state;
  assert.equal(state.external_payment.paid_cents,0);
  assert.equal(state.external_payment.threshold_met,false);
  assert.deepEqual(state.external_payment.deposit_schedule.map(p=>p.amount_cents),[83334,83334,83333]);
  assert.equal(state.external_payment.schedule.reduce((sum,p)=>sum+p.amount_cents,0),649999);
  const args = [contact,id[1],250001,randomUUID()];
  for (const uid of [member,coach]) await assert.rejects(actor(uid,receipt,args), {code:'42501'});
  for (const role of ['anon','service_role']) await assert.rejects(actor(null,receipt,args,role), {code:'42501'});
  await assert.rejects(actor(owner,receipt,[contact,randomUUID(),250001,args[3]]), {code:'40001'});
  await assert.rejects(actor(owner,receipt,[contact,id[1],-1,args[3]]), {code:'22023'});
  await assert.rejects(actor(owner,'SELECT * FROM private.external_enrollment_receipts'), {code:'42501'});
  await assert.rejects(actor(owner,'UPDATE private.external_enrollment_receipts SET amount_cents=0'), {code:'42501'});
  const paid = (await actor(owner,receipt,args)).rows[0].state;
  assert.equal(paid.external_payment.threshold_met,true);
  assert.equal(paid.member_access,'onboarding');
  assert.equal(paid.ready_for_access,false);
  assert.equal((await actor(owner,phasedSave,plan)).rows[0].state.external_payment.paid_cents,250001);
});

test('same-market monthly contracts on another plan do not keep the signed enrollment pending', async () => {
  const client = await user(null, await value('SELECT email FROM contacts WHERE id=$1', [contact]));
  await q(`UPDATE app_runtime_config SET config_value='{"status":"released"}'
    WHERE config_key='production_client_agreement_publication'`);
  const plan = 'holistic_foundations_3_month';
  const expected = [];
  for (const code of ['holistic_foundations_monthly_flex', plan, plan]) {
    const text = 'TEST monthly agreement for {{client_name}} ' + code;
    const template = await value(`INSERT INTO agreement_templates
      (agreement_key,name,version,content_text,content_hash,status,audience,document_type,merge_schema)
      VALUES($1,'TEST monthly','local',$2,$3,'published','client','client_contract',
        '{"required":["client_name"]}') RETURNING id`,
      [randomUUID(),text,createHash('sha256').update(text).digest('hex')]);
    await q(`INSERT INTO program_agreement_requirements
      (program_code,agreement_template_id,required,active,billing_choice,currency,plan_code)
      VALUES($1,$2,true,true,'monthly','CAD',$3)`, [program,template,code]);
    if (code===plan) expected.push(template);
  }
  const initial = await saveEnrollment();
  assert.deepEqual(initial.agreement_template_ids.sort(),expected.sort());
  for (const [index,template] of expected.entries()) {
    const id = (await actor(owner,'SELECT public.assign_enrollment_agreement($1,$2,$3,false) AS id',
      [contact,template,{client_name:'TEST Client'}])).rows[0].id;
    const context = (await actor(client,'SELECT public.my_onboarding_context() AS c')).rows[0].c;
    const current = context.agreements.find(g => g.client_agreement_id===id);
    await actor(client,signAgreement,[id,primary,current.content_hash]);
    const state = await enrollmentState();
    assert.equal(state.agreement_status,index===0?'sent':'signed');
    assert.equal(state.payment_satisfied,false);
    assert.equal(state.member_access,'onboarding');
  }
});

test('a legacy status label cannot activate or prevent correction and actual receipt entry', async () => {
  const old = await saveEnrollment();
  await catalogFixture();
  await q(`UPDATE program_catalog SET pricing='{"one_time_cents":900000,"currency":"CAD"}'
    WHERE program_code='total-wellness-6'`);
  // Simulate a pre-verification legacy row. Ordinary browser writes remain denied.
  await q('SET CONSTRAINTS paid_enrollment_requires_collection IMMEDIATE');
  await q('SET CONSTRAINTS paid_enrollment_requires_collection DEFERRED');
  await q('ALTER TABLE journey_enrollment_activations DISABLE TRIGGER USER');
  await q(`UPDATE journey_enrollment_activations SET payment_status='paid',paid_at=now(),
    payment_completion_method='external',payment_reference='TEST reference' WHERE id=$1`, [old.activation_id]);
  await q('ALTER TABLE journey_enrollment_activations ENABLE TRIGGER USER');
  const state = (await historicalSelection(owner, contact, intensivePlan)).rows[0].state;
  assert.equal(state.payment_status,'pending');
  assert.equal(state.payment_satisfied,false);
  assert.equal(await value(`SELECT metadata->>'reference' FROM contact_activity
    WHERE contact_id=$1 AND activity_type='enrollment_payment_review'`,[contact]),'TEST reference');
  const saved = (await actor(owner,externalSave,
    [contact,old.activation_id,intensivePlan,300000,'monthly',5,'2027-01-01'])).rows[0].state;
  assert.equal(saved.external_payment.paid_cents,300000);
  assert.equal(saved.external_payment.installment_cents,120000);
  assert.equal(saved.ready_for_access,false);
});

test('a paid course reader cannot edit modules through a former staff permission', async () => {
  // This local fixture exercises both branches of lifecycle_paid_access. Keep
  // member access active while the same synthetic account loses staff access.
  const { id, client, context, activation } = await assignedIntensive();
  await actor(owner, `select public.record_external_enrollment_deposit(
    $1,$2,$3,300000,'monthly',5,'2027-01-01',null,null,0,null)`, [contact, activation, intensivePlan]);
  await actor(client, signAgreement, [id, primary, (await context()).agreements[0].content_hash]);
  await q("insert into staff_access(user_id,role,status,contact_scope) values($1,'coach','inactive','assigned')", [client]);
  await q("insert into staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,'learning.manage',true,$2)", [client,owner]);
  const course = await value("insert into learning_courses(course_key,title,status) values($1,'Daily routines','published') returning id", [randomUUID()]);
  const moduleId = await value(`insert into learning_modules(course_id,module_key,title,module_order)
    values($1,'routine','Evening',1) returning id`, [course]);
  assert.equal((await actor(client, 'select public.member_paid_access_allowed() as paid')).rows[0].paid, true);
  assert.equal((await actor(client, 'select title from learning_modules where id=$1', [moduleId])).rows[0].title, 'Evening');
  assert.equal((await actor(client, "update learning_modules set title='Morning' where id=$1", [moduleId])).rowCount, 0);
  await assert.rejects(actor(client, `insert into learning_modules(course_id,module_key,title,module_order)
    values($1,'new','New',2)`, [course]), /row-level security/);
});

// Agreement Library. These use the same scoped owner, contact, enrollment and
// signature fixtures as the existing lifecycle tests, in rollback-only tests.
const draftSql='select public.staff_draft_agreement($1,$2,$3,$4,$5,$6,$7,$8) id';
const choicesSql='select public.staff_agreement_plans($1) plans';
const attachSql='select public.staff_attach_agreement($1,$2,$3,$4,$5) id';
const syntheticBody='For {{client_name}}, {{program_name}}. Terms {{appendix_a_plan_structure}}';
async function draftAgreement(source=null,version='1',text=syntheticBody) {
  const args=[source?.id,source?.content_hash,source?.agreement_key||'local-library',version,
    'Synthetic contract',null,text,'client_contract'];
  const id=(await actor(owner,draftSql,args)).rows[0].id;
  return (await q('select * from agreement_templates where id=$1',[id])).rows[0];
}
async function releaseFixture(){
  await q("update app_runtime_config set config_value='{\"status\":\"released\"}' where config_key='production_client_agreement_publication'");
}
async function choiceFor(row,match=/3-Month Commitment · CAD$/){
  const plans=(await actor(owner,choicesSql,[row.id])).rows[0].plans;
  const plan=plans.find(p=>match.test(p.label));
  assert.ok(plan,JSON.stringify(plans));
  return plan;
}
const attachArgs=(row,plan)=>[row.id,row.content_hash,plan.key,plan.previous,row.status];

test('library allows drafts on hold and denies publication, stale content and unauthorized management',async()=>{
  const draft=await draftAgreement();
  assert.equal(draft.status,'draft');
  const choice=await choiceFor(draft);
  assert.match(choice.blocker,/on hold/);
  await assert.rejects(actor(owner,attachSql,attachArgs(draft,choice)),/on hold/);
  await assert.rejects(actor(owner,attachSql,attachArgs({...draft,content_hash:'stale'},choice)),/changed/);
  for(const uid of [coach,member]){
    await assert.rejects(actor(uid,draftSql,[null,null,'local','1','test',null,syntheticBody,'client_contract']),/Owner/);
    await assert.rejects(actor(uid,choicesSql,[draft.id]),/Owner/);
    await assert.rejects(actor(uid,attachSql,attachArgs(draft,choice)),/Owner/);
  }
  await assert.rejects(actor(null,choicesSql,[draft.id],'anon'),/permission denied/);
  await q("update staff_access set status='inactive' where user_id=$1",[owner]);
  await assert.rejects(actor(owner,choicesSql,[draft.id]),/Owner/);
  assert.equal(await value('select status from agreement_templates where id=$1',[draft.id]),'draft');
  assert.equal(await value('select count(*)::int from program_agreement_requirements where agreement_template_id=$1',[draft.id]),0);
});

test('library supersedes an unused exact plan, retains previous text, and feeds the actual enrollment picker without mail',async()=>{
  await releaseFixture();
  const first=await draftAgreement(), plan=await choiceFor(first);
  assert.equal(plan.blocker,null);
  assert.equal(plan.previous,null);
  await assert.rejects(actor(owner,"update agreement_templates set status='published' where id=$1",[first.id]),/versioned agreement/);
  const old=(await actor(owner,attachSql,attachArgs(first,plan))).rows[0].id;
  await assert.rejects(actor(owner,"update program_agreement_requirements set active=false where id=$1",[old]),/attachment workflow/);
  const second=await draftAgreement(first,'2','Revised '+syntheticBody);
  const next=await choiceFor(second);
  assert.equal(next.previous,old);
  await assert.rejects(actor(owner,attachSql,attachArgs(second,{...next,previous:null})),/changed/);
  await assert.rejects(actor(owner,attachSql,attachArgs(second,{...next,key:'stale'})),/changed/);
  const current=(await actor(admin,attachSql,attachArgs(second,next))).rows[0].id;
  assert.equal(await value('select active from program_agreement_requirements where id=$1',[old]),false);
  assert.equal(await value('select content_text from agreement_templates where id=$1',[first.id]),syntheticBody);
  const row=(await q('select * from program_agreement_requirements where id=$1',[current])).rows[0];
  assert.equal(row.plan_code,'holistic_foundations_3_month');
  assert.equal(row.billing_choice,'monthly');
  assert.equal(row.currency,'CAD');
  assert.equal(row.agreement_template_id,second.id);
  assert.equal(await value("select count(*)::int from manual_override_audit where action='agreement_attached'"),2);
  const state=await saveEnrollment();
  assert.deepEqual(state.agreement_template_ids,[second.id]);
  assert.equal(await value('select count(*)::int from notification_delivery_jobs'),0);
  assert.equal(await value('select count(*)::int from agreement_acceptances'),0);
});

test('library blocks incomplete merge fields and revisions affecting a signed activation',async()=>{
  const {client,a,template}=await agreementFixture();
  await actor(client,'select public.sign_client_agreement_atomic($1,$2,$3)',
    [a.id,JSON.stringify([{signer_role:'primary_client',signer_name:'Local Adult'}]),a.rendered_content_hash]);
  const signed=await value('select to_jsonb(c) from client_agreements c where id=$1',[a.id]);
  const original=(await q('select * from agreement_templates where id=$1',[template])).rows[0];
  const revision=await draftAgreement(original,'new');
  const plan=await choiceFor(revision);
  assert.match(plan.blocker,/Existing enrollments/);
  await assert.rejects(actor(owner,attachSql,attachArgs(revision,plan)),/Existing enrollments/);
  assert.deepEqual(await value('select to_jsonb(c) from client_agreements c where id=$1',[a.id]),signed);
  assert.equal(await value('select status from agreement_templates where id=$1',[revision.id]),'draft');
  const bad=await draftAgreement(null,'3',syntheticBody+' {{unknown}}');
  await assert.rejects(actor(owner,attachSql,attachArgs(bad,await choiceFor(bad))),/placeholders/);
});

test('library exact catalog attachment resolves into one assignable agreement with server-priced terms',async()=>{
  await catalogFixture();
  await releaseFixture();
  await q(`UPDATE program_catalog SET pricing='{"one_time_cents":900000,"currency":"CAD"}'
    WHERE program_code='total-wellness-6'`);
  const row=await draftAgreement();
  const option=await choiceFor(row,/6-Month Wellness Intensive · One Time · CAD$/);
  const mapping=(await actor(owner,attachSql,attachArgs(row,option))).rows[0].id;
  assert.equal(await value('select plan_code from program_agreement_requirements where id=$1',[mapping]),null);
  const state=(await historicalSelection(owner, contact, intensivePlan)).rows[0].state;
  assert.deepEqual(state.agreement_template_ids,[row.id]);
  const fields={client_name:'Synthetic Adult',program_name:'Wrong',appendix_a_plan_structure:'Wrong'};
  const assigned=(await actor(owner,'select public.assign_enrollment_agreement($1,$2,$3,false) id',
    [contact,row.id,fields])).rows[0].id;
  const body=await value('select rendered_content_text from client_agreements where id=$1',[assigned]);
  assert.match(body,/Synthetic Adult/);
  assert.match(body,/6-Month Wellness Intensive/);
  assert.match(body,/CAD 9000\.00/);
  assert.doesNotMatch(body,/Wrong|\{\{/);
  assert.equal(await value('select count(*)::int from notification_delivery_jobs'),0);
});

if(process.env.RVA_AUDIT_410_SHA) test('preview reads a newly issued agreement only for its verified signer',async()=>{
  const {client,id,context}=await assignedAccountFixture(true);
  const {chromium}=require('playwright-core');
  const origin='https://deploy-preview-410--revitalizedacademy.netlify.app';
  const receipt=await fetch(origin+'/justyn-preview-build.json',{redirect:'error'}).then(r=>r.json());
  assert.equal(receipt.commit,process.env.RVA_AUDIT_410_SHA);
  assert.equal(receipt.projectRef,'ferlxtisjxdvkjkgkqiy');
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  try{
    const page=await browser.newPage({serviceWorkers:'block'});
    page.setDefaultTimeout(12000);
    const user={id:client,email:await value('SELECT email FROM contacts WHERE id=$1',[contact]),email_confirmed_at:'now'};
    // The only bridge is a fixed signer-context call on this rollback-only fixture.
    // No browser argument can select another account, SQL statement or RPC.
    let reads=0;
    await page.exposeFunction('readFixtureAgreement',async()=>{
      const result=await context();
      assert.equal(result.agreements.length,1);
      assert.equal(result.agreements[0].client_agreement_id,id);
      assert.equal(result.agreements[0].signer_role,'primary_client');
      reads++;
      return result;
    });
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin||req.method()!=='GET')return route.abort();
      if(url.pathname!=='/js/supabase.min.js')return route.continue();
      return route.fulfill({contentType:'text/javascript',body:`
        window.supabase={createClient:()=>({
          auth:{getUser:async()=>({data:{user:${JSON.stringify(user)}}}),onAuthStateChange(){}},
          rpc:async name=>name==='my_onboarding_context'?{data:await window.readFixtureAgreement()}:{error:'Unavailable'}
        })};`});
    });
    await page.goto(origin+'/member/roadmap/',{waitUntil:'commit'});
    await page.waitForURL(origin+'/member/onboarding/');
    await page.locator('#agreements form').waitFor();
    assert.equal(reads,2);
    assert.equal(await page.locator('#agreements h3').innerText(),'TEST account assignment · local');
    assert.match(await page.locator('#agreements details[open] .agreement-copy').innerText(),/Synthetic enrollment agreement for TEST Adult/);
    assert.deepEqual((await context(other)).agreements,[]);
    console.log('Roadmap → Required Agreements. TEST account assignment · local. Two authorized SQL reads, unrelated signer received 0.');
  }finally{await browser.close()}
});
