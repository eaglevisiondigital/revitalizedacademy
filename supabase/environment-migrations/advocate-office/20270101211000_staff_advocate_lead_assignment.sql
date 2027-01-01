-- Install on an existing Advocate Office database. Never replace an unknown
-- preview routine with the same signature. No leads are assigned on install.
begin;

create function private.require_office_assignment_staff()
returns uuid language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  claims jsonb:=auth.jwt();
begin
  if actor is null or claims->>'role' is distinct from 'authenticated'
    or (case when claims->>'exp' ~ '^[0-9]{1,12}$' then (claims->>'exp')::bigint<=extract(epoch from now()) else true end)
    or not exists(
    select from auth.sessions s
    join auth.users u on u.id=s.user_id
    join public.staff_access a on a.user_id=u.id
    where s.id::text=claims->>'session_id' and s.user_id=actor
      and (s.not_after is null or s.not_after>now())
      and u.email_confirmed_at is not null and u.deleted_at is null
      and u.is_anonymous is false and (u.banned_until is null or u.banned_until<=now())
      and a.role in ('owner','admin') and a.status='active'
      and a.onboarding_status in ('complete','waived') and a.contact_scope<>'none'
      and (claims->>'aal'='aal2' or (claims->>'aal'='aal1' and not exists(
        select from auth.mfa_factors f where f.user_id=u.id and f.status='verified')))
      and private.staff_has_permission(actor,'referrals.manage')
      and private.staff_has_permission(actor,'crm.view')
      and private.staff_has_permission(actor,'crm.manage')
  ) then
    raise exception 'Lead assignment access required.' using errcode='42501';
  end if;
  return actor;
end;
$$;

-- Match People directory lead stages. CRM assignment to a staff member and
-- Office ownership by an advocate are independent.
create function private.staff_unowned_office_lead(p_contact_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.contacts c
    where c.id=p_contact_id and c.record_kind='crm'
      and c.lifecycle_stage in ('lead','assessment_lead','webinar_lead')
      and private.staff_can_access_contact(auth.uid(),c.id)
      and not exists(select from private.affiliate_lead_owners o where o.contact_id=c.id)
      and not exists(select from private.hhl_registrations h where h.contact_id=c.id and h.privacy_hold)
  );
$$;

-- A click is evidence only when the original form links it to this person.
-- Do not return cookie hashes, request data, personal answers or session IDs.
create function private.office_lead_evidence(p_contact_id uuid)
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
      null::text as referral_code,t.created_at as occurred_at,t.id as touch_id,null::text as referral_status
    from first_pins f join private.affiliate_touches t on t.id=f.touch_id
      and t.affiliate_user_id=f.affiliate_user_id and t.created_at<=f.created_at
      and t.expires_at>f.created_at and (t.revoked_at is null or t.revoked_at>f.created_at)
    join public.referral_profiles rp on rp.id=t.referral_profile_id and rp.user_id=t.affiliate_user_id
    left join public.contacts a on a.id=rp.contact_id
    union all
    select 'referral',coalesce(nullif(r.source_channel,''),'CRM'),
      nullif(trim(concat_ws(' ',a.first_name,a.last_name)),''),r.referral_code,r.first_touch_at,null::uuid,r.status
    from public.referrals r left join public.contacts a on a.id=r.referrer_contact_id
    where r.referred_contact_id=p_contact_id
  )
  select coalesce(jsonb_agg(to_jsonb(f) order by f.occurred_at,f.touch_id),'[]'::jsonb) from facts f;
$$;

create function public.staff_list_unassigned_affiliate_leads(p_after uuid default null,p_limit integer default 25)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  page_ids uuid[];
  leads jsonb;
  advocates jsonb;
