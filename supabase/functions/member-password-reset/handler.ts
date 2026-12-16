import { configurationError, edgeEnvironment } from '../_shared/environment.ts';

type RecoveryUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string;
  confirmation_sent_at?: string;
  banned_until?: string | null;
  deleted_at?: string | null;
  app_metadata: Record<string, unknown>;
};

// Preserve the released-trial exception in production v10. Only Auth admin
// metadata can release a reservation. A waiver or contact record cannot.
export function canRecover(user: RecoveryUser | null, memberId: string, email: string): boolean {
  if (!user || user.id !== memberId || user.email?.trim().toLowerCase() !== email || user.deleted_at) return false;
  if (user.banned_until && !(Date.parse(user.banned_until) <= Date.now())) return false;
  const metadata = user.app_metadata;
  if (metadata.rva_trial_reserved === true || metadata.rva_trial_confirm_before_invite === true) return false;
  if (user.email_confirmed_at) return true;
  return !!user.confirmation_sent_at && metadata.rva_trial_reserved === false &&
    metadata.rva_trial_confirm_before_invite === false &&
    typeof metadata.rva_trial_reservation_id === 'string' && metadata.rva_trial_reservation_id.trim() !== '';
}

type Requester = { email: string } | { actorId: string; contactId: string };
type Attempt = { outcome: 'pending'; attempt_id: string; member_id: string; email: string };
type Refusal = 'invalid' | 'limited' | 'no_match' | 'ineligible' | 'identity' | 'lookup_failed';
type Result = 'accepted' | 'identity' | 'lookup_failed' | 'token_failed' | 'send_failed';

export type Dependencies = {
  actor: (token: string) => Promise<string | null>;
  begin: (request: Requester) => Promise<Attempt | { outcome: Refusal } | null>;
  lookup: (id: string) => Promise<RecoveryUser | null>;
  generate: (email: string) => Promise<{
    user: RecoveryUser | null;
    properties: { verification_type: string; hashed_token: string } | null;
  }>;
  mail: (email: string, url: string, attemptId: string) => Promise<void>;
  finish: (attemptId: string, outcome: Result) => Promise<void>;
};

async function deliver(deps: Dependencies, attempt: Attempt, origin: string): Promise<Result> {
  const { member_id, email, attempt_id } = attempt;
  let failure: Result = 'lookup_failed';
  try {
    if (!canRecover(await deps.lookup(member_id), member_id, email)) return 'identity';
    failure = 'token_failed';
    const { user, properties } = await deps.generate(email);
    if (properties?.verification_type !== 'recovery' || !properties.hashed_token) return failure;
    // generateLink locates by email. Check that the resulting token still
    // belongs to the exact eligible Auth user before handing it to the sender.
    if (!canRecover(user, member_id, email)) return 'identity';
    const url = new URL('/member/password-reset.html', origin);
    url.searchParams.set('token_hash', properties.hashed_token);
    failure = 'send_failed';
    await deps.mail(email, url.href, attempt_id);
    return 'accepted';
  } catch {
    return failure;
  }
}

const message = 'If that email belongs to an eligible member account, a password reset email will be sent.';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function createHandler(deps: Dependencies) {
  return async (req: Request) => {
    const bad = configurationError();
    if (bad) return bad;
    const env = edgeEnvironment();
    const headers = {
      'Access-Control-Allow-Origin': env.appOrigin,
      'Access-Control-Allow-Headers': 'authorization,x-client-info,apikey,content-type',
      'Access-Control-Allow-Methods': 'POST,OPTIONS',
      'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Vary': 'Origin',
    };
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (env.environment !== 'production' || env.appOrigin !== 'https://revitalizedacademy.com') {
      return json({ error: 'Production lifecycle configuration required' }, 503);
    }
    if (req.headers.get('origin') !== env.appOrigin) return json({ error: 'Origin not allowed' }, 403);
    if (req.method === 'OPTIONS') return json({});
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

    let staff = false;
    // No provider errors, identifiers, email addresses or credentials in logs.
    function respond(outcome: Result | Refusal | 'audit_failed' | 'unavailable' | 'denied', status = 200) {
      if (outcome !== 'accepted') console.warn('member-password-reset', staff ? 'staff' : 'public', outcome);
      return staff ? json({ ok: outcome === 'accepted', outcome }, status) : json({ ok: true, message });
    }

    try {
      const raw = await req.text();
      if (raw.length > 1024) return json({ error: 'Request too large' }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { body = null; }
      staff = body?.action === 'staff_reset';
      let request: Requester;
      if (staff) {
        if (typeof body.contact_id !== 'string' || !uuid.test(body.contact_id) ||
          Object.keys(body).some(k => k !== 'action' && k !== 'contact_id')) return respond('invalid', 400);
        const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
        const actorId = token && await deps.actor(token);
        if (!actorId) return respond('denied', 401);
        request = { actorId, contactId: body.contact_id };
      } else {
        const email = typeof body?.email === 'string' && Object.keys(body).length === 1
          ? body.email.trim().toLowerCase() : '';
        request = { email };
      }

      // One transaction checks staff scope, reserves the shared rate limit,
      // resolves the linked member and journals the request before any send.
      const attempt = await deps.begin(request);
      if (!attempt) return respond('denied', 403);
      if (attempt.outcome !== 'pending') return respond(attempt.outcome);
      const result = await deliver(deps, attempt, env.appOrigin);
      try {
        await deps.finish(attempt.attempt_id, result);
      } catch {
        // A pending audit is visible to staff. Never retry an uncertain handoff here.
        console.error('member-password-reset', 'audit_failed', result);
        return respond('audit_failed');
      }
      return respond(result);
    } catch {
      return respond('unavailable', 503);
    }
  };
}
