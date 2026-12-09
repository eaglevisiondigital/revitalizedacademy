-- Existing coach access and NDA triggers do the authoritative permission work.
-- These entry points enroll a single recipient without direct browser table writes.
create or replace function private.require_advocate_invitation_actor(p_actor uuid, p_session_id uuid, p_assurance text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from auth.sessions s
    join auth.users u on u.id=s.user_id
    join public.staff_access a on a.user_id=u.id
    where s.id=p_session_id and s.user_id=p_actor and (s.not_after is null or s.not_after>now())
      and u.email_confirmed_at is not null and u.deleted_at is null and not u.is_anonymous
      and (u.banned_until is null or u.banned_until<=now())
      and a.role='owner' and a.status='active' and a.onboarding_status='complete'
      and (p_assurance='aal2' or (p_assurance='aal1' and not exists (
        select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified'
      )))
  ) or not private.staff_has_permission(p_actor,'staff.manage')
    or not private.staff_has_permission(p_actor,'referrals.manage') then
    raise exception 'advocate_invitation_role_required' using errcode='42501';
  end if;
end;
$$;

create or replace function private.get_advocate_invitation_policy(
  p_nda_template uuid,p_policy_key text default null,p_policy_revision integer default null
) returns private.affiliate_access_policies
language sql stable set search_path='' as $$
  select p.* from private.affiliate_access_policies p
  where p.nda_template_id=p_nda_template and p.status='approved' and p.training_mode='not_required'
    and p.approved_at<=now() and p.starts_at<=now() and (p.expires_at is null or p.expires_at>now())
    and (p_policy_key is null or (p.policy_key=p_policy_key and p.revision=p_policy_revision))
  order by p.approved_at desc,p.starts_at desc,p.policy_key,p.revision desc limit 1
$$;