begin
  perform private.require_office_assignment_staff();
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Choose a page size between 1 and 100.' using errcode='22023';
  end if;
  select array(select c.id from public.contacts c
    where (p_after is null or c.id>p_after) and c.record_kind='crm'
      and c.lifecycle_stage in ('lead','assessment_lead','webinar_lead')
      and private.staff_unowned_office_lead(c.id)
    order by c.id limit p_limit+1) into page_ids;
  select jsonb_agg(jsonb_build_object(
    'contact_id',c.id,'first_name',c.first_name,'last_name',c.last_name,'email',c.email,
    'created_at',c.created_at,'lifecycle_stage',c.lifecycle_stage,
    'first_source',c.first_source,'referral_source',c.referral_source,'referral_source_other',c.referral_source_other,
    'sales_rep_name',c.sales_rep_name,'evidence',private.office_lead_evidence(c.id),
    'blocked_reason',case when exists(select from private.affiliate_conversions x where x.contact_id=c.id)
       then 'A previous assignment needs review.' end
  ) order by c.id) into leads from public.contacts c where c.id=any(page_ids[1:p_limit]);

  select jsonb_agg(jsonb_build_object('user_id',a.user_id,'display_name',a.display_name,
    'referral_code',a.referral_code) order by a.display_name,a.user_id) into advocates
  from (
    select m.user_id,coalesce(nullif(trim(rp.display_name),''),
      nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''),rp.referral_code) as display_name,rp.referral_code
    from private.affiliate_memberships m
    join public.referral_profiles rp on rp.id=m.referral_profile_id
    join public.contacts c on c.id=m.contact_id
    where private.affiliate_referral_authority(m.user_id)
  ) a;
  return jsonb_build_object('items',coalesce(leads,'[]'::jsonb),'advocates',coalesce(advocates,'[]'::jsonb),
    'next_cursor',case when cardinality(page_ids)>p_limit then page_ids[p_limit] end);
end;
$$;

-- Named arguments. The second ID is the advocate's auth user ID, not the
-- referral profile ID. No historical claim, conversion, reward or email.
create function public.staff_assign_existing_affiliate_contact(p_contact_id uuid,p_affiliate_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=private.require_office_assignment_staff();
  actor_name text;
  advocate text;
  stamp timestamptz;
  receipt jsonb;
begin
  if not private.staff_unowned_office_lead(p_contact_id) then
    raise exception 'This lead is no longer available.' using errcode='P0002';
  end if;
  -- Coordinate with the automatic conversion path and the staff list.
  perform 1 from public.contacts c where c.id=p_contact_id for no key update;
  perform pg_advisory_xact_lock(hashtextextended('affiliate-owner:'||p_contact_id::text,0));
  if not private.staff_unowned_office_lead(p_contact_id)
    or exists(select from private.affiliate_conversions x where x.contact_id=p_contact_id) then
    raise exception 'The assignment has changed. Refresh the list.' using errcode='40001';
  end if;

  select coalesce(nullif(trim(rp.display_name),''),
    nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''),rp.referral_code)
    into advocate
  from private.affiliate_memberships m
  join public.referral_profiles rp on rp.id=m.referral_profile_id
  join public.contacts c on c.id=m.contact_id
  where m.user_id=p_affiliate_user_id and m.contact_id<>p_contact_id
    and private.affiliate_referral_authority(m.user_id)
  for share of m,rp;
  if not found then
    raise exception 'Choose an eligible advocate.' using errcode='22023';
  end if;
  select coalesce(nullif(trim(display_name),''),'Staff') into actor_name
    from public.staff_access where user_id=actor;
  insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface,acquired_at)
    values(p_contact_id,p_affiliate_user_id,'manual',clock_timestamp())
    on conflict(contact_id) do nothing returning acquired_at into stamp;
  if not found then
    raise exception 'The assignment has changed. Refresh the list.' using errcode='40001';
  end if;
  receipt:=jsonb_build_object('contact_id',p_contact_id,'affiliate_user_id',p_affiliate_user_id,
    'advocate_name',advocate,'assigned_by',actor,'assigned_by_name',actor_name,'assigned_at',stamp);
  insert into public.staff_access_audit(staff_user_id,action,actor_user_id,new_value,created_at)
    values(p_affiliate_user_id,'affiliate_lead_assigned',actor,receipt,stamp);
  return receipt;
end;
$$;

revoke all on function private.require_office_assignment_staff(), private.staff_unowned_office_lead(uuid),
  private.office_lead_evidence(uuid), public.staff_list_unassigned_affiliate_leads(uuid,integer),
  public.staff_assign_existing_affiliate_contact(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.staff_list_unassigned_affiliate_leads(uuid,integer),
  public.staff_assign_existing_affiliate_contact(uuid,uuid) to authenticated;
commit;
