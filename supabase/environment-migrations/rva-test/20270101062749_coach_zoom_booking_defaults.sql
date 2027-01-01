-- Forward change for RVA TEST. A booking takes a snapshot at scheduling time.
-- No scan of existing bookings, no change to staff link visibility or grants.
create function private.default_booking_zoom_url()
returns trigger
language plpgsql security invoker set search_path = pg_catalog
as $$
declare
  coach uuid;
  meeting text;
  video boolean := coalesce(new.format ~* '^[[:space:]]*zoom([[:space:]]*/[[:space:]]*video)?[[:space:]]*$', false);
begin
  -- Edits and reschedules (including intentional link removal) stay explicit.
  if new.status is distinct from 'scheduled'
     or (tg_op = 'UPDATE' and old.status is distinct from 'requested')
     or new.location_url ~ '[^[:space:]]' then
    return new;
  end if;

  if tg_table_name = 'coaching_sessions' then
    coach := new.coach_user_id;
    if new.appointment_id is not null and (video or nullif(trim(new.format), '') is null) then
      -- The original may predate a change of personal room. Only inherit a
      -- meeting from this client's Zoom booking with the same assigned coach.
      select a.location_url into meeting
      from public.journey_appointments a
      where a.id = new.appointment_id and a.contact_id = new.contact_id
        and a.assigned_to = coach and a.status = 'scheduled'
        and a.format ~* '^[[:space:]]*zoom([[:space:]]*/[[:space:]]*video)?[[:space:]]*$'
        and length(a.location_url) <= 1000
        and a.location_url ~* '^https://[a-z0-9-]+([.][a-z0-9-]+)+(/[^[:space:]]*)?$';
      if meeting is not null then
        new.location_url := meeting;
        return new;
      end if;
    end if;
  else
    coach := new.assigned_to;
  end if;

  if video and coach is not null then
    -- The partial unique index permits one personal row per coach. Group
    -- links and the booking operator's own room are never implicit defaults.
    select z.location_url into meeting
    from public.staff_zoom_links z
    where z.scope = 'coach' and z.user_id = coach;
    new.location_url := meeting;
  end if;
  return new;
end;
$$;
revoke all on function private.default_booking_zoom_url() from public, anon, authenticated, service_role;

-- BEFORE ensures the saved row, RETURNING and the existing notices agree.
create trigger appointment_zoom_default
  before insert or update of status on public.journey_appointments
  for each row execute function private.default_booking_zoom_url();

create trigger session_zoom_default
  before insert on public.coaching_sessions
  for each row execute function private.default_booking_zoom_url();