create or replace function private.stage_advocate_invitation(
  p_actor uuid, p_session_id uuid, p_assurance text, p_email text, p_display_name text, p_phone text, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_email text:=lower(btrim(p_email));
  v_display_name text:=btrim(p_display_name);
  v_phone text:=btrim(p_phone);
  v_invitation public.staff_invitations%rowtype;
  v_user_id uuid;
  v_binding text;
  v_template public.agreement_templates%rowtype;
  v_policy private.affiliate_access_policies%rowtype;
begin
  perform private.require_advocate_invitation_actor(p_actor,p_session_id,p_assurance);
  if v_email is null or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(v_email)>320
    or coalesce(length(v_display_name),0) not between 2 and 240
    or coalesce(length(v_phone),0) not between 1 and 40 or length(p_reason)>2000 then
    raise exception 'invalid_advocate_invitation' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rva-advocate-invitation:'||v_email,0));
  select * into v_invitation from public.staff_invitations
  where lower(email)=v_email and status in ('pending','invited','accepted')
  order by created_at desc,id limit 1 for update;
  if found and (v_invitation.invited_by<>p_actor or v_invitation.display_name<>v_display_name
    or v_invitation.metadata->>'phone' is distinct from v_phone
    or v_invitation.metadata->>'access_mode' is distinct from 'advocate') then
    raise exception 'advocate_recipient_exists' using errcode='23505';
  end if;
  select u.id,u.raw_user_meta_data->>'rva_advocate_invite' into v_user_id,v_binding
  from auth.users u where lower(u.email)=v_email and u.deleted_at is null;
  if v_user_id is not null and (
    v_invitation.id is null or (
      v_binding is distinct from v_invitation.id::text and v_invitation.auth_user_id is distinct from v_user_id
    )
  ) then
    raise exception 'advocate_recipient_exists' using errcode='23505';
  end if;
  if v_invitation.auth_user_id is not null and v_invitation.auth_user_id is distinct from v_user_id then
    raise exception 'advocate_recipient_exists' using errcode='23505';
  end if;
  if v_invitation.auth_user_id is not null then
    return jsonb_build_object('invitation_id',v_invitation.id,'auth_user_id',v_user_id,'provisioned',true);
  end if;
  if v_user_id is not null then
    return jsonb_build_object('invitation_id',v_invitation.id,'auth_user_id',v_user_id,'provisioned',false);
  end if;

  select * into v_template from public.agreement_templates
  where audience='staff' and document_type='coach_nda' and status='published'
  order by published_at desc nulls last,created_at desc limit 1;
  if v_template.id is null or nullif(btrim(v_template.content_text),'') is null
    or pg_catalog.encode(extensions.digest(pg_catalog.convert_to(v_template.content_text,'UTF8'),'sha256'),'hex')
      is distinct from v_template.content_hash then
    raise exception 'advocate_nda_unavailable' using errcode='P0002';
  end if;
  v_policy:=private.get_advocate_invitation_policy(v_template.id,v_invitation.metadata->>'policy_key',
    (v_invitation.metadata->>'policy_revision')::integer);
  if v_policy.policy_key is null or v_policy.nda_template_version<>v_template.version
    or v_policy.nda_template_hash<>v_template.content_hash then
    raise exception 'advocate_office_policy_unavailable' using errcode='P0002';
  end if;

  if v_invitation.id is null then
    insert into public.staff_invitations(email,display_name,role,status,invited_by,metadata)
    values(v_email,v_display_name,'coach','pending',p_actor,jsonb_build_object(
      'access_mode','advocate','phone',v_phone,'reason',nullif(btrim(p_reason),''),'provider_attempt_at',now(),
      'policy_key',v_policy.policy_key,'policy_revision',v_policy.revision,'nda_template_id',v_template.id
    )) returning * into v_invitation;
  else
    if (v_invitation.metadata->>'provider_attempt_at')::timestamptz > now()-interval '1 minute' then
      raise exception 'advocate_invite_in_progress' using errcode='40001';
    end if;
    update public.staff_invitations set metadata=metadata||jsonb_build_object('provider_attempt_at',now()),updated_at=now()
    where id=v_invitation.id;
  end if;
  return jsonb_build_object('invitation_id',v_invitation.id,'provisioned',false);
end;
$$;

create or replace function private.provision_advocate_invitation(
  p_actor uuid, p_session_id uuid, p_assurance text, p_user_id uuid, p_invitation_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_invitation public.staff_invitations%rowtype;
  v_user auth.users%rowtype;
  v_contact_id uuid;
  v_profile_id uuid;
  v_agreement_id uuid;
  v_staff public.staff_access%rowtype;
  v_policy private.affiliate_access_policies%rowtype;
begin
  perform private.require_advocate_invitation_actor(p_actor,p_session_id,p_assurance);
  select * into v_invitation from public.staff_invitations where id=p_invitation_id for update;
  if v_invitation.id is null or v_invitation.invited_by is distinct from p_actor
    or v_invitation.metadata->>'access_mode' is distinct from 'advocate'
    or v_invitation.status not in ('pending','invited','accepted') then
    raise exception 'advocate_invitation_unavailable' using errcode='42501';
  end if;
  select * into v_user from auth.users where id=p_user_id and lower(email)=v_invitation.email
    and deleted_at is null and not is_anonymous and (banned_until is null or banned_until<=now());
  if v_user.id is null or (
    v_invitation.auth_user_id is distinct from p_user_id
    and (v_invitation.auth_user_id is not null or v_user.raw_user_meta_data->>'rva_advocate_invite' is distinct from p_invitation_id::text)
  ) then
    raise exception 'advocate_recipient_exists' using errcode='23505';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('affiliate-profile:'||p_user_id::text,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rva-production-client:email:'||v_invitation.email,0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('vitality:'||v_invitation.email,0));
  select c.id into v_contact_id from public.profiles p join public.contacts c on c.id=p.contact_id
  where p.user_id=p_user_id and c.record_kind='crm' and lower(btrim(c.email))=v_invitation.email
  for share of p,c;
  if v_contact_id is null or exists (
    select 1 from public.profiles p where p.contact_id=v_contact_id and p.user_id<>p_user_id
  ) or exists (
    select 1 from public.contacts c where lower(btrim(c.email))=v_invitation.email and c.id<>v_contact_id
  ) then
    raise exception 'advocate_contact_binding_unavailable' using errcode='40001';
  end if;

  select * into v_staff from public.staff_access where user_id=p_user_id;
  if v_invitation.auth_user_id is null then
    v_policy:=private.get_advocate_invitation_policy((v_invitation.metadata->>'nda_template_id')::uuid,
      v_invitation.metadata->>'policy_key',(v_invitation.metadata->>'policy_revision')::integer);
    if v_policy.policy_key is null then
      raise exception 'advocate_office_policy_unavailable' using errcode='P0002';
    end if;
    if v_staff.user_id is not null or exists (
      select 1 from public.referral_profiles r where
        (r.contact_id=v_contact_id and (r.user_id is not null and r.user_id<>p_user_id or r.status<>'active'))
        or (r.user_id=p_user_id and r.contact_id<>v_contact_id)
    ) or exists (
      select 1 from private.affiliate_memberships m where m.user_id=p_user_id or m.contact_id=v_contact_id
    ) then
      raise exception 'advocate_recipient_exists' using errcode='23505';
    end if;

    v_profile_id:=private.ensure_referral_profile(v_contact_id,p_user_id);
    insert into public.staff_access(user_id,role,display_name,status,contact_scope,onboarding_status,phone,updated_by)
    values(p_user_id,'coach',v_invitation.display_name,'active','assigned','pending',v_invitation.metadata->>'phone',p_actor);
    select a.id into v_agreement_id from public.staff_agreements a
    join public.agreement_templates t on t.id=a.agreement_template_id
    where a.staff_user_id=p_user_id and a.required and a.status='sent' and t.document_type='coach_nda'
      and a.company_approved_by=p_actor and a.template_version=t.version and a.content_hash=t.content_hash
      and t.id=v_policy.nda_template_id and t.version=v_policy.nda_template_version and t.content_hash=v_policy.nda_template_hash
      and pg_catalog.encode(extensions.digest(pg_catalog.convert_to(a.rendered_content_text,'UTF8'),'sha256'),'hex')=a.rendered_content_hash;
    if v_agreement_id is null then
      raise exception 'advocate_nda_unavailable' using errcode='P0002';
    end if;
    update public.staff_invitations set status='invited',auth_user_id=p_user_id,invited_at=now(),expires_at=now()+interval '7 days',
      metadata=metadata||jsonb_build_object('staff_agreement_id',v_agreement_id,'referral_profile_id',v_profile_id,'contact_id',v_contact_id),
      updated_at=now() where id=p_invitation_id;
    insert into public.staff_access_audit(staff_user_id,action,actor_user_id,new_value,reason)
    values(p_user_id,'staff_invited',p_actor,jsonb_build_object('access_mode','advocate','role','coach','contact_scope','assigned',
      'referral_profile_id',v_profile_id,'invitation_id',p_invitation_id),v_invitation.metadata->>'reason');
    select * into v_staff from public.staff_access where user_id=p_user_id;
  else
    select r.id into v_profile_id from public.referral_profiles r where r.id=(v_invitation.metadata->>'referral_profile_id')::uuid
      and r.user_id=p_user_id and r.contact_id=v_contact_id and r.status='active';
    if v_staff.user_id is null or v_staff.role<>'coach' or v_staff.status<>'active' or v_profile_id is null then
      raise exception 'advocate_provisioned_access_changed' using errcode='40001';
    end if;
  end if;
  return jsonb_build_object('user_id',p_user_id,'referral_profile_id',v_profile_id,'staff_status',v_staff.status,'onboarding_status',v_staff.onboarding_status);
end;
$$;

create or replace function private.advocate_agreement_action(
  p_agreement_id uuid, p_action text, p_signer_name text, p_expected_hash text, p_accepted_terms boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid:=auth.uid();
  v_session_id text:=auth.jwt()->>'session_id';
  v_email text;
  v_invitation public.staff_invitations%rowtype;
  v_agreement public.staff_agreements%rowtype;
  v_policy private.affiliate_access_policies%rowtype;
  v_acceptance_id uuid;
  v_office_granted boolean:=false;
  v_signer text:=btrim(p_signer_name);
  v_onboarding text;
begin
  if v_session_id is null or v_session_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'advocate_agreement_unavailable' using errcode='42501';
  end if;
  select u.email into v_email from auth.sessions s join auth.users u on u.id=s.user_id
  where s.user_id=v_user_id and s.id=v_session_id::uuid and (s.not_after is null or s.not_after>now())
    and u.email_confirmed_at is not null and u.deleted_at is null and not u.is_anonymous
    and (u.banned_until is null or u.banned_until<=now())
    and (auth.jwt()->>'aal'='aal2' or (auth.jwt()->>'aal'='aal1' and not exists (
      select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified'
    )));
  if v_email is null then
    raise exception 'advocate_agreement_unavailable' using errcode='42501';
  end if;
  select i.* into v_invitation from public.staff_invitations i join public.staff_access s on s.user_id=i.auth_user_id
  where i.auth_user_id=v_user_id and i.metadata->>'access_mode'='advocate'
    and i.metadata->>'staff_agreement_id'=p_agreement_id::text and i.status in ('invited','accepted')
    and s.role='coach' and s.status='active';
  select a.* into v_agreement from public.staff_agreements a join public.agreement_templates t on t.id=a.agreement_template_id
  where a.id=p_agreement_id and a.staff_user_id=v_user_id and a.required and a.company_approved_by is not null
    and t.document_type='coach_nda' and a.content_hash=t.content_hash and a.template_version=t.version
  for update of a;
  if v_invitation.id is null or v_agreement.id is null then
    raise exception 'advocate_agreement_unavailable' using errcode='42501';
  end if;
  if p_action='view' then
    update public.staff_agreements set status='viewed',viewed_at=coalesce(viewed_at,now()),updated_at=now()
    where id=p_agreement_id and status='sent';
    return jsonb_build_object('ok',true);
  end if;
  if p_action is distinct from 'sign' or p_accepted_terms is distinct from true
    or coalesce(length(v_signer),0) not between 2 and 240
    or p_expected_hash is distinct from v_agreement.rendered_content_hash
    or pg_catalog.encode(extensions.digest(pg_catalog.convert_to(v_agreement.rendered_content_text,'UTF8'),'sha256'),'hex')
      is distinct from v_agreement.rendered_content_hash then
    raise exception 'advocate_agreement_signature_invalid' using errcode='22023';
  end if;
  if v_agreement.status='signed' and exists (
    select 1 from public.staff_agreement_acceptances a where a.staff_agreement_id=p_agreement_id
      and a.staff_user_id=v_user_id and a.signer_name=v_signer and a.content_hash=p_expected_hash and a.accepted_terms
  ) then
    return jsonb_build_object('ok',true,'office_granted',private.affiliate_current_authority(v_user_id));
  end if;
  if v_agreement.status not in ('sent','viewed') then
    raise exception 'advocate_agreement_unavailable' using errcode='42501';
  end if;
  insert into public.staff_agreement_acceptances(staff_agreement_id,staff_user_id,signer_name,signer_email,signature_type,
    accepted_terms,content_hash,signed_at,user_agent,metadata)
  values(p_agreement_id,v_user_id,v_signer,v_email,'typed',true,p_expected_hash,now(),
    left(current_setting('request.headers',true)::jsonb->>'user-agent',1000),
    jsonb_build_object('agreement_key',v_agreement.agreement_key,'template_version',v_agreement.template_version))
  returning id into v_acceptance_id;
  update public.staff_agreements set status='signed',viewed_at=coalesce(viewed_at,now()),signed_at=now(),updated_at=now()
  where id=p_agreement_id;
  update public.staff_invitations set status='accepted',accepted_at=coalesce(accepted_at,now()),expires_at=null,updated_at=now()
  where id=v_invitation.id;
  select onboarding_status into v_onboarding from public.staff_access where user_id=v_user_id;

  v_policy:=private.get_advocate_invitation_policy(v_agreement.agreement_template_id,
    v_invitation.metadata->>'policy_key',(v_invitation.metadata->>'policy_revision')::integer);
  if v_policy.policy_key is not null and v_policy.nda_template_version=v_agreement.template_version
    and v_policy.nda_template_hash=v_agreement.content_hash and v_onboarding='complete'
    and private.staff_has_permission(v_user_id,'referrals.manage')
    and exists (select 1 from public.staff_access s where s.user_id=v_invitation.invited_by and s.role='owner' and s.status='active')
    and private.staff_has_permission(v_invitation.invited_by,'staff.manage')
    and private.staff_has_permission(v_invitation.invited_by,'referrals.manage') then
    insert into private.affiliate_memberships(user_id,contact_id,referral_profile_id,status,policy_key,policy_revision,
      nda_acceptance_id,role_classification_reference,role_classification_actor_reference,
      release_authorization_reference,release_authorization_actor_reference,access_granted_by,access_granted_at)
    select r.user_id,r.contact_id,r.id,'active',v_policy.policy_key,v_policy.revision,v_acceptance_id,
      'staff-invitation:'||v_invitation.id,v_invitation.invited_by::text,
      'owner-advocate-invitation:'||v_invitation.id,v_invitation.invited_by::text,v_invitation.invited_by,now()
    from public.referral_profiles r
    where r.id=(v_invitation.metadata->>'referral_profile_id')::uuid and r.user_id=v_user_id and r.status='active'
      and r.contact_id=(v_invitation.metadata->>'contact_id')::uuid
    on conflict do nothing;
    v_office_granted:=found and private.affiliate_current_authority(v_user_id);
  end if;
  insert into public.staff_access_audit(staff_user_id,action,actor_user_id,new_value,reason)
  values(v_user_id,'staff_agreement_signed',v_user_id,jsonb_build_object('staff_agreement_id',p_agreement_id,
    'onboarding_status',v_onboarding,'office_granted',v_office_granted),'Required staff NDA signed');
  return jsonb_build_object('ok',true,'onboarding_status',v_onboarding,'office_granted',v_office_granted);
end;
$$;

create or replace function public.stage_advocate_invitation(
  p_actor uuid,p_session_id uuid,p_assurance text,p_email text,p_display_name text,p_phone text,p_reason text
)
returns jsonb language sql set search_path='' as $$ select private.stage_advocate_invitation($1,$2,$3,$4,$5,$6,$7) $$;
create or replace function public.provision_advocate_invitation(
  p_actor uuid,p_session_id uuid,p_assurance text,p_user_id uuid,p_invitation_id uuid
)
returns jsonb language sql set search_path='' as $$ select private.provision_advocate_invitation($1,$2,$3,$4,$5) $$;
create or replace function public.advocate_agreement_action(
  p_agreement_id uuid,p_action text,p_signer_name text,p_expected_hash text,p_accepted_terms boolean
)
returns jsonb language sql set search_path='' as $$ select private.advocate_agreement_action($1,$2,$3,$4,$5) $$;

revoke all on function private.require_advocate_invitation_actor(uuid,uuid,text) from public,anon,authenticated,service_role;
revoke all on function private.get_advocate_invitation_policy(uuid,text,integer) from public,anon,authenticated,service_role;
revoke all on function private.stage_advocate_invitation(uuid,uuid,text,text,text,text,text),public.stage_advocate_invitation(uuid,uuid,text,text,text,text,text),
  private.provision_advocate_invitation(uuid,uuid,text,uuid,uuid),public.provision_advocate_invitation(uuid,uuid,text,uuid,uuid),
  private.advocate_agreement_action(uuid,text,text,text,boolean),public.advocate_agreement_action(uuid,text,text,text,boolean)
from public,anon,authenticated,service_role;
grant execute on function private.stage_advocate_invitation(uuid,uuid,text,text,text,text,text),public.stage_advocate_invitation(uuid,uuid,text,text,text,text,text),
  private.provision_advocate_invitation(uuid,uuid,text,uuid,uuid),public.provision_advocate_invitation(uuid,uuid,text,uuid,uuid) to service_role;
grant execute on function private.advocate_agreement_action(uuid,text,text,text,boolean),public.advocate_agreement_action(uuid,text,text,text,boolean) to authenticated;
