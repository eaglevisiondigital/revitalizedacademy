-- READ ONLY. TEST ferlxtisjxdvkjkgkqiy only. Run after an isolated D1 walk.
-- Replace the four NULLs with firstBooking UUIDs from this run's receipt.
-- The series count must be four, with 13 cancelled occurrences. A moved
-- occurrence can also leave a retired original and an additional copy.
with wanted(first_booking) as (
 values (null::uuid), (null::uuid), (null::uuid), (null::uuid)
), fixture as (
 select d.series_id from wanted w join private.calendar_details d
   on d.item_id=w.first_booking and d.item_type='journey_appointment' and d.occurrence_number=1
 join public.contacts c on c.id=d.contact_id
 where lower(c.email) like '%@example.invalid' and d.series_id is not null
), slots as (
 select d.*,j.status from fixture f join private.calendar_details d using(series_id)
 join public.journey_appointments j on j.id=d.item_id and j.contact_id=d.contact_id
 where d.item_type='journey_appointment' and j.appointment_type='consultation' and j.provider='team_calendar'
), pairs as (
 select s.frequency,s.item_id,s.status as appointment_status,j.id as source_job,p.id as copy_job,
   (s.secondary_email is not null) as expects_copy,
   (p.recipient=s.secondary_email and p.recipient='rva-460-partner@example.invalid' and
    p.contact_id=j.contact_id and p.user_id=j.user_id and p.channel=j.channel and
    p.subject is not distinct from j.subject and p.body is not distinct from j.body and
    p.scheduled_for is not distinct from j.scheduled_for) as exact_copy,
   (lower(j.recipient) like '%@example.invalid' and j.status='cancelled' and j.attempt_count=0 and
    (p.id is null or (p.status='cancelled' and p.attempt_count=0))) as retired_without_attempt
 from slots s left join private.appointment_email_sources src on src.item_id=s.item_id and src.item_type=s.item_type
 left join public.notification_delivery_jobs j on j.id=src.job_id and j.channel='email'
 left join public.notification_delivery_jobs p on p.appointment_copy_of=j.id
)
select now() as checked,(select count(distinct series_id) from fixture) as series,
 count(distinct item_id) as appointments,
 count(distinct item_id) filter(where appointment_status='cancelled') as cancelled,
 count(distinct item_id) filter(where source_job is not null) as appointments_with_email,
 count(source_job) as originals,count(copy_job) as copies,
 count(*) filter(where expects_copy and exact_copy is true) as matched_copies,
 count(*) filter(where expects_copy and exact_copy is not true) as unmatched,
 count(*) filter(where not expects_copy and copy_job is not null) as unexpected,
 count(*) filter(where retired_without_attempt is not true) as unresolved_or_attempted
from pairs;
