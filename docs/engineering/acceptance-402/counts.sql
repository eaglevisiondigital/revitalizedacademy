-- Bind $1 to the verified Owner email. Aggregate reads only.
with actor as (
  select s.user_id, m.contact_id, p.referral_code
  from auth.users u
  join public.staff_access s on s.user_id = u.id
  join private.affiliate_memberships m on m.user_id = s.user_id
  join public.referral_profiles p on p.id = m.referral_profile_id
    and p.contact_id = m.contact_id and p.user_id = m.user_id
  where lower(u.email) = lower($1) and u.email_confirmed_at is not null
    and s.display_name = 'Dave Fowler' and s.status = 'active' and s.role = 'owner'
    and s.contact_scope = 'all' and private.staff_has_permission(s.user_id,'crm.view')
    and m.status = 'active' and m.revoked_at is null and p.status = 'active'
), clients as (
  select c.id from actor a cross join public.contacts c
  where c.lifecycle_stage = 'client' and private.staff_can_access_contact(a.user_id,c.id)
), leads as (
  select a.user_id, c.id from actor a
  join private.affiliate_lead_owners o on o.affiliate_user_id = a.user_id
  join public.contacts c on c.id = o.contact_id and c.record_kind = 'crm'
), tasks as (
  select t.id from leads l join private.affiliate_task_links k on k.contact_id = l.id
  join public.follow_up_tasks t on t.id = k.task_id and t.contact_id = l.id
  where k.created_by = l.user_id and t.created_by = l.user_id and t.assigned_to = l.user_id
    and t.journey_id is null and t.journey_step_id is null and t.journey_action_id is null
)
select now() at time zone 'UTC' as checked_utc,
  (select count(*) from actor) as active_owner_advocates,
  (select count(*) from clients) as operations_active_clients,
  (select count(*) from clients join leads using(id)) as clients_owned_in_office,
  (select count(*) from tasks) as office_follow_up_tasks,
  (select count(*) from leads) as office_my_contacts,
  (select count(*) from leads) as office_referrals_list,
  (select count(*) from public.referrals r join actor a
    on r.referrer_contact_id = a.contact_id or r.referral_code = a.referral_code) as referral_records
where (select count(*) from actor) = 1;
