-- Read-only. Execute only through a connection scoped to ferlxtisjxdvkjkgkqiy.
-- Returns fixture configuration booleans and counts without IDs or secrets.
with expected(email) as (
  values
    ('rva-r4-2-staff@example.invalid'),
    ('rva-r4-2-advocate@example.invalid'),
    ('rva-r4-2-client@example.invalid'),
    ('rva-r4-2-multi@example.invalid'),
    ('rva-r4-2-mfa@example.invalid'),
    ('rva-r4-office-incident@example.invalid'),
    ('rva-r4-office-control@example.invalid')
)
select
  e.email,
  count(u.id) as auth_matches,
  bool_or(u.email_confirmed_at is not null) filter (where u.id is not null) as confirmed,
  count(u.id) filter (where exists (
    select 1 from auth.mfa_factors f
    where f.user_id = u.id and f.factor_type = 'totp' and f.status = 'verified'
  )) as verified_totp_users
from expected e
left join auth.users u on lower(u.email) = e.email
group by e.email
order by e.email;

select
  to_regclass('public.member_lesson_workspace') is not null as lesson_workspace_relation,
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like '%lesson_workspace%'
  ) as lesson_workspace_routine,
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'affiliate_friday_operation'
  ) as office_operation_rpc,
  to_regclass('private.affiliate_memberships') is not null as office_membership_relation,
  (select count(*) from public.learning_courses where title = 'R4-2 Preview Course') as sample_course_matches,
  (select count(*) from public.learning_courses where title ilike '%Holistic Clarity%') as holistic_clarity_matches;
