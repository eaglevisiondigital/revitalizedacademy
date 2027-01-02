-- Account access after signature. No contract reissue, payment or access override.
-- Only the existing private delivery row can temporarily contain the raw link.
create table private.signed_account_invitations (
  job_id uuid primary key references public.notification_delivery_jobs(id) on delete cascade,
  activation_id uuid not null references public.journey_enrollment_activations(id) on delete cascade,
  token_hash text not null unique,
  issued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp()+interval '72 hours',
  revoked_at timestamptz,
  claimed_at timestamptz
);
create unique index signed_account_invitation_current on private.signed_account_invitations(activation_id)
  where revoked_at is null and claimed_at is null;
alter table private.signed_account_invitations enable row level security;
revoke all on private.signed_account_invitations from public,anon,authenticated,service_role;

-- Re-evaluate the current activation, agreement, unclaimed membership and
-- server-owned identity on issuance, dispatch, signup and redemption.
create view private.signed_account_targets with (security_invoker=true) as
select a.id as activation_id,g.id as agreement_id,g.signed_at,c.id as contact_id,
  ca.user_id,lower(trim(c.email)) as recipient
from public.journey_enrollment_activations a
join public.contacts c on c.id=a.contact_id
join public.client_access ca on ca.contact_id=c.id
join public.client_memberships m on m.id=ca.membership_id and m.primary_contact_id=c.id and m.activation_id=a.id
join public.client_agreements g on g.activation_id=a.id and g.contact_id=c.id and g.membership_id=m.id
where a.agreement_status='signed' and a.access_status in ('pending','ready')
  and g.status='signed' and g.signed_at is not null and g.rendered_content_hash is not null
  and ca.needs_onboarding_claim and ca.activated_at is null and ca.status in ('invited','onboarding','ready')
  and m.status in ('pending','active') and trim(c.email) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  and not exists(select from public.contacts x where x.id<>c.id and lower(trim(x.email))=lower(trim(c.email)))
  and not exists(select from public.profiles p where (p.contact_id=c.id and p.user_id is distinct from ca.user_id)
    or (p.user_id=ca.user_id and p.contact_id is distinct from c.id))
  and not exists(select from public.staff_access s where s.user_id=ca.user_id)
  and not exists(select from auth.users u where (lower(trim(u.email))=lower(trim(c.email)) and u.id is distinct from ca.user_id)
    or (u.id=ca.user_id and lower(trim(u.email)) is distinct from lower(trim(c.email))))
  and not exists(select from public.agreement_acceptances s join auth.users u on u.id=s.signed_by_user_id
    where s.client_agreement_id=g.id and s.signer_role='primary_client'
      and (lower(trim(u.email)) is distinct from lower(trim(c.email)) or
        (ca.user_id is not null and u.id<>ca.user_id)));
revoke all on private.signed_account_targets from public,anon,authenticated,service_role;

