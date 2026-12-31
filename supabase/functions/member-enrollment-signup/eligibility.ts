import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';

export async function eligible(db: SupabaseClient, email: string, tokenHash: string, secondary: boolean, checkOnly: boolean) {
  const sent = () => db.from('notification_delivery_jobs').select('recipient,signer_invitation_id,client_agreement_id')
    .eq('channel', 'email').eq('status', 'sent').not('provider_message_id', 'is', null);
  if (secondary) {
    const jobs = await sent().eq('recipient', email).not('signer_invitation_id', 'is', null)
      .gt('created_at', new Date(Date.now() - 72 * 3600_000).toISOString()).order('created_at', { ascending: false }).limit(1);
    if (jobs.error) throw Error('Invitation unavailable');
    const id = jobs.data?.[0]?.signer_invitation_id;
    if (!id) return false;
    // Only the existing authenticated redemption verifies the private secondary
    // token hash. Never retrieve a delivery body or expose a signer identifier.
    const result = await db.rpc('signer_invitation_deliverable', { p_invitation_id: id });
    if (result.error) throw Error('Invitation unavailable');
    return result.data === true;
  }
  const link = await db.from('journey_access_links').select('contact_id,journey_id,created_at')
    .eq('token_hash', tokenHash).eq('active', true).gt('expires_at', new Date().toISOString()).maybeSingle();
  if (link.error) throw Error('Invitation unavailable');
  if (!link.data) {
    // An account-only invitation is bound to a signed activation. It has no
    // journey link or authority to create, replace or sign an agreement.
    const account = await db.rpc('signed_account_signup_available', {
      p_token_hash: tokenHash, p_email: email,
    });
    if (account.error) throw Error('Invitation unavailable');
    return account.data === true;
  }
  const { contact_id, journey_id, created_at } = link.data;
  const [contact, access, delivery] = await Promise.all([
    db.from('contacts').select('email').eq('id', contact_id).maybeSingle(),
    db.from('client_access').select('membership_id,user_id').eq('contact_id', contact_id)
      .in('status', ['invited','onboarding','ready']).eq('needs_onboarding_claim', true).maybeSingle(),
    sent().eq('contact_id', contact_id).eq('created_at', created_at).not('client_agreement_id', 'is', null).limit(2),
  ]);
  if (contact.error || access.error || delivery.error) throw Error('Invitation unavailable');
  const job = delivery.data?.[0];
  const recipient = job?.recipient?.trim().toLowerCase();
  if (!recipient || contact.data?.email?.trim().toLowerCase() !== recipient || !access.data?.membership_id ||
      delivery.data?.length !== 1 || !job) return false;
  const [agreement, membership] = await Promise.all([
    db.from('client_agreements').select('activation_id').eq('id', job.client_agreement_id)
      .eq('contact_id', contact_id).eq('membership_id', access.data.membership_id).eq('sent_at', created_at)
      .in('status', ['sent','viewed']).not('rendered_content_hash', 'is', null)
      .not('company_approved_by', 'is', null).eq('company_approved_at', created_at).maybeSingle(),
    db.from('client_memberships').select('activation_id').eq('id', access.data.membership_id)
      .eq('primary_contact_id', contact_id).eq('status', 'pending').maybeSingle(),
  ]);
  if (agreement.error || membership.error) throw Error('Invitation unavailable');
  // A resend updates the agreement in place. An older link can still be
  // active, but must never authorize signup for the replacement delivery.
  if (!agreement.data && membership.data?.activation_id) {
    const newer = await db.from('client_agreements').select('id')
      .eq('id', job.client_agreement_id).eq('contact_id', contact_id)
      .eq('membership_id', access.data.membership_id).eq('activation_id', membership.data.activation_id)
      .gt('sent_at', created_at).in('status', ['sent','viewed']).maybeSingle();
    if (newer.error) throw Error('Invitation unavailable');
    if (newer.data) return 'superseded' as const;
  }
  if (!agreement.data?.activation_id || agreement.data.activation_id !== membership.data?.activation_id) return false;
  const active = await db.from('journey_enrollment_activations').select('id').eq('id', agreement.data.activation_id)
    .eq('contact_id', contact_id).eq('journey_id', journey_id).eq('access_status', 'pending').maybeSingle();
  if (active.error) throw Error('Invitation unavailable');
  if (!active.data) return false;
  // Disclose the delivery address only for the active, current primary
  // invitation. A secondary token cannot be validated by this lookup.
  if (recipient !== email) return { recipient };
  if (checkOnly) return true;
  if (access.data.user_id) {
    const { data, error } = await db.auth.admin.getUserById(access.data.user_id);
    const user = data?.user;
    if (error || !user || user.email?.trim().toLowerCase() !== email || user.email_confirmed_at ||
        user.app_metadata.rva_trial_reserved || user.app_metadata.rva_trial_confirm_before_invite ||
        Date.parse('banned_until' in user ? String(user.banned_until) : '') > Date.now() ||
        Date.parse(user.confirmation_sent_at || '') > Date.now() - 60_000) return false;
  }
  return true;
}
