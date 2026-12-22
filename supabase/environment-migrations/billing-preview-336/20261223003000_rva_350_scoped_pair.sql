-- #350 TEMPORARY TEST grant only. Operator provisioning is separate. No standing
-- active Administrator, production schema change, staff invitation or service RPC.
begin;
set local lock_timeout = '4s';
do $guard$
begin
  if private.billing_test_receipt_enabled() is not true
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from private.billing_test_usd_fixture where active)
    or (select count(*) from pg_constraint where contype='c' and convalidated
        and pg_get_constraintdef(oid) like '%provider_mode%sandbox%' and (conrelid,conname) in (
          ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
          ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
          ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode'))) <> 3
  then raise exception 'Expected isolated #350 billing TEST'; end if;
end;
$guard$;
create table private.billing_pair_grant_350(
  singleton boolean primary key default true check(singleton),
  subject uuid not null unique references auth.users(id) check(subject='7e43a0e7-396f-4557-b307-bb379bf8fa46'),
  authorized_by name not null default session_user,
  granted_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  retired_at timestamptz,
  check(expires_at>granted_at and expires_at<=granted_at+interval '24 hours'
    and expires_at<='2026-12-23 22:30:00+00')
);
create table private.billing_pair_audit_350(
  at_time timestamptz not null default clock_timestamp(),
  subject uuid not null references private.billing_pair_grant_350(subject),
  actor name not null default session_user,
  actor_uid uuid default auth.uid(),
  contact uuid check(contact in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')),
  action text not null check(action in ('provision','review','retire')),
  evidence jsonb not null,
  check((action='review' and actor_uid is not null and actor_uid=subject and contact is not null)
     or (action in ('provision','retire') and contact is null and actor_uid is null))
);
alter table private.billing_pair_grant_350 enable row level security;
alter table private.billing_pair_audit_350 enable row level security;
revoke all on private.billing_pair_grant_350,private.billing_pair_audit_350 from public,anon,authenticated,service_role;

-- Fail closed on altered identities, contact drift, any prior payment attempt,
-- clock expiry, operator retirement, onboarding drift, or the wrong project.
create function private.billing_pair_scope_350(target uuid) returns boolean
language sql stable security invoker set search_path='' as $f$
 select coalesce(
   private.billing_test_receipt_enabled()
   and auth.role()='authenticated' and target in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')
   and exists(select from auth.users u join private.billing_pair_grant_350 g on g.subject=u.id
       join public.staff_access s on s.user_id=u.id
       where u.id=auth.uid() and u.id='7e43a0e7-396f-4557-b307-bb379bf8fa46' and u.email='rva-350-admin-a7d2e0b8-f558-46b0-8a17-1ca8e3869b51@example.invalid'
        and u.email_confirmed_at is not null and u.deleted_at is null and u.is_anonymous is false
        and u.phone is null and (u.banned_until is null or u.banned_until<=now())
        and u.raw_user_meta_data->>'first_name'='Synthetic' and u.raw_user_meta_data->>'last_name'='QA350'
        and u.raw_app_meta_data->>'qa_pair_350'='a7d2e0b8-f558-46b0-8a17-1ca8e3869b51'
        and g.retired_at is null and g.granted_at<=clock_timestamp() and g.expires_at>clock_timestamp()
        and s.role='admin' and s.onboarding_status='complete' and s.contact_scope='assigned'
        and s.display_name='Synthetic QA350' and s.phone is null)
   and not exists(select from public.staff_agreements where staff_user_id=auth.uid() and required and status<>'signed')
   and (select count(*) from public.contacts c where assigned_to=auth.uid())=2
   and (select count(*) from public.contacts c where assigned_to=auth.uid() and record_kind='crm'
         and first_source='rva-350-pair-20261222' and first_name='Synthetic' and phone is null
         and country='CA' and state='ON' and (c.id='e5672155-df21-4df1-adec-4bfd334d0d1e' and c.email='rva-350-monthly-e5672155-df21-4df1-adec-4bfd334d0d1e@example.invalid' and c.last_name='Monthly QA350'
             or c.id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3' and c.email='rva-350-prepaid-93d1fb07-88ea-451a-bd87-0a41ec3b01e3@example.invalid' and c.last_name='Prepaid QA350'))=2
   and not exists(select from public.client_coach_assignments where coach_user_id=auth.uid() and status='active')
   and not exists(select from public.follow_up_tasks where assigned_to=auth.uid() and status='open')
   and not exists(select from private.nmi_payment_attempts where contact_id=target)
   and not exists(select from public.staff_permission_overrides where user_id=auth.uid() and allowed)
 ,false)
$f$;
create function private.billing_pair_admin_350(p_contact_id uuid) returns boolean
language sql stable security invoker set search_path='' as $f$
 select private.billing_pair_scope_350(p_contact_id)
   and exists(select from public.staff_access where user_id=auth.uid() and status='active')
   and private.staff_can_access_contact(auth.uid(),p_contact_id)
   and private.staff_has_permission(auth.uid(),'finance.manage')
   and not private.staff_has_permission(auth.uid(),'staff.manage')
$f$;
revoke all on function private.billing_pair_scope_350(uuid),private.billing_pair_admin_350(uuid)
 from public,anon,authenticated,service_role;

-- Isolated TEST #350 only. A private, invoker-only component of the scoped
-- operator wrapper. No public RPC, role, config, template or trigger changes.
-- Read-only prerequisites from 20261212233938_enrollment_terms_and_agreement.sql, new record
-- branch only. Existing records cannot be corrected, reassigned or resent.
do $install$
begin
  perform set_config('lock_timeout','2s',true);
  if current_database()<>'postgres' or not coalesce(private.billing_test_receipt_enabled(),false)
    or coalesce(current_setting('app.settings.project_ref',true),'nqijwrtgnivvkocwqkmh')<>'nqijwrtgnivvkocwqkmh'
    or not exists(select from public.app_runtime_config where config_key='client_onboarding' and active
       and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or to_regprocedure('private.billing_pair_admin_350(uuid)') is null

    then raise exception 'Wrong TEST target or missing scoped operator guard'; end if;
  create function private.billing_pair_plan_350(p_contact_id uuid,p_plan_code text)
  returns jsonb language plpgsql stable security invoker set search_path='' as $f$
  declare
    expected_email text;
    options jsonb;
    plan jsonb;
    template_id uuid;
    product_status text; publication text;
    reasons text[]:=array[]::text[];
    automatic boolean;
  begin
    expected_email:=case p_contact_id
      when 'e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid then 'rva-350-monthly-e5672155-df21-4df1-adec-4bfd334d0d1e@example.invalid'
      when '93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid then 'rva-350-prepaid-93d1fb07-88ea-451a-bd87-0a41ec3b01e3@example.invalid'
    end;
    if current_database()<>'postgres' or private.billing_test_receipt_enabled() is not true
      or expected_email is null or auth.uid() is null or private.billing_pair_admin_350(p_contact_id) is not true
      or not exists(select from auth.users u where id=auth.uid() and email_confirmed_at is not null
        and lower(email)='rva-350-admin-a7d2e0b8-f558-46b0-8a17-1ca8e3869b51@example.invalid')
      then raise exception 'Scoped pair Administrator required' using errcode='42501'; end if;
    perform private.require_production_enrollment_owner(p_contact_id);
    perform 1 from public.contacts where id=p_contact_id and assigned_to=auth.uid()
      and first_source='rva-350-pair-20261222' and record_kind='crm'
      and lower(trim(email))=expected_email and country='CA';
    if not found or exists(select from public.contacts where lower(trim(email))=expected_email and id<>p_contact_id)
      or exists(select from public.profiles p left join auth.users u on u.id=p.user_id where p.contact_id=p_contact_id
        and (lower(u.email) is distinct from expected_email or u.email_confirmed_at is null or u.id=auth.uid()))
      or exists(select from auth.users u where lower(u.email)=expected_email and not exists(
        select from public.profiles p where p.user_id=u.id and p.contact_id=p_contact_id))
      then raise exception 'Unverified or conflicting synthetic contact' using errcode='42501'; end if;
    if p_plan_code is distinct from 'holistic_foundations_3_month'
      then raise exception 'Unexpected plan' using errcode='22023'; end if;
    if exists(select from public.journey_enrollment_activations where contact_id=p_contact_id)
       or exists(select from public.client_memberships where primary_contact_id=p_contact_id)
       or exists(select from public.client_agreements where contact_id=p_contact_id)
       or exists(select from public.client_access where contact_id=p_contact_id)
       or exists(select from public.household_members where contact_id=p_contact_id)
       or exists(select from public.households where primary_contact_id=p_contact_id)
       or exists(select from public.contact_journeys where contact_id=p_contact_id)
       or exists(select from private.payment_requests where contact_id=p_contact_id)
       then raise exception 'New independent synthetic contact required' using errcode='22023'; end if;

    options:=private.production_client_plan_options(p_contact_id);
    select value into strict plan from jsonb_array_elements(options->'plans') where value->>'plan_code'=p_plan_code;
    if (options->>'market_code') is distinct from 'CA' or not (plan @> '{
      "program_code":"holistic-foundations","billing_cadence":"monthly","market_code":"CA",
      "price_id":"1fa424f0-83cb-41c4-907d-2b81fdb9723d","currency":"CAD","merchant_route":"CA_NMI",
      "amount_cents":9900,"minimum_commitment_months":3,"minimum_contract_amount_cents":26700,
      "checkout_state":"sandbox_ready","post_commitment_behavior":"continues_month_to_month",
      "eligibility":{"eligible":true}}'::jsonb)
      or coalesce((plan->>'catalog_only')::boolean,false)
      then raise exception 'Unapproved plan, market, eligibility or price' using errcode='22023'; end if;

    -- The live membership trigger seeds every required published template for
    -- the program. Hold before *any* journey insert if that would be unsafe.
    select p.metadata->>'agreement_status' into product_status from public.program_product_plans p
      where p.plan_code=p_plan_code and p.active and p.program_code=plan->>'program_code';
    if product_status is distinct from 'released'
      then reasons:=array_append(reasons,'product_agreement_not_released'); end if;
    if to_regprocedure('private.production_client_agreement_publication_released()') is null
      then reasons:=array_append(reasons,'publication_guard_missing');
    elsif private.production_client_agreement_publication_released() is not true
      then reasons:=array_append(reasons,'publication_not_released'); end if;
    select config_value->>'status' into publication from public.app_runtime_config where active
      and config_key='production_client_agreement_publication';
    if publication is distinct from 'released'
      then reasons:=array_append(reasons,'publication_release_absent'); end if;
    select t.id into template_id from public.program_agreement_requirements r
      join public.agreement_templates t on t.id=r.agreement_template_id
      where r.active and r.required and r.program_code=plan->>'program_code'
        and to_jsonb(r)->>'plan_code'=p_plan_code
        and coalesce(to_jsonb(r)->>'currency','CAD')='CAD'
        and coalesce(to_jsonb(r)->>'billing_choice','monthly')='monthly'
        and t.status='published' and t.audience='client' and t.document_type='client_contract';
    if template_id is null then reasons:=array_append(reasons,'plan_template_mapping_missing'); end if;
    automatic:=exists(select from pg_catalog.pg_trigger where tgrelid='public.client_memberships'::regclass
      and not tgisinternal and tgenabled in ('O','A') and tgfoid=to_regprocedure('private.issue_required_agreements_for_membership()'));
    if automatic and exists(select from public.program_agreement_requirements r join public.agreement_templates t on t.id=r.agreement_template_id
      where r.active and r.required and r.program_code=plan->>'program_code' and t.status='published'
        and (t.id is distinct from template_id or to_jsonb(r)->>'plan_code' is distinct from p_plan_code))
      then reasons:=array_append(reasons,'unapproved_automatic_draft'); end if;
    if to_regprocedure('private.assign_enrollment_agreement(uuid,uuid,jsonb,boolean,boolean)') is null
      or to_regprocedure('private.enrollment_template_ids(public.journey_enrollment_activations,jsonb)') is null
      or to_regprocedure('private.enrollment_state_before_corrections(uuid)') is null
      then reasons:=array_append(reasons,'ordinary_assignment_checks_missing'); end if;
    if to_regprocedure('public.save_production_client_plan_intent(uuid,text)') is null
      then reasons:=array_append(reasons,'ordinary_plan_save_missing'); end if;
    if exists(select from pg_catalog.pg_trigger where tgrelid='public.client_agreements'::regclass
      and not tgisinternal and tgenabled in ('O','A') and tgname='queue_primary_client_agreement_email_trigger'
      and tgqual is null)
      then reasons:=array_append(reasons,'email_trigger_without_sent_at_guard'); end if;
    return jsonb_build_object('enrollment_created',false,'read_only',true,'blocked',reasons,
      'product_agreement_status',product_status,'publication_status',publication,
      'automatic_membership_draft',automatic,'has_specific_mapping',template_id is not null,
      'plan_code',p_plan_code,'market_code',options->>'market_code','currency',plan->>'currency',
      'amount_cents',plan->'amount_cents','minimum_contract_amount_cents',plan->'minimum_contract_amount_cents');
  end $f$;
  revoke all on function private.billing_pair_plan_350(uuid,text) from public,anon,authenticated,service_role;
end $install$;

-- Only a verified authenticated session of the pinned subject may run this
-- fixed preflight. An active staff row is never visible to another transaction.
-- No caller-selected actions, dynamic SQL, invitations, drafts or sends.
create function public.billing_pair_review_350(p_contact_id uuid) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='2s' as $f$
declare
  who constant uuid:=auth.uid();
  result jsonb;
  n integer;
begin
  if who is distinct from '7e43a0e7-396f-4557-b307-bb379bf8fa46'::uuid or
     p_contact_id is null or p_contact_id not in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')
    then raise exception 'scope_denied' using errcode='42501'; end if;
  perform 1 from private.billing_pair_grant_350 where subject=who for update;
  if not found then raise exception 'scope_denied' using errcode='42501'; end if;
  perform 1 from public.staff_access where user_id=who and status='suspended' for update;
  if not found or private.billing_pair_scope_350(p_contact_id) is not true
    then raise exception 'scope_denied' using errcode='42501'; end if;

  -- Deny non-enrollment defaults. Never write an allow or impersonate an approver.
  insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by,reason)
    select who,d.permission_key,false,who,'TEST 350 enrollment review only. Self restriction.'
    from public.staff_role_permission_defaults d
    where d.role='admin' and d.allowed and d.permission_key not in ('crm.view','finance.view','finance.manage')
    on conflict(user_id,permission_key) do nothing;
  update public.staff_access set status='active',updated_at=clock_timestamp()
    where user_id=who and status='suspended';
  if not found then raise exception 'scope_denied' using errcode='42501'; end if;
  perform private.refresh_staff_onboarding_status(who);
  select count(*) into n from public.contacts c where private.staff_can_access_contact(who,c.id);
  if n<>2 or not private.billing_pair_admin_350(p_contact_id) or exists(
      select from public.my_staff_permissions() where allowed and permission_key not in ('crm.view','finance.view','finance.manage'))
    then raise exception 'scope_denied' using errcode='42501'; end if;
  result:=private.billing_pair_plan_350(p_contact_id,'holistic_foundations_3_month')||
    jsonb_build_object('contact',p_contact_id,'role','admin','scope','assigned','authorized',true,
      'onboarding','complete','visible_contacts',n,'payment_option',
        case when p_contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e' then 'monthly' else 'prepaid' end);
  update public.staff_access set status='suspended',updated_at=clock_timestamp()
    where user_id=who and status='active';
  if not found or private.billing_pair_scope_350(p_contact_id) is not true
     or exists(select from public.my_staff_permissions() where allowed)
    then raise exception 'idle_required' using errcode='42501'; end if;
  insert into private.billing_pair_audit_350(subject,contact,action,evidence)
    values(who,p_contact_id,'review',result);
  insert into public.staff_access_audit(staff_user_id,action,actor_user_id,previous_value,new_value,reason)
    values(who,'qa350_review',who,'{"status":"suspended"}',jsonb_build_object('status','suspended','contact',p_contact_id),
      'TEST 350 bounded Administrator preflight. No agreement or payment action.');
  return result;
end
$f$;
revoke all on function public.billing_pair_review_350(uuid) from public,anon,authenticated,service_role;
grant execute on function public.billing_pair_review_350(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
