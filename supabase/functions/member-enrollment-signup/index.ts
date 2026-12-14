import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { createHandler } from './handler.ts';

function admin() {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  return createClient(Deno.env.get('SUPABASE_URL')!, keys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } });
}

// No new tables, grants or privileged claim path. Check the original delivery
// here. Only the verified account can redeem it via the existing member RPC.
const cooldown = new Map<string, number>();
function recentlyRequested(key: string) {
  const now = Date.now();
  for (const [digest, until] of cooldown) if (until <= now) cooldown.delete(digest);
  if (cooldown.has(key)) return true;
  cooldown.set(key, now + 60_000);
  return false;
}

async function eligible(email: string, tokenHash: string, secondary: boolean) {
  const db = admin();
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
  if (!link.data) return false;
  const { contact_id, journey_id, created_at } = link.data;
  const [contact, access, delivery] = await Promise.all([
    db.from('contacts').select('email').eq('id', contact_id).maybeSingle(),
    db.from('client_access').select('membership_id,user_id').eq('contact_id', contact_id)
      .in('status', ['invited','onboarding','ready']).eq('needs_onboarding_claim', true).maybeSingle(),
    sent().eq('contact_id', contact_id).eq('created_at', created_at).not('client_agreement_id', 'is', null).limit(2),
  ]);
  if (contact.error || access.error || delivery.error) throw Error('Invitation unavailable');
  const job = delivery.data?.[0];
  if (contact.data?.email?.trim().toLowerCase() !== email || !access.data?.membership_id ||
      delivery.data?.length !== 1 || job?.recipient?.trim().toLowerCase() !== email) return false;
  const [agreement, membership] = await Promise.all([
    db.from('client_agreements').select('activation_id').eq('id', job.client_agreement_id)
      .eq('contact_id', contact_id).eq('membership_id', access.data.membership_id).eq('sent_at', created_at)
      .in('status', ['sent','viewed']).not('rendered_content_hash', 'is', null)
      .not('company_approved_by', 'is', null).eq('company_approved_at', created_at).maybeSingle(),
    db.from('client_memberships').select('activation_id').eq('id', access.data.membership_id)
      .eq('primary_contact_id', contact_id).eq('status', 'pending').maybeSingle(),
  ]);
  if (agreement.error || membership.error) throw Error('Invitation unavailable');
  if (!agreement.data?.activation_id || agreement.data.activation_id !== membership.data?.activation_id) return false;
  const active = await db.from('journey_enrollment_activations').select('id').eq('id', agreement.data.activation_id)
    .eq('contact_id', contact_id).eq('journey_id', journey_id).eq('access_status', 'pending').maybeSingle();
  if (active.error) throw Error('Invitation unavailable');
  if (!active.data) return false;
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

Deno.serve(createHandler({
  async reserve(email, tokenHash, secondary) {
    if (!await eligible(email, tokenHash, secondary)) return false;
    // Keep the worker cooldown separate from password recovery. Auth's
    // confirmation timestamp also covers retries on different workers.
    const key = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
    return !recentlyRequested(Array.from(new Uint8Array(key)).join('.'));
  },
  async generate(email, password) {
    const { data, error } = await admin().auth.admin.generateLink({ type: 'signup', email, password });
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return null;
    if (error || !data.properties?.hashed_token || data.properties.verification_type !== 'signup' ||
        data.user?.email?.toLowerCase() !== email || data.user.email_confirmed_at) throw Error('Signup unavailable');
    if (data.user.app_metadata.rva_trial_reserved || data.user.app_metadata.rva_trial_confirm_before_invite) return null;
    // A repeat signup can retain a previous unverified password. GoTrue
    // checks the password before returning email_not_confirmed. Never mail
    // a confirmation for credentials different from the ones just chosen.
    const check = await admin().auth.signInWithPassword({ email, password });
    if (check.error?.code === 'invalid_credentials') return null;
    if (check.error?.code !== 'email_not_confirmed') throw Error('Signup unavailable');
    return data.properties.hashed_token;
  },
  async mail(email, content) {
    const key = Deno.env.get('RESEND_API_KEY');
    if (!key) throw Error('Mail unavailable');
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('REVITALIZED_EMAIL_FROM') || 'ReVitalized Academy <noreply@auth.revitalizedacademy.com>',
        to: [email], ...content,
      }),
    });
    if (!response.ok) throw Error('Mail unavailable');
  },
}));
