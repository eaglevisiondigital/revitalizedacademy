-- Follows 20270102030212. The schema install deliberately marks nobody.
-- One immutable event per decision. Current state is the latest revision.
begin;

create table private.contact_test_marker_history(
  contact_id uuid not null references public.contacts(id),
  revision integer not null check(revision > 0),
  previous_marked boolean not null,
  is_test_account boolean not null,
  reason text not null check(char_length(btrim(reason)) between 1 and 500),
  changed_by uuid,
  changed_at timestamptz not null default clock_timestamp(),
  source text not null default 'staff',
  database_actor name not null default session_user,
  primary key(contact_id,revision),
  check(previous_marked<>is_test_account),
  check((source='staff' and changed_by is not null)
     or (source='workbook' and revision=1 and is_test_account and changed_by is null))
);
alter table private.contact_test_marker_history enable row level security;
create view private.contact_test_markers with (security_invoker=true) as
  select distinct on (contact_id) contact_id,revision,is_test_account,changed_by,changed_at
  from private.contact_test_marker_history order by contact_id,revision desc;
revoke all on private.contact_test_marker_history,private.contact_test_markers from public,anon,authenticated,service_role;

-- Internal projections already authorize the subject. Only return a boolean,
-- never actor details, workbook evidence or notes.
create function private.contact_is_test(p_contact_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select coalesce((select h.is_test_account from private.contact_test_marker_history h
    where h.contact_id=p_contact_id order by h.revision desc limit 1),false);
$$;

-- These views run with the reader's own permissions. Referral managers can
-- already see the profile and referral rows. Others need scoped CRM access.
create function private.staff_contact_test_badge(p_contact_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select case when private.contact_is_test(p_contact_id) then
    private.active_staff_session() and (
      private.staff_can_access_contact(auth.uid(),p_contact_id)
      or private.staff_has_permission(auth.uid(),'referrals.manage'))
    else false end;
$$;

create function private.require_contact_marker_staff(p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  claims jsonb:=auth.jwt();
  manager boolean;
begin
  if actor is null or claims->>'role' is distinct from 'authenticated'
    or (case when claims->>'exp' ~ '^[0-9]{1,12}$' then (claims->>'exp')::bigint<=extract(epoch from now()) else true end)
    or not private.active_staff_session() or private.staff_has_permission(actor,'crm.view') is not true
  then raise exception 'Staff access required.' using errcode='42501'; end if;
  select a.role in ('owner','admin') and a.onboarding_status in ('complete','waived')
      and private.staff_has_permission(actor,'crm.manage')
    into manager
    from auth.sessions s join auth.users u on u.id=s.user_id
    join public.staff_access a on a.user_id=u.id
    where s.id::text=claims->>'session_id' and s.user_id=actor
      and (s.not_after is null or s.not_after>now())
      and u.email_confirmed_at is not null and u.deleted_at is null
      and u.is_anonymous is false and (u.banned_until is null or u.banned_until<=now())
      and a.status='active' and a.contact_scope<>'none' and claims->>'aal' in ('aal1','aal2');
  if not found or (p_write and manager is not true) then
    raise exception 'Staff access required.' using errcode='42501';
  end if;
  if p_write and claims->>'aal'='aal1' and exists(
    select from auth.mfa_factors f where f.user_id=actor and f.status='verified'
  ) then raise exception 'Verify your identity to change a test marker.'
    using errcode='42501',hint='test_marker_mfa_required'; end if;
  return coalesce(manager,false);
end;
$$;

create function public.staff_get_contact_test_markers(p_contact_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  manager boolean:=private.require_contact_marker_staff(false);
begin
  if p_contact_ids is null or cardinality(p_contact_ids)>250 then
    raise exception 'Choose up to 250 contacts.' using errcode='22023';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'contact_id',c.id,'is_test_account',coalesce(m.is_test_account,false),
    'revision',coalesce(m.revision,0),'can_manage',manager) order by c.id),'[]'::jsonb)
    from public.contacts c left join private.contact_test_markers m on m.contact_id=c.id
    where c.id=any(p_contact_ids) and private.staff_can_access_contact(auth.uid(),c.id));
end;
$$;

