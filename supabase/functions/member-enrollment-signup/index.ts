import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { createHandler } from './handler.ts';

function admin() {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  return createClient(Deno.env.get('SUPABASE_URL')!, keys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } });
}

Deno.serve(createHandler({
  async reserve(email, tokenHash, secondary) {
    const { data, error } = await admin().rpc('reserve_enrollment_signup', {
      p_email: email, p_token_hash: tokenHash, p_secondary: secondary,
    });
    if (error) throw Error('Signup unavailable');
    return data === true;
  },
  async generate(email, password) {
    const { data, error } = await admin().auth.admin.generateLink({ type: 'signup', email, password });
    if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return null;
    if (error || !data.properties?.hashed_token || data.properties.verification_type !== 'signup' ||
        data.user?.email?.toLowerCase() !== email || data.user.email_confirmed_at) throw Error('Signup unavailable');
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
