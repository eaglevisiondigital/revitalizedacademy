'use strict';
// Offline Postgres only. Emit a transaction that exercises the actual claim,
// lease and completion functions in disposable schemas without cron or HTTP.
const {setup, schema: data, internal: api} = require('./notification-proof.cjs');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const migration = readFileSync(resolve(__dirname,'../../supabase/migrations/20261231170207_scheduled_notification_delivery.sql'),'utf8');
const boundary = migration.match(/create function private\.wake_notification_dispatcher[\s\S]*?end \$\$;/)?.[0];
if (!boundary || !boundary.includes('net.http_post(')) throw Error('Missing transport');
const wake = boundary.replace('create function private.','create or replace function '+api+'.')
  .replace('net.http_post(',api+'.capture_post(');
if (/\bnet\./i.test(wake)) throw Error('Unexpected network reference');
const cutover = `update ${api}.notification_dispatch_settings set enabled=true`;
const timer = `select ${api}.install_notification_schedule() as schedule_id;`;
if (!setup.includes(cutover) || !setup.includes(timer)) throw Error('Unexpected proof structure');
const initial = setup.slice(0,setup.indexOf(timer)).replace(cutover, () => `
do $$ begin
  if (select enabled from ${api}.notification_dispatch_settings) then raise exception 'Enabled by default'; end if;
  if has_function_privilege('authenticated','${data}.claim_notification_batch(uuid)','execute')
    or has_function_privilege('anon','${data}.finish_notification_delivery(uuid,uuid,text)','execute')
    or has_function_privilege('service_role','${api}.install_notification_schedule()','execute')
    or has_function_privilege('service_role','${api}.notification_dispatch_tick()','execute')
    or not has_function_privilege('service_role','${data}.claim_notification_batch(uuid)','execute')
  then raise exception 'Unexpected privilege'; end if;
  begin
    update ${api}.notification_dispatch_settings set enabled=true, project_ref='ferlxtisjxdvkjkgkqiy',cutover=now()-interval '1 day';
    raise exception 'Backdating permitted';
  exception when raise_exception then
    if sqlerrm<>'A new notification cutover is required' then raise; end if;
  end;
end $$;
${cutover}`);
console.log(initial + `
set local plpgsql.check_asserts='on';
create table ${api}.requests(target text,headers jsonb,payload jsonb,timeout_ms integer);
create function ${api}.capture_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)
returns void language sql as $$ insert into ${api}.requests values($1,$2,$3,$4) $$;
${wake}
do $$
declare
  ticket uuid;
  batch jsonb;
  job uuid;
  lease uuid;
  retry uuid;
  original timestamptz;
begin
  select id,created_at into strict job,original from ${data}.notification_delivery_jobs;
  assert (select count(*)=1 from ${api}.notification_dispatch_due), 'Agreement did not queue';
  update ${data}.notification_delivery_jobs set created_at=now()-interval '1 day';
  assert not exists(select from ${api}.notification_dispatch_due), 'Historical job eligible';
  update ${data}.notification_delivery_jobs set created_at=original;
  update ${data}.member_notifications set created_at=now()-interval '1 day';
  assert not exists(select from ${api}.notification_dispatch_due), 'Requeued historical event eligible';
  update ${data}.member_notifications set created_at=original;
  update ${data}.notification_delivery_jobs set client_agreement_id=gen_random_uuid();
  assert not exists(select from ${api}.notification_dispatch_due), 'Private agreement invitation eligible';
  update ${data}.notification_delivery_jobs set client_agreement_id=null,signer_invitation_id=gen_random_uuid();
  assert not exists(select from ${api}.notification_dispatch_due), 'Private signer invitation eligible';
  update ${data}.notification_delivery_jobs set signer_invitation_id=null, scheduled_for=now()+interval '1 day';
  assert not exists(select from ${api}.notification_dispatch_due), 'Quiet hours ignored';
  update ${data}.notification_delivery_jobs set scheduled_for=now(), attempt_count=1;
  assert not exists(select from ${api}.notification_dispatch_due), 'Prior attempt eligible';
  update ${data}.notification_delivery_jobs set attempt_count=0,channel='sms';
  assert not exists(select from ${api}.notification_dispatch_due), 'SMS eligible';
  update ${data}.notification_delivery_jobs set channel='email',recipient='other@example.invalid';
  assert not exists(select from ${api}.notification_dispatch_due), 'Changed email eligible';
  update ${data}.notification_delivery_jobs set recipient='member@example.invalid';
  update ${data}.users set email_confirmed_at=null;
  assert not exists(select from ${api}.notification_dispatch_due), 'Unverified email eligible';
  update ${data}.users set email_confirmed_at=now();
  insert into ${api}.notification_dispatch_tickets(expires_at) values(now()-interval '1 second') returning id into ticket;
  begin
    perform ${data}.claim_notification_batch(ticket);
    raise exception 'Expired ticket accepted';
  exception when insufficient_privilege then null; end;
  insert into ${api}.notification_dispatch_tickets(expires_at) values(clock_timestamp()+interval '50 seconds') returning id into ticket;
  perform ${api}.wake_notification_dispatcher('ferlxtisjxdvkjkgkqiy',ticket);
  assert (select target='https://ferlxtisjxdvkjkgkqiy.supabase.co/functions/v1/notification-delivery'
    and payload=jsonb_build_object('action','scheduled','ticket',ticket)
    and headers='{"Content-Type":"application/json"}'::jsonb and timeout_ms=30000
    from ${api}.requests), 'Unexpected scheduler payload or credentials';
  batch:=${data}.claim_notification_batch(ticket);
  assert jsonb_array_length(batch)=1 and (batch->0->>'id')::uuid=job, 'Claim mismatch';
  assert not exists(select from ${api}.notification_dispatch_due), 'Lease did not exclude concurrent claim';
  lease:=(batch->0->>'lease_id')::uuid;
  begin
    perform ${data}.claim_notification_batch(ticket);
    raise exception 'Replayed ticket accepted';
  exception when insufficient_privilege then null; end;
  update ${data}.notification_delivery_jobs set last_attempt_at=now()-interval '3 minutes';
  update ${api}.notification_dispatch_leases set first_attempt_at=now()-interval '24 hours';
  assert not exists(select from ${api}.notification_dispatch_due), 'Expired idempotency window reused';
  update ${api}.notification_dispatch_leases set first_attempt_at=now()-interval '3 minutes';
  insert into ${api}.notification_dispatch_tickets(expires_at) values(clock_timestamp()+interval '50 seconds') returning id into ticket;
  batch:=${data}.claim_notification_batch(ticket);
  retry:=(batch->0->>'lease_id')::uuid;
  assert retry<>lease and (batch->0->>'id')::uuid=job, 'Retry must rotate lease and preserve job';
  assert not ${data}.finish_notification_delivery(job,lease,'simulated:late'), 'Old lease accepted';
  assert ${data}.finish_notification_delivery(job,retry,'simulated:ok'), 'Current lease rejected';
  assert not ${data}.finish_notification_delivery(job,retry,'simulated:replay'), 'Duplicate acknowledgment';
  assert (select status='sent' and attempt_count=2 and provider_message_id='simulated:ok' and sent_at is not null
    from ${data}.notification_delivery_jobs), 'Unexpected delivery record';
  assert not exists(select from ${api}.notification_dispatch_leases), 'Lease was not cleared';
  insert into ${data}.client_agreements(contact_id,agreement_template_id,status)
    select c.id,t.id,'signed' from ${data}.contacts c cross join ${data}.agreement_templates t;
  insert into ${api}.notification_dispatch_tickets(expires_at) values(clock_timestamp()+interval '50 seconds') returning id into ticket;
  batch:=${data}.claim_notification_batch(ticket);
  assert jsonb_array_length(batch)=1, 'Another agreement must issue its own job';
  assert ${data}.finish_notification_delivery((batch->0->>'id')::uuid,(batch->0->>'lease_id')::uuid,null), 'Rejection ignored';
  assert (select status='failed' and sent_at is null and provider_message_id is null from ${data}.notification_delivery_jobs
    where id=(batch->0->>'id')::uuid), 'Provider rejection marked sent';
  update ${api}.notification_dispatch_settings set enabled=false;
  assert not exists(select from ${api}.notification_dispatch_tickets), 'Disabling must revoke outstanding tickets';
end $$;
select 'Notification dispatch safeguards passed' as result;
rollback;`);
