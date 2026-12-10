(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const dashboard = byId('client-dashboard');
  const progress = byId('client-progress');
  const roadmap = byId('client-roadmap');
  const nav = byId('client-nav');
  const account = byId('client-account-actions');
  const state = byId('client-state');
  const signIn = byId('client-sign-in');
  const enrollment = byId('client-enrollment');
  const retry = byId('client-retry');
  let revision = 0;
  let observedUser;
  let verifiedUser;
  let signingOut = false;
  let signOutPending = false;

  function localDate() {
    const date = new Date();
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(value => String(value).padStart(2, '0')).join('-');
  }

  function showState(title, message, action) {
    state.hidden = false;
    byId('client-state-title').textContent = title;
    byId('client-state-message').textContent = message;
    signIn.hidden = action !== 'sign-in';
    enrollment.hidden = action !== 'enrollment';
    retry.hidden = action !== 'retry';
  }

  function clearPrivate() {
    revision++;
    dashboard.replaceChildren();
    progress.replaceChildren();
    roadmap.replaceChildren();
    dashboard.hidden = progress.hidden = roadmap.hidden = nav.hidden = account.hidden = true;
  }

  if (!window.RVA_ENV || !window.supabase) {
    showState('Member home unavailable', 'Account connections are temporarily unavailable.');
    return;
  }

  const client = window.supabase.createClient(window.RVA_ENV.supabaseUrl, window.RVA_ENV.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });

  function signedOut() {
    showState('Welcome to ReVitalized Academy', 'Sign in to open your member dashboard.', 'sign-in');
  }

  async function read(name, args) {
    const response = await client.rpc(name, args);
    if (response.error) throw response.error;
    return response.data;
  }

  function route() {
    const hash = window.location.hash;
    if (hash === '#progress') return 'progress';
    if (hash === '#roadmap') return 'roadmap';
    if (hash === '#messages') return 'messages';
    return 'dashboard';
  }

  function openView(active, data, focus) {
    let target = dashboard;
    let title = 'Member Dashboard';
    if (active === 'progress') {
      target = progress;
      title = 'Progress';
      window.RVAClientProgress.render(target, data, { headingLevel: 1 });
    } else if (active === 'roadmap') {
      target = roadmap;
      title = 'Vitality Roadmap';
      window.RVAClientRoadmap.render(target, data);
    } else {
      window.RVAClientDashboard.render(target, data);
    }
    for (const link of nav.querySelectorAll('[data-client-route]')) {
      if (link.dataset.clientRoute === active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    document.title = `${title} | ReVitalized Academy`;
    target.hidden = nav.hidden = account.hidden = false;
    state.hidden = true;

    if (active === 'messages') {
      const messages = byId('client-messages');
      if (!messages) return;
      messages.open = true;
      messages.scrollIntoView?.({ block: 'start' });
      messages.querySelector('summary')?.focus({ preventScroll: true });
    } else if (focus) {
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'start' });
    }
  }

  async function load(focus = false) {
    if (signOutPending) return;
    clearPrivate();
    const run = revision;
    const active = route();
    showState('Your member home', 'Checking member access…');
    try {
      const { data, error } = await client.auth.getUser();
      if (run !== revision) return;
      const userId = data?.user?.id;
      if (!userId && (!error || error.name === 'AuthSessionMissingError')) {
        verifiedUser = undefined;
        signedOut();
        return;
      }
      if (error || !userId) throw error || new Error('Member identity unavailable');
      if (observedUser && userId !== observedUser) throw new Error('Member identity changed');
      verifiedUser = userId;
      const allowed = await read('member_paid_access_allowed');
      if (run !== revision) return;
      if (allowed !== true) {
        account.hidden = false;
        showState('Member access is unavailable', 'Check your enrollment status for next steps.', 'enrollment');
        return;
      }
      let snapshot;
      if (active === 'roadmap') {
        snapshot = await read('get_my_client_roadmap');
      } else if (active === 'progress') {
        snapshot = await read('get_my_client_progress', {
          p_days: 30, p_end_date: localDate(), p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        });
      } else {
        snapshot = await read('get_my_client_dashboard', { p_date: localDate() });
      }
      if (run !== revision) return;
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw new Error('Member snapshot unavailable');
      openView(active, snapshot, focus);
    } catch {
      if (run !== revision) return;
      clearPrivate();
      account.hidden = !verifiedUser;
      showState('Member home unavailable', 'We couldn’t load this view. Please try again.', 'retry');
    }
  }

  async function signOut() {
    if (signingOut) return;
    signingOut = signOutPending = true;
    observedUser = verifiedUser = undefined;
    clearPrivate();
    showState('Your member home', 'Signing out…');
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      signOutPending = false;
      signedOut();
    } catch {
      account.hidden = false;
      showState('Sign-out incomplete', 'Select Sign out to try again.');
    } finally {
      signingOut = false;
    }
  }

  retry.addEventListener('click', () => load());
  byId('client-sign-out').addEventListener('click', signOut);
  window.addEventListener('hashchange', () => load(true));
  window.addEventListener('pagehide', clearPrivate);
  window.addEventListener('pageshow', event => { if (event.persisted) load(); });

  client.auth.onAuthStateChange((event, session) => {
    const nextUser = session?.user?.id;
    if (event === 'SIGNED_OUT') {
      signOutPending = false;
      observedUser = verifiedUser = undefined;
      clearPrivate();
      signedOut();
    } else if (nextUser && (event === 'USER_UPDATED' || ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && nextUser !== verifiedUser))) {
      observedUser = nextUser;
      verifiedUser = undefined;
      clearPrivate();
      showState('Your member home', 'Checking member access…');
      setTimeout(() => load(), 0);
    }
  });

  load();
})();
