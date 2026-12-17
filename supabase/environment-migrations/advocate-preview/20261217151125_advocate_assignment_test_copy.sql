-- TEST only. Preserve the existing two-slot check, first ownership, audit link
-- and single-recipient fence. Replace the obsolete November preview URL.
begin;
CREATE OR REPLACE FUNCTION public.staff_assign_existing_affiliate_contact(p_contact_id uuid, p_affiliate_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  existing private.affiliate_lead_owners;
  assigned_at timestamptz;
  assignment_id bigint;
  notification_id uuid;
  recipient_email text;
begin
  if private.can_assign_affiliate_contact(actor) is not true
    or private.staff_can_access_contact(actor,p_contact_id) is not true
  then raise exception 'affiliate_assignment_denied' using errcode='42501'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('affiliate-owner:'||p_contact_id::text,0));
  perform 1 from public.contacts c where c.id=p_contact_id and c.record_kind='crm' for share;
  if not found then raise exception 'crm_contact_required' using errcode='P0002'; end if;
  if private.affiliate_referral_authority(p_affiliate_user_id) is not true
  then raise exception 'active_affiliate_required' using errcode='22023'; end if;

  select * into existing from private.affiliate_lead_owners where contact_id=p_contact_id;
  if found then
    if existing.affiliate_user_id is distinct from p_affiliate_user_id
    then raise exception 'contact_already_affiliate_owned' using errcode='23505'; end if;
    return jsonb_build_object('contact_id',p_contact_id,'affiliate_user_id',p_affiliate_user_id,
      'source_surface',existing.source_surface,'assigned_at',existing.acquired_at,'changed',false);
  end if;

  insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface)
    values(p_contact_id,p_affiliate_user_id,'manual')
    returning acquired_at into assigned_at;
  insert into private.affiliate_manual_assignment_history(contact_id,affiliate_user_id,assigned_by,assigned_at)
    values(p_contact_id,p_affiliate_user_id,actor,assigned_at) returning id into assignment_id;

  select u.email into strict recipient_email from auth.users u where u.id=p_affiliate_user_id;
  insert into public.member_notifications(user_id,notification_type,title,body,link_url,status,source_type,source_id)
    values(p_affiliate_user_id,'affiliate_contact_assigned','New Health Advocate lead assigned',
      'A contact was assigned to you. Open My contacts in your Advocate Office.',
      '/portal/?workspace=affiliate','unread','affiliate_manual_assignment',null)
    returning id into notification_id;
  insert into public.notification_delivery_jobs(notification_id,user_id,channel,provider,recipient,subject,body,status,block_reason)
    values(notification_id,p_affiliate_user_id,'email','resend',recipient_email,
      'New Health Advocate lead assigned',
      'A lead was assigned to you in ReVitalized Academy TEST. Sign in to the TEST portal, open Advocate Office and select My contacts. No personal details are included in this email.',
      case when lower(recipient_email)='delivered@resend.dev' then 'queued' else 'blocked' end,
      case when lower(recipient_email)='delivered@resend.dev' then null else 'preview_test_recipient_required' end);
  insert into private.affiliate_assignment_notification_links(assignment_id,notification_id)
    values(assignment_id,notification_id);
  return jsonb_build_object('contact_id',p_contact_id,'affiliate_user_id',p_affiliate_user_id,
    'source_surface','manual','assigned_at',assigned_at,'changed',true);
end;
$function$
;
revoke all on function public.staff_assign_existing_affiliate_contact(uuid,uuid) from public,anon,service_role;
grant execute on function public.staff_assign_existing_affiliate_contact(uuid,uuid) to authenticated;
commit;
