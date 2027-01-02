'use strict';
const {test,before,after,beforeEach,afterEach}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {Client}=require('pg');
if(!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||'') ||
    process.env.PGDATABASE!==process.env.RVA_TEST_DATABASE || process.env.PGHOST!=='127.0.0.1')
  throw Error('Disposable local database required');

const db=new Client();
const query=(sql,params)=>db.query(sql,params);
const row=async(sql,params)=>(await query(sql,params)).rows[0];
const value=async(sql,params)=>Object.values(await row(sql,params))[0];
const staff={user:randomUUID(),session:randomUUID()};
const migration=readFileSync('supabase/environment-migrations/advocate-office/20270101211000_staff_advocate_lead_assignment.sql','utf8');
const assessmentAccess=readFileSync('supabase/environment-migrations/advocate-office/20270102001149_office_assessment_assignment_access.sql','utf8');
const profilePicker=readFileSync('supabase/environment-migrations/advocate-office/20270102030212_active_referral_profile_picker.sql','utf8');
const testMarkers=readFileSync('supabase/environment-migrations/advocate-office/20270102042540_contact_test_markers.sql','utf8');

async function makeAdvocate(code,profileOnly=false) {
  const user = randomUUID(), session = randomUUID(), email = user+'@example.invalid';
  const contact = await value("insert into public.contacts(first_name,email,record_kind) values ('Fixture',$1,'staff') returning id",[email]);
  await query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[user,email]);
  await query('insert into auth.sessions(id,user_id) values ($1,$2)',[session,user]);
  const profile = await value(`insert into public.referral_profiles(contact_id,user_id,referral_code,status,display_name)
    values ($1,$2,$3,'active',$4) returning id`,[contact,user,code,'Advocate '+code[4]]);
  if(profileOnly)return {user,session,profile,code,contact};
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
  return { user, session, profile, code, contact };
}

