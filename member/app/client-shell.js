(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const wait = el('client-wait');
  const status = el('client-status');
  const workspace = el('client-workspace');
  const panel = el('home-panel');
  const environment = window.RVA_ENV;
  if (!environment || !window.supabase) {
    status.textContent = 'Account configuration is unavailable. Reload the page to try again.';
    return;
  }

  const client = window.supabase.createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const profilePhoto = window.RVAHomeProfilePhoto?.connect(client);
  const memberIntake = window.RVAMemberIntake?.connect(client, {
    refreshAge: () => profilePhoto?.refreshReportedAge?.(),
    onSummary: () => window.RVAClientDashboardView.renderScore(document, snapshot, dashboardLoading, memberIntake)
  });
  const healthMission = window.RVAHealthMission?.connect(client, { onSaved: () => void loadDashboard(authorization) });
  let dashboardRead = 0;
  let identity;
  let authorization = 0;
  let signingOut = false;
  let snapshot = null;
  let dashboardLoading = false;
  let activePanel;

  const { numeric, localDate } = window.RVAClientDashboardView;
  function renderDashboard(data, loading = false) {
    snapshot = data;
    dashboardLoading = loading;
    window.RVAClientDashboardView.render(document, data, loading, memberIntake);
    if (panel.open && activePanel === 'coaching') renderPanel(activePanel);
  }

  async function loadNotificationBadge(run) {
    try {
      const result = await client.rpc('my_app_dashboard_summary');
      if (run !== authorization || result.error) return;
      el('unread-indicator').hidden = !(numeric(result.data?.recent_unread_notifications) > 0);
    } catch {
      // The notification page stays available if the badge cannot be read.
    }
  }

  // This shortcut opens the staff portal. The portal rechecks access before
  // loading any client records, including when someone follows a copied link.
  const coachingClients = el('my-coaching-clients');
  let coachLinkRead = 0;
  async function checkCoachLink(run) {
    const request = ++coachLinkRead;
    if (!coachingClients) return;
    coachingClients.hidden = true;
    try {
      const { data, error } = await client.rpc('get_my_staff_access');
      const staff = Array.isArray(data) ? data[0] : data;
      if (run !== authorization || request !== coachLinkRead || error || staff?.status !== 'active' || staff.role !== 'coach' ||
          !['complete', 'waived'].includes(staff.onboarding_status)) return;
      const permissions = await client.from('my_staff_permissions_view').select('permission_key,allowed')
        .in('permission_key', ['crm.view', 'coaching.view']);
      if (run !== authorization || request !== coachLinkRead || permissions.error) return;
      coachingClients.hidden = !['crm.view', 'coaching.view'].every(key =>
        permissions.data?.some(row => row.permission_key === key && row.allowed === true));
    } catch {
      // Staff navigation is optional. Member coaching stays available.
    }
  }

  function lock(message) {
    if (coachingClients) coachingClients.hidden = true;
    identity = undefined;
    if (panel.open) panel.close();
    profilePhoto?.reset();
    memberIntake?.reset();
    healthMission?.reset();
    renderDashboard(null);
    el('unread-indicator').hidden = true;
    workspace.hidden = true;
    wait.hidden = false;
    status.textContent = message;
  }

  async function authorize() {
    if (signingOut) return;
    const run = ++authorization;
    try {
      const { data, error } = await client.auth.getUser();
      if (run !== authorization) return;
      const userId = data?.user?.id;
      if (!userId) {
        if (error && error.name !== 'AuthSessionMissingError' && ![400, 401, 403].includes(error.status)) throw error;
        lock('Sign in through your account to continue.');
        return;
      }
      if (identity !== userId) lock('Checking your account access…');
      const paid = await client.rpc('member_paid_access_allowed');
      if (run !== authorization) return;
      if (paid.error) throw paid.error;
      if (paid.data !== true) {
        lock('Your account will show the remaining steps for member access.');
        return;
      }
      const opening = identity !== userId;
      identity = userId;
      wait.hidden = true;
      workspace.hidden = false;
      if (opening) renderDashboard(null, true);
      void profilePhoto?.load(userId);
      void memberIntake?.load(userId);
      void healthMission?.load(userId);
      void loadDashboard(run);
      void loadNotificationBadge(run);
      if (panel.open && activePanel === 'more') void checkCoachLink(run);
    } catch {
      if (run === authorization) lock('Member access could not be checked. Reload the page to try again.');
    }
  }

  async function loadDashboard(run) {
    const request = ++dashboardRead;
    const day = localDate();
    const [home, progress] = await Promise.allSettled([
      client.rpc('get_my_client_dashboard', { p_date: day }),
      client.rpc('get_my_habit_progress', { p_date: day, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    ]);
    if (run !== authorization || request !== dashboardRead || !identity) return;
    if (day !== localDate()) return loadDashboard(run);
    const dashboard = home.status === 'fulfilled' && !home.value.error ? home.value.data : null;
    const habits = progress.status === 'fulfilled' && !progress.value.error && progress.value.data?.date === day
      ? progress.value.data : null;
    // Only the dated habit read verifies today's due list and streak.
    renderDashboard(dashboard || habits ? {
      ...dashboard,
      habits: habits?.habits,
      streak: habits?.streak,
      dashboard_level: habits?.dashboard_level,
    } : null);
  }

  function renderPanel(kind) {
    const content = el('panel-content');
    content.replaceChildren();
    el('more-links').hidden = kind !== 'more';
    el('panel-title').textContent = { more: 'More', coaching: 'Coaching', notifications: 'Notifications' }[kind];
    if (kind === 'coaching' || kind === 'notifications') {
      const message = document.createElement('p');
      if (kind === 'coaching') {
        const coaching = snapshot?.next_coaching;
        const date = coaching?.date ? new Date(coaching.date) : null;
        message.textContent = date && Number.isFinite(date.getTime())
          ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
            + (coaching.coach_name ? ' · ' + coaching.coach_name : '')
          : (dashboardLoading ? 'Loading coaching details…' : snapshot ? 'No upcoming coaching session.' : 'Coaching details are unavailable.');
      } else {
        const unread = numeric(snapshot?.unread_messages);
        message.textContent = unread === null ? 'Unread messages are unavailable.'
          : (unread === 1 ? '1 unread message.' : unread + ' unread messages.');
      }
      content.append(message);
    }
  }

  function showPanel(kind) {
    if (workspace.hidden) return;
    activePanel = kind;
    renderPanel(kind);
    if (kind === 'more') void checkCoachLink(authorization);
    if (!panel.open) panel.showModal();
  }
  panel.addEventListener('close', () => { activePanel = undefined; });

  document.querySelectorAll('[data-panel]').forEach(button => {
    button.addEventListener('click', () => showPanel(button.dataset.panel));
  });
  el('client-sign-out').addEventListener('click', async () => {
    signingOut = true;
    authorization += 1;
    lock('Signing out…');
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
      authorization += 1;
      lock('You are signed out.');
    } else if (session?.user?.id && identity !== session.user.id && event !== 'INITIAL_SESSION') {
      authorization += 1;
      lock('Checking your account access…');
      setTimeout(authorize, 0);
    }
  });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    authorization += 1;
    lock('Checking your account access…');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void authorize(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void authorize(); });
  void authorize();
})();
