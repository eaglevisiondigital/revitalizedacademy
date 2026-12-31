-- A wake-up is not a staff session. Only the database scheduler can mint
-- the short-lived ticket. No recipient, body or reusable secret goes into cron.
begin;

create table private.notification_dispatch_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  cutover timestamptz,
  project_ref text check (project_ref ~ '^[a-z]{20}$'),
  check (not enabled or (cutover is not null and project_ref is not null))
);
insert into private.notification_dispatch_settings default values;
create table private.notification_dispatch_tickets (
  id uuid primary key default gen_random_uuid(),
  expires_at timestamptz not null
);
create table private.notification_dispatch_leases (
  job_id uuid primary key references public.notification_delivery_jobs(id) on delete cascade,
  lease_id uuid not null,
  first_attempt_at timestamptz not null default now()
);
alter table private.notification_dispatch_settings enable row level security;
alter table private.notification_dispatch_tickets enable row level security;
alter table private.notification_dispatch_leases enable row level security;
revoke all on private.notification_dispatch_settings, private.notification_dispatch_tickets,
  private.notification_dispatch_leases from public, anon, authenticated, service_role;

-- Enabling or resuming always needs a new explicit, non-retroactive cutover.
create function private.notification_dispatch_policy() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.enabled and (tg_op='INSERT' or not old.enabled or old.cutover is distinct from new.cutover
      or old.project_ref is distinct from new.project_ref)
    and (new.cutover is null or new.cutover < statement_timestamp())
  then raise exception 'A new notification cutover is required'; end if;
  delete from private.notification_dispatch_tickets;
  return new;
end $$;
create trigger notification_dispatch_policy before insert or update on private.notification_dispatch_settings
for each row execute function private.notification_dispatch_policy();

-- A retry can only reclaim an existing scheduler lease. Never claim a staff
-- operation, a private enrollment/signature link, a previously attempted
-- backlog item, or a recipient whose verified account address has changed.
create view private.notification_dispatch_due with (security_invoker=true) as
select d.id, d.scheduled_for
from public.notification_delivery_jobs d
join public.member_notifications n on n.id=d.notification_id and n.user_id=d.user_id
join auth.users u on u.id=d.user_id and u.email_confirmed_at is not null
  and lower(trim(u.email))=lower(trim(d.recipient))
join private.notification_dispatch_settings cfg on cfg.singleton and cfg.enabled
left join private.notification_dispatch_leases l on l.job_id=d.id
where d.created_at>=cfg.cutover and n.created_at>=cfg.cutover
  and d.channel='email' and d.provider='resend' and d.scheduled_for<=now()
  and d.signer_invitation_id is null and d.client_agreement_id is null
  and d.provider_message_id is null and d.sent_at is null
  and ((d.status='queued' and d.attempt_count=0 and l.job_id is null)
    or (d.status='processing' and d.last_attempt_at<now()-interval '2 minutes'
      and l.first_attempt_at>now()-interval '23 hours' and d.attempt_count<3));
revoke all on private.notification_dispatch_due from public, anon, authenticated, service_role;