let first,second,lead;
before(async()=>{
  await db.connect();
  // Roll the Office contract, the migration body and synthetic cases back together.
  await query('begin');
  await query(readFileSync('tests/backend/vitality-office-fixture.sql','utf8'));
  await query(`create table auth.mfa_factors(user_id uuid,status text);
    alter table private.hhl_registrations add contact_id uuid, add privacy_hold boolean default false;
    alter table private.hhl_requests add registration_id uuid references private.hhl_registrations(id)`);
  await query(migration.replace(/^begin;$/m,'').replace(/commit;\s*$/,''));
  await query(assessmentAccess.replace(/^begin;$/m,'').replace(/commit;\s*$/,''));
  await query(profilePicker.replace(/^begin;$/m,'').replace(/commit;\s*$/,''));
  await query(testMarkers.replace(/^begin;$/m,'').replace(/commit;\s*$/,''));
  // The recovered staff onboarding trigger references a missing field. Keep
  // that unrelated callback out of synthetic NDA seeding only.
  await query('alter table public.staff_agreements disable trigger staff_agreements_sync_onboarding');
  first=await makeAdvocate('RVA-AAAA111111');
  second=await makeAdvocate('RVA-BBBB222222');
  await query('alter table public.staff_agreements enable trigger staff_agreements_sync_onboarding');
  const historySql=readFileSync('supabase/environment-migrations/advocate-office/20270102044334_staff_advocate_assignment_history.sql','utf8');
  await query(historySql.replace(/^begin;$/m,'').replace(/commit;\s*$/,''));
  await query(`insert into auth.users(id,email,email_confirmed_at) values ($1,'manager@example.invalid',now())`,[staff.user]);
  await query('insert into auth.sessions(id,user_id) values ($1,$2)',[staff.session,staff.user]);
  await query(`insert into public.staff_permission_catalog(permission_key,label,category)
    select x,x,'synthetic' from unnest(array['crm.view','crm.manage','referrals.manage']) x on conflict do nothing;
    insert into public.staff_role_permission_defaults(role,permission_key,allowed)
    select r,k,true from unnest(array['owner','admin','support','coach']) r,
      unnest(array['crm.view','crm.manage','referrals.manage']) k
    on conflict(role,permission_key) do update set allowed=true`);
  await query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope,display_name)
    values ($1,'owner','active','complete','all','Test Owner')`,[staff.user]);
  await query("update public.contacts set record_kind='staff' where email like '%@example.invalid'");
  lead=await value(`insert into public.contacts(first_name,last_name,email,lifecycle_stage,first_source,referral_source,assigned_to)
    values('Sample','Lead','person@example.invalid','assessment_lead','manual_referral','Friend / Family',$1) returning id`,[staff.user]);
});
beforeEach(()=>query('savepoint item'));
afterEach(()=>query('rollback to item; release item'));
after(async()=>{await query('rollback');await db.end();});

async function authenticated(actor,sql,args=[],extra={}) {
  await query('savepoint operation; set local role authenticated');
  try {
    await query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
      [actor.user,{role:'authenticated',sub:actor.user,session_id:actor.session,aal:'aal1',
        exp:Math.floor(Date.now()/1000)+3600,...extra}]);
    const result=await value(sql,args);
    await query('reset role; release operation');
    return result;
  } catch(e) {
    await query('rollback to operation; release operation');
    throw e;
  }
}
const list=(after=null,limit=25,claims={})=>authenticated(staff,
  'select public.staff_list_unassigned_affiliate_leads(p_after=>$1,p_limit=>$2)',[after,limit],claims);
const search=(term,claims={},after=null,limit=25,assigned=false)=>authenticated(staff,
  'select public.staff_list_assignable_affiliate_leads(p_search=>$1,p_after=>$2,p_limit=>$3,p_assigned=>$4)',
  [term,after,limit,assigned],claims);
const assignedLeads=(claims={})=>search('Sample',claims,null,25,true);
const reassign=(id,user,previous,revision,claims={})=>authenticated(staff,
  `select public.staff_reassign_existing_affiliate_contact(p_contact_id=>$1,p_affiliate_user_id=>$2,
    p_previous_affiliate_user_id=>$3,p_expected_revision=>$4)`,[id,user,previous,revision],claims);
const receipts=async()=> (await query(`select actor_user_id,staff_user_id,action,previous_value,new_value,created_at
  from public.staff_access_audit where action in ('affiliate_lead_assigned','affiliate_lead_reassigned')
  order by created_at`)).rows;
const assign=(id,user,claims={})=>authenticated(staff,
  'select public.staff_assign_existing_affiliate_contact(p_affiliate_user_id=>$1,p_contact_id=>$2)',[user,id],claims);
const office=actor=>authenticated(actor,"select public.affiliate_friday_operation('contacts.list','{}',null)");
const markers=(ids,actor=staff,claims={})=>authenticated(actor,
  'select public.staff_get_contact_test_markers(p_contact_ids=>$1)',[ids],claims);
const mark=(id,marked=true,revision=0,reason='Synthetic account in the local fixture',actor=staff,claims={})=>
  authenticated(actor,`select public.staff_set_contact_test_marker(p_contact_id=>$1,p_marked=>$2,
    p_reason=>$3,p_expected_revision=>$4)`,[id,marked,reason,revision],claims);
const markerHistory=async()=> (await query(`select contact_id,is_test_account,revision,changed_by,changed_at,
  reason,previous_marked,source from private.contact_test_marker_history order by revision`)).rows;
const audit=()=>row("select actor_user_id,staff_user_id,new_value,created_at from public.staff_access_audit where action='affiliate_lead_assigned'");
async function issuedTouch(actor=first) {
  return value(`insert into private.affiliate_touches(token_hash,affiliate_user_id,referral_profile_id,destination_key)
    values ($1,$2,$3,'vitality-roadmap') returning id`,[randomBytes(32).toString('hex'),actor.user,actor.profile]);
}
async function pin(touch) {
  const workflow=await value(`insert into public.workflow_records(contact_id,workflow_type,status,current_step)
    values ($1,'vitality_assessment','in_progress','lead_capture') returning id`,[lead]);
  const draft=await value(`insert into private.vitality_assessment_drafts(contact_id,workflow_id,recipient,identity)
    values($1,$2,'person@example.invalid','{}') returning id`,[lead,workflow]);
  const id=await value(`insert into private.affiliate_form_pins(source_surface,source_record_id,touch_id,affiliate_user_id)
    values('vitality-roadmap',$1,$2,$3) returning id`,[draft,touch,touch?first.user:null]);
  return {draft,id};
}

async function completedAssessment({emptyPin=false,workflowOnly=false}={}){
  const start='2026-11-27T19:23:25Z',finish='2026-12-13T15:28:00Z';
  await query(`update public.contacts set assigned_to=null,created_at=$2,first_source='website_vitality_assessment',
    referral_source=null,sales_rep_name=null where id=$1`,[lead,start]);
  const workflow=await value(`insert into public.workflow_records(contact_id,workflow_type,status,current_step,
    completion_percent,started_at,completed_at,last_activity_at)
    values ($1,'vitality_assessment','completed','complete',100,$2,$3,$3) returning id`,[lead,start,finish]);
  if(workflowOnly)return;
  const draft=await value(`insert into private.vitality_assessment_drafts
    (contact_id,workflow_id,recipient,identity,status,created_at,verified_at,completed_at)
    values ($1,$2,'person@example.invalid','{}','completed',$3,$3,$4) returning id`,[lead,workflow,start,finish]);
  if(emptyPin)await query(`insert into private.affiliate_form_pins(source_surface,source_record_id,created_at)
    values('vitality-roadmap',$1,$2)`,[draft,start]);
}

async function originalRecords(){
  return row(`select to_jsonb(c) as contact,
    (select jsonb_agg(w) from public.workflow_records w where w.contact_id=c.id) as workflows,
    (select jsonb_agg(d) from private.vitality_assessment_drafts d where d.contact_id=c.id) as drafts,
    (select jsonb_agg(p) from private.affiliate_form_pins p) as pins,
    (select jsonb_agg(t) from private.affiliate_touches t) as touches,
    (select jsonb_agg(x) from private.affiliate_conversions x) as conversions,
    (select jsonb_agg(r) from public.referrals r where referred_contact_id=c.id) as referrals
    from public.contacts c where c.id=$1`,[lead]);
}

const needsVerification={code:'42501',hint:'office_assignment_mfa_required'};
for(const [role,emptyPin] of [['owner',false],['admin',true]]){
  test(role+' can verify, find and assign a completed unassigned assessment with '+(emptyPin?'an empty pin':'no pin'),async()=>{
    await completedAssessment({emptyPin});
    await query('update public.staff_access set role=$2 where user_id=$1',[staff.user,role]);
    await query("insert into auth.mfa_factors values($1,'verified')",[staff.user]);
    const original=await originalRecords();
    assert.equal(original.contact.assigned_to,null);
    assert.deepEqual(original.workflows.map(w=>w.workflow_type),['vitality_assessment']);
    assert.equal(original.drafts[0].status,'completed');
    assert.equal(original.pins?.length||0,Number(emptyPin));
    assert.deepEqual([original.touches,original.conversions,original.referrals],[null,null,null]);
    await assert.rejects(list(),needsVerification);
    await assert.rejects(search('Sample'),needsVerification);
    await assert.rejects(assign(lead,first.user),needsVerification);
    assert.equal(await audit(),undefined);
    const verified={aal:'aal2'};
    const page=await list(null,25,verified);
    assert.deepEqual(page.items.map(i=>i.contact_id),[lead]);
    assert.deepEqual(page.items[0].evidence,[]);
    assert.equal(page.items[0].assessment_status,'completed');
    assert.equal(page.items[0].blocked_reason,null);
    assert.deepEqual((await search('  sAMPLE LEAD ',verified)).items,page.items);
    assert.deepEqual((await search('PERSON@EXAMPLE',verified)).items,page.items);
    const receipt=await assign(lead,first.user,verified);
    const record=await audit();
    assert.equal(record.actor_user_id,staff.user);
    assert.deepEqual(record.new_value,receipt);
    assert.equal(Date.parse(receipt.assigned_at),record.created_at.valueOf());
    assert.deepEqual((await search('Sample',verified)).items,[]);
    assert.deepEqual((await office(first)).items.map(item=>item.id),[lead]);
    assert.deepEqual((await office(second)).items,[]);
    assert.deepEqual(await originalRecords(),original);
  });
}

test('assessment eligibility survives a stage change and includes older workflows without drafts',async()=>{
  await completedAssessment({workflowOnly:true});
  await query("update public.contacts set lifecycle_stage='applicant' where id=$1",[lead]);
  assert.equal((await list()).items[0].assessment_status,'completed');
  await query("update public.contacts set lifecycle_stage='client' where id=$1",[lead]);
  assert.equal((await search('Sample')).items[0].contact_id,lead);
  await assign(lead,first.user);
  assert.equal((await office(first)).items[0].id,lead);
});

test('search filters before paging, treats wildcards literally and honors holds and contact scope',async()=>{
  await completedAssessment();
  await query(`insert into public.contacts(first_name,lifecycle_stage)
    select 'Other','lead' from generate_series(1,30)`);
  const page=await search('other',{},null,25);
  assert.equal(page.items.length,25);
  assert.equal((await search('other',{},page.next_cursor)).items.length,5);
  assert.deepEqual((await search('Sample',{},null,1)).items.map(i=>i.contact_id),[lead]);
  assert.deepEqual((await search('%')).items,[]);
  await assert.rejects(search('a'.repeat(255)),{code:'22023'});
  await query("update public.staff_access set contact_scope='assigned' where user_id=$1",[staff.user]);
  assert.deepEqual((await search('Sample')).items,[]);
  await assert.rejects(assign(lead,first.user),/no longer available/);
  await query("update public.staff_access set contact_scope='all' where user_id=$1",[staff.user]);
  await query("insert into private.hhl_registrations(id,contact_id,privacy_hold) values(gen_random_uuid(),$1,true)",[lead]);
  assert.deepEqual((await search('Sample')).items,[]);
  await assert.rejects(assign(lead,first.user),/no longer available/);
});

test('coach with all three grants cannot read or assign even at elevated assurance',async()=>{
  // Same unrelated NDA seeding callback as in before(). Restore before any checks.
  await query('alter table public.staff_agreements disable trigger staff_agreements_sync_onboarding');
  await query("update public.staff_access set role='coach',onboarding_status='complete' where user_id=$1",[staff.user]);
  await query('alter table public.staff_agreements enable trigger staff_agreements_sync_onboarding');
  await query("update public.staff_access set onboarding_status='complete' where user_id=$1",[staff.user]);
  assert.equal(await value(`select bool_and(private.staff_has_permission($1,k))
    from unnest(array['crm.view','crm.manage','referrals.manage']) k`,[staff.user]),true);
  await query("insert into auth.mfa_factors values($1,'verified')",[staff.user]);
  await assert.rejects(list(),/access required/);
  await assert.rejects(search('Sample',{aal:'aal2'}),/access required/);
  await assert.rejects(assign(lead,first.user,{aal:'aal2'}),/access required/);
  assert.equal(await audit(),undefined);
});

test('a CRM lead who referred someone by hand has referral history but no advocate identity',async()=>{
  const referrer=await value(`insert into public.contacts(first_name,last_name,email,record_kind,lifecycle_stage)
    values('Sample','Referrer','referrer@example.invalid','crm','lead') returning id`);
  await query(`insert into public.referrals(referrer_contact_id,referred_contact_id,status,source_channel,referral_code)
    values($1,$2,'referred','staff_manual',null)`,[referrer,lead]);
  const original=await originalRecords();
  const page=await list();
  assert.ok(page.items.some(r=>r.contact_id===referrer));
  const [evidence]=page.items.find(r=>r.contact_id===lead).evidence;
  assert.equal(evidence.advocate_name,'Sample Referrer');
  assert.equal(evidence.surface,'staff_manual');
  assert.equal(evidence.referral_status,'referred');
  assert.equal(evidence.referral_code,null);
  assert.deepEqual(page.advocates.map(a=>a.user_id).sort(),[first.user,second.user].sort());
  assert.deepEqual(page.unavailable_advocates,[]);
  await assert.rejects(assign(lead,referrer),/eligible advocate/);
  for(const table of ['public.profiles','public.referral_profiles','private.affiliate_memberships']){
    assert.equal(await value('select count(*)::int from '+table+' where contact_id=$1',[referrer]),0);
  }
  assert.equal(await value("select count(*)::int from auth.users where email='referrer@example.invalid'"),0);
  assert.deepEqual(await originalRecords(),original);
  assert.equal(await audit(),undefined);
});

test('all 47 active profiles are accounted for independently of lead pagination, only 13 can receive leads',async()=>{
  // Same fixture-only NDA callback as before(). No changes to Office policy.
  await query('alter table public.staff_agreements disable trigger staff_agreements_sync_onboarding');
  const added=[];
  for(let i=0;i<45;i++)added.push(await makeAdvocate('RVA-X'+String(i).padStart(9,'0'),i>=24));
  await query('alter table public.staff_agreements enable trigger staff_agreements_sync_onboarding');
  const many=await search('Sample',{},null,1);
  assert.equal(many.advocates.length,26);
  assert.equal(many.unavailable_advocates.length,21);
  const states=['pending','suspended',...Array(11).fill('revoked')];
  for(const [i,state] of states.entries()){
    await query("update private.affiliate_memberships set status=$2 where user_id=$1",[added[i+11].user,state]);
  }
  const page=await search('Sample',{},null,1);
  assert.equal(page.advocates.length,13);
  assert.equal(page.unavailable_advocates.length,34);
  const shown=[...page.advocates,...page.unavailable_advocates];
  assert.equal(new Set(shown.map(a=>a.referral_code)).size,47);
  assert.equal(await value("select count(*)::int from public.referral_profiles where status='active'"),47);
  assert.ok(page.unavailable_advocates.every(a=>Object.keys(a).sort().join(',')==='display_name,reason,referral_code'));
  for(const [reason,count] of Object.entries({no_membership:21,revoked:11,suspended:1,pending:1})){
    assert.equal(page.unavailable_advocates.filter(a=>a.reason===reason).length,count);
  }
  const unavailable=[added[11],added[12],added[13],added[24]];
  for(const a of unavailable)await assert.rejects(assign(lead,a.user),/eligible advocate/);
  await assign(lead,first.user);
  const assigned=await assignedLeads();
  assert.deepEqual(assigned.unavailable_advocates,page.unavailable_advocates);
  assert.deepEqual(assigned.advocates,page.advocates);
  for(const a of unavailable)await assert.rejects(reassign(lead,a.user,first.user,1),/eligible advocate/);
  assert.equal((await receipts()).length,1);
});

test('mark and remove use the contact ID, advance revisions and retain both staff receipts',async()=>{
  const twin=await value("insert into public.contacts(first_name,last_name) values('Sample','Lead') returning id");
  const before=await originalRecords();
  const [initial]=await markers([lead]);
  assert.deepEqual(initial,{contact_id:lead,is_test_account:false,can_manage:true,revision:0});
  const added=await mark(lead,true,0,'Confirmed local test identity');
  assert.equal(added.is_test_account,true);
  assert.equal(added.revision,1);
  const directory=()=>authenticated(staff,
    'select is_test_account from public.admin_people_directory where id=$1',[lead]);
  assert.equal(await directory(),true);
  const found=await markers([lead,twin]);
  assert.equal(found.length,2);
  assert.equal(found.find(r=>r.contact_id===twin).is_test_account,false);
  assert.equal(found.find(r=>r.contact_id===lead).is_test_account,true);
  assert.doesNotMatch(JSON.stringify(found),/Confirmed local test identity|changed_by|reason/);
  assert.equal((await search('Sample')).items.find(r=>r.contact_id===lead).is_test_account,true);
  const admin={user:randomUUID(),session:randomUUID()};
  await query("insert into auth.users(id,email,email_confirmed_at) values($1,'admin@example.invalid',now())",[admin.user]);
  await query('insert into auth.sessions(id,user_id) values ($1,$2)',[admin.session,admin.user]);
  await query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
    values($1,'admin','active','complete','all')`,[admin.user]);
  const removed=await mark(lead,false,1,'Verified the client should be counted',admin);
  assert.equal(removed.is_test_account,false);
  assert.equal(removed.revision,2);
  assert.equal(await directory(),false);
  assert.deepEqual(await markers([lead]),[{...initial,revision:2}]);
  const history=await markerHistory();
  assert.deepEqual(history.map(r=>[r.revision,r.previous_marked,r.is_test_account,r.reason]),[
    [1,false,true,'Confirmed local test identity'],[2,true,false,'Verified the client should be counted']
  ]);
  for(const [i,receipt] of [added,removed].entries()){
    assert.equal(receipt.changed_by,[staff.user,admin.user][i]);
    assert.equal(receipt.contact_id,lead);
    assert.equal(history[i].changed_by,receipt.changed_by);
    assert.equal(history[i].contact_id,receipt.contact_id);
    assert.equal(Date.parse(receipt.changed_at),history[i].changed_at.valueOf());
    assert.equal(history[i].source,'staff');
  }
  assert.deepEqual(await originalRecords(),before);
});

