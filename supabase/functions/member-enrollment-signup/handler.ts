import { assertSyntheticRecipient, configurationError, edgeEnvironment } from '../_shared/environment.ts';

type Mail = { subject: string; text: string; html: string };
type Dependencies = {
  reserve(email: string, tokenHash: string, secondary: boolean, checkOnly: boolean): Promise<boolean | 'superseded' | { recipient: string }>;
  generate(email: string, password: string): Promise<string | null>;
  mail(email: string, content: Mail): Promise<void>;
};

export function confirmation(origin: string, hash: string, invitation: string, secondary: boolean): Mail {
  // The existing claim RPC requires both the verified recipient and the
  // invitation. Preserve the role across browsers without a query string.
  // The account page strips the fragment before exchanging the OTP.
  const url = origin + '/member/onboarding/#confirm=' + encodeURIComponent(hash) +
    (secondary ? '&invite=' : '&enroll=') + encodeURIComponent(invitation);
  const subject = 'Confirm your ReVitalized Academy account';
  const message = 'Confirm your email to sign in and review your required agreements.';
  const notice = 'If you didn’t create this account, you can ignore this email.';
  return {
    subject, text: subject + '\n\n' + message + '\n' + url + '\n\n' + notice,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#F7F3E9;color:#073D27;font-family:'Noto Sans',Arial,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
    <img src="${origin}/assets/images/revitalized-logo-dark-approved-v69.png" width="204" alt="ReVitalized Academy" style="display:block;height:auto">
    </td></tr><tr><td align="center" style="padding:40px 18px;background-color:#073D27;background-image:radial-gradient(circle at 0 0,transparent 0 72px,#C9A24B 73px,transparent 74px),radial-gradient(circle at 100% 100%,transparent 0 86px,#C9A24B 87px,transparent 88px),linear-gradient(135deg,#073D27,#0B5136)">
    <table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="max-width:520px;background:#FCFBF5;border-radius:20px"><tr><td style="padding:32px">
    <h1 style="font-size:26px;line-height:1.25;margin:0">${subject}</h1>
    <p style="line-height:1.55;margin:16px 0 24px">${message}</p>
    <a href="${url.replaceAll('&', '&amp;')}" style="display:inline-block;padding:14px 24px;background:#0B5136;color:#fff;text-decoration:none;font-weight:bold;border-radius:28px">Confirm My Email</a>
    <p style="font-size:14px;line-height:1.5;margin:24px 0 0">${notice}</p>
    </td></tr></table></td></tr></table></body></html>`,
  };
}

export function createHandler(deps: Dependencies) {
  return async (req: Request) => {
    const invalid = configurationError();
    if (invalid) return invalid;
    const { appOrigin } = edgeEnvironment();
    const headers = {
      'Access-Control-Allow-Origin': appOrigin, 'Access-Control-Allow-Methods': 'POST,OPTIONS',
      'Access-Control-Allow-Headers': 'authorization,x-client-info,apikey,content-type',
      'Cache-Control': 'no-store', 'Vary': 'Origin',
    };
    const reply = (status: number) => Response.json({ ok: status === 200 }, { status, headers });
    if (req.headers.get('origin') !== appOrigin) return reply(403);
    if (req.method === 'OPTIONS') return reply(200);
    if (req.method !== 'POST') return reply(405);
    if (!req.headers.get('content-type')?.startsWith('application/json')) return reply(415);
    const raw = await req.text();
    if (raw.length > 2048) return reply(413);
    let body;
    try { body = JSON.parse(raw); } catch { return reply(400); }
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const { password, enroll = null, invite = null } = body || {};
    const checkOnly = body?.checkOnly === true && !!enroll;
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254 ||
        (!checkOnly && (typeof password !== 'string' || password.length < 10)) || (!enroll && !invite) || (enroll && invite) || [enroll, invite].some(value =>
          value !== null && (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)))) return reply(400);
    try {
      assertSyntheticRecipient(email);
      const token = invite || enroll;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const tokenHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      const result = await deps.reserve(email, tokenHash, Boolean(invite), checkOnly);
      const outcome = (state: string, recipient?: string) =>
        Response.json({ ok: state === 'sent', state, recipient }, { headers });
      if (result === 'superseded') return outcome(result);
      if (typeof result === 'object') return outcome('wrong_email', result.recipient);
      if (checkOnly) return outcome(result ? 'current' : 'unavailable');
      // Secondary eligibility is email-based. Keep its acknowledgement
      // independent of whether a matching account or invitation exists.
      const skipped = () => outcome(invite ? 'requested' : 'unavailable');
      if (!result) return skipped();
      const hash = await deps.generate(email, password);
      if (!hash) return skipped();
      await deps.mail(email, confirmation(appOrigin, hash, token, Boolean(invite)));
      return outcome(invite ? 'requested' : 'sent');
    } catch {
      // Provider messages can contain email addresses or one-time credentials.
      return reply(503);
    }
  };
}
