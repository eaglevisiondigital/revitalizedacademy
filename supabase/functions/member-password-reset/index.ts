import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { createHandler } from './handler.ts';
import { sendReset } from './mail.ts';

function admin() {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  return createClient(Deno.env.get('SUPABASE_URL')!, keys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

Deno.serve(createHandler({
  async actor(token) {
    const { data, error } = await admin().auth.getUser(token);
    return error ? null : data.user?.id ?? null;
  },
  async begin(request) {
    const { data, error } = await admin().rpc('begin_member_recovery', {
      p_email: 'email' in request ? request.email : null,
      p_actor_id: 'actorId' in request ? request.actorId : null,
      p_contact_id: 'contactId' in request ? request.contactId : null,
    });
    if (error) throw Error('Recovery unavailable');
    return data;
  },
  async lookup(id) {
    const { data, error } = await admin().auth.admin.getUserById(id);
    if (error) throw Error('Lookup unavailable');
    return data.user;
  },
  async generate(email) {
    const { data, error } = await admin().auth.admin.generateLink({ type: 'recovery', email });
    if (error) throw Error('Recovery unavailable');
    return data;
  },
  mail: sendReset,
  async finish(attemptId, outcome) {
    const { data, error } = await admin().rpc('finish_member_recovery', {
      p_attempt_id: attemptId, p_outcome: outcome,
    });
    if (error || data !== true) throw Error('Recovery audit unavailable');
  },
}));
