(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const wait = el('client-wait');
  const status = el('client-status');
  const workspace = el('client-workspace');
  const feature = el('client-feature');
  const home = el('client-home');
  const habits = el('client-habits');
  const pageTitle = el('client-page-title');
  const pageNames = { courses: 'Courses', nutrition: 'Meal Plans', 'nutrition-summary': 'Nutrition Summary', files: 'Files', messages: 'Messages' };
  const modules = {
    courses: window.RvaClientCourses,
    nutrition: window.RVAClientNutrition,
    'nutrition-summary': { mount: window.RVAClientNutrition?.mountSummary },
    files: window.RvaClientFiles,
    messages: window.RvaClientMessaging,
  };

  if (!window.RVA_ENV || !window.supabase) {
    status.textContent = 'Account configuration is unavailable. Please try again later.';
    return;
  }
  const client = window.supabase.createClient(window.RVA_ENV.supabaseUrl, window.RVA_ENV.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  let account = null;
  let userId = null;
  let verifyingUserId = null;
  let authorizationRun = 0;
  let pageRun = 0;
  let disposeFeature;

  function clearFeature() {
    pageRun += 1;
    disposeFeature?.();
    disposeFeature = undefined;
    feature.replaceChildren();
    habits.replaceChildren();
  }

  function clearWorkspace(message) {
    account = null;
    userId = null;
    verifyingUserId = null;
    workspace.hidden = true;
    wait.hidden = false;
    el('client-greeting').textContent = 'Welcome back';
    status.textContent = message;
    clearFeature();
  }

  function localDate() {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map(value => String(value).padStart(2, '0')).join('-');
  }

  async function renderHabits(isCurrent, day) {
    habits.textContent = 'Loading habits…';
    try {
      const { data, error } = await client.rpc('get_my_client_migration_habits', { p_date: day });
      if (!isCurrent()) return;
      if (error) throw error;
      if (!data?.length) {
        habits.textContent = 'No daily habits are assigned today.';
        return;
      }
      const list = document.createElement('ul');
      const feedback = document.createElement('p');
      feedback.setAttribute('role', 'status');
      for (const habit of data) {
        const row = document.createElement('li');
        const label = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = habit.title;
        label.append(title);
        if (habit.target_per_period != null) {
          const target = document.createElement('small');
          target.textContent = [habit.target_per_period, habit.unit].filter(Boolean).join(' ');
          label.append(target);
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.disabled = habit.value != null;
        button.textContent = button.disabled ? 'Checked in' : 'Check in';
        button.setAttribute('aria-label', button.textContent + ' for ' + habit.title);
        button.addEventListener('click', async () => {
          if (!isCurrent()) return;
          button.disabled = true;
          feedback.textContent = 'Saving check-in…';
          try {
            const result = await client.rpc('check_in_my_client_migration_habit', {
              p_habit_id: habit.id, p_date: day,
            });
            if (result.error) throw result.error;
            if (isCurrent()) await renderHabits(isCurrent, day);
          } catch {
            if (!isCurrent()) return;
            button.disabled = false;
            feedback.textContent = 'Check-in could not be saved. Please try again.';
          }
        });
        row.append(label, button);
        list.append(row);
      }
      habits.replaceChildren(list, feedback);
    } catch {
      if (isCurrent()) habits.textContent = 'Habits could not be loaded. Open Home again to retry.';
    }
  }

  function navigate(focus = false) {
    if (!account) return;
    clearFeature();
    const url = new URL(window.location.href);
    const route = /^\/member\/app\/nutrition-summary\/?$/.test(url.pathname)
      ? 'nutrition-summary' : url.hash.slice(1);
    const current = Object.hasOwn(modules, route) ? route : 'home';
    for (const link of workspace.querySelectorAll('.rva-client-nav a')) {
      const section = current === 'nutrition-summary' ? 'nutrition' : current;
      if (link.hash === '#' + section) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const run = pageRun;
    const isCurrent = () => Boolean(account) && run === pageRun;
    pageTitle.textContent = pageNames[current] || '';
    pageTitle.hidden = current === 'home';
    el('client-brand').hidden = current !== 'home';
    el('client-back').hidden = current === 'home';
    home.hidden = current !== 'home';
    feature.hidden = current === 'home';
    if (current === 'home') {
      renderHabits(isCurrent, localDate());
      if (focus) el('client-greeting').focus();
      return;
    }
    feature.tabIndex = -1;
    if (focus) feature.focus();
    try {
      disposeFeature = modules[current].mount({
        root: feature, client, userId, isCurrent, contactId: account.contact_id,
        initialDate: url.searchParams.get('date'), usesPageHeader: Boolean(el('client-page-title')),
      });
    } catch {
      feature.textContent = 'This section could not be opened. Choose it again to retry.';
    }
  }

  async function authorize() {
    const run = ++authorizationRun;
    try {
      const auth = await client.auth.getUser();
      if (run !== authorizationRun) return;
      const currentUser = auth.data?.user?.id;
      if (!currentUser) {
        if (!auth.error || [400, 401, 403].includes(auth.error.status) || auth.error.name === 'AuthSessionMissingError') {
          clearWorkspace('Returning to sign-in…');
          window.location.replace('/member/');
        } else {
          clearWorkspace('We couldn’t verify your sign-in. Reload the page to try again.');
        }
        return;
      }
      verifyingUserId = currentUser;
      const access = await client.rpc('get_my_client_migration_access');
      if (run !== authorizationRun) return;
      if (access.error) throw access.error;
      if (!access.data?.contact_id) {
        clearWorkspace('Returning to your account…');
        window.location.replace('/member/');
        return;
      }
      const needsRender = !account || userId !== currentUser || account.contact_id !== access.data.contact_id;
      account = access.data;
      userId = currentUser;
      el('client-greeting').textContent = account.first_name ? 'Welcome back, ' + account.first_name : 'Welcome back';
      wait.hidden = true;
      workspace.hidden = false;
      if (needsRender) navigate();
    } catch {
      if (run === authorizationRun) clearWorkspace('Client access could not be checked. Reload the page to try again.');
    }
  }

  window.addEventListener('hashchange', () => navigate(true));
  window.addEventListener('pageshow', event => { if (event.persisted) authorize(); });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    authorizationRun += 1;
    clearWorkspace('Checking your account access…');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') authorize();
  });
  el('client-sign-out').addEventListener('click', async () => {
    authorizationRun += 1;
    clearWorkspace('Signing out…');
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      window.location.replace('/member/');
    } catch {
      status.textContent = 'Sign-out could not be completed. Close this tab and try again.';
    }
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      authorizationRun += 1;
      clearWorkspace('Signed out.');
      window.location.replace('/member/');
    } else if (verifyingUserId && session?.user?.id && session.user.id !== verifyingUserId) {
      authorizationRun += 1;
      clearWorkspace('Checking your account access…');
      setTimeout(authorize, 0);
    }
  });
  authorize();
})();
