-- Follow 20270102001149. Replace only the staff read. Leave Office authority,
-- initial assignment and reassignment checks unchanged.
begin;

create or replace function public.staff_list_assignable_affiliate_leads(p_after uuid,p_limit integer,p_search text,p_assigned boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  term text:=lower(trim(coalesce(p_search,'')));
  page_ids uuid[];
  leads jsonb;
  advocates jsonb;
  unavailable jsonb;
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

  -- The header counts active referral profiles. An Office membership is
  -- a separate grant. A manually recorded referrer is not a profile.
  with profiles as materialized (
    select rp.user_id,rp.referral_code,
      coalesce(nullif(trim(rp.display_name),''),
        nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''),rp.referral_code) as display_name,
      case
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
      filter(where p.reason is not null)
    into advocates,unavailable from profiles p;

  return jsonb_build_object('items',coalesce(leads,'[]'::jsonb),'advocates',coalesce(advocates,'[]'::jsonb),
    'unavailable_advocates',coalesce(unavailable,'[]'::jsonb),
    'next_cursor',case when cardinality(page_ids)>p_limit then page_ids[p_limit] end);
end;
$$;

revoke all on function public.staff_list_assignable_affiliate_leads(uuid,integer,text,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.staff_list_assignable_affiliate_leads(uuid,integer,text,boolean)
  to authenticated;
commit;
