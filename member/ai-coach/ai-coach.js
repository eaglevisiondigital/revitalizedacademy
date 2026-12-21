(() => {
  'use strict';

  const byId = name => document.getElementById(`ai-coach-${name}`);
  const gate = byId('gate');
  const signIn = byId('sign-in');
  const signOut = byId('sign-out');
  const retry = byId('retry');
  const workspace = byId('workspace');
  const historyPanel = byId('history-panel');
  const history = byId('history');
  const showHistory = new URLSearchParams(location.search).get('action') === 'history';
  const detail = byId('status-detail');
  const statusDetails = {
    knowledge_unavailable: 'Justyn and Elle’s approved ReVitalized Academy material isn’t available here yet.',
    generation_unavailable: 'Answers will use only material authored by Justyn and Elle.',
  };

  function showGate(message, { canSignIn = false, canRetry = false } = {}) {
    gate.hidden = false;
    byId('gate-status').textContent = message;
    signIn.hidden = !canSignIn;
    retry.hidden = !canRetry;
  }

  const env = window.RVA_ENV;
  if (!env || !window.supabase) {
    showGate('Vitality Advisor is currently unavailable. Please try again later.');
    return;
  }

  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  let userId;
  let authRun = 0;

  // Member-requested facts only. Nothing is submitted to Companion, saved
  // in history or sent to a generation provider.
  const nutrition = document.createElement('details');
  nutrition.className = 'ai-coach-bubble';
  const heading = document.createElement('summary');
  heading.textContent = 'My last seven days of nutrition';
  const context = document.createElement('div');
  context.setAttribute('aria-live', 'polite');
  nutrition.append(heading, context);
  historyPanel.before(nutrition);
  nutrition.hidden = true;
  let contextRun = 0;

  function clearContext() {
    contextRun++;
    nutrition.open = false;
    nutrition.hidden = true;
    context.replaceChildren();
  }

  async function loadNutrition() {
    const token = ++contextRun;
    context.replaceChildren();
    const active = () => token === contextRun && nutrition.open && !nutrition.hidden && !workspace.hidden;
    if (!active()) return;
    context.textContent = 'Checking your diary…';
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const { data, error } = await client.rpc('get_my_advisor_nutrition', { p_time_zone: zone });
      if (!active()) return;
      if (error || !Array.isArray(data?.nutrients)) throw Error();
      context.replaceChildren();
      const add = text => {
        const line = document.createElement('p');
        line.textContent = text;
        context.append(line);
      };
      add(`${data.start_date} to ${data.end_date} · ${zone} · ${data.logged_days} days logged`);
      if (!data.nutrients.length) add('No current protein or water goals are assigned.');
      for (const row of data.nutrients) {
        const label = { protein_g: 'Protein', water_g: 'Water' }[row.nutrient_key];
        if (!label || !(row.goal > 0)) continue;
        const goal = row.goal_type === 'minimum' ? 'minimum' : 'target';
        add(`${label} · Current ${goal} ${row.goal} g · ${row.measured_days
          ? `Below on ${row.below_days} of ${row.measured_days} measured days` : 'No complete readings'}`);
      }
      add('Only days with recorded amounts for each relevant entry are compared. Water includes food sources. The summary shows only your recorded intake.');
      const link = document.createElement('a');
      link.href = '/member/nutrition/';
      link.textContent = 'Review my diary';
      const actions = document.createElement('div');
      actions.className = 'ai-coach-gate-actions';
      actions.append(link);
      context.append(actions);
    } catch {
      if (active()) context.textContent = 'Diary summary unavailable. Close and reopen to try again.';
    }
  }
  nutrition.addEventListener('toggle', loadNutrition);
  window.addEventListener('rva:local-day', () => {
    if (nutrition.open) void loadNutrition();
  });
  // This page's HTML shell is supplied by the pinned release.
  if (!window.RVALocalDay && document.currentScript?.src) {
    void import('/member/navigation/local-day.js').catch(() => {});
  }

  function clearWorkspace() {
    clearContext();
    workspace.hidden = true;
    historyPanel.hidden = true;
    history.replaceChildren();
    detail.textContent = '';
    byId('question').value = '';
  }

  function renderHistory(rows) {
    for (const row of rows) {
      const item = document.createElement('li');
      const question = document.createElement('p');
      question.textContent = row.question;
      item.append(question);
      const date = new Date(row.created_at);
      if (row.created_at && Number.isFinite(date.getTime())) {
        const time = document.createElement('time');
        time.dateTime = date.toISOString();
        time.textContent = dateFormat.format(date);
        item.append(time);
      }
      history.append(item);
    }
    if (showHistory && !history.children.length) {
      const empty = document.createElement('li');
      empty.textContent = 'No questions yet.';
      history.append(empty);
    }
    historyPanel.hidden = history.children.length === 0;
  }

  async function verifyAccess(run, expectedUser) {
    if (run !== authRun) return;
    try {
      const user = await client.auth.getUser();
      if (run !== authRun) return;
      if (user.error || user.data?.user?.id !== expectedUser) {
        showGate('Sign in to open Vitality Advisor.', { canSignIn: true });
        return;
      }
      signOut.hidden = false;

      const { data, error } = await client.rpc('get_my_ai_coach_chat');
      if (run !== authRun) return;
      if (error?.code === '42501') {
        showGate('Your membership doesn’t currently include access to Vitality Advisor.', { canSignIn: true });
        return;
      }
      if (error || data?.available !== false || !Object.hasOwn(statusDetails, data.status) || !Array.isArray(data.history)) {
        showGate('Vitality Advisor could not be loaded. Please try again.', { canRetry: true });
        return;
      }
      renderHistory(data.history);
      nutrition.hidden = data.status !== 'generation_unavailable';
      detail.textContent = statusDetails[data.status];
      gate.hidden = true;
      workspace.hidden = false;
      if (showHistory) {
        historyPanel.tabIndex = -1;
        historyPanel.focus();
      }
    } catch {
      if (run !== authRun) return;
      clearWorkspace();
      showGate('Vitality Advisor could not be loaded. Please try again.', { canRetry: true });
    }
  }

  function checkAccess(nextUserId) {
    const run = ++authRun;
    userId = nextUserId;
    clearWorkspace();
    signOut.hidden = true;
    if (!userId) {
      showGate('Sign in to open Vitality Advisor.', { canSignIn: true });
      return;
    }
    showGate('Checking your member access…');
    // Supabase holds its auth lock while running the session callback.
    setTimeout(() => verifyAccess(run, nextUserId), 0);
  }

  retry.addEventListener('click', () => checkAccess(userId));
  signOut.addEventListener('click', async () => {
    const run = ++authRun;
    clearWorkspace();
    signOut.hidden = true;
    showGate('Signing out…');
    try {
      const { error } = await client.auth.signOut();
      if (run !== authRun) return;
      if (error) throw error;
      checkAccess(null);
    } catch {
      if (run !== authRun) return;
      signOut.hidden = false;
      showGate('Sign-out could not be completed. Try signing out again.');
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    const nextUserId = session?.user?.id ?? null;
    if (event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED' || nextUserId !== userId) checkAccess(nextUserId);
  });

  // Clear the browser’s back/forward snapshot before it can be restored under a new session.
  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    authRun++;
    clearWorkspace();
    signOut.hidden = true;
    showGate('Checking your member access…');
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });
})();
