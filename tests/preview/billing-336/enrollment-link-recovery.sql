-- Submit together only on the independently verified #350 billing TEST project.
-- This checks the service RPC, not a staff login or a charge. No raw link exists.
-- All writes, including the synthetic in-flight attempt, roll back before output.
do $proof$
declare
  original private.payment_requests;
  first_due private.payment_installments;
  actor uuid;
  actor_outside_scope uuid := gen_random_uuid();
  fresh text := encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
  later text := encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
  prior_count bigint;
  baseline jsonb;
  after_rotation jsonb;
  current_summary jsonb;
  base_summary jsonb;
  denied text[] := '{}';
  test_case text;
  rotated_at timestamptz;
  evidence jsonb;
  rpc constant text := 'public.staff_recover_enrollment_payment_link(uuid,uuid,text,text)';
  impl constant text := 'private.recover_billing_test_enrollment_link(uuid,uuid,text,text)';
begin
  if current_setting('app.settings.project_ref',true) <> 'nqijwrtgnivvkocwqkmh'
    or not exists (select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists (select from public.app_runtime_config where config_key='client_onboarding'
      and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists (select from supabase_migrations.schema_migrations
      where name='preview_20261214184259_rva_336_staging_billing_bridge')
    or (select count(*) from pg_constraint where contype='c' and convalidated
        and pg_get_constraintdef(oid) like '%provider_mode%sandbox%' and (conrelid,conname) in (
          ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
          ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
          ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode'))) <> 3
  then raise exception 'Expected isolated billing TEST'; end if;
  if exists (select from unnest(array['anon','authenticated']) r
      where has_function_privilege(r,rpc,'execute') or has_function_privilege(r,impl,'execute'))
    or not has_function_privilege('service_role',rpc,'execute')
    or not has_function_privilege('service_role',impl,'execute')
    or exists (select from unnest(array['anon','authenticated','service_role']) r
      where has_table_privilege(r,'private.billing_test_link_recoveries','select,insert,update,delete,truncate'))
    or not (select relrowsecurity from pg_class where oid='private.billing_test_link_recoveries'::regclass)
  then raise exception 'Unexpected TEST recovery permissions'; end if;

  select r.* into strict original from private.payment_requests r
    join private.billing_test_usd_fixture f on f.contact_id=r.contact_id and f.active and f.payer_email=r.payer_email
    where private.nmi_initial_prepayment_available(r) and r.status='pending' and r.recurring_state='not_started'
      and r.consent_at is null and (r.expires_at is null or r.expires_at>clock_timestamp())
      and not exists (select from private.nmi_payment_attempts where payment_request_id=r.id)
    for update of r nowait;
  select * into strict first_due from private.payment_installments where request_id=original.id
    and number=1 and status='pending' for update nowait;
  select c.assigned_to into strict actor from public.contacts c
    join public.staff_access s on s.user_id=c.assigned_to and s.status='active' and s.role='financial'
    where c.id=original.contact_id and private.staff_action_allowed(c.assigned_to,'finance.manage',c.id);
  select count(*) into prior_count from private.billing_test_link_recoveries where request_id=original.id;
  select jsonb_build_array(to_jsonb(a), to_jsonb(m),
    (select jsonb_agg(to_jsonb(ca) order by ca.contact_id) from public.client_access ca where ca.membership_id=m.id),
    (select jsonb_agg(to_jsonb(g) order by g.id) from public.client_agreements g where g.activation_id=a.id))
    into strict baseline from public.journey_enrollment_activations a
    join public.client_memberships m on m.activation_id=a.id and m.primary_contact_id=a.contact_id
    where a.id=original.activation_id;
  begin
    -- Exercise the assignment boundary without reassigning the approved payer.
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
      values(actor_outside_scope,actor_outside_scope::text||'@example.invalid',now(),
        '{"first_name":"Synthetic","last_name":"Finance"}','{}');
    insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope)
      values(actor_outside_scope,'financial','active','complete','assigned');
    insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by)
      select actor_outside_scope,key,true,actor_outside_scope from unnest(array['crm.view','finance.view','finance.manage']) key;

    foreach test_case in array array['unassigned','wrong_mode','wrong_request','malformed','same_hash',
      'expired','consented','attempted','installment_processing'] loop
      begin
        -- Each rejected case rolls back to the original request independently.
        if test_case='expired' then
          update private.payment_requests set expires_at=now()-interval '1 second' where id=original.id;
        elsif test_case='consented' then
          update private.payment_requests set consent_at=now(),consent_version='payments-v1' where id=original.id;
        elsif test_case='attempted' then
          perform private.nmi_claim_attempt(original.contact_id,original.id,first_due.id,null,'sale',
            'sandbox',original.currency,first_due.amount_cents);
        elsif test_case='installment_processing' then
          update private.payment_installments set status='processing' where id=first_due.id;
        end if;
        set local role service_role;
        perform public.staff_recover_enrollment_payment_link(
          case when test_case='wrong_request' then gen_random_uuid() else original.id end,
          case when test_case='unassigned' then actor_outside_scope else actor end,
          case test_case when 'malformed' then 'bad' when 'same_hash' then original.token_hash else fresh end,
          case when test_case='wrong_mode' then 'live' else 'sandbox' end);
        raise exception 'Unsafe recovery accepted for %',test_case;
      exception when insufficient_privilege then
        if sqlerrm<>'enrollment_link_recovery_unavailable' then raise; end if;
        denied:=array_append(denied,test_case);
      end;
    end loop;
    set local role service_role;
    base_summary:=public.payment_service_command('summary',jsonb_build_object('token_hash',original.token_hash));
    perform public.staff_recover_enrollment_payment_link(original.id,actor,fresh,'sandbox');
    begin
      perform public.payment_service_command('summary',jsonb_build_object('token_hash',original.token_hash));
      raise exception 'Original link still valid';
    exception when raise_exception then
      if sqlerrm<>'link_unavailable' then raise; end if;
    end;
    begin
      perform public.staff_recover_enrollment_payment_link(original.id,actor,later,'sandbox');
      raise exception 'Immediate second rotation accepted';
    exception when insufficient_privilege then
      if sqlerrm<>'enrollment_link_recovery_unavailable' then raise; end if;
      denied:=array_append(denied,'immediate_replay');
    end;
    current_summary:=public.payment_service_command('summary',jsonb_build_object('token_hash',fresh));
    reset role;
    if current_summary is distinct from base_summary or current_summary->>'provider_mode' is distinct from 'sandbox'
      or current_summary->>'status' is distinct from 'pending' or current_summary->>'paid_cents' is distinct from '0'
      or not exists (select from private.payment_requests r where r.id=original.id and r.token_hash=fresh
        and (to_jsonb(r)-'token_hash')=(to_jsonb(original)-'token_hash'))
      or (select count(*) from private.billing_test_link_recoveries where request_id=original.id)<>prior_count+1
    then raise exception 'Rotation, terms or audit mismatch'; end if;
    select recovered_at into strict rotated_at from private.billing_test_link_recoveries
      where request_id=original.id and actor_id=actor
        and retired_digest=sha256(convert_to(original.token_hash,'UTF8'));
    -- Move only the new disposable audit timestamp past the duplicate-submit window.
    update private.billing_test_link_recoveries set recovered_at=statement_timestamp()-interval '1 minute'
      where request_id=original.id and recovered_at=rotated_at;
    set local role service_role;
    begin
      perform public.staff_recover_enrollment_payment_link(original.id,actor,original.token_hash,'sandbox');
      raise exception 'Retired reference restored';
    exception when insufficient_privilege then
      if sqlerrm<>'enrollment_link_recovery_unavailable' then raise; end if;
      denied:=array_append(denied,'retired_hash');
    end;
    perform public.staff_recover_enrollment_payment_link(original.id,actor,later,'sandbox');
    current_summary:=public.payment_service_command('summary',jsonb_build_object('token_hash',later));
    reset role;
    select jsonb_build_array(to_jsonb(a), to_jsonb(m),
      (select jsonb_agg(to_jsonb(ca) order by ca.contact_id) from public.client_access ca where ca.membership_id=m.id),
      (select jsonb_agg(to_jsonb(g) order by g.id) from public.client_agreements g where g.activation_id=a.id))
      into strict after_rotation from public.journey_enrollment_activations a
      join public.client_memberships m on m.activation_id=a.id and m.primary_contact_id=a.contact_id
      where a.id=original.activation_id;
    if current_summary is distinct from base_summary or after_rotation is distinct from baseline
      or (select count(*) from private.billing_test_link_recoveries where request_id=original.id)<>prior_count+2
      or not exists(select from private.payment_installments i where i.id=first_due.id and to_jsonb(i)=to_jsonb(first_due))
      or exists(select from private.nmi_payment_attempts where payment_request_id=original.id)
      or exists(select from private.nmi_enrollment_billing where payment_request_id=original.id)
      or exists(select from private.payment_receipt_outbox where request_id=original.id)
    then raise exception 'Unexpected TEST recovery side effect'; end if;
    evidence:=jsonb_build_object('service_only',true,'blocked',denied,'old_link_invalid',true,
      'new_summary_matches',true,'later_recovery',true,'audit_rows_added',2,
      'agreement_and_access_unchanged',true,'payment_attempts_retained',0);
    raise exception using errcode='Z0350',message='Roll back link recovery test';
  exception when sqlstate 'Z0350' then null;
  end;
  if evidence is null or exists (select from auth.users where id=actor_outside_scope)
    or not exists(select from private.payment_requests r where r.id=original.id and to_jsonb(r)=to_jsonb(original))
    or (select count(*) from private.billing_test_link_recoveries where request_id=original.id)<>prior_count
    or exists(select from private.nmi_payment_attempts where payment_request_id=original.id)
  then raise exception 'TEST link recovery rollback failed'; end if;
  perform set_config('rva.recovery_check',(evidence||'{"rollback_verified":true}'::jsonb)::text,true);
end;
$proof$;
select current_setting('rva.recovery_check')::jsonb as proof;
