-- Run after team-calendar-fixture.sql in a disposable database.
insert into auth.users(id,email,email_confirmed_at)
  values('68141214-0000-4000-8000-000000000004','delegate@example.invalid',now());
insert into public.staff_access(user_id,role,display_name,contact_scope,onboarding_status)
  values('68141214-0000-4000-8000-000000000004','coach','Calendar delegate','assigned','complete');
update public.staff_access set onboarding_status='complete' where role='coach';
update public.contacts set first_name='Calendar',last_name='Member' where id=current_setting('calendar.member_id')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
do $$
declare
  person uuid:=current_setting('calendar.member_id')::uuid;
  manager uuid:='68141214-0000-4000-8000-000000000001';
  coach uuid:='68141214-0000-4000-8000-000000000002';
  member uuid:='68141214-0000-4000-8000-000000000003';
  delegate uuid:='68141214-0000-4000-8000-000000000004';
  session_id uuid;
  membership uuid;
  journey uuid;
  version timestamptz;
  slot timestamptz:=now()+interval '2 days';
  shared jsonb;
begin
  perform set_config('request.jwt.claim.sub',coach::text,true);
  select membership_id into strict membership from public.client_access where contact_id=person;
  session_id:=public.schedule_calendar_appointment(coach,slot,slot+interval '30 minutes','UTC',
    'coaching_session','Phone',null,person,null,null,null);
  select updated_at into strict version from public.admin_team_calendar where item_id=session_id;
  perform public.edit_calendar_appointment('coaching_session',session_id,version,slot,slot+interval '30 minutes','UTC',
    'Zoom / video','https://example.invalid/never-share');
  begin
    perform public.edit_calendar_appointment('coaching_session',session_id,version,slot,slot+interval '1 hour','UTC','Phone',null);
    raise exception 'stale calendar edit accepted';
  exception when sqlstate 'PT409' then null; end;
  select updated_at into strict version from public.admin_team_calendar where item_id=session_id;
  perform public.edit_calendar_appointment('coaching_session',session_id,version,slot+interval '1 hour',slot+interval '90 minutes',
    'UTC','Zoom / video','https://example.invalid/never-share');
  if not exists(select from public.coaching_sessions where id=session_id and scheduled_start=slot+interval '1 hour'
    and location_url='https://example.invalid/never-share' and contact_id=person and membership_id=membership)
    then raise exception 'session was not updated in place'; end if;
  journey:=public.schedule_calendar_appointment(coach,slot,slot+interval '30 minutes','UTC','consultation','Phone',null,person,null,null,null);
  select updated_at into strict version from public.admin_team_calendar where item_id=journey;
  perform public.edit_calendar_appointment('journey_appointment',journey,version,slot,slot+interval '20 minutes','UTC','In person',null);
  if not exists(select from public.journey_appointments where id=journey and format='In person' and scheduled_end=slot+interval '20 minutes')
    then raise exception 'journey booking missing'; end if;
  begin
    perform public.set_coach_team_share(coach,delegate,true);
    raise exception 'non-manager shared client data';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',delegate::text,true);
  if public.shared_coach_teams(slot,slot+interval '2 hours')->'teams'<>'[]'::jsonb then raise exception 'share before grant'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.set_coach_team_share(coach,delegate,true);
  perform set_config('request.jwt.claim.sub',delegate::text,true);
  shared:=public.shared_coach_teams(slot,slot+interval '2 hours');
  if shared#>>'{teams,0,roster,0}' is distinct from 'Calendar Member' or jsonb_array_length(shared#>'{teams,0,appointments}')<>2
      or shared::text like '%never-share%' or shared::text like '%'||person::text||'%'
      or private.staff_can_access_contact(delegate,person) then raise exception 'unexpected delegated fields or scope %',shared; end if;
  begin
    perform public.edit_calendar_appointment('journey_appointment',journey,version,slot,slot+interval '20 minutes','UTC','Phone',null);
    raise exception 'delegate edited client';
  exception when insufficient_privilege then null; end;
  begin
    perform public.switch_primary_coach(person,membership,coach,delegate);
    raise exception 'delegate reassigned client';
  exception when insufficient_privilege then null; end;
  begin
    update public.client_memberships set assigned_coach_id=delegate where id=membership;
    if found then raise exception 'direct client reassignment bypassed command'; end if;
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',member::text,true);
  begin
    perform public.shared_coach_teams(slot,slot+interval '2 hours');
    raise exception 'member saw teams';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.set_coach_team_share(coach,delegate,false);
  perform set_config('request.jwt.claim.sub',delegate::text,true);
  if public.shared_coach_teams(slot,slot+interval '2 hours')->'teams'<>'[]'::jsonb then raise exception 'revoked delegate saw team'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.switch_primary_coach(person,membership,coach,delegate);
  if not exists(select from public.contacts where id=person and assigned_to=delegate)
    or not exists(select from public.client_coach_assignments where contact_id=person and coach_user_id=delegate and status='active')
    or exists(select from public.client_coach_assignments where contact_id=person and coach_user_id=coach and status='active')
    then raise exception 'primary coach sync failed'; end if;
  begin
    perform public.switch_primary_coach(person,membership,coach,manager);
    raise exception 'stale reassignment accepted';
  exception when sqlstate 'PT409' then null; end;
end;
$$;
rollback;