create function private.issue_signed_account_invitation(p_contact_id uuid,p_activation_id uuid,p_expected_email text)
returns uuid language plpgsql security definer set search_path='' as $$
declare target record; previous private.signed_account_invitations; token text; job uuid; origin text;
begin
  perform private.require_production_enrollment_owner(p_contact_id);
  perform 1 from public.journey_enrollment_activations where id=p_activation_id and contact_id=p_contact_id for update;
  if not found then raise exception 'Enrollment unavailable' using errcode='42501'; end if;
  perform 1 from public.client_access where contact_id=p_contact_id for update;
  select * into target from private.signed_account_targets where activation_id=p_activation_id
    and contact_id=p_contact_id and recipient=lower(trim(p_expected_email)) order by signed_at desc,agreement_id limit 1;
  if not found then raise exception 'Review the signed enrollment and account identity before inviting'; end if;
  select config_value->>'origin' into origin from public.app_runtime_config where config_key='client_onboarding' and active;
  if origin is distinct from 'https://revitalizedacademy.com' then raise exception 'Onboarding origin unavailable'; end if;
  select * into previous from private.signed_account_invitations where activation_id=p_activation_id
    and revoked_at is null and claimed_at is null for update;
  if found then
    perform 1 from public.notification_delivery_jobs where id=previous.job_id for update;
    if previous.issued_at>clock_timestamp()-interval '1 minute'
      or exists(select from public.notification_delivery_jobs where id=previous.job_id
        and status='processing' and last_attempt_at>now()-interval '2 minutes')
    then raise exception 'An account invitation was just requested. Refresh the enrollment.'; end if;
    update private.signed_account_invitations set revoked_at=clock_timestamp() where job_id=previous.job_id;
    update public.notification_delivery_jobs set status='cancelled',body='Account invitation superseded.',updated_at=now()
      where id=previous.job_id and status in ('queued','blocked','processing','failed');
  end if;
  token:=encode(extensions.gen_random_bytes(32),'hex');
  insert into public.notification_delivery_jobs(contact_id,client_agreement_id,channel,provider,recipient,subject,body,created_at)
    values(p_contact_id,target.agreement_id,'email','resend',target.recipient,'Set up your ReVitalized Academy account',
      'Your agreement is already signed. Sign in or create your account with this email address, verify your email and open your enrollment. This private link expires in 72 hours. '
      ||origin||'/member/onboarding/#enroll='||token,clock_timestamp()) returning id into job;
  insert into private.signed_account_invitations(job_id,activation_id,token_hash)
    values(job,p_activation_id,encode(extensions.digest(token,'sha256'),'hex'));
  insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    values(p_contact_id,'signed_account_invitation','Account setup invitation requested',auth.uid(),
      jsonb_build_object('activation_id',p_activation_id,'agreement_id',target.agreement_id,'job_id',job));
  return target.agreement_id;
end $$;
create function public.issue_signed_account_invitation(p_contact_id uuid,p_activation_id uuid,p_expected_email text)
returns uuid language sql security invoker set search_path='' as $$
 select private.issue_signed_account_invitation(p_contact_id,p_activation_id,p_expected_email)
$$;
revoke all on function private.issue_signed_account_invitation(uuid,uuid,text),public.issue_signed_account_invitation(uuid,uuid,text)
 from public,anon,authenticated,service_role;
grant execute on function private.issue_signed_account_invitation(uuid,uuid,text),public.issue_signed_account_invitation(uuid,uuid,text)
 to authenticated;

