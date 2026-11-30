-- Preview review SQL. Requires the existing Health Advocate Office schema.
begin;

-- These are historical intake events. Staff assignment and current membership
-- eligibility do not alter who originally brought in a contact.
create function private.advocate_lead_origins(p_contact_ids uuid[] default null)
returns table (
  contact_id uuid,
  advocate_id uuid,
  brought_in_at timestamptz,
  intake_type text
)
language sql stable security invoker
set search_path = ''
as $$
  select distinct on (origin.contact_id)
    origin.contact_id, origin.advocate_id, origin.brought_in_at, origin.intake_type
  from (
    select c.contact_id, c.affiliate_user_id as advocate_id, c.created_at as brought_in_at,
      'tracked_link'::text as intake_type
    from private.affiliate_conversions c
    join private.affiliate_form_pins p on p.id = c.form_pin_id
      and p.affiliate_user_id = c.affiliate_user_id
      and p.source_surface = c.source_surface
    join private.affiliate_touches t on t.id = p.touch_id
      and t.affiliate_user_id = c.affiliate_user_id
    where c.state = 'assigned'
      and (p_contact_ids is null or c.contact_id = any(p_contact_ids))
    union all
    select c.id, r.user_id, r.created_at, 'office'::text
    from private.affiliate_request_receipts r
    join public.contacts c on c.id::text = r.result->>'id'
    where r.action = 'contacts.create'
      and (p_contact_ids is null or c.id = any(p_contact_ids))
  ) origin
  order by origin.contact_id, origin.brought_in_at, origin.intake_type, origin.advocate_id;
$$;
revoke all on function private.advocate_lead_origins(uuid[]) from public, anon, authenticated;

-- Reuse the same staff/contact gate as staff_affiliate_contact_assignment.
create function private.staff_advocate_attribution(p_contact_ids uuid[])
returns table (contact_id uuid, advocate_name text)
language plpgsql stable security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not private.active_staff_session()
    or not private.staff_has_permission(actor, 'crm.view') then
    raise exception 'Staff contact access required' using errcode = '42501';
  end if;
  if p_contact_ids is null or cardinality(p_contact_ids) > 100 then
    raise exception 'Provide up to 100 contact IDs' using errcode = '22023';
  end if;
  return query
    select c.id, coalesce(nullif(btrim(r.display_name), ''), 'Health Advocate')
    from (
      select distinct id from unnest(p_contact_ids) requested(id)
      where private.staff_can_access_contact(actor, id)
    ) allowed
    join public.contacts c on c.id = allowed.id and c.record_kind = 'crm'
    join private.advocate_lead_origins(p_contact_ids) o on o.contact_id = c.id
    left join private.affiliate_memberships m on m.user_id = o.advocate_id
    left join public.referral_profiles r on r.id = m.referral_profile_id and r.user_id = o.advocate_id;
end;
$$;

-- The Referrals report uses its existing permission and every contact's CRM
-- scope. The response contains the same contact names and links scoped staff
-- can already open from People, and no private notes or request receipts.
create function private.staff_advocate_lead_page(
  p_start date, p_end date, p_before_at timestamptz, p_before_id uuid
)
returns table (
  contact_id uuid, first_name text, last_name text, advocate_key text,
  advocate_name text, brought_in_at timestamptz, intake_type text
)
language plpgsql stable security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not private.active_staff_session()
    or not private.staff_has_permission(actor, 'referrals.manage')
    or not private.staff_has_permission(actor, 'crm.view') then
    raise exception 'Staff referrals access required' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start
    or not isfinite(p_start) or not isfinite(p_end)
    or (p_before_at is null) <> (p_before_id is null) then
    raise exception 'Invalid reporting range or cursor' using errcode = '22023';
  end if;
  return query
    select c.id, c.first_name, c.last_name,
      encode(sha256(convert_to('advocate-report:' || o.advocate_id::text, 'UTF8')), 'hex'),
      coalesce(nullif(btrim(r.display_name), ''), 'Health Advocate'),
      o.brought_in_at, o.intake_type
    from private.advocate_lead_origins() o
    join public.contacts c on c.id = o.contact_id and c.record_kind = 'crm'
    left join private.affiliate_memberships m on m.user_id = o.advocate_id
    left join public.referral_profiles r on r.id = m.referral_profile_id and r.user_id = o.advocate_id
    where o.brought_in_at >= p_start::timestamp at time zone 'America/Chicago'
      and o.brought_in_at < (p_end::timestamp + interval '1 day') at time zone 'America/Chicago'
      and (p_before_at is null or (o.brought_in_at, c.id) < (p_before_at, p_before_id))
      and private.staff_can_access_contact(actor, c.id)
    order by o.brought_in_at desc, c.id desc
    limit 250;
end;
$$;

create function public.staff_advocate_attribution(p_contact_ids uuid[])
returns table (contact_id uuid, advocate_name text)
language sql stable security invoker
set search_path = ''
as $$
  select * from private.staff_advocate_attribution(p_contact_ids);
$$;

create function public.staff_advocate_lead_page(
  p_start date, p_end date, p_before_at timestamptz default null, p_before_id uuid default null
)
returns table (
  contact_id uuid, first_name text, last_name text, advocate_key text,
  advocate_name text, brought_in_at timestamptz, intake_type text
)
language sql stable security invoker
set search_path = ''
as $$
  select * from private.staff_advocate_lead_page(p_start, p_end, p_before_at, p_before_id);
$$;

revoke all on function private.staff_advocate_attribution(uuid[]) from public, anon, authenticated;
revoke all on function private.staff_advocate_lead_page(date, date, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.staff_advocate_attribution(uuid[]) from public, anon, authenticated;
revoke all on function public.staff_advocate_lead_page(date, date, timestamptz, uuid) from public, anon, authenticated;
grant execute on function private.staff_advocate_attribution(uuid[]) to authenticated;
grant execute on function private.staff_advocate_lead_page(date, date, timestamptz, uuid) to authenticated;
grant execute on function public.staff_advocate_attribution(uuid[]) to authenticated;
grant execute on function public.staff_advocate_lead_page(date, date, timestamptz, uuid) to authenticated;

commit;
