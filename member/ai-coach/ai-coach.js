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
  const detail = byId('status-detail');
  const statusDetails = {
    knowledge_unavailable: 'Justyn and Elle’s approved ReVitalized Academy material isn’t available here yet.',
    generation_unavailable: 'AI replies aren’t enabled yet. Answers will use only material authored by Justyn and Elle.',
  };

  function showGate(message, { canSignIn = false, canRetry = false } = {}) {
    gate.hidden = false;
    byId('gate-status').textContent = message;
    signIn.hidden = !canSignIn;
    retry.hidden = !canRetry;
  }

  const env = window.RVA_ENV;
  if (!env || !window.supabase) {
    showGate('AI Advisor is currently unavailable. Please try again later.');
    return;
  }

  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  let userId;
  let authRun = 0;

  function clearWorkspace() {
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
    historyPanel.hidden = history.children.length === 0;
  }

  async function verifyAccess(run, expectedUser) {
    if (run !== authRun) return;
    try {
      const user = await client.auth.getUser();
      if (run !== authRun) return;
      if (user.error || user.data?.user?.id !== expectedUser) {
        showGate('Sign in to open AI Advisor.', { canSignIn: true });
        return;
      }
      signOut.hidden = false;

      const { data, error } = await client.rpc('get_my_ai_coach_chat');
      if (run !== authRun) return;
      if (error?.code === '42501') {
        showGate('Your membership doesn’t currently include access to AI Advisor.', { canSignIn: true });
        return;
      }
      if (error || data?.available !== false || !Object.hasOwn(statusDetails, data.status) || !Array.isArray(data.history)) {
        showGate('AI Advisor could not be loaded. Please try again.', { canRetry: true });
        return;
      }
      renderHistory(data.history);
      detail.textContent = statusDetails[data.status];
      gate.hidden = true;
      workspace.hidden = false;
    } catch {
      if (run !== authRun) return;
      clearWorkspace();
      showGate('AI Advisor could not be loaded. Please try again.', { canRetry: true });
    }
  }

  function checkAccess(nextUserId) {
    const run = ++authRun;
    userId = nextUserId;
    clearWorkspace();
    signOut.hidden = true;
    if (!userId) {
      showGate('Sign in to open AI Advisor.', { canSignIn: true });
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
    if (event === 'SIGNED_OUT' || nextUserId !== userId) checkAccess(nextUserId);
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