test('the marker follows a member contact without changing login, membership or client access',async()=>{
  const user=randomUUID();
  await query("insert into auth.users(id,email,email_confirmed_at) values ($1,'client@example.invalid',now())",[user]);
  const contact=await value('select contact_id from public.profiles where user_id=$1',[user]);
  const membership=await value(`insert into public.client_memberships(primary_contact_id,program_code,status)
    values($1,'holistic-foundations','active') returning id`,[contact]);
  await query(`insert into public.client_access(membership_id,contact_id,user_id,status,needs_onboarding_claim)
    values ($1,$2,$3,'active',false)`,[membership,contact,user]);
  const identity=()=>row(`select to_jsonb(u) as account,to_jsonb(c) as contact,to_jsonb(m) as membership,
      to_jsonb(a) as access,to_jsonb(p) as profile
    from auth.users u join public.profiles p on u.id=p.user_id
    join public.contacts c on c.id=p.contact_id
    join public.client_access a on a.user_id=u.id and a.contact_id=c.id
    join public.client_memberships m on m.id=a.membership_id where u.id=$1`,[user]);
  const before=await identity();
  assert.equal(before.access.status,'active');
  await mark(contact);
  assert.equal((await markers([contact]))[0].is_test_account,true);
  assert.deepEqual(await identity(),before);
  await mark(contact,false,1);
  assert.deepEqual(await identity(),before);
});

test('blank reasons, no-ops and stale confirmations cannot change state or append false history',async()=>{
  for(const reason of [null,'','   ','x'.repeat(501)])await assert.rejects(mark(lead,true,0,reason),{code:'22023'});
  for(const [marked,revision] of [[null,0],[true,null],[true,-1]]){
    await assert.rejects(mark(lead,marked,revision),{code:'22023'});
  }
  await assert.rejects(mark(lead,false,0),{code:'40001'});
  await assert.rejects(markers(Array.from({length:251},()=>randomUUID())),{code:'22023'});
  assert.deepEqual(await markerHistory(),[]);
  await mark(lead);
  await assert.rejects(mark(lead,true,1),{code:'40001'});
  await assert.rejects(mark(lead,false,0),{code:'40001'});
  await mark(lead,false,1);
  await assert.rejects(mark(lead,true,0),{code:'40001'});
  assert.equal((await markerHistory()).length,2);
  assert.equal((await markers([lead]))[0].is_test_account,false);
});

test('a failed marker receipt rolls back the change',async()=>{
  await query(`create function private.synthetic_marker_error() returns trigger language plpgsql
    as $$begin raise exception 'fixture marker audit failed'; end;$$;
    create trigger fixture_failure before insert on private.contact_test_marker_history
      for each row execute function private.synthetic_marker_error()`);
  await assert.rejects(mark(lead),/fixture marker audit failed/);
  assert.equal((await markers([lead]))[0].revision,0);
  assert.deepEqual(await markerHistory(),[]);
});

test('marker state and history have no direct API grants, and non-staff cannot use the RPCs',async()=>{
  for(const role of ['authenticated','anon','service_role']){
    for(const table of ['private.contact_test_markers','private.contact_test_marker_history']){
      assert.equal(await value("select has_table_privilege($1,$2,'select,insert,update,delete,truncate')",[role,table]),false);
    }
    for(const routine of ['public.staff_get_contact_test_markers(uuid[])',
      'public.staff_set_contact_test_marker(uuid,boolean,text,integer)']){
      assert.equal(await value("select has_function_privilege($1,$2,'execute')",[role,routine]),role==='authenticated');
    }
  }
  await assert.rejects(mark(lead,true,0,'Attempt by an advocate',first),{code:'42501'});
  await assert.rejects(markers([lead],first),{code:'42501'});
  for(const claims of [{exp:1},{role:'anon'},{session_id:randomUUID()}]){
    await assert.rejects(mark(lead,true,0,'Invalid session',staff,claims),{code:'42501'});
  }
  await query("insert into auth.mfa_factors values($1,'verified')",[staff.user]);
  await assert.rejects(mark(lead),{code:'42501'});
  assert.deepEqual(await markerHistory(),[]);
  await mark(lead,true,0,'Verified session',staff,{aal:'aal2'});
  assert.equal((await markerHistory()).length,1);
  assert.equal(await authenticated(first,'select private.staff_contact_test_badge($1)',[lead]),false);
  await assert.rejects(authenticated(staff,'select private.contact_is_test($1)',[lead]),{code:'42501'});
});

