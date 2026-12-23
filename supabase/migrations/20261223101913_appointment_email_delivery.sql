-- Reuse delivery preferences, quiet hours and the normal worker. A partner gets
-- an independent provider idempotency key, never a member notification or login.
begin;

alter table public.notification_delivery_jobs
  add column appointment_copy_of uuid unique references public.notification_delivery_jobs(id) on delete cascade,
  drop constraint notification_delivery_recipient_kind,
  add constraint notification_delivery_recipient_kind check (
    case when appointment_copy_of is null then
      (notification_id is not null and user_id is not null)
      or signer_invitation_id is not null or client_agreement_id is not null
    else
      notification_id is null and user_id is not null and contact_id is not null
      and channel = 'email' and recipient is not null
      and signer_invitation_id is null and client_agreement_id is null
    end
  );

-- The delivery dashboard can have a wider audience than the contact record.
create policy appointment_copy_private on public.notification_delivery_jobs
  as restrictive for all to authenticated
  using (appointment_copy_of is null) with check (appointment_copy_of is null);

-- Capture the association at enqueue time. Adding an address later can copy
-- a pending email without trusting mutable member notification fields again.
create table private.appointment_email_sources (
  job_id uuid primary key references public.notification_delivery_jobs(id) on delete cascade,
  item_type text not null,
  item_id uuid not null,
  foreign key (item_type,item_id) references private.calendar_details(item_type,item_id) on delete cascade
);
create index appointment_email_item on private.appointment_email_sources(item_type,item_id);
alter table private.appointment_email_sources enable row level security;
revoke all on private.appointment_email_sources from public,anon,authenticated,service_role;

create function private.queue_appointment_copy(p_job uuid, p_address text)
returns void language sql set search_path = pg_catalog as $$
  insert into public.notification_delivery_jobs as copy
    (appointment_copy_of,user_id,contact_id,channel,provider,recipient,subject,body,scheduled_for)
  select j.id,j.user_id,j.contact_id,'email',j.provider,p_address,j.subject,j.body,j.scheduled_for
  from public.notification_delivery_jobs j
  where j.id = p_job and j.status = 'queued' and p_address <> lower(trim(j.recipient))
  on conflict (appointment_copy_of) do update set
    recipient = excluded.recipient, status = 'queued', updated_at = now()
    where copy.status = 'cancelled' and copy.attempt_count = 0;
$$;

create function private.copy_appointment_email()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  item private.calendar_details%rowtype;
begin
  select d.* into item
  from public.member_notifications n
  join private.calendar_details d on d.item_id = n.source_id and d.contact_id = n.contact_id
  where n.id = new.notification_id and n.user_id = new.user_id and n.contact_id = new.contact_id
    and (
      (d.item_type = 'journey_appointment' and (
        (n.notification_type = 'appointment_scheduled' and n.source_type = 'appointment')
        or (n.notification_type = 'appointment_reminder' and n.source_type in ('journey_appointment_24h','journey_appointment_2h'))
      ))
      or (d.item_type = 'coaching_session' and n.notification_type = 'coaching_reminder'
        and n.source_type in ('coaching_session_24h','coaching_session_2h'))
    ) for share of d;
  if found then
    insert into private.appointment_email_sources values(new.id,item.item_type,item.item_id);
    if item.secondary_email is not null then
      perform private.queue_appointment_copy(new.id,item.secondary_email);
    end if;
  end if;
  return new;
end;
$$;

create trigger copy_appointment_email after insert on public.notification_delivery_jobs
for each row when (new.notification_id is not null and new.channel = 'email' and new.status = 'queued'
  and new.signer_invitation_id is null and new.client_agreement_id is null)
execute function private.copy_appointment_email();

-- Retire the previous time's notification keys before the existing scheduled
-- trigger runs. Its normal INSERT can now deliver the replacement time to both
-- addresses. Preserve completed delivery history and leave other dates alone.
create function private.retire_appointment_notices()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  with retired as (
    update public.member_notifications
    set status = 'dismissed', source_id = null, link_url = null
    where source_id = old.id and contact_id = old.contact_id and (
      (tg_table_name = 'journey_appointments' and source_type in ('appointment','journey_appointment_24h','journey_appointment_2h'))
      or (tg_table_name = 'coaching_sessions' and source_type in ('coaching_session_24h','coaching_session_2h'))
    )
    returning id
  ), obsolete as (
    select j.id from public.notification_delivery_jobs j join retired r on j.notification_id = r.id
  )
  update public.notification_delivery_jobs
    set status = 'cancelled', updated_at = now()
    where status in ('queued','blocked','failed')
      and (id in (select id from obsolete) or appointment_copy_of in (select id from obsolete));
  return new;
end;
$$;

create trigger retire_appointment_notices before update on public.journey_appointments
for each row when (old.status = 'scheduled' and
  (old.scheduled_start, old.status, old.time_zone, old.contact_id) is distinct from
  (new.scheduled_start, new.status, new.time_zone, new.contact_id))
execute function private.retire_appointment_notices();
create trigger retire_coaching_notices before update on public.coaching_sessions
for each row when (old.status = 'scheduled' and
  (old.scheduled_start, old.status, old.contact_id) is distinct from
  (new.scheduled_start, new.status, new.contact_id))
execute function private.retire_appointment_notices();

-- Correcting only the address must not send to the former recipient.
create function private.update_appointment_recipient()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  update public.notification_delivery_jobs partner
  set status = 'cancelled', updated_at = now()
  from private.appointment_email_sources src
  where partner.appointment_copy_of = src.job_id and partner.status in ('queued','failed','blocked')
    and src.item_id = old.item_id and src.item_type = old.item_type;
  if new.secondary_email is not null then
    perform private.queue_appointment_copy(src.job_id,new.secondary_email)
    from private.appointment_email_sources src
    where src.item_id = new.item_id and src.item_type = new.item_type;
  end if;
  return new;
end;
$$;
create trigger update_appointment_recipient after update of secondary_email on private.calendar_details
for each row when (old.secondary_email is distinct from new.secondary_email)
execute function private.update_appointment_recipient();

revoke all on function private.queue_appointment_copy(uuid,text), private.copy_appointment_email(), private.retire_appointment_notices(),
  private.update_appointment_recipient() from public, anon, authenticated, service_role;
commit;
