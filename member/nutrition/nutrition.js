(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const access = byId('nutrition-access');
  const status = byId('nutrition-access-status');
  const diary = byId('rm-nutrition-diary-card');
  const navigation = byId('nutrition-navigation');
  const signIn = byId('nutrition-sign-in');
  const signOut = byId('nutrition-sign-out');
  const retry = byId('nutrition-access-retry');
  const environment = window.RVA_ENV;
  if (!environment || environment.environment === 'production' || !window.supabase) {
    status.textContent = 'Nutrition is unavailable in this environment.';
    return;
  }

  const client = window.supabase.createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  window.RA_MEMBER_CLIENT = client;
  window.RA_MEMBER_NUTRITION_ENABLED = false;
  let generation = 0;
  let currentUser = null;
  let signingOut = false;

  function showAccess(message, action) {
    access.hidden = false;
    status.textContent = message;
    signIn.hidden = action !== 'sign-in';
    retry.hidden = action !== 'retry';
  }

  function clearPrivate() {
    generation++;
    currentUser = null;
    signOut.hidden = true;
    navigation.hidden = true;
    diary.classList.add('hidden');
    window.RA_MEMBER_NUTRITION_ENABLED = false;
    document.dispatchEvent(new CustomEvent('ra:member-access-reset'));
  }

  function signedOut() {
    clearPrivate();
    showAccess('Sign in to the member area, then return to this tab to open your nutrition diary.', 'sign-in');
  }

  async function load() {
    if (signingOut) return;
    clearPrivate();
    showAccess('Checking nutrition access…');
    const run = generation;
    try {
      const { data, error } = await client.auth.getUser();
      if (run !== generation) return;
      if (!data?.user?.id && (!error || error.name === 'AuthSessionMissingError')) {
        signedOut();
        return;
      }
      if (error || !data?.user?.id) throw error || new Error('Member identity is unavailable');

      currentUser = data.user.id;
      signOut.hidden = false;
      const allowed = await client.rpc('member_paid_access_allowed');
      if (run !== generation) return;
      if (allowed.error) throw allowed.error;
      if (allowed.data !== true) {
        showAccess('An active membership is needed to open the nutrition diary.');
        return;
      }

      const bootstrap = await client.from('my_app_bootstrap_v2').select('access').maybeSingle();
      if (run !== generation) return;
      if (bootstrap.error) throw bootstrap.error;
      if (bootstrap.data?.access?.nutrition_enabled !== true) {
        showAccess('Nutrition is unavailable for your membership.');
        return;
      }

      access.hidden = true;
      navigation.hidden = false;
      window.RA_MEMBER_NUTRITION_ENABLED = true;
      document.dispatchEvent(new CustomEvent('ra:member-dashboard-loaded', { detail: { nutritionEnabled: true } }));
    } catch {
      if (run === generation) showAccess('Nutrition access could not be checked. Please try again.', 'retry');
    }
  }

  retry.addEventListener('click', load);
  signOut.addEventListener('click', async () => {
    if (signingOut) return;
    signingOut = true;
    clearPrivate();
    showAccess('Signing out…');
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      signedOut();
    } catch {
      signOut.hidden = false;
      showAccess('Sign-out could not be completed. Select Sign out to try again.');
    } finally {
      signingOut = false;
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') signedOut();
    else if (!signingOut && session?.user?.id &&
      (event === 'USER_UPDATED' || ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session.user.id !== currentUser))) {
      clearPrivate();
      showAccess('Checking nutrition access…');
      const run = generation;
      window.setTimeout(() => { if (run === generation) load(); }, 0);
    }
  });

  window.addEventListener('pagehide', clearPrivate);
  window.addEventListener('pageshow', event => { if (event.persisted) load(); });
  void load();
})();