test('marker reads honor contact scope and writes require a current manager grant',async()=>{
  const unrelated=await value("insert into public.contacts(first_name) values('Other') returning id");
  await query("update public.staff_access set role='admin',contact_scope='assigned' where user_id=$1",[staff.user]);
  assert.deepEqual((await markers([lead,unrelated])).map(r=>r.contact_id),[lead]);
  await assert.rejects(mark(unrelated),{code:'42501'});
  await query("update public.staff_access set role='support',contact_scope='all' where user_id=$1",[staff.user]);
  assert.equal((await markers([lead]))[0].can_manage,false);
  await assert.rejects(mark(lead),{code:'42501'});
  await query("update public.staff_access set role='owner' where user_id=$1",[staff.user]);
  await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,reason,updated_by)
    values ($1,'crm.manage',false,'fixture',$1)`,[staff.user]);
  assert.equal((await markers([lead]))[0].can_manage,false);
  await assert.rejects(mark(lead),{code:'42501'});
  await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,reason,updated_by)
    values ($1,'crm.view',false,'fixture',$1)`,[staff.user]);
  await assert.rejects(markers([lead]),{code:'42501'});
  await assert.rejects(mark(lead),{code:'42501'});
  assert.deepEqual(await markerHistory(),[]);
});

test('test profiles leave both picker arrays and cannot receive stale assignments or changes',async()=>{
  const metrics=()=>authenticated(staff,'select active_ambassadors::int from public.admin_referral_metrics');
  assert.equal(await metrics(),2);
  await mark(first.contact);
  assert.equal(await metrics(),1);
  let page=await list();
  assert.deepEqual(page.advocates.map(r=>r.user_id),[second.user]);
  assert.deepEqual(page.unavailable_advocates,[]);
  assert.deepEqual(page.test_advocates,[{display_name:'Advocate A',referral_code:first.code}]);
  await assert.rejects(assign(lead,first.user),{code:'22023'});
  await assign(lead,second.user);
  await assert.rejects(reassign(lead,first.user,second.user,1),{code:'22023'});
  assert.equal((await receipts()).length,1);
  assert.equal((await office(second)).items[0].id,lead);
  await query("update private.affiliate_memberships set status='suspended' where user_id=$1",[first.user]);
  page=await assignedLeads();
  assert.deepEqual(page.unavailable_advocates,[]);
  assert.equal(page.test_advocates.length,1);
  await mark(first.contact,false,1);
  assert.equal(await metrics(),2);
  assert.equal((await list()).unavailable_advocates[0].reason,'suspended');
  await query("update private.affiliate_memberships set status='active' where user_id=$1",[first.user]);
  assert.equal((await list()).advocates.length,2);
  await reassign(lead,first.user,second.user,1);
  assert.equal((await office(first)).items[0].id,lead);
});

test('lead metrics exclude marked assessments and webinar leads while retaining the directory rows',async()=>{
  const webinar=await value("insert into public.contacts(first_name,lifecycle_stage) values('Webinar','webinar_lead') returning id");
  const snapshot=()=>authenticated(staff,`select jsonb_build_object(
    'dashboard',d.assessment_leads,'webinar',d.webinar_leads,'health',p.assessment_leads,
    'funnel',f.stage_count,'members',p.active_memberships,'total',d.total_contacts,
    'visible',(select count(*) from public.admin_people_directory where id in ($1,$2)))
    from public.admin_dashboard_metrics d cross join public.admin_platform_health_metrics p
    cross join public.admin_conversion_funnel f where f.stage_name='Assessment Leads'`,[lead,webinar]);
  const full=await snapshot();
  assert.equal(full.visible,2);
  assert.ok(full.dashboard>0 && full.webinar>0 && full.health>0 && full.funnel>0);
  await mark(lead);
  await mark(webinar);
  assert.deepEqual(await snapshot(),{...full,dashboard:full.dashboard-1,webinar:full.webinar-1,
    health:full.health-1,funnel:full.funnel-1});
  await mark(lead,false,1);
  await mark(webinar,false,1);
  assert.deepEqual(await snapshot(),full);
});

test('badges and counts follow either marked endpoint without changing Office or referral evidence',async()=>{
  const {draft,id}=await pin(await issuedTouch());
  await query(`insert into public.referrals(referrer_contact_id,referred_contact_id,source_channel,referral_code,status,converted_at)
    values($1,$2,'website',$3,'converted',now())`,[first.contact,lead,first.code]);
  await assign(lead,first.user);
  await query("update private.vitality_assessment_drafts set status='completed',verified_at=now(),completed_at=now() where id=$1",[draft]);
  await query("update private.affiliate_form_pins set state='eligible' where id=$1",[id]);
  assert.ok(await value('select private.affiliate_finish_conversion($1,$2,$3)',[id,lead,draft]));
  const original=await originalRecords();
  assert.equal(original.pins[0].state,'converted');
  assert.equal(original.conversions[0].state,'existing_owner');
  const owner=()=>row('select * from private.affiliate_lead_owners where contact_id=$1',[lead]);
  const priorOwner=await owner();
  const priorReceipts=await receipts();
  const metrics=()=>authenticated(staff,`select jsonb_build_array(r.total_referrals,r.converted_referrals,d.assessment_leads)
    from public.admin_referral_metrics r cross join public.admin_dashboard_metrics d`);
  const pipeline=()=>authenticated(staff,`select jsonb_build_array(referred_is_test_account,referrer_is_test_account)
    from public.admin_referral_pipeline where referred_contact_id=$1`,[lead]);
  const summary=()=>authenticated(staff,`select jsonb_build_array(total_referrals,converted_referrals,is_test_account)
    from public.admin_referral_summary where contact_id=$1`,[first.contact]);
  const initial=await metrics();
  assert.equal(initial[0],1);
  assert.equal(initial[1],1);
  assert.ok(initial[2]>0);
  assert.deepEqual(await pipeline(),[false,false]);
  assert.deepEqual(await summary(),[1,1,false]);
  await mark(lead);
  assert.deepEqual(await metrics(),[0,0,initial[2]-1]);
  assert.deepEqual(await pipeline(),[true,false]);
  assert.deepEqual(await summary(),[0,0,false]);
  assert.equal((await assignedLeads()).items[0].is_test_account,true);
  const assigned=(await office(first)).items[0];
  assert.equal(assigned.id,lead);
  assert.equal(assigned.is_test_account,true);
  assert.doesNotMatch(JSON.stringify(assigned),/changed_by|reason|marker_history/);
  assert.deepEqual((await office(second)).items,[]);
  await mark(first.contact);
  assert.deepEqual(await metrics(),[0,0,initial[2]-1]);
  assert.deepEqual(await pipeline(),[true,true]);
  await mark(lead,false,1);
  assert.deepEqual(await metrics(),[0,0,initial[2]]);
  assert.deepEqual(await pipeline(),[false,true]);
  assert.deepEqual(await summary(),[0,0,true]);
  const item=(await assignedLeads()).items[0];
  assert.equal(item.current_assignment.is_test_account,true);
  assert.equal(item.evidence.length,2);
  assert.ok(item.evidence.every(r=>r.is_test_account===true));
  assert.deepEqual(await originalRecords(),original);
  assert.deepEqual(await owner(),priorOwner);
  assert.deepEqual(await receipts(),priorReceipts);
  await mark(first.contact,false,1);
  assert.deepEqual(await metrics(),initial);
  assert.deepEqual(await pipeline(),[false,false]);
  assert.deepEqual(await summary(),[1,1,false]);
  assert.deepEqual(await originalRecords(),original);
  assert.deepEqual(await owner(),priorOwner);
  assert.deepEqual(await receipts(),priorReceipts);
});

