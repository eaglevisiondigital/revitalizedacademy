-- Follow 20270101211000. No backfill, ownership changes or staff grants.
begin;

create or replace function private.require_office_assignment_staff()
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
      and claims->>'aal' in ('aal1','aal2')
      and private.staff_has_permission(actor,'referrals.manage')
      and private.staff_has_permission(actor,'crm.view')
      and private.staff_has_permission(actor,'crm.manage')
  ) then
    raise exception 'Lead assignment access required.' using errcode='42501';
  end if;
  -- Only a staff member who has passed every other check may request
  -- verification. Neither a list nor a save is authorized at this point.
  if claims->>'aal'='aal1' and exists(
    select from auth.mfa_factors f where f.user_id=actor and f.status='verified'
  ) then
    raise exception 'Verify your identity to manage advocate assignments.'
      using errcode='42501', hint='office_assignment_mfa_required';
  end if;
  return actor;
end;
$$;

-- An assessment can predate the referral system or a later CRM stage change.
-- Never require a pin, a touch, an enrollment or a CRM assignee. Only the
-- assessment status is returned, never the draft contents.
create function private.office_assessment_status(p_contact_id uuid)
returns text language sql stable security definer set search_path='' as $$
  select case when bool_or(a.completed) then 'completed' when count(*)>0 then 'started' end
  from (
    select d.status='completed' as completed
    from private.vitality_assessment_drafts d where d.contact_id=p_contact_id
    union all
    select w.status='completed' as completed
    from public.workflow_records w
    where w.contact_id=p_contact_id and w.workflow_type='vitality_assessment'
  ) a;
$$;

-- Scope and privacy apply to first assignments and subsequent changes.
create function private.staff_office_contact_in_scope(p_contact_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select from public.contacts c
    where c.id=p_contact_id and c.record_kind='crm'
      and private.staff_can_access_contact(auth.uid(),c.id)
      and not exists(select from private.hhl_registrations h where h.contact_id=c.id and h.privacy_hold)
  );
$$;

create or replace function private.staff_unowned_office_lead(p_contact_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select private.staff_office_contact_in_scope(p_contact_id) and exists(
    select from public.contacts c where c.id=p_contact_id
      and (c.lifecycle_stage in ('lead','assessment_lead','webinar_lead')
        or private.office_assessment_status(c.id) is not null)
      and not exists(select from private.affiliate_lead_owners o where o.contact_id=c.id)
  );
$$;

-- 'manual' also describes contacts an advocate added directly. Only a receipt
-- from staff for this exact acquisition makes the current assignment editable.
-- A contact edit may have advanced revision since the staff receipt.
create function private.office_staff_assignment(p_contact_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('affiliate_user_id',o.affiliate_user_id,
    'advocate_name',a.new_value->>'advocate_name','revision',o.revision::text,
    'assigned_at',o.acquired_at,'assigned_by_name',a.new_value->>'assigned_by_name')
  from private.affiliate_lead_owners o
  join public.staff_access_audit a on a.staff_user_id=o.affiliate_user_id and a.created_at=o.acquired_at
    and a.action in ('affiliate_lead_assigned','affiliate_lead_reassigned')
    and a.new_value->>'contact_id'=o.contact_id::text
    and a.new_value->>'affiliate_user_id'=o.affiliate_user_id::text
    and a.new_value->>'assigned_by'=a.actor_user_id::text
  where o.contact_id=p_contact_id and o.source_surface='manual' and o.first_conversion_id is null
    and private.staff_office_contact_in_scope(o.contact_id)
    and not exists(select from private.affiliate_conversions x where x.contact_id=o.contact_id and x.state='assigned');
$$;

-- Filter before paging. Treat names and email addresses as literal text.
create function public.staff_list_assignable_affiliate_leads(p_after uuid,p_limit integer,p_search text,p_assigned boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  term text:=lower(trim(coalesce(p_search,'')));
  page_ids uuid[];
  leads jsonb;
  advocates jsonb;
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
    'current_assignment',case when p_assigned then private.office_staff_assignment(c.id) end,
    'assessment_status',private.office_assessment_status(c.id),
    'first_source',c.first_source,'referral_source',c.referral_source,'referral_source_other',c.referral_source_other,
    'sales_rep_name',c.sales_rep_name,'evidence',private.office_lead_evidence(c.id),
    'blocked_reason',case when not p_assigned and exists(select from private.affiliate_conversions x where x.contact_id=c.id)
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

-- Preserve the two-argument RPC for the published page and earlier callers.
create or replace function public.staff_list_unassigned_affiliate_leads(p_after uuid default null,p_limit integer default 25)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.staff_list_assignable_affiliate_leads(p_after,p_limit,''::text,false);
$$;

-- Both operations use the same permission, lock order, destination validation
-- and audit. A first assignment cannot silently become a reassignment.
create function private.record_staff_office_assignment(
  p_contact_id uuid,p_affiliate_user_id uuid,p_change boolean,
  p_previous_affiliate_user_id uuid,p_expected_revision bigint
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=private.require_office_assignment_staff();
  actor_name text;
  advocate text;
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

create or replace function public.staff_assign_existing_affiliate_contact(p_contact_id uuid,p_affiliate_user_id uuid)
returns jsonb language sql security definer set search_path='' as $$
  select private.record_staff_office_assignment(p_contact_id,p_affiliate_user_id,false,null,null);
$$;

create function public.staff_reassign_existing_affiliate_contact(
  p_contact_id uuid,p_affiliate_user_id uuid,p_previous_affiliate_user_id uuid,p_expected_revision bigint
) returns jsonb language sql security definer set search_path='' as $$
  select private.record_staff_office_assignment(p_contact_id,p_affiliate_user_id,true,p_previous_affiliate_user_id,p_expected_revision);
$$;

revoke all on function private.require_office_assignment_staff(), private.staff_unowned_office_lead(uuid),
  private.office_assessment_status(uuid), private.staff_office_contact_in_scope(uuid),
  private.office_staff_assignment(uuid), private.record_staff_office_assignment(uuid,uuid,boolean,uuid,bigint),
  public.staff_list_assignable_affiliate_leads(uuid,integer,text,boolean), public.staff_list_unassigned_affiliate_leads(uuid,integer),
  public.staff_assign_existing_affiliate_contact(uuid,uuid), public.staff_reassign_existing_affiliate_contact(uuid,uuid,uuid,bigint)
  from public,anon,authenticated,service_role;
grant execute on function public.staff_list_assignable_affiliate_leads(uuid,integer,text,boolean),
  public.staff_list_unassigned_affiliate_leads(uuid,integer), public.staff_assign_existing_affiliate_contact(uuid,uuid),
  public.staff_reassign_existing_affiliate_contact(uuid,uuid,uuid,bigint) to authenticated;
commit;
