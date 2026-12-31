'use strict';
// Emit SQL only. The operator must select the approved TEST project explicitly.
// No public tables, auth accounts, Vault secrets or HTTP calls are used.
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const read = file => readFileSync(resolve(__dirname, '../..', file), 'utf8');
const migration = read('supabase/migrations/20261231170207_scheduled_notification_delivery.sql');
const baseline = read('supabase/baselines/2026-09-26/schema.sql');
const schema = 'rva_mail_test_31170207';
const internal = schema + '_worker';
const job = 'rva-test-31170207-notification-delivery';
const project = 'ferlxtisjxdvkjkgkqiy';
const isolate = sql => sql.replaceAll('private.', internal + '.').replaceAll('public.', schema + '.')
  .replaceAll('auth.', schema + '.').replaceAll('rva-notification-delivery', job);
function trigger(name) {
  const start = baseline.indexOf('CREATE OR REPLACE FUNCTION private.' + name + '(');
  const end = baseline.indexOf('$function$\n;', start);
  if (start < 0 || end < 0) throw Error('Missing baseline trigger ' + name);
  return isolate(baseline.slice(start, end) + '$function$\n;')
    .replace(/SET search_path TO [^\n]+/, "SET search_path TO 'pg_catalog'");
}
// A test worker captures the entire synthetic email. The production lease
// and finish functions still decide whether any row qualifies and completes.
const mailbox = `
create function private.wake_notification_dispatcher(p_project text,p_ticket uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare msg jsonb; receipt uuid; batch jsonb;
begin
  if p_project is distinct from '${project}' then raise exception 'Wrong test target'; end if;
  batch:=public.claim_notification_batch(p_ticket);
  if jsonb_array_length(batch)<>1 then raise exception 'Expected exactly one eligible job'; end if;
  msg:=batch->0;
  insert into public.simulated_mailbox(job_id,recipient,subject,body)
    values((msg->>'id')::uuid,msg->>'recipient',msg->>'subject',msg->>'body') returning id into receipt;
  if not public.finish_notification_delivery((msg->>'id')::uuid,(msg->>'lease_id')::uuid,'simulated:'||receipt)
    then raise exception 'Acknowledgment failed'; end if;
end $$;
`;
const start = migration.indexOf('create function private.wake_notification_dispatcher');
const end = migration.indexOf('create function private.notification_dispatch_tick');
if (start < 0 || end < start) throw Error('Transport boundary changed');
const worker = isolate((migration.slice(0, start) + mailbox + migration.slice(end))
  .replace(/^begin;$/m, '').replace(/^commit;$/m, ''));