test('missing or mismatched account links, incomplete authority and inactive profiles never become destinations',async()=>{
  await query('update public.referral_profiles set user_id=null where id=$1',[first.profile]);
  await query('update public.referral_profiles set user_id=$1 where id=$2',[first.user,second.profile]);
  const page=await list();
  assert.deepEqual(page.advocates,[]);
  assert.deepEqual(page.unavailable_advocates.map(a=>a.reason),['no_account','mismatch']);
  await assert.rejects(assign(lead,first.user),/eligible advocate/);
  await assert.rejects(assign(lead,second.user),/eligible advocate/);
  await query('update public.referral_profiles set user_id=$1 where id=$2',[second.user,second.profile]);
  await query('update auth.users set email_confirmed_at=null where id=$1',[second.user]);
  await query("update public.referral_profiles set status='paused' where id=$1",[first.profile]);
  assert.deepEqual((await list()).unavailable_advocates.map(a=>a.reason),['access_incomplete']);
  await assert.rejects(assign(lead,second.user),/eligible advocate/);
  await query("update public.referral_profiles set status='disabled' where id=$1",[second.profile]);
  const none=await list();
  assert.deepEqual(none.advocates,[]);
  assert.deepEqual(none.unavailable_advocates,[]);
});

test('staff choose an eligible advocate for an unassigned lead with no click, preserving the original evidence',async()=>{
  await pin(null);
  const original=await row('select * from public.contacts where id=$1',[lead]);
  const page=await list();
  assert.equal(page.items.length,1);
  assert.equal(page.items[0].contact_id,lead);
  assert.deepEqual(page.items[0].evidence,[]);
  assert.equal(page.items[0].first_source,'manual_referral');
  assert.equal(page.items[0].referral_source,'Friend / Family');
  assert.deepEqual(page.advocates.map(a=>a.user_id).sort(),[first.user,second.user].sort());
  const receipt=await assign(lead,first.user);
  assert.equal(receipt.assigned_by,staff.user);
  assert.equal(receipt.assigned_by_name,'Test Owner');
  assert.equal(receipt.affiliate_user_id,first.user);
  const record=await audit();
  assert.deepEqual(record.new_value,receipt);
  assert.equal(Date.parse(receipt.assigned_at),record.created_at.valueOf());
  assert.equal(record.actor_user_id,staff.user);
  assert.equal(record.staff_user_id,first.user);
  assert.equal(await value("select count(*)::int from private.affiliate_lead_owners where source_surface='manual' and first_conversion_id is null"),1);
  assert.deepEqual((await list()).items,[]);
  assert.equal((await office(first)).items[0].id,lead);
  assert.deepEqual((await office(second)).items,[]);
  assert.deepEqual(await row('select * from public.contacts where id=$1',[lead]),original);
  assert.deepEqual(await row('select touch_id,state from private.affiliate_form_pins'),{touch_id:null,state:'pending'});
  assert.equal(await value('select count(*)::int from private.affiliate_touches'),0);
  assert.equal(await value('select count(*)::int from private.affiliate_conversions'),0);
});

test('original Roadmap pin displays the issued touch, separate from later clicks and the manual decision',async()=>{
  const touch=await issuedTouch();
  await pin(touch);
  await issuedTouch(second);
  const view=await list();
  const evidence=view.items[0].evidence;
  assert.equal(evidence.length,1);
  assert.equal(evidence[0].touch_id,touch);
  assert.equal(evidence[0].surface,'vitality-roadmap');
  assert.equal(evidence[0].kind,'touch');
  assert.doesNotMatch(JSON.stringify(view),/token_hash|snapshot|answers|session_hash|recovery_hash/);
  const before=await row('select * from private.affiliate_form_pins');
  await assign(lead,first.user);
  assert.deepEqual(await row('select * from private.affiliate_form_pins'),before);
  assert.equal(await value('select count(*)::int from private.affiliate_conversions'),0);
});

test('no invented referral from a later click or a self-reported name',async()=>{
  await pin(null);
  await issuedTouch();
  await query("update public.contacts set referral_source='Sales Rep',sales_rep_name='Typed name' where id=$1",[lead]);
  const {items:[item]}=await list();
  assert.equal(item.sales_rep_name,'Typed name');
  assert.deepEqual(item.evidence,[]);
});

test('a stored referral code is displayed as a CRM referral, not a verified touch',async()=>{
  await query("insert into public.referrals(referred_contact_id,source_channel,referral_code) values($1,'website','EXAMPLE')",[lead]);
  const {items:[item]}=await list();
  assert.equal(item.evidence[0].referral_code,'EXAMPLE');
  assert.equal(item.evidence[0].kind,'referral');
  assert.equal(item.evidence[0].referral_status,'referred');
  assert.equal(item.evidence[0].touch_id,null);
});

test('Health and Hope uses the first registration pin and respects a privacy hold',async()=>{
  const registration=await value('insert into private.hhl_registrations(id,contact_id) values(gen_random_uuid(),$1) returning id',[lead]);
  const touch=await issuedTouch();
  for(const n of [0,1]) {
    const request=await value('insert into private.hhl_requests(request_id,registration_id) values(gen_random_uuid(),$1) returning request_id',[registration]);
    await query(`insert into private.affiliate_form_pins(source_surface,source_record_id,hhl_request_id,touch_id,affiliate_user_id,created_at)
      values('health-hope-live',$1,$1,$2,$3,now()+$4::int*interval '1 second')`,[request,n?null:touch,n?null:first.user,n]);
  }
  const {items:[item]}=await list();
  assert.equal(item.evidence.length,1);
  assert.equal(item.evidence[0].touch_id,touch);
  assert.equal(item.evidence[0].surface,'health-hope-live');
  await query('update private.hhl_registrations set privacy_hold=true where id=$1',[registration]);
  assert.deepEqual((await list()).items,[]);
  await assert.rejects(assign(lead,first.user),/no longer available/);
});

test('all lead stages paginate without duplicates and exclude clients, applicants, staff and inactive accounts',async()=>{
  await query(`insert into public.contacts(first_name,lifecycle_stage)
    select 'Fixture',stage from unnest(array['lead','webinar_lead','client','applicant','inactive']) stage`);
  const page1=await list(null,2);
  assert.equal(page1.items.length,2);
  assert.ok(page1.next_cursor);
  const page2=await list(page1.next_cursor,2);
  assert.equal(page2.items.length,1);
  assert.equal(page2.next_cursor,null);
  const records=[...page1.items,...page2.items];
  assert.equal(new Set(records.map(r=>r.contact_id)).size,3);
  assert.deepEqual(records.map(r=>r.lifecycle_stage).sort(),['assessment_lead','lead','webinar_lead']);
  await assert.rejects(list(null,101),/page size/);
});

test('reassignment moves current Office access and preserves a referral, touch, converted pin and conversion',async()=>{
  const {draft,id}=await pin(await issuedTouch());
  await query("insert into public.referrals(referred_contact_id,source_channel,referral_code) values($1,'website','SAMPLE')",[lead]);
  const initial=await assign(lead,first.user);
  await query("update private.vitality_assessment_drafts set status='completed',verified_at=now(),completed_at=now() where id=$1",[draft]);
  await query("update private.affiliate_form_pins set state='eligible' where id=$1",[id]);
  assert.ok(await value('select private.affiliate_finish_conversion($1,$2,$3)',[id,lead,draft]));
  const before=await originalRecords();
  assert.equal(before.conversions[0].state,'existing_owner');
  assert.equal(before.pins[0].state,'converted');
  assert.equal(before.referrals[0].referral_code,'SAMPLE');
  const [{current_assignment:prior,evidence}]=(await assignedLeads()).items;
  assert.equal(evidence.length,2);
  assert.equal(prior.affiliate_user_id,first.user);
  const read=actor=>authenticated(actor,"select public.affiliate_friday_operation('contacts.read',$1,null)",[{contact_id:lead}]);
  assert.equal((await read(first)).id,lead);
  await assert.rejects(read(second),/contact_not_found/);
  const change=await reassign(lead,second.user,first.user,prior.revision);
  await assert.rejects(read(first),/contact_not_found/);
  assert.equal((await read(second)).id,lead);
  assert.deepEqual((await assignedLeads()).items[0].evidence,evidence);
  assert.deepEqual(await originalRecords(),before);
  const history=await receipts();
  assert.deepEqual(history.map(r=>r.new_value),[initial,change]);
  assert.deepEqual(history[1].previous_value,prior);
  assert.equal(change.previous_advocate_name,'Advocate A');
  assert.equal(change.advocate_name,'Advocate B');
  for(const entry of history){
    assert.equal(entry.new_value.assigned_by,staff.user);
    assert.equal(entry.new_value.assigned_by_name,'Test Owner');
    assert.equal(entry.new_value.affiliate_user_id,entry.staff_user_id);
    assert.equal(Date.parse(entry.new_value.assigned_at),entry.created_at.valueOf());
  }
});