create function private.claim_notification_batch(p_ticket uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j record; lease uuid; batch jsonb:='[]';
begin
  delete from private.notification_dispatch_tickets where id=p_ticket and expires_at>clock_timestamp();
  if not found then raise exception 'Notification wake unavailable' using errcode='42501'; end if;
  for j in
    select d.id,d.recipient,d.subject,d.body from public.notification_delivery_jobs d
    join private.notification_dispatch_due due on due.id=d.id
    order by due.scheduled_for,d.id limit 5 for update of d skip locked
  loop
    lease:=gen_random_uuid();
    insert into private.notification_dispatch_leases(job_id,lease_id) values(j.id,lease)
      on conflict(job_id) do update set lease_id=excluded.lease_id;
    update public.notification_delivery_jobs set status='processing',attempt_count=attempt_count+1,
      last_attempt_at=now(),updated_at=now() where id=j.id;
    batch:=batch||jsonb_build_array(to_jsonb(j)||jsonb_build_object('lease_id',lease));
  end loop;
  return batch;
end $$;

create function private.finish_notification_delivery(p_job uuid,p_lease uuid,p_message text)
returns boolean language plpgsql security definer set search_path='' as $$
declare accepted boolean:=nullif(trim(p_message),'') is not null;
begin
  perform 1 from public.notification_delivery_jobs d where d.id=p_job and d.status='processing'
    and d.channel='email' and d.client_agreement_id is null and d.signer_invitation_id is null for update;
  if not found then return false; end if;
  delete from private.notification_dispatch_leases where job_id=p_job and lease_id=p_lease;
  if not found then return false; end if;
  update public.notification_delivery_jobs set status=case when accepted then 'sent' else 'failed' end,
    sent_at=case when accepted then now() end, provider_message_id=case when accepted then p_message end,
    error_message=case when not accepted then 'Notification provider acceptance not confirmed' end,
    updated_at=now() where id=p_job;
  return true;
end $$;

create function public.claim_notification_batch(p_ticket uuid) returns jsonb
language sql security invoker set search_path='' as $$ select private.claim_notification_batch(p_ticket) $$;
create function public.finish_notification_delivery(p_job uuid,p_lease uuid,p_message text) returns boolean
language sql security invoker set search_path='' as $$ select private.finish_notification_delivery(p_job,p_lease,p_message) $$;
revoke all on function private.claim_notification_batch(uuid), private.finish_notification_delivery(uuid,uuid,text),
  public.claim_notification_batch(uuid), public.finish_notification_delivery(uuid,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function private.claim_notification_batch(uuid), private.finish_notification_delivery(uuid,uuid,text),
  public.claim_notification_batch(uuid), public.finish_notification_delivery(uuid,uuid,text) to service_role;

-- Transport boundary. pg_net sends only after commit. The function itself
-- validates the ticket by consuming it through the service-only claim RPC.
create function private.wake_notification_dispatcher(p_project text,p_ticket uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform net.http_post(
    url:='https://'||p_project||'.supabase.co/functions/v1/notification-delivery',
    headers:='{"Content-Type":"application/json"}'::jsonb,
    body:=jsonb_build_object('action','scheduled','ticket',p_ticket),
    timeout_milliseconds:=30000
  );
end $$;

create function private.notification_dispatch_tick() returns void
language plpgsql security invoker set search_path='' as $$
declare project text; ticket uuid;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('rva-notification-dispatch',0)) then return; end if;
  select project_ref into project from private.notification_dispatch_settings
    where singleton and enabled and cutover<=now() for share;
  if not found then return; end if;
  delete from private.notification_dispatch_tickets where expires_at<=now();
  -- Lost provider responses require review after the bounded retry window.
  update public.notification_delivery_jobs d set status='failed',
    error_message='Delivery outcome requires review', updated_at=now()
  from private.notification_dispatch_leases l where l.job_id=d.id and d.status='processing'
    and d.last_attempt_at<now()-interval '2 minutes'
    and (d.attempt_count>=3 or l.first_attempt_at<=now()-interval '23 hours');
  if exists(select from private.notification_dispatch_tickets)
     or not exists(select from private.notification_dispatch_due) then return; end if;
  insert into private.notification_dispatch_tickets(expires_at)
    values(clock_timestamp()+interval '50 seconds') returning id into ticket;
  perform private.wake_notification_dispatcher(project,ticket);
end $$;
revoke all on function private.notification_dispatch_policy(),private.wake_notification_dispatcher(text,uuid),
  private.notification_dispatch_tick() from public, anon, authenticated, service_role;

-- An explicit DBA call is required to install the timer. No extensions are
-- installed or changed by this migration. The timer itself cannot enable mail.
create function private.install_notification_schedule() returns bigint
language plpgsql security invoker set search_path='' as $$
begin
  if exists(select from cron.job where jobname='rva-notification-delivery') then
    raise exception 'Notification schedule already exists';
  end if;
  return cron.schedule('rva-notification-delivery','* * * * *','select private.notification_dispatch_tick()');
end $$;
revoke all on function private.install_notification_schedule() from public, anon, authenticated, service_role;
commit;
