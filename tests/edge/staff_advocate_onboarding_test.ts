import { createHandler, OnboardingError } from '../../supabase/functions/staff-advocate-onboarding/handler.ts';

const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const origin = 'https://advocate-office--revitalizedacademy.netlify.app';
const owner = 'dbf41a48-d6b4-45d8-a172-d547aa7f793a';
const session = '2d2c153e-1c4d-406f-a936-9acbf83089db';
const invitation = '54551222-3db7-4248-bddc-f994762baa77';
const advocate = '685518fa-3d27-48b9-a1e6-f6a34452a847';
const profile = '1b9ba2fe-22f2-4d7d-b9a9-d8bc31814e72';
const recipient = { email: 'onboarding@example.invalid', display_name: 'Fictional Advocate', phone: '555-0100' };

function assert(value: unknown, message = 'Assertion failed') {
  if (!value) throw new Error(message);
}

function request(body = recipient, from = origin, token = 'fictional-token') {
  return new Request(`${project}/functions/v1/staff-advocate-onboarding`, {
    method: 'POST', headers: { Origin: from, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

function fixture() {
  const calls: string[] = [];
  const deps: Parameters<typeof createHandler>[0] = {
    project, previewOrigin: origin,
    async verify(token) { calls.push('verify'); return token === 'fictional-token' ? { userId: owner, sessionId: session, assurance: 'aal1' } : null; },
    async stage(actor, fields) {
      calls.push('stage');
      assert(actor.userId === owner && actor.sessionId === session && fields.email === recipient.email);
      return { invitation_id: invitation, provisioned: false };
    },
    async invite(fields, invitationId, redirectTo, preview) {
      calls.push('invite');
      assert(fields.displayName === recipient.display_name && invitationId === invitation && preview && redirectTo === `${origin}/portal/`);
      return { userId: advocate, actionLink: `${project}/auth/v1/verify?type=invite&token=example&redirect_to=${encodeURIComponent(redirectTo)}` };
    },
    async provision(actor, userId, invitationId) {
      calls.push('provision');
      assert(actor.userId === owner && userId === advocate && invitationId === invitation);
      return { user_id: advocate, referral_profile_id: profile, staff_status: 'active', onboarding_status: 'pending' };
    },
    async recoverPreviewLink(fields, userId, redirectTo) {
      calls.push('recover');
      assert(fields.email === recipient.email && userId === advocate && redirectTo === `${origin}/portal/`);
      return `${project}/auth/v1/verify?type=magiclink&token=example&redirect_to=${encodeURIComponent(redirectTo)}`;
    },
  };
  return { calls, deps };
}

Deno.test('owner invite stages Auth and provisions one coach, then returns the bound fictional link', async () => {
  const { calls, deps } = fixture();
  const response = await createHandler(deps)(request());
  const body = await response.json();
  assert(response.status === 200 && response.headers.get('Access-Control-Allow-Origin') === origin);
  assert(body.ok && body.user_id === advocate && body.referral_profile_id === profile && body.onboarding_status === 'pending');
  assert(new URL(body.preview_invite_url).searchParams.get('redirect_to') === `${origin}/portal/`);
  assert(calls.join() === 'verify,stage,invite,provision');
});

Deno.test('cross-origin, unsigned and real recipients cannot reach preview provisioning', async () => {
  const { calls, deps } = fixture();
  const handler = createHandler(deps);
  const wrongOrigin = await handler(request(recipient, 'https://revitalizedacademy.com'));
  assert(wrongOrigin.status === 403 && !wrongOrigin.headers.has('Access-Control-Allow-Origin') && !calls.length);
  const unsigned = await handler(request(recipient, origin, 'invalid'));
  assert(unsigned.status === 401 && calls.join() === 'verify');
  const realRecipient = await handler(request({ ...recipient, email: 'person@example.com' }));
  assert(realRecipient.status === 400 && calls.join() === 'verify,verify');
});

Deno.test('server owner denial stops before Auth creation', async () => {
  const { calls, deps } = fixture();
  deps.stage = () => Promise.reject(new OnboardingError(403, 'Owner access required.'));
  const response = await createHandler(deps)(request());
  assert(response.status === 403 && calls.join() === 'verify');
});

Deno.test('retry resumes a previously reserved Auth account and does not create another one', async () => {
  const { calls, deps } = fixture();
  deps.stage = () => Promise.resolve({ invitation_id: invitation, auth_user_id: advocate, provisioned: false });
  const response = await createHandler(deps)(request());
  const body = await response.json();
  assert(response.status === 200 && calls.join() === 'verify,provision,recover');
  assert(new URL(body.preview_invite_url).searchParams.get('type') === 'magiclink');
});

Deno.test('an unbound provider redirect is never returned to the owner', async () => {
  const { deps } = fixture();
  deps.invite = () => Promise.resolve({ userId: advocate,
    actionLink: `${project}/auth/v1/verify?type=invite&token=private&redirect_to=https%3A%2F%2Frevitalizedacademy.com%2Fportal%2F` });
  const response = await createHandler(deps)(request());
  assert(response.status === 502 && !(await response.text()).includes('private'));
});