const assignmentHistory=(id,claims={},actor=staff)=>authenticated(actor,
  'select public.staff_get_affiliate_assignment_history(p_contact_id=>$1)',[id],claims);

test('staff history uses saved names, both actors and exact timestamps even without a CRM assignee',async()=>{
  const admin={user:randomUUID(),session:randomUUID()};
  await query("insert into auth.users(id,email,email_confirmed_at) values($1,'reviewer@example.invalid',now())",[admin.user]);
  await query('insert into auth.sessions(id,user_id) values($1,$2)',[admin.session,admin.user]);
  await query(`insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope,display_name)
    values($1,'admin','active','complete','all','Test Admin')`,[admin.user]);
  await query('update public.contacts set assigned_to=null where id=$1',[lead]);
  await completedAssessment({emptyPin:true});
  const before=await originalRecords();
  const initial=await assign(lead,first.user);
  const changed=await authenticated(admin,
    'select public.staff_reassign_existing_affiliate_contact($1,$2,$3,$4)',[lead,second.user,first.user,1]);
  await query("update public.referral_profiles set display_name='New name' where id=$1",[first.profile]);
  await query("update public.staff_access set display_name='Renamed owner' where user_id=$1",[staff.user]);
  const directory=await row('select assigned_to,assigned_name from public.admin_people_directory where id=$1',[lead]);
  assert.deepEqual(directory,{assigned_to:null,assigned_name:null});
  assert.equal((await assignedLeads()).items[0].current_assignment.affiliate_user_id,second.user);
  const expected=[
    {action:'affiliate_lead_reassigned',assigned_by_name:'Test Admin',previous_advocate_name:'Advocate A',
      advocate_name:'Advocate B',assigned_at:changed.assigned_at},
    {action:'affiliate_lead_assigned',assigned_by_name:'Test Owner',previous_advocate_name:null,
      advocate_name:'Advocate A',assigned_at:initial.assigned_at}
  ];
  const log=await receipts();
  assert.deepEqual(await assignmentHistory(lead),expected);
  assert.deepEqual(await assignmentHistory(lead,{},admin),expected);
  assert.deepEqual(await receipts(),log);
  assert.deepEqual(await originalRecords(),before);
});

test('history isolates contacts and omits unrelated events and inconsistent receipts',async()=>{
  const other=await value("insert into public.contacts(first_name,lifecycle_stage) values('Other','lead') returning id");
  await assign(other,first.user);
  await assign(lead,first.user);
  await reassign(lead,second.user,first.user,1);
  await reassign(lead,first.user,second.user,2);
  await query(`insert into public.staff_access_audit(staff_user_id,action,actor_user_id,new_value)
    select $1,'affiliate_lead_assigned',$2,new_value from public.staff_access_audit
    where action='affiliate_lead_assigned' and new_value->>'contact_id'=$3`,[second.user,staff.user,lead]);
  assert.equal((await assignmentHistory(other)).length,1);
  assert.deepEqual((await assignmentHistory(lead)).map(x=>x.advocate_name),['Advocate A','Advocate B','Advocate A']);
});

test('history requires a current staff assignment, authorized session, MFA, scope and no privacy hold',async()=>{
  for(const role of ['anon','authenticated','service_role']){
    assert.equal(await value("select has_function_privilege($1,'public.staff_get_affiliate_assignment_history(uuid)','execute')",[role]),role==='authenticated');
  }
  const unavailable={code:'P0002'};
  await assert.rejects(assignmentHistory(lead),unavailable);
  await assign(lead,first.user);
  await assert.rejects(assignmentHistory(randomUUID()),unavailable);
  await assert.rejects(assignmentHistory(lead,{},first),{code:'42501'});
  await assert.rejects(assignmentHistory(lead,{exp:1}),{code:'42501'});
  await query("insert into auth.mfa_factors values($1,'verified')",[staff.user]);
  await assert.rejects(assignmentHistory(lead),needsVerification);
  const verified={aal:'aal2'};
  assert.equal((await assignmentHistory(lead,verified)).length,1);
  await query("update public.staff_access set role='support' where user_id=$1",[staff.user]);
  await assert.rejects(assignmentHistory(lead,verified),{code:'42501'});
  await query("update public.staff_access set role='admin',contact_scope='assigned' where user_id=$1",[staff.user]);
  await query('update public.contacts set assigned_to=null where id=$1',[lead]);
  await assert.rejects(assignmentHistory(lead,verified),unavailable);
  await query("update public.staff_access set contact_scope='all' where user_id=$1",[staff.user]);
  await query('insert into private.hhl_registrations(id,contact_id,privacy_hold) values(gen_random_uuid(),$1,true)',[lead]);
  await assert.rejects(assignmentHistory(lead,verified),unavailable);
});

test('an older staff receipt is editable, an advocate-created owner or automatic owner is protected',async()=>{
  await query(`insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface)
    values ($1,$2,'manual')`,[lead,first.user]);
  assert.deepEqual((await assignedLeads()).items,[]);
  await assert.rejects(reassign(lead,second.user,first.user,1),{code:'40001'});
  // The original release did not include the previous advocate or revision in its receipt.
  await query(`insert into public.staff_access_audit(staff_user_id,action,actor_user_id,new_value,created_at)
    select affiliate_user_id,'affiliate_lead_assigned',$2::uuid,jsonb_build_object(
      'contact_id',contact_id,'affiliate_user_id',affiliate_user_id,'advocate_name','Advocate A',
      'assigned_by',$2::uuid,'assigned_by_name','Test Owner','assigned_at',acquired_at),acquired_at
    from private.affiliate_lead_owners where contact_id=$1`,[lead,staff.user]);
  await query("update private.affiliate_lead_owners set source_surface='vitality-roadmap' where contact_id=$1",[lead]);
  assert.deepEqual((await assignedLeads()).items,[]);
  await assert.rejects(reassign(lead,second.user,first.user,1),{code:'40001'});
  await query("update private.affiliate_lead_owners set source_surface='manual' where contact_id=$1",[lead]);
  await query("update private.affiliate_memberships set status='suspended' where user_id=$1",[first.user]);
  const current=(await assignedLeads()).items[0].current_assignment;
  assert.equal(current.advocate_name,'Advocate A');
  assert.equal((await reassign(lead,second.user,first.user,current.revision)).affiliate_user_id,second.user);
  const saved=await assignmentHistory(lead);
  assert.deepEqual(saved.map(e=>[e.previous_advocate_name,e.advocate_name]),[['Advocate A','Advocate B'],[null,'Advocate A']]);
});

test('a stale confirmation, including A to B to A, or an ineligible replacement cannot overwrite staff choices',async()=>{
  await assert.rejects(reassign(lead,second.user,null,null),{code:'40001'});
  await assign(lead,first.user);
  await assert.rejects(reassign(lead,first.user,first.user,1),{code:'22023'});
  await assert.rejects(reassign(lead,second.profile,first.user,1),{code:'22023'});
  await assert.rejects(reassign(lead,second.user,second.user,1),{code:'40001'});
  await reassign(lead,second.user,first.user,1);
  await reassign(lead,first.user,second.user,2);
  await assert.rejects(reassign(lead,second.user,first.user,1),{code:'40001'});
  assert.equal((await assignedLeads()).items[0].current_assignment.revision,'3');
  assert.equal((await receipts()).length,3);
  assert.equal((await office(first)).items[0].id,lead);
});

