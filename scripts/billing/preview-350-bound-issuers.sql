-- Manual TEST-only sequence, before the price correction. Do not rerun on an upgraded target.
-- Exact target only: non-default nqijwrtgnivvkocwqkmh, TEST billing preview #350.
-- Independently verify the connector branch before use. This is definition-only.
-- No send, issue, signature, price, enrollment, staff, access or policy write is performed.
do $install_issuer$
declare
  old_acl aclitem[];
  old_owner oid;
  snapshot_agreement public.client_agreements;
begin
  perform set_config('lock_timeout','2s',true);
  if current_database()<>'postgres' or private.billing_test_receipt_enabled() is distinct from true
     or (current_setting('app.settings.project_ref',true) is not null
         and current_setting('app.settings.project_ref',true)<>'nqijwrtgnivvkocwqkmh')
     or not exists(select from public.app_runtime_config where config_key='client_onboarding' and active
       and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
     or not exists(select from public.app_runtime_config where config_key='deployment_environment' and active
       and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
     or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
  then raise exception 'Isolated #350 billing TEST required'; end if;
  select p.proacl,p.proowner into strict old_acl,old_owner
    from pg_proc p where p.oid='public.issue_client_agreement(uuid,uuid,boolean)'::regprocedure
      and not p.prosecdef and has_function_privilege('authenticated',p.oid,'execute')
      and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')='278cae9dba4a18ac02bd58feb49921ab14661be9b84166cd44842058e15f48fa';
  select ca.* into strict snapshot_agreement from public.client_agreements ca
    join public.client_memberships cm on cm.id=ca.membership_id and cm.primary_contact_id=ca.contact_id
    join public.journey_enrollment_activations a on a.id=ca.activation_id and a.id=cm.activation_id
      and a.contact_id=ca.contact_id and a.program_code=cm.program_code
    join public.agreement_templates t on t.id=ca.agreement_template_id and t.status='published'
      and t.content_hash=ca.content_hash and t.version=ca.template_version and t.agreement_key=ca.agreement_key
    where ca.status='not_sent' and ca.signed_at is null
      and exists(select from private.billing_test_usd_fixture f where f.active and f.contact_id=ca.contact_id)
      and a.metadata->>'source'='rva-payments-correction-20261218'
      and a.plan_code='holistic_foundations_3_month' and a.amount_cents=8900 and a.currency='CAD'
      and cm.status='pending' and a.program_code='holistic-foundations'
      and exists(select from public.program_agreement_requirements par where par.program_code=a.program_code
        and par.agreement_template_id=t.id and par.active and par.required)
    for share of ca;
CREATE OR REPLACE FUNCTION public.issue_client_agreement(p_contact_id uuid, p_agreement_template_id uuid, p_send boolean DEFAULT true)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  t public.agreement_templates%rowtype;
  m public.client_memberships%rowtype;
  a public.client_agreements%rowtype;
  v_user uuid;
begin
  if auth.uid() is null or private.staff_has_permission(auth.uid(),'finance.manage') is not true
    or private.staff_can_access_contact(auth.uid(),p_contact_id) is not true then
    raise exception 'Financial management permission required' using errcode='42501';
  end if;

  if p_send is null then raise exception 'Choose whether to send the agreement' using errcode='22023'; end if;

  select * into t
  from public.agreement_templates
  where id=p_agreement_template_id
    and status='published';

  if t.id is null then raise exception 'Published agreement template not found'; end if;

  -- The reviewed agreement, never the newest unrelated membership, is
  -- authoritative. A new issue needs one unambiguous mapped activation.
  select g.* into a from public.client_agreements g
    where g.contact_id=p_contact_id and g.agreement_template_id=t.id
    for update;
  if a.id is not null and (
       a.membership_id is null or a.activation_id is null
       or a.agreement_key is distinct from t.agreement_key
       or a.template_version is distinct from t.version
       or a.content_hash is distinct from t.content_hash)
  then raise exception 'Agreement binding unavailable' using errcode='22023'; end if;
  begin
    select cm.* into strict m
    from public.client_memberships cm
    join public.journey_enrollment_activations enrollment
      on enrollment.id=cm.activation_id and enrollment.contact_id=cm.primary_contact_id
      and enrollment.program_code=cm.program_code
    where cm.primary_contact_id=p_contact_id and cm.status not in ('completed','cancelled')
      and (a.id is null or (cm.id=a.membership_id and enrollment.id=a.activation_id))
      and exists(select from public.program_agreement_requirements par
        where par.active and par.required and par.program_code=enrollment.program_code
          and par.agreement_template_id=t.id)
      and not exists(select from public.client_access ca where ca.contact_id=p_contact_id
        and ca.membership_id is not null and ca.membership_id<>cm.id);
  exception when no_data_found or too_many_rows then
    raise exception 'Agreement binding unavailable' using errcode='22023';
  end;
  if a.id is not null and (not p_send or a.status in ('signed','waived')) then
    return a.id;
  end if;
  if a.id is not null and a.status='declined' then
    raise exception 'Agreement binding unavailable' using errcode='22023';
  end if;

  insert into public.client_agreements(
    contact_id,membership_id,activation_id,agreement_template_id,
    agreement_key,template_version,content_hash,status,sent_at,created_by
  )
  values(
    p_contact_id,m.id,m.activation_id,t.id,t.agreement_key,t.version,t.content_hash,
    case when p_send then 'sent' else 'not_sent' end,
    case when p_send then now() else null end,
    (select auth.uid())
  )
  on conflict (contact_id,agreement_template_id) do update
  set status='sent',sent_at=now(),updated_at=now()
  where p_send and public.client_agreements.status in ('not_sent','sent','viewed')
    and public.client_agreements.membership_id=excluded.membership_id
    and public.client_agreements.activation_id=excluded.activation_id
    and public.client_agreements.agreement_key=excluded.agreement_key
    and public.client_agreements.template_version=excluded.template_version
    and public.client_agreements.content_hash=excluded.content_hash
  returning * into a;
  if not found or a.contact_id is distinct from p_contact_id or a.membership_id is distinct from m.id
    or a.activation_id is distinct from m.activation_id or a.agreement_template_id is distinct from t.id
  then raise exception 'Agreement binding unavailable' using errcode='22023'; end if;

  if p_send and a.status='sent' then
    select ca.user_id into v_user
    from public.client_access ca
    where ca.contact_id=p_contact_id and ca.membership_id=m.id and ca.status='active' and ca.user_id is not null
    limit 1;

    if v_user is not null then
      insert into public.member_notifications(
        user_id,contact_id,notification_type,title,body,link_url,source_type,source_id
      )
      values(
        v_user,p_contact_id,'program_update',
        'Agreement ready for your review',
        t.name||' is ready to review and sign in your ReVitalized member dashboard.',
        '/member/','client_agreement',a.id
      )
      on conflict (user_id,notification_type,source_type,source_id)
        where source_id is not null
      do nothing;
    end if;
  end if;

  insert into public.contact_activity(
    contact_id,activity_type,title,detail,actor_user_id,metadata
  )
  values(
    p_contact_id,
    case when p_send then 'agreement_sent' else 'agreement_assigned' end,
    case when p_send then 'Agreement sent' else 'Agreement assigned' end,
    t.name||' · v'||t.version,
    (select auth.uid()),
    jsonb_build_object('client_agreement_id',a.id,'template_id',t.id)
  );

  return a.id;
end;
$function$;

  if not exists(select from pg_proc p where p.oid='public.issue_client_agreement(uuid,uuid,boolean)'::regprocedure
    and not p.prosecdef and p.proacl is not distinct from old_acl and p.proowner=old_owner
    and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')='5cf5757305a5aafd311461b91998e27f228e336572cc8d35ff08b237c0ef6a4c')
    or not exists(select from public.client_agreements g where g.id=snapshot_agreement.id and to_jsonb(g)=to_jsonb(snapshot_agreement))
  then raise exception 'Issuer installation invariant failed'; end if;
end;
$install_issuer$;

-- Exact target only: non-default nqijwrtgnivvkocwqkmh, TEST billing preview #350.
-- Independently verify the connector branch before use. This is definition-only.
-- No send, issue, signature, price, enrollment, staff, access or policy write is performed.
do $install_issuer$
declare
  other_acl aclitem[];
  other_owner oid;
  old_acl aclitem[];
  old_owner oid;
  snapshot_agreement public.client_agreements;
begin
  perform set_config('lock_timeout','2s',true);
  if current_database()<>'postgres' or private.billing_test_receipt_enabled() is distinct from true
     or (current_setting('app.settings.project_ref',true) is not null
         and current_setting('app.settings.project_ref',true)<>'nqijwrtgnivvkocwqkmh')
     or not exists(select from public.app_runtime_config where config_key='client_onboarding' and active
       and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
     or not exists(select from public.app_runtime_config where config_key='deployment_environment' and active
       and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
     or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
  then raise exception 'Isolated #350 billing TEST required'; end if;
  if not exists(select from pg_proc p where p.oid='public.issue_client_agreement(uuid,uuid,boolean)'::regprocedure
      and not p.prosecdef and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')='5cf5757305a5aafd311461b91998e27f228e336572cc8d35ff08b237c0ef6a4c')
  then raise exception 'Install and verify the isolated issuer correction first'; end if;
  select p.proacl,p.proowner into strict old_acl,old_owner
    from pg_proc p where p.oid='public.prepare_client_contract(uuid,uuid,jsonb,boolean)'::regprocedure
      and p.prosecdef and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')='d533bf51ba79ea30931a2ceff91e97b9e5dc1a115227f603cc590be67faaec6c';
  select p.proacl,p.proowner into strict other_acl,other_owner
    from pg_proc p where p.oid='private.issue_required_agreements_for_membership()'::regprocedure
      and p.prosecdef and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')='00f3b8a7b95fac06d36694a70314697309e913ee9b843075241f7a8f15b160d7';
  select ca.* into strict snapshot_agreement from public.client_agreements ca
    join public.client_memberships cm on cm.id=ca.membership_id and cm.primary_contact_id=ca.contact_id
    join public.journey_enrollment_activations a on a.id=ca.activation_id and a.id=cm.activation_id
      and a.contact_id=ca.contact_id and a.program_code=cm.program_code
    join public.agreement_templates t on t.id=ca.agreement_template_id and t.status='published'
      and t.content_hash=ca.content_hash and t.version=ca.template_version and t.agreement_key=ca.agreement_key
    where ca.status='not_sent' and ca.signed_at is null
      and exists(select from private.billing_test_usd_fixture f where f.active and f.contact_id=ca.contact_id)
      and a.metadata->>'source'='rva-payments-correction-20261218'
      and a.plan_code='holistic_foundations_3_month' and a.amount_cents=8900 and a.currency='CAD'
      and cm.status='pending' and a.program_code='holistic-foundations'
      and exists(select from public.program_agreement_requirements par where par.program_code=a.program_code
        and par.agreement_template_id=t.id and par.active and par.required)
    for share of ca;
CREATE OR REPLACE FUNCTION public.prepare_client_contract(p_contact_id uuid, p_agreement_template_id uuid, p_merge_values jsonb, p_send boolean DEFAULT true)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'extensions'
AS $function$
declare
  t public.agreement_templates%rowtype;
  m public.client_memberships%rowtype;
  a public.client_agreements%rowtype;
  v_rendered text;
  v_hash text;
  v_user uuid;
  v_required_signatures integer:=1;
begin
  if auth.uid() is null or private.staff_has_permission(auth.uid(),'finance.manage') is not true
    or private.staff_can_access_contact(auth.uid(),p_contact_id) is not true then
    raise exception 'Financial management permission required' using errcode='42501';
  end if;

  if p_send is null then raise exception 'Choose whether to send the agreement' using errcode='22023'; end if;

  select * into t
  from public.agreement_templates
  where id=p_agreement_template_id
    and status='published'
    and audience='client';

  if t.id is null then raise exception 'Published client agreement template not found'; end if;

  perform private.validate_agreement_merge_values(t.merge_schema,p_merge_values);

  -- The reviewed agreement, never the newest unrelated membership, is
  -- authoritative. A new issue needs one unambiguous mapped activation.
  select g.* into a from public.client_agreements g
    where g.contact_id=p_contact_id and g.agreement_template_id=t.id
    for update;
  if a.id is not null and (
       a.membership_id is null or a.activation_id is null
       or a.agreement_key is distinct from t.agreement_key
       or a.template_version is distinct from t.version
       or a.content_hash is distinct from t.content_hash)
  then raise exception 'Agreement binding unavailable' using errcode='22023'; end if;
  begin
    select cm.* into strict m
    from public.client_memberships cm
    join public.journey_enrollment_activations enrollment
      on enrollment.id=cm.activation_id and enrollment.contact_id=cm.primary_contact_id
      and enrollment.program_code=cm.program_code
    where cm.primary_contact_id=p_contact_id and cm.status not in ('completed','cancelled')
      and (a.id is null or (cm.id=a.membership_id and enrollment.id=a.activation_id))
      and exists(select from public.program_agreement_requirements par
        where par.active and par.required and par.program_code=enrollment.program_code
          and par.agreement_template_id=t.id)
      and not exists(select from public.client_access ca where ca.contact_id=p_contact_id
        and ca.membership_id is not null and ca.membership_id<>cm.id);
  exception when no_data_found or too_many_rows then
    raise exception 'Agreement binding unavailable' using errcode='22023';
  end;
  if a.id is not null and a.status in ('signed','waived','declined') then
    raise exception 'Agreement cannot be prepared in its current state' using errcode='22023';
  end if;

  v_rendered:=private.render_agreement_content(t.content_text,p_merge_values);
  v_hash:=encode(extensions.digest(convert_to(v_rendered,'UTF8'),'sha256'),'hex');

  if nullif(trim(coalesce(p_merge_values->>'secondary_client_name','')),'') is not null then
    v_required_signatures:=2;
  end if;

  insert into public.client_agreements(
    contact_id,membership_id,activation_id,agreement_template_id,
    agreement_key,template_version,content_hash,status,sent_at,created_by,
    merge_values,rendered_content_text,rendered_content_hash,
    company_approved_by,company_approved_at,company_approver_name,
    required_client_signatures
  )
  values(
    p_contact_id,m.id,m.activation_id,t.id,t.agreement_key,t.version,t.content_hash,
    case when p_send then 'sent' else 'not_sent' end,
    case when p_send then now() else null end,
    (select auth.uid()),
    coalesce(p_merge_values,'{}'::jsonb),v_rendered,v_hash,
    (select auth.uid()),now(),
    (select display_name from public.staff_access where user_id=(select auth.uid())),
    v_required_signatures
  )
  on conflict (contact_id,agreement_template_id) do update
  set merge_values=excluded.merge_values,
      rendered_content_text=excluded.rendered_content_text,
      rendered_content_hash=excluded.rendered_content_hash,
      required_client_signatures=excluded.required_client_signatures,
      company_approved_by=excluded.company_approved_by,
      company_approved_at=excluded.company_approved_at,
      company_approver_name=excluded.company_approver_name,
      status=case
        when public.client_agreements.status in ('signed','waived') then public.client_agreements.status
        when p_send then 'sent'
        else 'not_sent'
      end,
      sent_at=case
        when public.client_agreements.status in ('signed','waived') then public.client_agreements.sent_at
        when p_send then now()
        else null
      end,
      updated_at=now()
  where public.client_agreements.status in ('not_sent','sent','viewed')
    and public.client_agreements.membership_id=excluded.membership_id
    and public.client_agreements.activation_id=excluded.activation_id
    and public.client_agreements.agreement_key=excluded.agreement_key
    and public.client_agreements.template_version=excluded.template_version
    and public.client_agreements.content_hash=excluded.content_hash
  returning * into a;
  if not found or a.contact_id is distinct from p_contact_id or a.membership_id is distinct from m.id
    or a.activation_id is distinct from m.activation_id or a.agreement_template_id is distinct from t.id
  then raise exception 'Agreement binding unavailable' using errcode='22023'; end if;

  if p_send and a.status='sent' then
    select ca.user_id into v_user
    from public.client_access ca
    where ca.contact_id=p_contact_id and ca.membership_id=m.id and ca.status='active' and ca.user_id is not null
    limit 1;

    if v_user is not null then
      insert into public.member_notifications(
        user_id,contact_id,notification_type,title,body,link_url,source_type,source_id
      )
      values(
        v_user,p_contact_id,'program_update',
        'Your ReVitalized Academy contract is ready',
        'Your personalized ReVitalized Academy contract is ready to review and sign.',
        '/member/','client_contract',a.id
      )
      on conflict (user_id,notification_type,source_type,source_id)
        where source_id is not null
      do nothing;
    end if;
  end if;

  insert into public.contact_activity(
    contact_id,activity_type,title,detail,actor_user_id,metadata
  )
  values(
    p_contact_id,
    case when p_send then 'client_contract_sent' else 'client_contract_prepared' end,
    case when p_send then 'Client contract sent' else 'Client contract prepared' end,
    t.name||' · v'||t.version,
    (select auth.uid()),
    jsonb_build_object(
      'client_agreement_id',a.id,
      'template_id',t.id,
      'merge_values',p_merge_values
    )
  );

  return a.id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.issue_required_agreements_for_membership()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  r record;
begin
  if NEW.status not in ('pending','active') then return NEW; end if;

  -- Standalone billing memberships have no enrollment agreement.
  if NEW.activation_id is null then return NEW; end if;
  if not exists (select from public.journey_enrollment_activations a where a.id=NEW.activation_id
    and a.contact_id=NEW.primary_contact_id and a.program_code=NEW.program_code)
  then raise exception 'Agreement binding unavailable' using errcode='22023'; end if;

  for r in
    select at.id,at.agreement_key,at.version,at.content_hash
    from public.program_agreement_requirements par
    join public.agreement_templates at on at.id=par.agreement_template_id
    where par.program_code=NEW.program_code
      and par.active
      and par.required
      and at.status='published'
    order by par.sort_order
  loop
    insert into public.client_agreements(
      contact_id,membership_id,activation_id,agreement_template_id,
      agreement_key,template_version,content_hash,status,created_by
    )
    values(
      NEW.primary_contact_id,NEW.id,NEW.activation_id,r.id,
      r.agreement_key,r.version,r.content_hash,'not_sent',NEW.created_by
    )
    -- Already issued or prepared documents belong to their original membership.
    on conflict (contact_id,agreement_template_id) do nothing;
  end loop;

  return NEW;
end;
$function$;

  if not exists(select from pg_proc p where p.oid='public.prepare_client_contract(uuid,uuid,jsonb,boolean)'::regprocedure
    and p.prosecdef and p.proacl is not distinct from old_acl and p.proowner=old_owner
    and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')='c8b81347157a415943183a79152fcd643e7f24144f444e16ad37342cb7bd6877')
    or not exists(select from pg_proc p where p.oid='private.issue_required_agreements_for_membership()'::regprocedure
    and p.prosecdef and p.proacl is not distinct from other_acl and p.proowner=other_owner
    and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')='f791dca44fcd20229e778ac2430bb6e33477dbb71bd32cdb992a14bb5536fa67')
    or not exists(select from public.client_agreements g where g.id=snapshot_agreement.id and to_jsonb(g)=to_jsonb(snapshot_agreement))
  then raise exception 'Companion issuer installation invariant failed'; end if;
end;
$install_issuer$;