create function public.staff_set_contact_test_marker(
  p_contact_id uuid,p_marked boolean,p_reason text,p_expected_revision integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  receipt private.contact_test_marker_history%rowtype;
  prior private.contact_test_markers%rowtype;
  reason_text text:=regexp_replace(p_reason,'^[[:space:]]+|[[:space:]]+$','','g');
begin
  perform private.require_contact_marker_staff(true);
  if p_marked is null or p_expected_revision is null or p_expected_revision<0
    or reason_text is null or char_length(reason_text) not between 1 and 500 then
    raise exception 'Choose an action and give a reason of up to 500 characters.' using errcode='22023';
  end if;

  -- Use the same contact lock as a staff Office destination check. Check
  -- permission and version again after waiting for any concurrent decision.
  perform 1 from public.contacts c where c.id=p_contact_id
    and private.staff_can_access_contact(auth.uid(),c.id) for no key update;
  if not found or private.staff_can_access_contact(auth.uid(),p_contact_id) is not true then
    raise exception 'Contact access required.' using errcode='42501';
  end if;
  perform private.require_contact_marker_staff(true);
  select * into prior from private.contact_test_markers where contact_id=p_contact_id;
  if coalesce(prior.revision,0)<>p_expected_revision or coalesce(prior.is_test_account,false)=p_marked then
    raise exception 'The marker changed. Refresh the contact before continuing.' using errcode='40001';
  end if;
  insert into private.contact_test_marker_history
    (contact_id,revision,previous_marked,is_test_account,reason,changed_by)
    values(p_contact_id,p_expected_revision+1,coalesce(prior.is_test_account,false),p_marked,reason_text,auth.uid())
    returning * into receipt;
  return jsonb_build_object('contact_id',receipt.contact_id,'is_test_account',receipt.is_test_account,
    'revision',receipt.revision,'changed_by',receipt.changed_by,'changed_at',receipt.changed_at,'can_manage',true);
end;
$$;
revoke all on function private.contact_is_test(uuid),private.staff_contact_test_badge(uuid),
  private.require_contact_marker_staff(boolean),public.staff_get_contact_test_markers(uuid[]),
  public.staff_set_contact_test_marker(uuid,boolean,text,integer) from public,anon,authenticated,service_role;
grant execute on function private.staff_contact_test_badge(uuid),public.staff_get_contact_test_markers(uuid[]),
  public.staff_set_contact_test_marker(uuid,boolean,text,integer) to authenticated;

-- Keep the original invoker rights and row sets. A profile or referral
-- stays visible with a badge even when it no longer contributes to totals.
create or replace view public.admin_people_directory with (security_invoker=true) as
select c.id,c.first_name,c.last_name,c.email,c.phone,c.city,c.state,c.country,
  c.lifecycle_stage,c.follow_up_status,c.consultation_status,c.assigned_to,sd.display_name as assigned_name,
  c.next_follow_up_at,c.first_source,c.last_source,c.created_at,c.updated_at,
  (select min(coalesce(cm.starts_at,cm.created_at)) from public.client_memberships cm
    where cm.primary_contact_id=c.id) as enrolled_at,
  coalesce((select max(a.created_at) from public.contact_activity a where a.contact_id=c.id),c.updated_at) as last_activity_at,
  (select w.status from public.workflow_records w where w.contact_id=c.id and w.workflow_type='vitality_assessment'
    and w.status<>'abandoned' order by w.updated_at desc limit 1) as vitality_status,
  (select w.status from public.workflow_records w where w.contact_id=c.id and w.workflow_type='enrollment'
    and w.status<>'abandoned' order by w.updated_at desc limit 1) as enrollment_status,
  (select wr.status from public.webinar_registrations wr where wr.contact_id=c.id
    order by wr.registered_at desc limit 1) as webinar_status,
  c.record_kind,private.staff_contact_test_badge(c.id) as is_test_account
from public.contacts c left join public.staff_directory sd on sd.user_id=c.assigned_to;

create or replace view public.admin_referral_pipeline with (security_invoker=true) as
select r.id as referral_id,r.referral_program_id,rp.name as referral_program_name,r.referrer_contact_id,
  trim(concat_ws(' ',referrer.first_name,referrer.last_name)) as referrer_name,
  referrer.email as referrer_email,r.referred_contact_id,
  trim(concat_ws(' ',referred.first_name,referred.last_name)) as referred_name,
  referred.email as referred_email,referred.phone as referred_phone,referred.lifecycle_stage,
  r.referral_code,r.source_channel,r.status,r.first_touch_at,r.converted_at,r.notes,
  private.staff_contact_test_badge(r.referred_contact_id) as referred_is_test_account,
  private.staff_contact_test_badge(r.referrer_contact_id) as referrer_is_test_account
from public.referrals r left join public.referral_programs rp on rp.id=r.referral_program_id
left join public.contacts referrer on referrer.id=r.referrer_contact_id
join public.contacts referred on referred.id=r.referred_contact_id order by r.created_at desc;

create or replace view public.admin_referral_metrics with (security_invoker=true) as
select count(*) as total_referrals, count(*) filter(where r.status='converted') as converted_referrals,
  (select count(*) from public.referral_rewards where status='pending') as pending_rewards,
  (select count(*) from public.referral_rewards where status='issued') as issued_rewards,
  (select count(*) from public.referral_profiles p where p.status='active'
     and not private.staff_contact_test_badge(p.contact_id)) as active_ambassadors
from public.referrals r where not private.staff_contact_test_badge(r.referrer_contact_id)
  and not private.staff_contact_test_badge(r.referred_contact_id);

create or replace view public.admin_referral_summary with (security_invoker=true) as
select c.id as contact_id,c.first_name,c.last_name,c.email,rp.referral_code,
  count(distinct r.id) filter(where not private.staff_contact_test_badge(c.id)
    and not private.staff_contact_test_badge(r.referred_contact_id)) as total_referrals,
  count(distinct r.id) filter(where r.status='converted' and not private.staff_contact_test_badge(c.id)
    and not private.staff_contact_test_badge(r.referred_contact_id)) as converted_referrals,
  count(distinct rr.id) filter(where rr.status='pending') as pending_rewards,
  count(distinct rr.id) filter(where rr.status='issued') as issued_rewards,
  private.staff_contact_test_badge(c.id) as is_test_account
from public.contacts c left join public.referral_profiles rp on rp.contact_id=c.id
left join public.referrals r on r.referrer_contact_id=c.id
left join public.referral_rewards rr on rr.referrer_contact_id=c.id
group by c.id,c.first_name,c.last_name,c.email,rp.referral_code
having count(distinct r.id)>0 or count(distinct rp.id)>0;

-- Patch only the existing lead-stage filters. Keep member, enrollment,
-- revenue, workflow and other unrelated reporting expressions verbatim.
do $counts$
declare
  rel regclass;
  original text;
  updated text;
  needle text;
begin
  foreach rel in array array['public.admin_dashboard_metrics'::regclass,
      'public.admin_platform_health_metrics'::regclass,'public.admin_conversion_funnel'::regclass] loop
    original:=pg_get_viewdef(rel,true);
    needle:='lifecycle_stage = ''assessment_lead''::text';
    if strpos(original,needle)=0 then raise exception 'Review lead metrics in % first.',rel; end if;
    updated:=replace(original,needle,needle||' AND NOT private.staff_contact_test_badge(contacts.id)');
    if rel='public.admin_dashboard_metrics'::regclass then
      needle:='lifecycle_stage = ''webinar_lead''::text';
      if strpos(updated,needle)=0 then raise exception 'Review webinar counts first.'; end if;
      updated:=replace(updated,needle,needle||' AND NOT private.staff_contact_test_badge(contacts.id)');
    end if;
    execute format('create or replace view %s with (security_invoker=true) as %s',rel,updated);
  end loop;
end;
$counts$;

-- Replace only the reviewed Office definitions. Keep original grants.
do $office$
begin
  if (select md5(prosrc) from pg_proc where oid='private.affiliate_contact_projection(uuid)'::regprocedure)
     is distinct from 'fd52edd10ce7d7d6ac095402b5458582'
    or (select md5(prosrc) from pg_proc where oid='private.office_lead_evidence(uuid)'::regprocedure)
     is distinct from 'd55ff97951943bf6ab8535e3822aec3a'
    or (select md5(prosrc) from pg_proc where oid='private.record_staff_office_assignment(uuid,uuid,boolean,uuid,bigint)'::regprocedure)
     is distinct from '75acfdf5665de0b8c4c0b0e6d66e5167'
    or (select md5(prosrc) from pg_proc where oid='public.staff_list_assignable_affiliate_leads(uuid,integer,text,boolean)'::regprocedure)
     is distinct from '91283434144ca23e5c716f50904db86c'
  then raise exception 'Reconcile the installed Office functions first.'; end if;
end;
$office$;

CREATE OR REPLACE FUNCTION private.affiliate_contact_projection(p_contact_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=private.affiliate_require_subject(); result jsonb;
begin
  select jsonb_build_object(
    'id',c.id,'first_name',c.first_name,'last_name',c.last_name,
    'email',c.email,'phone',c.phone,'lifecycle_stage',c.lifecycle_stage,
    'follow_up_status',c.follow_up_status,'is_test_account',private.contact_is_test(c.id),
    'next_follow_up_at',(
      select min(t.due_at)
      from private.affiliate_task_links atl
      join public.follow_up_tasks t
        on t.id=atl.task_id and t.contact_id=atl.contact_id
      where atl.contact_id=c.id and atl.created_by=u
        and t.created_by=u and t.assigned_to=u
        and t.status='open' and t.due_at is not null
    ),
    'created_at',c.created_at,'updated_at',c.updated_at,
    'source_surface',o.source_surface,'revision',o.revision
  ) into result
  from private.affiliate_lead_owners o
  join public.contacts c on c.id=o.contact_id
  where o.contact_id=p_contact_id and o.affiliate_user_id=u and c.record_kind='crm';
  if result is null then raise exception 'contact_not_found' using errcode='P0002'; end if;
  return result;
end;
$function$;

create or replace function private.office_lead_evidence(p_contact_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with first_pins as (
    select p.touch_id,p.affiliate_user_id,p.source_surface,p.created_at
    from private.vitality_assessment_drafts d join private.affiliate_form_pins p
      on p.source_surface='vitality-roadmap' and p.source_record_id=d.id
    where d.contact_id=p_contact_id and p.created_at=d.created_at
    union all
    select f.touch_id,f.affiliate_user_id,f.source_surface,f.created_at
    from private.hhl_registrations h
    cross join lateral (
      select p.* from private.hhl_requests q join private.affiliate_form_pins p
        on p.hhl_request_id=q.request_id and p.source_surface='health-hope-live'
      where q.registration_id=h.id order by p.created_at,p.id limit 1
    ) f
    where h.contact_id=p_contact_id and not h.privacy_hold
  ), facts as (
    select 'touch'::text as kind,f.source_surface as surface,
      coalesce(nullif(trim(rp.display_name),''),nullif(trim(concat_ws(' ',a.first_name,a.last_name)),'')) as advocate_name,
      -- The issued touch holds a profile ID, not a copy of an original URL.
      null::text as referral_code,t.created_at as occurred_at,t.id as touch_id,null::text as referral_status,
      private.contact_is_test(rp.contact_id) as is_test_account
    from first_pins f join private.affiliate_touches t on t.id=f.touch_id
      and t.affiliate_user_id=f.affiliate_user_id and t.created_at<=f.created_at
      and t.expires_at>f.created_at and (t.revoked_at is null or t.revoked_at>f.created_at)
    join public.referral_profiles rp on rp.id=t.referral_profile_id and rp.user_id=t.affiliate_user_id
    left join public.contacts a on a.id=rp.contact_id
    union all
    select 'referral',coalesce(nullif(r.source_channel,''),'CRM'),
      nullif(trim(concat_ws(' ',a.first_name,a.last_name)),''),r.referral_code,r.first_touch_at,null::uuid,r.status,
      private.contact_is_test(r.referrer_contact_id)
    from public.referrals r left join public.contacts a on a.id=r.referrer_contact_id
    where r.referred_contact_id=p_contact_id
  )
  select coalesce(jsonb_agg(to_jsonb(f) order by f.occurred_at,f.touch_id),'[]'::jsonb) from facts f;
$$;

create or replace function public.staff_list_assignable_affiliate_leads(p_after uuid,p_limit integer,p_search text,p_assigned boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  term text:=lower(trim(coalesce(p_search,'')));
  page_ids uuid[];
  leads jsonb;
  advocates jsonb;
  unavailable jsonb;
  test_profiles jsonb;
begin
  perform private.require_office_assignment_staff();
  if p_assigned is null or p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Choose a page size between 1 and 100.' using errcode='22023';
  end if;
  if length(term)>254 then
    raise exception 'Search by name or email.' using errcode='22023';
  end if;
  select array(select c.id from public.contacts c
    where (p_after is null or c.id>p_after) and c.record_kind='crm'
      and (term='' or strpos(lower(concat_ws(' ',c.first_name,c.last_name)),term)>0
        or strpos(lower(c.email),term)>0)
      and case when p_assigned then private.office_staff_assignment(c.id) is not null
        else private.staff_unowned_office_lead(c.id) end
    order by c.id limit p_limit+1) into page_ids;
  select jsonb_agg(jsonb_build_object(
    'contact_id',c.id,'first_name',c.first_name,'last_name',c.last_name,'email',c.email,
    'created_at',c.created_at,'lifecycle_stage',c.lifecycle_stage,
    'is_test_account',private.contact_is_test(c.id),
    'current_assignment',case when p_assigned then private.office_staff_assignment(c.id) ||
      case when exists(select from private.affiliate_lead_owners own
        join private.affiliate_memberships m on m.user_id=own.affiliate_user_id
        where own.contact_id=c.id and private.contact_is_test(m.contact_id))
        then '{"is_test_account":true}'::jsonb else '{}'::jsonb end end,
    'assessment_status',private.office_assessment_status(c.id),
    'first_source',c.first_source,'referral_source',c.referral_source,'referral_source_other',c.referral_source_other,
    'sales_rep_name',c.sales_rep_name,'evidence',private.office_lead_evidence(c.id),
    'blocked_reason',case when not p_assigned and exists(select from private.affiliate_conversions x where x.contact_id=c.id)
       then 'A previous assignment needs review.' end
  ) order by c.id) into leads from public.contacts c where c.id=any(page_ids[1:p_limit]);

  -- The header counts active referral profiles. An Office membership is
  -- a separate grant. A manually recorded referrer is not a profile.
  with profiles as materialized (
    select rp.user_id,rp.referral_code,
      coalesce(nullif(trim(rp.display_name),''),
        nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''),rp.referral_code) as display_name,
      case
        when private.contact_is_test(rp.contact_id) then 'test'
        when rp.user_id is null then 'no_account'
        when m.user_id is null then 'no_membership'
        when m.user_id<>rp.user_id or m.contact_id<>rp.contact_id then 'mismatch'
        when m.revoked_at is not null or m.status='revoked' then 'revoked'
        when m.status='suspended' then 'suspended'
        when m.status='pending' then 'pending'
        when private.affiliate_referral_authority(m.user_id) then null
        else 'access_incomplete'
      end as reason
    from public.referral_profiles rp
    join public.contacts c on c.id=rp.contact_id
    left join private.affiliate_memberships m on m.referral_profile_id=rp.id
    where rp.status='active'
  )
  -- Keep the eligible-only array for earlier clients. Unavailable profiles
  -- carry no destination ID. Neither array is limited by the lead page size.
  select jsonb_agg(jsonb_build_object('user_id',p.user_id,'display_name',p.display_name,
      'referral_code',p.referral_code) order by p.display_name,p.referral_code)
      filter(where p.reason is null),
    jsonb_agg(jsonb_build_object('display_name',p.display_name,'referral_code',p.referral_code,
      'reason',p.reason) order by p.display_name,p.referral_code)
      filter(where p.reason <> 'test'),
    jsonb_agg(jsonb_build_object('display_name',p.display_name,'referral_code',p.referral_code)
      order by p.display_name,p.referral_code) filter(where p.reason='test')
    into advocates,unavailable,test_profiles from profiles p;

  return jsonb_build_object('items',coalesce(leads,'[]'::jsonb),'advocates',coalesce(advocates,'[]'::jsonb),
    'unavailable_advocates',coalesce(unavailable,'[]'::jsonb),
    'test_advocates',coalesce(test_profiles,'[]'::jsonb),
    'next_cursor',case when cardinality(page_ids)>p_limit then page_ids[p_limit] end);
end;
$$;

create or replace function private.record_staff_office_assignment(
  p_contact_id uuid,p_affiliate_user_id uuid,p_change boolean,
  p_previous_affiliate_user_id uuid,p_expected_revision bigint
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=private.require_office_assignment_staff();
  actor_name text;
  advocate text;
  destination uuid;
  stamp timestamptz;
  prior jsonb;
  receipt jsonb;
begin
  if not private.staff_office_contact_in_scope(p_contact_id)
    or (not p_change and not private.staff_unowned_office_lead(p_contact_id)) then
    raise exception 'This lead is no longer available.' using errcode='P0002';
  end if;
  perform 1 from public.contacts c where c.id=p_contact_id for no key update;
  perform pg_advisory_xact_lock(hashtextextended('affiliate-owner:'||p_contact_id::text,0));
  if p_change then
    perform 1 from private.affiliate_lead_owners o where o.contact_id=p_contact_id for update;
    prior:=private.office_staff_assignment(p_contact_id);
    if prior is null or p_previous_affiliate_user_id::text is distinct from prior->>'affiliate_user_id'
      or p_expected_revision::text is distinct from prior->>'revision' then
      raise exception 'The assignment has changed. Refresh the list.' using errcode='40001';
    end if;
    if p_affiliate_user_id=p_previous_affiliate_user_id then
      raise exception 'Choose a different advocate.' using errcode='22023';
    end if;
  elsif not private.staff_unowned_office_lead(p_contact_id)
    or exists(select from private.affiliate_conversions x where x.contact_id=p_contact_id) then
    raise exception 'The assignment has changed. Refresh the list.' using errcode='40001';
  end if;

  select coalesce(nullif(trim(rp.display_name),''),
    nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''),rp.referral_code)
    ,c.id into advocate,destination
  from private.affiliate_memberships m
  join public.referral_profiles rp on rp.id=m.referral_profile_id
  join public.contacts c on c.id=m.contact_id
  where m.user_id=p_affiliate_user_id and m.contact_id<>p_contact_id
    and private.affiliate_referral_authority(m.user_id)
  for share of m,rp,c;
  -- The lock serializes with marking a destination in another session.
  -- Check the current marker in a fresh statement after that lock.
  if not found or private.contact_is_test(destination) then
    raise exception 'Choose an eligible advocate.' using errcode='22023';
  end if;
  select coalesce(nullif(trim(display_name),''),'Staff') into actor_name
    from public.staff_access where user_id=actor;
  -- Move the existing row in place. Linked notes and tasks remain intact.
  if p_change then
    update private.affiliate_lead_owners o set affiliate_user_id=p_affiliate_user_id,
      acquired_at=clock_timestamp(),revision=o.revision+1
    where o.contact_id=p_contact_id and o.affiliate_user_id=p_previous_affiliate_user_id
      and o.revision=p_expected_revision and o.source_surface='manual' and o.first_conversion_id is null
    returning o.acquired_at into stamp;
  else
    insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface,acquired_at)
      values(p_contact_id,p_affiliate_user_id,'manual',clock_timestamp())
      on conflict(contact_id) do nothing returning acquired_at into stamp;
  end if;
  if stamp is null then
    raise exception 'The assignment has changed. Refresh the list.' using errcode='40001';
  end if;
  receipt:=jsonb_build_object('contact_id',p_contact_id,'affiliate_user_id',p_affiliate_user_id,
    'advocate_name',advocate,'assigned_by',actor,'assigned_by_name',actor_name,'assigned_at',stamp,
    'previous_affiliate_user_id',prior->>'affiliate_user_id','previous_advocate_name',prior->>'advocate_name');
  insert into public.staff_access_audit(staff_user_id,action,actor_user_id,previous_value,new_value,created_at)
    values(p_affiliate_user_id,case when p_change then 'affiliate_lead_reassigned' else 'affiliate_lead_assigned' end,
      actor,coalesce(prior,'{}'::jsonb),receipt,stamp);
  return receipt;
end;
$$;

commit;