-- Preserve the existing owner/admin claim, processing lease, provider receipt
-- and redaction path. A signed agreement may only deliver its fresh account job.
alter function private.claim_production_agreement_delivery(uuid,uuid) rename to claim_original_agreement_delivery;
revoke all on function private.claim_original_agreement_delivery(uuid,uuid) from public,anon,authenticated,service_role;
create function private.claim_production_agreement_delivery(p_actor uuid,p_agreement_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare job jsonb;
begin
  job:=private.claim_original_agreement_delivery(p_actor,p_agreement_id);
  if job is null then return null; end if;
  if exists(select from public.client_agreements where id=p_agreement_id and status='signed')
    or exists(select from private.signed_account_invitations where job_id=(job->>'id')::uuid) then
    if not exists(select from private.signed_account_invitations i
      join private.signed_account_targets t on t.activation_id=i.activation_id and t.agreement_id=p_agreement_id
      where i.job_id=(job->>'id')::uuid and t.recipient=job->>'recipient' and i.expires_at>now()
        and i.revoked_at is null and i.claimed_at is null)
    then raise exception 'Account invitation unavailable' using errcode='42501'; end if;
    return job||jsonb_build_object('account_setup',true);
  end if;
  return job;
end $$;
revoke all on function private.claim_production_agreement_delivery(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function private.claim_production_agreement_delivery(uuid,uuid) to service_role;

create view private.delivered_signed_account_invitations with (security_invoker=true) as
select i.token_hash,i.job_id,t.* from private.signed_account_invitations i
join public.notification_delivery_jobs d on d.id=i.job_id
join private.signed_account_targets t on t.activation_id=i.activation_id and t.agreement_id=d.client_agreement_id
  and t.contact_id=d.contact_id and t.recipient=d.recipient
where i.revoked_at is null and i.claimed_at is null and i.expires_at>now()
  and d.channel='email' and d.status='sent' and d.sent_at is not null and nullif(trim(d.provider_message_id),'') is not null;
revoke all on private.delivered_signed_account_invitations from public,anon,authenticated,service_role;
create function private.signed_account_signup_available(p_token_hash text,p_email text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from private.delivered_signed_account_invitations where token_hash=p_token_hash and recipient=lower(trim(p_email)))
$$;
create function public.signed_account_signup_available(p_token_hash text,p_email text)
returns boolean language sql stable security invoker set search_path='' as $$
  select private.signed_account_signup_available(p_token_hash,p_email)
$$;
revoke all on function private.signed_account_signup_available(text,text),public.signed_account_signup_available(text,text)
 from public,anon,authenticated,service_role;
grant execute on function private.signed_account_signup_available(text,text),public.signed_account_signup_available(text,text) to service_role;

-- Existing enrollment and secondary-signer tokens keep their original behavior.
alter function private.claim_onboarding_enrollment(text) rename to claim_original_onboarding_enrollment;
revoke all on function private.claim_original_onboarding_enrollment(text) from public,anon,authenticated,service_role;
create function private.claim_onboarding_enrollment(p_token text)
returns uuid language plpgsql security definer set search_path='' as $$
declare digest text; invitation private.signed_account_invitations; target record;
begin
  if auth.uid() is null or coalesce(p_token,'') !~ '^[a-f0-9]{64}$'
    then raise exception 'Enrollment invitation unavailable' using errcode='42501'; end if;
  digest:=encode(extensions.digest(p_token,'sha256'),'hex');
  select * into invitation from private.signed_account_invitations where token_hash=digest;
  if not found then return private.claim_original_onboarding_enrollment(p_token); end if;
  perform 1 from public.journey_enrollment_activations where id=invitation.activation_id for update;
  perform 1 from public.client_access ca join public.client_memberships m on ca.membership_id=m.id
    where m.activation_id=invitation.activation_id for update of ca;
  perform 1 from private.signed_account_invitations where job_id=invitation.job_id for update;
  select t.* into target from private.delivered_signed_account_invitations t
    join auth.users u on u.id=auth.uid() and lower(trim(u.email))=t.recipient and u.email_confirmed_at is not null
    join public.profiles p on p.user_id=u.id and p.contact_id=t.contact_id
    where t.token_hash=digest and t.user_id=u.id;
  if not found then raise exception 'Enrollment invitation unavailable for this verified account' using errcode='42501'; end if;
  update private.signed_account_invitations set claimed_at=clock_timestamp() where job_id=invitation.job_id;
  update public.client_access set needs_onboarding_claim=false,invited_at=coalesce(invited_at,now()),updated_at=now()
    where contact_id=target.contact_id and user_id=auth.uid() and needs_onboarding_claim;
  if not found then raise exception 'Enrollment unavailable' using errcode='42501'; end if;
  perform private.refresh_client_lifecycle(invitation.activation_id);
  insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    values(target.contact_id,'onboarding_access_claimed','Verified client opened signed enrollment',auth.uid(),
      jsonb_build_object('activation_id',invitation.activation_id,'agreement_id',target.agreement_id,'job_id',invitation.job_id));
  return invitation.activation_id;
end $$;
revoke all on function private.claim_onboarding_enrollment(text) from public,anon,authenticated,service_role;
grant execute on function private.claim_onboarding_enrollment(text) to authenticated;
