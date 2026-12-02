const PREVIEW_PROJECT = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const PRODUCTION_PROJECT = 'https://voalfpxiyznnqfcqcymd.supabase.co';
const PRODUCTION_ORIGINS = ['https://revitalizedacademy.com', 'https://www.revitalizedacademy.com'];
const PREVIEW_HOST = /^https:\/\/(?:[a-z0-9][a-z0-9-]*--revitalizedacademy|revitalizedacademy-office-preview(?:-[a-z0-9-]+)?)\.netlify\.app$/;
const FICTIONAL_EMAIL = /@(?:example\.(?:invalid|test)|[a-z0-9.-]+\.test)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Identity = { userId: string; sessionId: string; assurance: string };
type Fields = { email: string; displayName: string; phone: string; reason: string };
type Stage = { invitation_id: string; auth_user_id?: string; provisioned: boolean };
type Provision = { user_id: string; referral_profile_id: string; staff_status: 'active'; onboarding_status: 'pending' | 'complete' };
type AuthInvite = { userId: string; actionLink?: string };

type Dependencies = {
  project: string;
  previewOrigin?: string;
  verify: (token: string) => Promise<Identity | null>;
  stage: (actor: Identity, fields: Fields) => Promise<Stage>;
  invite: (fields: Fields, invitationId: string, redirectTo: string, preview: boolean) => Promise<AuthInvite>;
  provision: (actor: Identity, userId: string, invitationId: string) => Promise<Provision>;
  recoverPreviewLink: (fields: Fields, userId: string, redirectTo: string) => Promise<string | undefined>;
};

export class OnboardingError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function field(body: Record<string, unknown>, name: string, max: number) {
  const value = body[name];
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.trim().length > max) throw new OnboardingError(400, 'Check the invitation details and try again.');
  return value.trim();
}

function safeActionLink(value: string | undefined, redirectTo: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.origin === PREVIEW_PROJECT && url.pathname === '/auth/v1/verify' && !url.username && !url.password && !url.hash &&
        url.searchParams.get('redirect_to') === redirectTo && !!url.searchParams.get('token') &&
        ['invite', 'magiclink', 'signup'].includes(url.searchParams.get('type') ?? '')) return url.href;
  } catch {
    // An invalid provider link never leaves the server.
  }
  throw new OnboardingError(502, 'The preview invitation link could not be verified. Check the preview Auth redirect allowlist.');
}

export function createHandler(deps: Dependencies) {
  const preview = deps.project === PREVIEW_PROJECT;
  const allowedOrigins = preview && deps.previewOrigin && PREVIEW_HOST.test(deps.previewOrigin)
    ? [deps.previewOrigin]
    : deps.project === PRODUCTION_PROJECT ? PRODUCTION_ORIGINS : [];

  return async function handler(request: Request) {
    const origin = request.headers.get('Origin') ?? '';
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
    if (!allowedOrigins.includes(origin)) return json({ error: 'This site cannot send Advocate invitations.' }, 403);
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type');
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    const bearer = /^Bearer ([^\s,]+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!bearer) return json({ error: 'Sign in as an Owner to invite an Advocate.' }, 401);

    try {
      const actor = await deps.verify(bearer);
      if (!actor || !UUID.test(actor.userId) || !UUID.test(actor.sessionId)) {
        return json({ error: 'Sign in as an Owner to invite an Advocate.' }, 401);
      }
      let body;
      try { body = await request.json(); } catch { throw new OnboardingError(400, 'Invitation details are required.'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new OnboardingError(400, 'Invitation details are required.');
      const fields: Fields = {
        email: field(body, 'email', 320).toLowerCase(),
        displayName: field(body, 'display_name', 240),
        phone: field(body, 'phone', 40),
        reason: field(body, 'reason', 2000),
      };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) || fields.displayName.length < 2 || !fields.phone) {
        throw new OnboardingError(400, 'Enter a valid name, email and phone number.');
      }
      if (preview && !FICTIONAL_EMAIL.test(fields.email)) {
        throw new OnboardingError(400, 'Use a fictional example.test or example.invalid address in this preview.');
      }
      const stage = await deps.stage(actor, fields);
      const redirectTo = new URL('/portal/', origin).href;
      let userId = stage.auth_user_id;
      let actionLink;
      if (!userId) {
        const invite = await deps.invite(fields, stage.invitation_id, redirectTo, preview);
        userId = invite.userId;
        actionLink = invite.actionLink;
      }
      const provision = await deps.provision(actor, userId, stage.invitation_id);
      if (preview && !actionLink && stage.auth_user_id && provision.onboarding_status === 'pending') {
        actionLink = await deps.recoverPreviewLink(fields, userId, redirectTo);
      }
      return json({ ok: true, ...provision, already_provisioned: stage.provisioned, ...(preview ? { preview_invite_url: safeActionLink(actionLink, redirectTo) } : {}) });
    } catch (error) {
      if (error instanceof OnboardingError) return json({ error: error.message }, error.status);
      return json({ error: 'Advocate setup could not be confirmed. Retry with the same details to check or resume it.' }, 503);
    }
  };
}