test('reassignment enforces verification, current grants, contact scope and privacy holds',async()=>{
  await assign(lead,first.user);
  const change=(claims={})=>reassign(lead,second.user,first.user,1,claims);
  await query("insert into auth.mfa_factors values($1,'verified')",[staff.user]);
  await assert.rejects(assignedLeads(),needsVerification);
  await assert.rejects(change(),needsVerification);
  const verified={aal:'aal2'};
  await query("update public.staff_access set role='support' where user_id=$1",[staff.user]);
  await assert.rejects(change(verified),/access required/);
  await query("update public.staff_access set role='admin',contact_scope='assigned' where user_id=$1",[staff.user]);
  await query('update public.contacts set assigned_to=null where id=$1',[lead]);
  assert.deepEqual((await assignedLeads(verified)).items,[]);
  await assert.rejects(change(verified),/no longer available/);
  await query("update public.staff_access set contact_scope='all' where user_id=$1",[staff.user]);
  await query('insert into private.hhl_registrations(id,contact_id,privacy_hold) values(gen_random_uuid(),$1,true)',[lead]);
  assert.deepEqual((await assignedLeads(verified)).items,[]);
  await assert.rejects(change(verified),/no longer available/);
  assert.equal((await receipts()).length,1);
});

test('audit failure rolls back the change and keeps the original receipt and Office access',async()=>{
  const receipt=await assign(lead,first.user);
  await query(`create function private.synthetic_change_error() returns trigger language plpgsql
    as $$begin raise exception 'fixture audit failed'; end;$$;
    create trigger fixture_failure before insert on public.staff_access_audit
      for each row execute function private.synthetic_change_error()`);
  await assert.rejects(reassign(lead,second.user,first.user,1),/fixture audit failed/);
  assert.deepEqual((await receipts()).map(r=>r.new_value),[receipt]);
  assert.equal((await office(first)).items[0].id,lead);
  assert.deepEqual((await office(second)).items,[]);
});

test('two first assignment decisions cannot overwrite an owner or duplicate the audit',async()=>{
  await list();
  await assign(lead,first.user);
  await assert.rejects(assign(lead,second.user),/no longer available/);
  await assert.rejects(assign(lead,first.user),/no longer available/);
  assert.equal(await value("select count(*)::int from public.staff_access_audit where action='affiliate_lead_assigned'"),1);
  assert.equal((await office(first)).items[0].id,lead);
  assert.deepEqual((await office(second)).items,[]);
});

test('an orphaned conversion is flagged for review and cannot be assigned',async()=>{
  const {draft,id}=await pin(await issuedTouch());
  await query(`insert into private.affiliate_conversions(source_surface,source_record_id,form_pin_id,contact_id,affiliate_user_id,state)
    values ('vitality-roadmap',$1,$2,$3,$4,'assigned')`,[draft,id,lead,first.user]);
  assert.match((await list()).items[0].blocked_reason,/review/);
  await assert.rejects(assign(lead,second.user),/assignment has changed/);
  assert.equal(await audit(),undefined);
});

test('a changed lead, suspended advocate and profile ID cannot create ownership',async()=>{
  const page=await list();
  assert.equal(page.advocates.length,2);
  await assert.rejects(assign(lead,first.profile),/eligible advocate/);
  await query("update private.affiliate_memberships set status='suspended' where user_id=$1",[first.user]);
  assert.equal((await list()).advocates.length,1);
  await assert.rejects(assign(lead,first.user),/eligible advocate/);
  await query("update public.contacts set lifecycle_stage='client' where id=$1",[lead]);
  await assert.rejects(assign(lead,second.user),/no longer available/);
  assert.equal(await audit(),undefined);
});

test('assignment is atomic if recording the audit fails',async()=>{
  await query(`create function private.synthetic_audit_error() returns trigger language plpgsql
    as $$begin raise exception 'fixture audit failed'; end;$$;
    create trigger fixture_failure before insert on public.staff_access_audit
      for each row execute function private.synthetic_audit_error()`);
  await assert.rejects(assign(lead,first.user),/fixture audit failed/);
  assert.equal((await list()).items[0].contact_id,lead);
  assert.deepEqual((await office(first)).items,[]);
});

test('assigned-only admin gets no list entry or assignment right for an unrelated lead',async()=>{
  await query("update public.staff_access set role='admin',contact_scope='assigned' where user_id=$1",[staff.user]);
  await query("insert into public.contacts(first_name,lifecycle_stage) values('Other','lead')");
  assert.equal((await list()).items.length,1);
  await query('update public.contacts set assigned_to=null where id=$1',[lead]);
  assert.deepEqual((await list()).items,[]);
  await assert.rejects(assign(lead,first.user),/no longer available/);
});

for(const denied of ['referrals.manage','crm.view','crm.manage']) test('staff require '+denied+' even when the list is stale',async()=>{
  await list();
  await query(`insert into public.staff_permission_overrides(user_id,permission_key,allowed,reason,updated_by)
    values ($1,$2,false,'fixture',$1)`,[staff.user,denied]);
  await assert.rejects(list(),/access required/);
  await assert.rejects(search('Sample',{aal:'aal2'}),/access required/);
  await assert.rejects(assign(lead,first.user,{aal:'aal2'}),/access required/);
});

test('anonymous, non-staff, expired, stale, missing MFA and unprivileged sessions are refused',async()=>{
  for(const role of ['anon','service_role','authenticated']){
    for(const routine of ['public.staff_list_unassigned_affiliate_leads(uuid,integer)',
      'public.staff_list_assignable_affiliate_leads(uuid,integer,text,boolean)','private.office_assessment_status(uuid)',
      'public.staff_reassign_existing_affiliate_contact(uuid,uuid,uuid,bigint)','private.staff_office_contact_in_scope(uuid)',
      'private.office_staff_assignment(uuid)','private.record_staff_office_assignment(uuid,uuid,boolean,uuid,bigint)',
      'public.staff_assign_existing_affiliate_contact(uuid,uuid)','private.office_lead_evidence(uuid)',
      'private.staff_unowned_office_lead(uuid)','private.require_office_assignment_staff()']){
      assert.equal(await value("select has_function_privilege($1,$2,'execute')",[role,routine]),
        role==='authenticated' && routine.startsWith('public.'));
    }
  }
  await assert.rejects(authenticated(first,'select public.staff_list_unassigned_affiliate_leads()'),/access required/);
  for(const claims of [{role:'anon'},{exp:1},{session_id:randomUUID()},{aal:null},{aal:'unknown'}])
    await assert.rejects(list(null,25,claims),/access required/);
  await query("insert into auth.mfa_factors values($1,'verified')",[staff.user]);
  await assert.rejects(list(),needsVerification);
  assert.equal((await list(null,25,{aal:'aal2'})).items.length,1);
  await query("update public.staff_access set role='support',onboarding_status='complete' where user_id=$1",[staff.user]);
  await assert.rejects(list(null,25,{aal:'aal2'}),/access required/);
});

test('the People panel updates the PostgreSQL marker, advocate picker and audit in both directions',async t=>{
  const {JSDOM}=require('jsdom');
  const {window:w}=new JSDOM(readFileSync('portal/index.html','utf8'),{runScripts:'outside-only'});
  t.after(()=>w.close());
  const doc=w.document;
  let session=null;
  const events=[];
  doc.addEventListener('ra:test-account-changed',e=>events.push([e.detail.contact_id,e.detail.is_test_account]));
  // Only the shell and identity are simulated. Every marker read and write runs
  // through the public RPC under the authenticated local PostgreSQL role.
  w.RA_PORTAL={
    captureStaffSession:()=>session,hasPermission:()=>true,loadDashboard:()=>{},staffDirectory:()=>[],
    createAuthenticatedTaskGuard(){
      let epoch=0;
      return {begin:()=>++epoch,cancel:()=>++epoch,current:n=>n===epoch};
    },
    authClient:{async rpc(name,args){
      if(name==='staff_get_contact_test_markers')return {data:await markers(args.p_contact_ids)};
      assert.equal(name,'staff_set_contact_test_marker');
      return {data:await mark(args.p_contact_id,args.p_marked,args.p_expected_revision,args.p_reason)};
    }}
  };
  w.eval(readFileSync('portal/portal-people-directory.js','utf8'));
  session=staff.user;
  doc.getElementById('contact-content').classList.remove('hidden');
  const panel=doc.querySelector('.people-test-marker');
  const wait=async condition=>{
    for(let i=0;i<200&&!condition();i++)await new Promise(resolve=>setTimeout(resolve,15));
    assert.ok(condition(),panel.textContent);
  };
  for(const [i,marked] of [true,false].entries()){
    doc.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contactId:first.contact}}));
    await wait(()=>panel.querySelector('button'));
    assert.equal(panel.querySelector('button').textContent,marked?'Mark as test account':'Remove test marker');
    panel.querySelector('button').click();
    panel.querySelector('textarea').value=marked?'Confirmed fixture':'Corrected classification';
    panel.querySelector('form').requestSubmit();
    await wait(()=>events.length===i+1);
    assert.deepEqual(events[i],[first.contact,marked]);
    assert.equal(Boolean(doc.querySelector('#contact-badges .people-test-badge')),marked);
    assert.equal((await list()).advocates.some(a=>a.user_id===first.user),!marked);
    doc.dispatchEvent(new w.Event('ra:contact-closed'));
  }
  assert.deepEqual((await markerHistory()).map(r=>[r.changed_by,r.reason]),
    [[staff.user,'Confirmed fixture'],[staff.user,'Corrected classification']]);
});

