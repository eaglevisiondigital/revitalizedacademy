-- TEST only. The shared sender can only drain a mixed queue. Restrict this
-- preview worker to one manual assignment and the provider's delivery sink.
begin;
create function public.advocate_test_delivery(
  p_actor uuid, p_contact uuid, p_job uuid default null, p_provider_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  job public.notification_delivery_jobs;
begin
  select j.* into job
  from private.affiliate_manual_assignment_history h
  join private.affiliate_assignment_notification_links l on l.assignment_id=h.id
  join private.affiliate_lead_owners o on o.contact_id=h.contact_id
    and o.affiliate_user_id=h.affiliate_user_id and o.source_surface='manual'
  join public.member_notifications n on n.id=l.notification_id and n.user_id=h.affiliate_user_id
  join public.notification_delivery_jobs j on j.notification_id=n.id and j.user_id=n.user_id
  join private.affiliate_assignment_approvers a on a.user_id=h.assigned_by
  join public.staff_access s on s.user_id=a.user_id and s.status='active' and s.role='owner'
  join auth.users u on u.id=n.user_id and lower(u.email)='delivered@resend.dev'
  where h.contact_id=p_contact and h.assigned_by=p_actor
    and n.notification_type='affiliate_contact_assigned' and n.source_type='affiliate_manual_assignment'
    and j.channel='email' and j.provider='resend' and lower(j.recipient)='delivered@resend.dev'
    and j.client_agreement_id is null and j.signer_invitation_id is null
    and (p_job is null or j.id=p_job)
  for update of j;

  if job.id is null then return jsonb_build_object('state','unavailable'); end if;
  if p_job is null then
    if p_provider_id is not null or job.status<>'queued' or job.scheduled_for>now()
      or private.affiliate_referral_authority(job.user_id) is not true
    then return jsonb_build_object('state',job.status); end if;

    update public.notification_delivery_jobs
      set status='processing',attempt_count=attempt_count+1,last_attempt_at=now(),updated_at=now()
      where id=job.id;
    return jsonb_build_object('state','claimed','id',job.id,'to',job.recipient,
      'subject',job.subject,'body',job.body);
  end if;
  if job.status<>'processing' then return jsonb_build_object('state',job.status); end if;
  update public.notification_delivery_jobs
    set status=case when p_provider_id is null then 'failed' else 'sent' end,
        provider_message_id=p_provider_id::text, updated_at=now(),
        sent_at=case when p_provider_id is not null then now() end,
        error_message=case when p_provider_id is null then 'TEST provider acceptance unconfirmed' end
    where id=job.id returning * into job;
  return jsonb_build_object('state',job.status);
end;
$$;
revoke all on function public.advocate_test_delivery(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.advocate_test_delivery(uuid,uuid,uuid,uuid) to service_role;
commit;
