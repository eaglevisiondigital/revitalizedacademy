import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { createHandler, OnboardingError } from './handler.ts';

const project = Deno.env.get('SUPABASE_URL') ?? '';
const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
const secret = keys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const admin = createClient(project, secret, { auth: { persistSession: false, autoRefreshToken: false } });

function sqlError(error: { code: string; message: string }) {
  if (error.code === '42501') return new OnboardingError(403, 'An active Owner with Staff and Referrals permissions must issue this invitation. Verify two-step authentication if it is enabled.');
  if (error.message === 'advocate_invite_in_progress') return new OnboardingError(409, 'This invitation is already in progress. Wait a minute, then retry with the same details.');
  if (error.message === 'advocate_recipient_exists') return new OnboardingError(409, 'This email is already associated with an account or a different invitation.');
  if (error.message === 'advocate_nda_unavailable') return new OnboardingError(409, 'A published staff NDA is required before inviting an Advocate.');
  if (error.message === 'advocate_office_policy_unavailable') return new OnboardingError(409, 'A current Advocate Office policy for the published staff NDA is required before inviting an Advocate.');
  return new OnboardingError(503, 'Advocate setup could not be confirmed. Retry with the same details to check or resume it.');
}

Deno.serve(createHandler({
  project,
  previewOrigin: Deno.env.get('RVA_ADVOCATE_PREVIEW_ORIGIN'),
  async verify(token) {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user?.email_confirmed_at) return null;
    const encoded = token.split('.')[1];
    if (!encoded) return null;
    let claims;
    try { claims = JSON.parse(atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
    if (claims.sub !== data.user.id || claims.role !== 'authenticated' || !['aal1', 'aal2'].includes(claims.aal)) return null;
    return { userId: data.user.id, sessionId: claims.session_id, assurance: claims.aal };
  },
  async stage(actor, fields) {
    const { data, error } = await admin.rpc('stage_advocate_invitation', {
      p_actor: actor.userId, p_session_id: actor.sessionId, p_assurance: actor.assurance,
      p_email: fields.email, p_display_name: fields.displayName, p_phone: fields.phone, p_reason: fields.reason,
    });
    if (error) throw sqlError(error);
    return data;
  },
  async invite(fields, invitationId, redirectTo, preview) {
    const [firstName, ...lastName] = fields.displayName.split(/\s+/);
    const options = {
      redirectTo,
      data: { first_name: firstName, last_name: lastName.join(' '), full_name: fields.displayName,
        phone: fields.phone, staff_invite: true, rva_advocate_invite: invitationId },
    };
    if (preview) {
      const { data, error } = await admin.auth.admin.generateLink({ type: 'invite', email: fields.email, options });
      if (!error && data.user?.id) return { userId: data.user.id, actionLink: data.properties?.action_link };
    } else {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(fields.email, options);
      if (!error && data.user?.id) return { userId: data.user.id };
    }
    throw new OnboardingError(503, 'The Auth invitation could not be confirmed. Retry with the same details in a minute to check or resume it.');
  },
  async provision(actor, userId, invitationId) {
    const { data, error } = await admin.rpc('provision_advocate_invitation', {
      p_actor: actor.userId, p_session_id: actor.sessionId, p_assurance: actor.assurance,
      p_user_id: userId, p_invitation_id: invitationId,
    });
    if (error) throw sqlError(error);
    return data;
  },
  async recoverPreviewLink(fields, userId, redirectTo) {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error || data.user?.email?.toLowerCase() !== fields.email) {
      throw new OnboardingError(503, 'The reserved preview account could not be confirmed.');
    }
    if (data.user.email_confirmed_at) return undefined;
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({
      type: 'magiclink', email: fields.email, options: { redirectTo },
    });
    if (linkError || link.user?.id !== userId) {
      throw new OnboardingError(503, 'A new link for the reserved preview account could not be confirmed.');
    }
    return link.properties?.action_link;
  },
}));
