(() => {
  'use strict';

  const access = document.getElementById('client-section-access');
  const status = document.getElementById('client-section-status');
  const workspace = document.getElementById('client-section-workspace');
  const content = document.getElementById('client-section-content');
  const environment = window.RVA_ENV;
  if (!environment || !window.supabase) {
    status.textContent = 'Account configuration is unavailable. Reload the page to try again.';
    return;
  }

  const client = window.supabase.createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  let revision = 0;
  let identity = null;

  function lock(message) {
    identity = null;
    content.replaceChildren();
    workspace.hidden = true;
    access.hidden = false;
    status.textContent = message;
  }

  async function read(name, args) {
    const result = await client.rpc(name, args);
    if (result.error) throw result.error;
    return result.data;
  }

  async function renderView(view, isCurrent) {
    // The enrolled questionnaire can be complete without a free-assessment
    // workflow or issued report. Preview only. Read the signed-in member's
    // summary, never answers, a Founder draft or a different member's data.
    if (['local', 'staging'].includes(environment.environment) &&
        (view === null || (typeof view === 'object' && !Array.isArray(view) &&
          view.assessment?.status !== 'completed'))) {
      const summary = await read('member_health_questions', { op: 'summary' }).catch(() => null);
      if (!isCurrent()) return;
      if (summary?.roadmap_state === 'completed' ||
          (summary?.profile_complete === true && summary.roadmap_missing === false)) {
        // A completion does not establish an issued result or completion date.
        window.RVAClientRoadmap.render(content, { ...view, assessment: { status: 'completed' } });
        return;
      }
    }
    if (!view || typeof view !== 'object' || Array.isArray(view)) throw new Error('Roadmap unavailable');
    window.RVAClientRoadmap.render(content, view);
    if (view.assessment?.status !== 'completed') return;
    // Reuse the member projection that checks the report release, workflow
    // and contact. A failed score read must not hide the original Roadmap.
    read('review_member_profile', { op: 'summary' }).then(profile => {
      if (isCurrent() && profile?.roadmap_state === 'completed') {
        window.RVAClientRoadmap.render(content, view, profile);
      }
    }).catch(() => {
      // The assessment and report remain readable without a verified score.
    });
  }

  async function authorize() {
    const run = ++revision;
    const isCurrent = () => run === revision;
    try {
      const { data, error } = await client.auth.getUser();
      if (!isCurrent()) return;
      const userId = data?.user?.id;
      if (!userId) {
        if (error && error.name !== 'AuthSessionMissingError' && ![400, 401, 403].includes(error.status)) {
          throw error;
        }
        lock('Sign in through your account to continue.');
        return;
      }
      if (identity !== userId) lock('Checking your account access…');
      const allowed = await read('member_paid_access_allowed');
      if (!isCurrent()) return;
      if (allowed !== true) {
        lock('Your account will show the remaining steps for member access.');
        return;
      }
      const view = await read('get_my_client_roadmap');
      if (!isCurrent()) return;
      await renderView(view, isCurrent);
      if (!isCurrent()) return;
      identity = userId;
      access.hidden = true;
      workspace.hidden = false;
    } catch {
      if (isCurrent()) lock('This page could not be loaded. Reload the page to try again.');
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      revision += 1;
      lock('You are signed out.');
    } else if (event !== 'INITIAL_SESSION' && session?.user?.id && session.user.id !== identity) {
      revision += 1;
      lock('Checking your account access…');
      setTimeout(authorize, 0);
    }
  });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    revision += 1;
    lock('Checking your account access…');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void authorize(); });
  void authorize();
})();
