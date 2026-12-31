import { eligible } from './eligibility.ts';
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

Deno.serve(createHandler({
  async reserve(email, tokenHash, secondary, checkOnly) {
    const result = await eligible(admin(), email, tokenHash, secondary, checkOnly);
    if (result !== true || checkOnly) return result;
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