const setup = `-- TEST ONLY ${project}. Simulated, network-free mailbox.
begin;
create schema ${schema};
create schema ${internal};
revoke all on schema ${schema}, ${internal} from public, anon, authenticated, service_role;
` + isolate(`
create table public.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz);
create table public.contacts(id uuid primary key default gen_random_uuid(),phone text);
create table public.contact_sms_preferences(contact_id uuid,status text);
create table public.client_access(contact_id uuid,user_id uuid);
create table public.agreement_templates(id uuid primary key default gen_random_uuid(),name text);
create table public.client_agreements(id uuid primary key default gen_random_uuid(),contact_id uuid,agreement_template_id uuid,status text);
create table public.notification_preferences(user_id uuid primary key,email_messages boolean,sms_messages boolean,
  email_coaching_reminders boolean,sms_coaching_reminders boolean,email_program_updates boolean,sms_program_updates boolean,
  email_billing_alerts boolean,sms_billing_alerts boolean,quiet_hours_enabled boolean,quiet_hours_start time,quiet_hours_end time,time_zone text);
create table public.member_notifications(id uuid primary key default gen_random_uuid(),user_id uuid,contact_id uuid,
  notification_type text,title text,body text,status text,source_type text,source_id uuid,created_at timestamptz default clock_timestamp());
create unique index synthetic_events on public.member_notifications(user_id,notification_type,source_type,source_id)
  where source_id is not null;
create table public.notification_delivery_jobs(id uuid primary key default gen_random_uuid(),notification_id uuid,
  user_id uuid,contact_id uuid,channel text,provider text,recipient text,subject text,body text,status text,block_reason text,
  scheduled_for timestamptz,attempt_count int default 0,last_attempt_at timestamptz,provider_message_id text,error_message text,
  sent_at timestamptz,created_at timestamptz default clock_timestamp(),updated_at timestamptz default clock_timestamp(),
  client_agreement_id uuid,signer_invitation_id uuid,unique(notification_id,channel));
create table public.simulated_mailbox(id uuid primary key default gen_random_uuid(),job_id uuid unique not null,
  recipient text not null check(recipient='member@example.invalid'),subject text not null check(subject='Agreement completed'),
  body text not null check(body='Synthetic TEST contract'),received_at timestamptz default clock_timestamp());
`) + ['notification_scheduled_for', 'queue_notification_delivery', 'notify_client_agreement_status'].map(trigger).join('\n') +
isolate(`
create trigger queue_notification_delivery_trigger after insert on public.member_notifications
  for each row execute function private.queue_notification_delivery();
create trigger notify_client_agreement_status_trigger after insert or update of status on public.client_agreements
  for each row execute function private.notify_client_agreement_status();
`) + worker + isolate(`
update private.notification_dispatch_settings set enabled=true, cutover=statement_timestamp(), project_ref='${project}';
insert into public.users(email,email_confirmed_at) values('member@example.invalid',now());
insert into public.contacts(phone) values(null);
insert into public.client_access select c.id,u.id from public.contacts c cross join public.users u;
insert into public.agreement_templates(name) values('Synthetic TEST contract');
insert into public.client_agreements(contact_id,agreement_template_id,status)
  select c.id,t.id,'not_sent' from public.contacts c cross join public.agreement_templates t;
update public.client_agreements set status='signed';
-- Install only the namespaced TEST timer. No manual invocation of the worker.
select private.install_notification_schedule() as schedule_id;
select n.notification_type,d.status,d.attempt_count,d.created_at from public.notification_delivery_jobs d
  join public.member_notifications n on n.id=d.notification_id;
commit;
`);
const verify = isolate(`
select clock_timestamp() as verified_at,n.notification_type,d.subject,d.status,d.attempt_count,
  d.created_at,d.last_attempt_at,d.sent_at,m.received_at,
  m.recipient='member@example.invalid' as simulated_recipient,
  d.provider_message_id='simulated:'||m.id::text as matched_receipt,
  (select count(*) from public.simulated_mailbox) as simulated_messages,
  (select count(*) from private.notification_dispatch_leases) as open_leases,
  (select count(*) from private.notification_dispatch_tickets) as open_tickets,
  (select max(r.end_time) from cron.job_run_details r join cron.job c using(jobid)
    where c.jobname='rva-notification-delivery' and r.status='succeeded') as automatic_run_ended_at
from public.notification_delivery_jobs d
join public.member_notifications n on n.id=d.notification_id
left join public.simulated_mailbox m on m.job_id=d.id;
`);
const cleanup = `begin;
do $$ declare j bigint; begin
  select jobid into strict j from cron.job where jobname='${job}' and command='select ${internal}.notification_dispatch_tick()';
  if not cron.unschedule(j) then raise exception 'Missing TEST timer'; end if;
end $$;
drop schema ${internal} cascade;
drop schema ${schema} cascade;
commit;
select clock_timestamp() as cleaned_at, not exists (select from cron.job where jobname='${job}') as timer_removed,
  to_regnamespace('${schema}') is null and to_regnamespace('${internal}') is null as schemas_removed;`;
if (/\b(?:net|public|private|auth|vault)\./i.test(setup + verify + cleanup)) throw Error('Isolation check failed');
module.exports = {setup, verify, cleanup, schema, internal};
if (require.main === module) {
  const sql = {setup, verify, cleanup}[process.argv[2]];
  if (typeof sql !== 'string') throw Error('Choose setup, verify or cleanup');
  console.log(sql);
}
