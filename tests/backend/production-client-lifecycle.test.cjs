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
const create='select public.create_production_client($1,$2) id',save='select public.save_production_client_plan_intent($1,$2) state';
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
 const {a}=await agreementFixture();await q("update app_runtime_config set config_value='{\"origin\":\"https://beta.revitalizedacademy.com\"}' where config_key='client_onboarding'");
 await assert.rejects(actor(owner,"update client_agreements set sent_at=now()+interval '1 second' where id=$1",[a.id]),/approved HTTPS/);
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
    ('total-wellness-6','TEST 6-Month Intensive','coaching',6,'{}','{}'),
    ('total-wellness-12','TEST 12-Month Intensive','coaching',12,'{}','{}'),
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
    const saved = (await actor(admin, save, [contact, key])).rows[0].state;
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
  await actor(owner, save, [contact, 'catalog:test-recurring:monthly']);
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
    const state = (await actor(owner, save, [contact, code])).rows[0].state;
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

test('Issued agreements lock previously saved terms against reassignment to a different program', async () => {
  await catalogFixture();
  await agreementFixture();
  const initial = await enrollmentState();
  await assert.rejects(actor(owner, save, [contact, 'catalog:total-wellness-6:coach']), /terms are locked/);
  assert.deepEqual(await enrollmentState(), initial);
});

test('Owner price edits affect future choices and preserve the saved snapshot without cross-market billing', async () => {
  await catalogFixture();
  const key = 'catalog:test-recurring:monthly';
  await actor(owner, save, [contact, key]);
  const original = await enrollmentState();
  assert.equal(original.amount_cents, 7900);
  const revision = await value("SELECT updated_at::text FROM program_catalog WHERE program_code='test-recurring'");
  await actor(owner, `SELECT public.staff_update_program(
    'test-recurring',$1,'TEST Recurring','membership',true,4,null,2000,8100,null)`, [revision]);
  assert.equal((await enrollmentOptions()).plans.find(p => p.plan_code === key).catalog_cents, 8100);
  assert.deepEqual(await enrollmentState(), original);
  const second = await value(`INSERT INTO contacts(first_name,last_name,email,country)
    VALUES('TEST','US Client',$1,'US') RETURNING id`, [randomUUID() + '@example.invalid']);
  const state = (await actor(owner, save, [second, key])).rows[0].state;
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
  await actor(owner, save, [contact, 'catalog:vitality-accelerator-cohort:one_time']);
  const second = await value(`INSERT INTO contacts(first_name,last_name,email,country)
    VALUES('TEST','Other Client',$1,'CA') RETURNING id`, [randomUUID() + '@example.invalid']);
  await actor(owner, save, [second, 'catalog:test-recurring:monthly']);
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
