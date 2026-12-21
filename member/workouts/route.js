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
    async function memberRead(request) {
      if (!isCurrent()) throw new Error('Member view changed');
      const { data, error } = await request;
      if (!isCurrent()) throw new Error('Member view changed');
      if (error) throw error;
      return data;
    }
    function assignmentRead(name, id) {
      if (!isCurrent() || view.available !== true) throw new Error('Workout unavailable');
      return memberRead(client.rpc(name, { p_assignment_id: id }));
    }
    window.RVAClientWorkouts.render(content, view, {
      // Use the signed-in client's published catalog reads. Keep assignment
      // keys and personalized details out of the read-only template path.
      async library() {
        const rows = await memberRead(client.from('workout_templates')
          .select('id,title,duration_minutes,difficulty,category,workout_type,muscle_groups,joints_used')
          .eq('status', 'published').order('title'));
        return rows.map(row => ({ ...row, category: row.workout_type || row.category }));
      },
      async libraryDetail(id) {
        const template = await memberRead(client.from('workout_templates')
          .select(`description,environment,equipment,items:workout_template_exercises(
            sets,reps,duration_seconds,rest_seconds,notes,
            exercise:exercise_catalog(name,instructions,video_url,equipment,coaching_cues,restriction_notes,
              muscle_groups:rva_muscles,primary_muscle_group,secondary_muscle_groups))`)
          .eq('id', id).eq('status', 'published').eq('items.exercise.status', 'published')
          .order('sort_order', { referencedTable: 'items' }).order('id', { referencedTable: 'items' })
          .single());
        const exercises = template.items.filter(item => item.exercise)
          .map(({ exercise, ...prescription }) => ({ ...exercise, ...prescription }));
        return { ...template, exercises };
      },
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
