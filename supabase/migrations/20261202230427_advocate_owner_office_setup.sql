-- Existing owners already have staff access. Record their Office NDA and grant
-- together after explicit acceptance, without changing their staff role.
create or replace function private.advocate_owner_office_setup(
  p_action text, p_signer_name text, p_expected_hash text, p_accepted_terms boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid();
  v_session_id text:=auth.jwt()->>'session_id';
  v_signer text:=btrim(p_signer_name);
  v_profile public.referral_profiles%rowtype;
  v_template public.agreement_templates%rowtype;
  v_policy private.affiliate_access_policies%rowtype;
  v_agreement public.staff_agreements%rowtype;
  v_email text;
  v_owner_name text;
  v_approver_name text;
  v_merge_values jsonb;
  v_rendered text;
  v_hash text;
  v_acceptance_id uuid;
begin
  if auth.jwt()->>'role' is distinct from 'authenticated' or v_session_id is null
    or v_session_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'advocate_office_setup_unavailable' using errcode='42501';
  end if;
  perform private.require_advocate_invitation_actor(v_actor,v_session_id::uuid,auth.jwt()->>'aal');

  if p_action is null or p_action not in ('view','sign') or (p_action='sign' and (
    p_accepted_terms is distinct from true or coalesce(length(v_signer),0) not between 2 and 240
      or coalesce(p_expected_hash,'') !~ '^[0-9a-f]{64}$'
  )) then
    raise exception 'advocate_office_setup_input_invalid' using errcode='22023';
  end if;

  select r.* into v_profile
  from public.referral_profiles r
  join public.profiles p on p.user_id=r.user_id and p.contact_id=r.contact_id
  join public.contacts c on c.id=r.contact_id and c.record_kind='crm'
  join auth.users u on u.id=r.user_id and lower(btrim(u.email))=lower(btrim(c.email))
  where r.user_id=v_actor and r.status='active' and r.referral_code ~ '^RVA-[A-F0-9]{10}$';
  if v_profile.id is null or exists (
    select 1 from public.referral_profiles r
    where r.user_id=v_actor and r.id<>v_profile.id
  ) then
    raise exception 'advocate_office_setup_unavailable' using errcode='42501';
  end if;

  if p_action='sign' then
    -- Share the identity locks and binding checks used for approved provisioning.
    if private.affiliate_friday_prepare_profile(v_actor,v_profile.contact_id) is distinct from v_profile.id then
      raise exception 'advocate_office_setup_unavailable' using errcode='42501';
    end if;
  end if;

  if exists (
    select 1 from private.affiliate_memberships m
    where m.user_id=v_actor or m.contact_id=v_profile.contact_id or m.referral_profile_id=v_profile.id
  ) then
    -- An identical retry after a committed sign is safe. A prior suspension,
    -- revocation or other grant must be resolved through its original process.
    if p_action='sign' and private.affiliate_referral_authority(v_actor) and exists (
      select 1 from private.affiliate_memberships m
      join public.staff_agreement_acceptances ac on ac.id=m.nda_acceptance_id
      where m.user_id=v_actor and m.referral_profile_id=v_profile.id
        and m.release_authorization_reference like 'owner-office-setup:%'
        and ac.signer_name=v_signer and ac.content_hash=p_expected_hash
    ) then
      return jsonb_build_object('ok',true);
    end if;
    raise exception 'advocate_office_setup_unavailable' using errcode='42501';
  end if;

  select * into v_template from public.agreement_templates
  where audience='staff' and document_type='coach_nda' and status='published'
  order by published_at desc nulls last,created_at desc,id limit 1;
  v_policy:=private.get_advocate_invitation_policy(v_template.id);

  select coalesce(nullif(btrim(s.display_name),''),'Authorized ReVitalized Representative') into v_approver_name
  from public.staff_access s
  join auth.users u on u.id=s.user_id
  where s.user_id=v_policy.approved_by and s.role='owner' and s.status='active'
    and s.onboarding_status='complete' and u.email_confirmed_at is not null and u.deleted_at is null
    and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
    and private.staff_has_permission(s.user_id,'staff.manage')
    and private.staff_has_permission(s.user_id,'referrals.manage');

  if v_policy.policy_key is null or v_policy.nda_template_version is distinct from v_template.version
    or v_policy.nda_template_hash is distinct from v_template.content_hash
    or nullif(btrim(v_policy.approval_reference),'') is null
    or nullif(btrim(v_policy.training_reference),'') is null
    or nullif(btrim(v_approver_name),'') is null or nullif(btrim(v_template.content_text),'') is null
    or encode(extensions.digest(convert_to(v_template.content_text,'UTF8'),'sha256'),'hex')
      is distinct from v_template.content_hash then
    raise exception 'advocate_office_setup_unavailable' using errcode='42501';
  end if;

  select * into v_agreement from public.staff_agreements a
  where a.staff_user_id=v_actor and a.agreement_template_id=v_template.id;
  if v_agreement.id is null then
    select u.email,coalesce(nullif(btrim(s.display_name),''),u.email) into strict v_email,v_owner_name
    from auth.users u join public.staff_access s on s.user_id=u.id where u.id=v_actor;

    v_merge_values:=jsonb_build_object(
      'effective_date',to_char(current_date,'FMMonth DD, YYYY'),
      'recipient_name',v_owner_name,
      'recipient_email',v_email
    );
    v_rendered:=private.render_agreement_content(v_template.content_text,v_merge_values);
  else
    if v_agreement.status is distinct from 'signed' or v_agreement.required is distinct from true
      or v_agreement.company_approved_by is null or v_agreement.company_approved_at is null
      or v_agreement.template_version is distinct from v_template.version
      or v_agreement.content_hash is distinct from v_template.content_hash then
      raise exception 'advocate_office_setup_unavailable' using errcode='42501';
    end if;
    v_rendered:=v_agreement.rendered_content_text;
  end if;

  v_hash:=encode(extensions.digest(convert_to(v_rendered,'UTF8'),'sha256'),'hex');
  if nullif(btrim(v_rendered),'') is null
    or (v_agreement.id is not null and v_hash is distinct from v_agreement.rendered_content_hash) then
    raise exception 'advocate_office_setup_unavailable' using errcode='42501';
  end if;
  if p_action='view' then
    return jsonb_build_object('name',v_template.name,'version',v_template.version,
      'content_text',v_rendered,'content_hash',v_hash);
  end if;
  if p_expected_hash is distinct from v_hash then
    raise exception 'advocate_office_setup_terms_changed' using errcode='40001';
  end if;

  if v_agreement.id is null then
    insert into public.staff_agreements(
      staff_user_id,agreement_template_id,agreement_key,template_version,content_hash,
      rendered_content_text,rendered_content_hash,merge_values,status,required,sent_at,viewed_at,
      signed_at,created_by,company_approved_by,company_approved_at,company_approver_name
    ) values (
      v_actor,v_template.id,v_template.agreement_key,v_template.version,v_template.content_hash,
      v_rendered,v_hash,v_merge_values,'signed',true,now(),now(),
      now(),v_policy.approved_by,v_policy.approved_by,v_policy.approved_at,v_approver_name
    ) returning id into v_agreement.id;

    insert into public.staff_agreement_acceptances(
      staff_agreement_id,staff_user_id,signer_name,signer_email,signature_type,
      accepted_terms,content_hash,signed_at,user_agent,metadata
    ) values (
      v_agreement.id,v_actor,v_signer,v_email,'typed',true,v_hash,now(),
      left(current_setting('request.headers',true)::jsonb->>'user-agent',1000),
      jsonb_build_object('source','advocate_owner_office_setup','agreement_key',v_template.agreement_key,
        'template_version',v_template.version)
    ) returning id into v_acceptance_id;
  else
    select ac.id into v_acceptance_id from public.staff_agreement_acceptances ac
    where ac.staff_agreement_id=v_agreement.id and ac.staff_user_id=v_actor and ac.accepted_terms
      and ac.content_hash=v_hash and ac.signer_name=v_signer;
  end if;
  if v_acceptance_id is null then
    raise exception 'advocate_office_setup_unavailable' using errcode='42501';
  end if;

  perform private.require_advocate_invitation_actor(v_actor,v_session_id::uuid,auth.jwt()->>'aal');
  insert into private.affiliate_memberships(
    user_id,contact_id,referral_profile_id,status,policy_key,policy_revision,nda_acceptance_id,
    role_classification_reference,role_classification_actor_reference,release_authorization_reference,
    release_authorization_actor_reference,access_granted_by,access_granted_at
  ) values (
    v_actor,v_profile.contact_id,v_profile.id,'active',v_policy.policy_key,v_policy.revision,v_acceptance_id,
    'existing-owner:'||v_actor,v_actor::text,'owner-office-setup:'||v_agreement.id,
    v_policy.approved_by::text,v_policy.approved_by,now()
  );
  if private.affiliate_referral_authority(v_actor) is not true then
    raise exception 'advocate_office_setup_unavailable' using errcode='42501';
  end if;

  insert into public.staff_access_audit(staff_user_id,action,actor_user_id,new_value,reason)
  values(v_actor,'staff_agreement_signed',v_actor,
    jsonb_build_object('staff_agreement_id',v_agreement.id,'referral_profile_id',v_profile.id,'office_granted',true),
    'Existing owner Advocate Office setup');
  return jsonb_build_object('ok',true);
end;
$$;

create or replace function public.advocate_owner_office_setup(
  p_action text, p_signer_name text default null, p_expected_hash text default null,
  p_accepted_terms boolean default false
) returns jsonb language sql set search_path='' as $$
  select private.advocate_owner_office_setup($1,$2,$3,$4)
$$;

revoke all on function private.advocate_owner_office_setup(text,text,text,boolean),
  public.advocate_owner_office_setup(text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.advocate_owner_office_setup(text,text,text,boolean),
  public.advocate_owner_office_setup(text,text,text,boolean) to authenticated;
