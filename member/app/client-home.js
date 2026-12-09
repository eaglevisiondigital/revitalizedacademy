(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const wait = el('client-wait');
  const status = el('client-status');
  const workspace = el('client-workspace');
  const feature = el('client-feature');
  const home = el('client-home');
  const dashboard = el('client-dashboard');
  const fallback = el('client-home-fallback');
  const habits = el('client-habits');
  const pageTitle = el('client-page-title');
  const shell = window.RVAClientShell;
  const pageNames = {
    courses: 'Courses', nutrition: 'Meal Plans', diary: 'Nutrition Diary', 'nutrition-summary': 'Nutrition Summary',
    files: 'Files', messages: 'Coaching', progress: 'Progress', roadmap: 'Vitality Roadmap',
    community: 'Community', shop: 'ReFuel Store', more: 'More', appointments: 'Coaching', help: 'Help Center',
  };
  const modules = {
    courses: window.RvaClientCourses,
    nutrition: window.RVAClientNutrition,
    diary: window.RVAClientNutrition,
    'nutrition-summary': { mount: window.RVAClientNutrition?.mountSummary },
    files: window.RvaClientFiles,
    messages: window.RvaClientMessaging,
    progress: window.RVAClientProgress,
    roadmap: window.RVAClientRoadmap,
    community: window.RVAClientCommunity,
    appointments: window.RVAClientScheduling,
    shop: { mount: shell?.mountShop },
    more: { mount: shell?.mountMore },
    help: { mount: openHelp },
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
  let habitRun = 0;
  let habitsDay;
  let disposeFeature;

  async function openHelp(options) {
    options.root.textContent = 'Loading Help Center…';
    try {
      const { mountHelp } = await import('./client-help.mjs');
      if (options.isCurrent()) mountHelp(options);
    } catch {
      if (options.isCurrent()) options.root.textContent = 'Help Center could not load. Reopen it to try again.';
    }
  }

  function clearFeature() {
    pageRun += 1;
    if (typeof disposeFeature === 'function') disposeFeature();
    disposeFeature = undefined;
    habitsDay = undefined;
    feature.replaceChildren();
    dashboard?.replaceChildren();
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

  async function readHabits(day) {
    const { data, error } = await client.rpc('get_my_client_migration_habits', { p_date: day });
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Habit check-ins unavailable');
    return data;
  }

  function showCheckIn(button, habit, checkedIn) {
    button.disabled = checkedIn;
    button.dataset.checkedIn = String(checkedIn);
    button.textContent = checkedIn ? 'Checked in' : 'Check in';
    button.setAttribute('aria-label', button.textContent + ' for ' + habit.title);
  }

  async function renderHabits(isCurrent, day) {
    const run = ++habitRun;
    const current = () => isCurrent() && run === habitRun;
    habitsDay = day;
    habits.textContent = 'Loading habits…';
    try {
      const data = await readHabits(day);
      if (!current()) return;
      if (!data.length) {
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
        showCheckIn(button, habit, habit.value != null);
        button.addEventListener('click', async () => {
          if (!current() || button.disabled) return;
          const today = localDate();
          if (today !== day) {
            await renderHabits(isCurrent, today);
            return;
          }
          button.disabled = true;
          feedback.textContent = 'Saving check-in…';
          try {
            const result = await client.rpc('check_in_my_client_migration_habit', {
              p_habit_id: habit.id, p_date: day,
            });
            if (!current()) return;
            if (result.error) throw result.error;
            const stored = (await readHabits(day)).find(row => row.id === habit.id);
            if (!current()) return;
            if (stored?.value == null) throw new Error('Missing habit check-in');
            showCheckIn(button, habit, true);
            feedback.textContent = habit.title + ' check-in saved.';
          } catch {
            if (!current()) return;
            showCheckIn(button, habit, false);
            feedback.textContent = 'The check-in could not be confirmed. Please try again.';
          }
        });
        row.append(label, button);
        list.append(row);
      }
      habits.replaceChildren(list, feedback);
    } catch {
      if (!current()) return;
      const message = document.createElement('p');
      message.setAttribute('role', 'status');
      message.textContent = 'Habits could not be loaded.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Retry habits';
      retry.addEventListener('click', () => renderHabits(isCurrent, localDate()));
      habits.replaceChildren(message, retry);
    }
  }

  async function readDashboard(day) {
    const { data, error } = await client.rpc('get_my_client_dashboard', { p_date: day });
    if (error) throw error;
    if (!data || !Array.isArray(data.habits)) throw new Error('Dashboard unavailable');
    return data;
  }

  async function renderHome(isCurrent, focus) {
    const day = localDate();
    habitsDay = day;
    if (dashboard && fallback && window.RVAClientDashboard) {
      dashboard.hidden = false;
      dashboard.textContent = 'Loading dashboard…';
      fallback.hidden = true;
      try {
        const snapshot = await readDashboard(day);
        if (!isCurrent()) return;
        window.RVAClientDashboard.render(dashboard, snapshot, {
          appearance: {
            level: account.dashboard_level,
            showSecondary: false,
            boardPortrait: window.RVA_ENV.environment === 'staging' && account.dashboard_portrait === 'approved-board',
          },
          isCurrent,
          async checkIn(habit, key) {
            if (!isCurrent()) return;
            if (day !== localDate()) {
              navigate(true);
              return;
            }
            const { data, error } = await client.rpc('sync_my_habit_checkin', {
              p_idempotency_key: key,
              p_habit_id: habit.id,
              p_checkin_date: day,
              p_value: habit.target,
            });
            if (!isCurrent()) return;
            if (error || data?.status !== 'ok' || !data.record_id) throw error || new Error('Missing check-in receipt');
            return readDashboard(day);
          },
        });
        if (focus) el('client-dashboard-title')?.focus();
        return;
      } catch {
        if (!isCurrent()) return;
        dashboard.hidden = true;
        dashboard.replaceChildren();
        fallback.hidden = false;
      }
    }
    renderHabits(isCurrent, day);
    if (focus) el('client-greeting').focus();
  }

  function navigate(focus = false) {
    if (!account) return;
    clearFeature();
    const url = new URL(window.location.href);
    const route = /^\/member\/app\/nutrition-summary\/?$/.test(url.pathname)
      ? 'nutrition-summary' : url.hash.slice(1).split('?')[0];
    const routeParams = new URLSearchParams(url.hash.split('?')[1]);
    const recipe = routeParams.get('recipe');
    const current = route === 'nutrition' && recipe ? 'diary' : modules[route]?.mount ? route : 'home';
    const nav = workspace.querySelector('[data-client-dock]');
    if (nav) shell?.setCurrent(nav, current);
    const header = el('client-header');
    const action = el('client-action');
    if (header && action) {
      const isHome = current === 'home';
      header.dataset.view = current;
      const isHelp = current === 'help';
      action.href = isHome ? '/member/account/#notifications' : isHelp ? '#help?search' : '/member/app/#more?search';
      action.setAttribute('aria-label', isHome ? 'Notifications' : isHelp ? 'Search help articles' : 'Search member sections');
      for (const icon of action.children) icon.toggleAttribute('hidden', icon.dataset.action !== (isHome ? 'notifications' : 'search'));
    }
    const run = pageRun;
    const isCurrent = () => Boolean(account) && run === pageRun;
    pageTitle.textContent = pageNames[current] || '';
    pageTitle.hidden = current === 'home';
    el('client-brand').hidden = current !== 'home';
    const back = el('client-back');
    back.hidden = current === 'home';
    back.href = current === 'help' ? '#more' : '/member/app/#home';
    if (current === 'diary') back.href = '/member/app/#nutrition';
    back.setAttribute('aria-label', current === 'help' ? 'Back to More' : current === 'diary' ? 'Back to Meal Plans' : 'Back to Home');
    if (current === 'nutrition-summary' && /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '')) {
      back.href = `/member/app/?date=${url.searchParams.get('date')}#nutrition`;
    }
    home.hidden = current !== 'home';
    feature.hidden = current === 'home';
    if (current === 'home') {
      renderHome(isCurrent, focus);
      return;
    }
    feature.tabIndex = -1;
    if (focus) feature.focus();
    try {
      disposeFeature = modules[current].mount({
        root: feature, client, userId, contactId: account.contact_id, isCurrent,
        initialDate: url.searchParams.get('date'), usesPageHeader: Boolean(el('client-page-title')),
        initialRecipe: recipe, sectionMode: current === 'nutrition' ? 'plan' : current === 'diary' ? 'diary' : undefined,
        routeParams, focus,
        search: url.hash.endsWith('?search'),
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
      if (needsRender || (habitsDay && habitsDay !== localDate())) navigate();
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
