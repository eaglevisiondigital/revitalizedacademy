(() => {
  'use strict';

  const env = window.RVA_ENV;
  const byId = id => document.getElementById(id);
  const gate = byId('account-gate');
  const status = byId('account-status');
  const signIn = byId('account-sign-in');
  const signOut = byId('account-sign-out');
  const retry = byId('account-retry');
  const navigation = byId('account-navigation');
  const heading = byId('account-heading');
  const unread = byId('account-unread');
  const billingRoot = byId('member-billing');
  const notificationsRoot = byId('member-notifications');

  function showGate(message, { canSignIn = false, canRetry = false } = {}) {
    gate.hidden = false;
    status.textContent = message;
    signIn.hidden = !canSignIn;
    retry.hidden = !canRetry;
  }

  if (!env || !window.supabase || !window.RvaMemberBilling || !window.RVAMemberNotifications) {
    showGate('Member account is currently unavailable. Please try again later.');
    return;
  }

  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const eligibleStates = new Set(['ready', 'invited', 'onboarding', 'active', 'payment_suspended']);
  const views = {
    billing: { label: 'Billing', root: billingRoot },
    notifications: { label: 'Notifications', root: notificationsRoot },
  };
  let epoch = 0;
  let expectedUserId = null;
  let billing;
  let notifications;
  let signingOut = false;
  let pageHidden = false;
  const loaded = new Set();

  function setUnread(count) {
    unread.hidden = !(count > 0);
    unread.textContent = count > 0 ? String(count) : '';
    unread.setAttribute('aria-label', count > 0 ? `${count} unread` : '');
  }

  function clearAccount() {
    epoch++;
    billing?.reset();
    notifications?.clear();
    billing = null;
    notifications = null;
    loaded.clear();
    billingRoot.replaceChildren();
    notificationsRoot.replaceChildren();
    billingRoot.hidden = true;
    notificationsRoot.hidden = true;
    navigation.hidden = true;
    signOut.hidden = true;
    heading.textContent = 'Member Account';
    document.title = 'Member Account | ReVitalized Academy';
    setUnread(0);
  }

  function showView() {
    if (!billing || !notifications) return;
    const name = location.hash === '#notifications' ? 'notifications' : 'billing';
    const view = views[name];
    heading.textContent = view.label;
    document.title = `${view.label} | ReVitalized Academy`;
    for (const [key, { root }] of Object.entries(views)) root.hidden = name !== key;
    for (const link of navigation.querySelectorAll('[data-view]')) {
      if (link.dataset.view === name) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (!loaded.has(name)) {
      loaded.add(name);
      const run = epoch;
      const surface = name === 'billing' ? billing : notifications;
      Promise.resolve().then(() => {
        if (run === epoch) return surface.load();
      }).catch(() => {
        if (run !== epoch) return;
        const message = document.createElement('p');
        message.setAttribute('role', 'status');
        message.textContent = `Unable to load ${view.label.toLowerCase()}. Reload the page to try again.`;
        view.root.replaceChildren(message);
      });
    }
  }

  async function authorize(run, userId) {
    if (run !== epoch) return;
    try {
      const { data, error } = await client.auth.getUser();
      if (run !== epoch) return;
      const verifiedUserId = data?.user?.id;
      if (error || !verifiedUserId || (userId !== undefined && verifiedUserId !== userId)) {
        showGate('Sign in to see your billing and notifications.', { canSignIn: true });
        return;
      }
      expectedUserId = verifiedUserId;
      const access = await client.from('client_access').select('status, needs_onboarding_claim')
        .eq('user_id', verifiedUserId).maybeSingle();
      if (run !== epoch) return;
      if (access.error) throw access.error;
      if (!eligibleStates.has(access.data?.status) || access.data.needs_onboarding_claim) {
        showGate('Open your enrollment to check member access.', { canSignIn: true });
        signOut.hidden = false;
        return;
      }

      billing = window.RvaMemberBilling.mount(billingRoot, client);
      notifications = window.RVAMemberNotifications.mount({
        root: notificationsRoot,
        client,
        userId: verifiedUserId,
        onUnreadCountChange: count => { if (run === epoch) setUnread(count); },
      });
      gate.hidden = true;
      navigation.hidden = false;
      signOut.hidden = false;
      showView();
    } catch {
      if (run === epoch) {
        clearAccount();
        showGate('Member access could not be checked.', { canSignIn: true, canRetry: true });
      }
    }
  }

  function checkAccess(userId) {
    clearAccount();
    if (userId === null) {
      showGate('Sign in to see your billing and notifications.', { canSignIn: true });
      return;
    }
    showGate('Checking your member access…');
    const run = epoch;
    // Leave the Auth callback before calling into the same Supabase client.
    setTimeout(() => authorize(run, userId), 0);
  }

  client.auth.onAuthStateChange((event, session) => {
    if (signingOut || pageHidden) return;
    const nextUserId = session?.user?.id ?? null;
    if (event === 'INITIAL_SESSION' || event === 'SIGNED_OUT' || nextUserId !== expectedUserId) {
      expectedUserId = nextUserId;
      checkAccess(expectedUserId);
    }
  });
  // Keep private content out of the browser’s back/forward snapshot.
  window.addEventListener('pagehide', () => {
    pageHidden = true;
    clearAccount();
    showGate('Checking your member access…');
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    pageHidden = false;
    expectedUserId = null;
    // The session can change while the page is cached.
    if (!signingOut) checkAccess();
  });
  window.addEventListener('hashchange', showView);
  retry.addEventListener('click', () => checkAccess(expectedUserId ?? undefined));
  signOut.addEventListener('click', async () => {
    signingOut = true;
    expectedUserId = null;
    clearAccount();
    showGate('Signing out…');
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      showGate('Signed out.', { canSignIn: true });
    } catch {
      showGate('Sign-out could not be completed. Close this tab and retry.');
    } finally {
      signingOut = false;
    }
  });
})();