for(const verify of [true,false])test('People to Office with '+(verify?'an MFA Owner and no assessment pin':'a recorded original touch'),async t=>{
  const {JSDOM}=require('jsdom');
  const {window:w}=new JSDOM(readFileSync('portal/index.html','utf8'),{runScripts:'outside-only'});
  t.after(()=>w.close());
  const doc=w.document;
  doc.body.dataset.raWorkspace='people';
  const get=selector=>doc.querySelector(selector);
  const dialog=get('#advocate-assignment-dialog');
  const status=get('#advocate-assignment-status');
  dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;};
  const waitFor=async condition=>{
    for(let i=0;i<200&&!condition();i++) await new Promise(resolve=>setTimeout(resolve,15));
    assert.ok(condition(),status.textContent);
  };
  let touch;
  const claims={aal:'aal1'};
  if(verify){
    await completedAssessment();
    await query("insert into auth.mfa_factors values($1,'verified')",[staff.user]);
    // Auth is synthetic. List, save, audit and Office reads use real local SQL.
    w.RA_MFA={controller:()=>({
      inspect:async()=>({phase:'existing',assurance:'aal1',verified:[{index:0,label:'Fixture'}]}),
      verify:async(index,code)=>{
        assert.equal(index,0);
        assert.equal(code,'123456');
        claims.aal='aal2';
        return {verified:true,assurance:claims.aal};
      },
      cancel(){}
    })};
  }else{
    touch=await issuedTouch();
    await pin(touch);
  }
  const original=await originalRecords();
  const operations=[];
  w.RA_PORTAL={
    hasPermission:()=>true,currentStaffRole:()=>'owner',captureStaffSession:()=>staff.user,
    titleCase:value=>value.replaceAll('_',' '),
    createAuthenticatedTaskGuard(){
      let epoch=0;
      return {begin:()=>++epoch,cancel:()=>++epoch,current:n=>n===epoch};
    },
    authClient:{
      from:()=>({select:()=>({order:()=>({data:[]}),maybeSingle:()=>({data:{}})})}),
      async rpc(name,args){
        operations.push(name);
        if(name==='staff_get_affiliate_assignment_history'){
          assert.deepEqual(Object.keys(args),['p_contact_id']);
          assert.equal(args.p_contact_id,lead);
          return {data:await assignmentHistory(args.p_contact_id,claims)};
        }
        if(name==='staff_list_assignable_affiliate_leads'){
          try{
            return {data:await search(args.p_search,claims,args.p_after,args.p_limit,args.p_assigned)};
          }catch(error){return {error:{code:error.code,hint:error.hint}};}
        }
        if(name==='staff_reassign_existing_affiliate_contact'){
          return {data:await reassign(args.p_contact_id,args.p_affiliate_user_id,
            args.p_previous_affiliate_user_id,args.p_expected_revision,claims)};
        }
        assert.equal(name,'staff_assign_existing_affiliate_contact');
        return {data:await assign(args.p_contact_id,args.p_affiliate_user_id,claims)};
      }
    }
  };
  w.eval(readFileSync('portal/portal-referrals.js','utf8'));
  doc.dispatchEvent(new w.Event('ra:permissions-loaded'));
  if(verify){
    await waitFor(()=>!get('#advocate-verify').hidden);
    assert.equal(get('[data-advocate-select]'),null);
    assert.match(status.textContent,/Verify your identity/);
    get('#advocate-verify').click();
    await waitFor(()=>!get('#advocate-verification').hidden);
    get('#advocate-verification input').value='123456';
    get('#advocate-verification [type=submit]').click();
    await waitFor(()=>!get('#advocate-search').hidden);
    get('#advocate-search input').value='Sample Lead';
    get('#advocate-search [type=submit]').click();
  }
  await waitFor(()=>get('[data-advocate-select]'));
  const item=get('[data-contact-id="'+lead+'"]');
  if(verify){
    assert.match(item.textContent,/Assessment completed/);
    assert.match(item.textContent,/Referral · Not recorded/);
    assert.equal(operations.length,3);
  }else assert.ok(item.textContent.includes(touch));
  const select=item.querySelector('[data-advocate-select]');
  assert.equal(select.value,'');
  select.value=first.user;
  select.dispatchEvent(new w.Event('change'));
  item.querySelector('[data-advocate-review]').click();
  assert.ok(dialog.open);
  assert.match(dialog.textContent,/Sample Lead/);
  assert.ok(dialog.textContent.includes(first.code));
  assert.equal(await audit(),undefined);
  get('[data-advocate-confirm]').click();
  await waitFor(()=>get('#advocate-assignment-list').getAttribute('aria-busy')==='false' && !get('[data-advocate-select]') && status.textContent.includes('Test Owner'));
  assert.equal(operations.filter(n=>n==='staff_assign_existing_affiliate_contact').length,1);
  assert.equal((await audit()).new_value.contact_id,lead);
  assert.equal((await office(first)).items[0].id,lead);
  assert.deepEqual((await office(second)).items,[]);
  get('#advocate-assignment-switch').click();
  await waitFor(()=>get('[data-advocate-select]'));
  assert.match(get('#advocate-assignment-list').textContent,/Current advocate · Advocate A/);
  const change=get('[data-advocate-select]');
  assert.deepEqual([...change.options].map(o=>o.value),['',second.user]);
  change.value=second.user;
  change.dispatchEvent(new w.Event('change'));
  get('[data-advocate-review]').click();
  assert.match(dialog.textContent,/Sample Lead.*from Advocate A to Advocate B/);
  assert.equal((await receipts()).length,1);
  get('[data-advocate-confirm]').click();
  await waitFor(()=>get('#advocate-assignment-list').getAttribute('aria-busy')==='false' && status.textContent.includes('from Advocate A to Advocate B'));
  assert.match(get('#advocate-assignment-list').textContent,/Current advocate · Advocate B/);
  assert.equal(operations.filter(n=>n==='staff_reassign_existing_affiliate_contact').length,1);
  assert.deepEqual((await office(first)).items,[]);
  assert.deepEqual((await office(second)).items.map(item=>item.id),[lead]);
  assert.deepEqual((await receipts()).map(r=>[r.action,r.actor_user_id,r.new_value.previous_affiliate_user_id,r.new_value.affiliate_user_id]),[
    ['affiliate_lead_assigned',staff.user,null,first.user],['affiliate_lead_reassigned',staff.user,first.user,second.user]
  ]);
  // Leave the staff list and return so the proof cannot use a transient save banner.
  get('#advocate-assignment-switch').click();
  const idle=()=>get('#advocate-assignment-list').getAttribute('aria-busy')==='false';
  await waitFor(()=>idle() && !get('[data-advocate-history]'));
  get('#advocate-assignment-switch').click();
  await waitFor(()=>idle() && get('[data-advocate-history]'));
  assert.equal(operations.includes('staff_get_affiliate_assignment_history'),false);
  const beforeRead=await receipts();
  get('[data-advocate-history]').click();
  const rows=()=>[...doc.querySelectorAll('.advocate-assignment-history li')];
  await waitFor(()=>rows().length===2);
  assert.deepEqual(rows().map(item=>[...item.querySelectorAll('dd')].slice(0,3).map(d=>d.textContent)),[
    ['Test Owner','Advocate A','Advocate B'],['Test Owner','Unassigned','Advocate A']
  ]);
  assert.deepEqual(rows().map(item=>Date.parse(item.querySelector('time').dateTime)),
    beforeRead.map(r=>r.created_at.valueOf()).reverse());
  assert.deepEqual(await receipts(),beforeRead);
  assert.deepEqual(await originalRecords(),original);
});
