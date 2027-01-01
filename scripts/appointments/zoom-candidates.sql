-- The calendar view hides the appointment after conversion. Read both sources.
-- Standalone sessions have their own group. Never join on client and time alone.
with bookings as (
  select 'appointment'::text kind, a.id, a.id parent_id, a.contact_id, a.assigned_to coach,
         a.scheduled_start, a.status, a.updated_at, a.location_url,
         a.format ~* '^[[:space:]]*zoom([[:space:]]*/[[:space:]]*video)?[[:space:]]*$' video
  from public.journey_appointments a
  union all
  select case when s.appointment_id is null then 'standalone' else 'linked' end,
         s.id, s.appointment_id, s.contact_id, s.coach_user_id,
         s.scheduled_start, s.status, s.updated_at, s.location_url,
         coalesce(nullif(btrim(s.format), ''), a.format)
           ~* '^[[:space:]]*zoom([[:space:]]*/[[:space:]]*video)?[[:space:]]*$'
  from public.coaching_sessions s
  left join public.journey_appointments a on a.id = s.appointment_id
  where s.status <> 'cancelled'
), rooms as (
  select b.*, z.location_url room,
         (b.location_url is null or b.location_url !~ '[^[:space:]]') as blank,
         coalesce(b.video, false) and b.status = 'scheduled' and
           b.scheduled_start is not null and isfinite(b.scheduled_start) as scheduled_zoom
  from bookings b
  left join public.staff_zoom_links z on z.user_id = b.coach and z.scope = 'coach'
), classified as (
  select *,
    case
      when coach is null or room is null then 'no_room'
      when count(*) filter (where kind = 'linked') over booking > 1
        or (kind = 'linked' and count(*) filter (where kind = 'appointment') over booking <> 1)
        or not bool_and(scheduled_zoom and coach is not null) over booking
        or min(coach::text) over booking <> max(coach::text) over booking
        or min(contact_id::text) over booking <> max(contact_id::text) over booking
        or not bool_and(blank or location_url is not distinct from room) over booking
        then 'review'
      else 'eligible'
    end disposition
  from rooms
  window booking as (partition by parent_id is null, coalesce(parent_id,id))
)
select kind, id, parent_id, contact_id, coach, scheduled_start, updated_at,
       location_url as prior_url, room, disposition
from classified where blank and scheduled_zoom
