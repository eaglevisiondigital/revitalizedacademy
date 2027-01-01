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

  function loadView() {
    const now = new Date();
    const pad = value => String(value).padStart(2, '0');
    const date = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
    return read('get_my_client_workouts', { p_date: date });
  }

  function renderView(view, isCurrent) {
    if (!view || typeof view !== 'object' || Array.isArray(view)) throw new Error('Workouts unavailable');
    // Library and For You share the same assignment IDs. Publication alone
    // does not grant a member access to a template or its exercise details.
    const assignments = new Set(view.available === true && Array.isArray(view.workouts)
      ? view.workouts.filter(row => row.status !== 'cancelled').map(row => row.id) : []);
    async function assignmentRead(name, id) {
      if (!isCurrent() || !id || !assignments.has(id)) throw new Error('Workout unavailable');
      const data = await read(name, { p_assignment_id: id });
      if (!isCurrent()) throw new Error('Member view changed');
      return data;
    }
    window.RVAClientWorkouts.render(content, view, {
      fitness: view.available === true ? window.RVAFitness?.create(client, isCurrent) : null,
      detail: id => assignmentRead('get_my_client_workout_detail', id),
      async complete(id) {
        if (await assignmentRead('complete_my_client_workout', id) !== true) {
          throw new Error('Workout completion unavailable');
        }
      },
    });
  }

  async function authorize() {
    const run = ++revision;
    const isCurrent = () => run === revision;
    try {
      const { data, error } = await client.auth.getUser();
      if (!isCurrent()) return;
      const userId = data?.user?.id;
      if (error || !userId) {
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
      const view = await loadView();
      if (!isCurrent()) return;
      renderView(view, isCurrent);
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
      const change = ++revision;
      lock('Checking your account access…');
      setTimeout(() => { if (change === revision) void authorize(); }, 0);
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
