(() => {
  'use strict';

  const byId = name => document.getElementById(`ai-coach-${name}`);
  const gate = byId('gate');
  const workspace = byId('workspace');
  const history = byId('history');
  const journalHistory = byId('journal-history');
  const coachChanges = byId('coach-changes');
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const knownStates = {
    queued: 'Saved', retrieving: 'Preparing draft', coach_review: 'Coach review',
    draft_ready: 'Coach review', answered: 'Answered', resolved: 'Resolved', cancelled: 'Cancelled',
  };
  let userId;
  let authRun = 0;
  let requestKey;
  let journalKey;
  let followUp;

  function showGate(message, { canSignIn = false, canRetry = false } = {}) {
    gate.hidden = false;
    byId('gate-status').textContent = message;
    byId('sign-in').hidden = !canSignIn;
    byId('retry').hidden = !canRetry;
  }

  const env = window.RVA_ENV;
  if (!env || env.environment !== 'staging' && env.environment !== 'local' || !window.supabase) {
    showGate('AI Coach is currently unavailable.');
    return;
  }

  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function date(value) {
    const parsed = new Date(value);
    if (!value || !Number.isFinite(parsed.getTime())) return null;
    const element = node('time', dateFormat.format(parsed));
    element.dateTime = parsed.toISOString();
    return element;
  }

  function setFollowUp(row) {
    followUp = row;
    requestKey = undefined;
    byId('follow-up').hidden = !row;
    byId('follow-up-label').textContent = row ? `Following up on “${row.question.slice(0, 100)}”` : '';
  }

  function syncConsent() {
    const enabled = byId('personalization').checked;
    for (const key of ['scores', 'journals']) byId(key).disabled = !enabled;
  }

  function clearWorkspace() {
    workspace.hidden = true;
    byId('history-panel').hidden = true;
    history.replaceChildren();
    journalHistory.replaceChildren();
    coachChanges.replaceChildren();
    for (const form of ['question-form', 'journal-form', 'preferences']) byId(form).reset();
    for (const status of ['question-status', 'journal-status', 'preferences-status']) byId(status).textContent = '';
    byId('category').replaceChildren();
    for (const button of workspace.querySelectorAll('button')) button.disabled = false;
    setFollowUp();
    journalKey = undefined;
  }

  async function inspectContext(id, target, run) {
    target.textContent = 'Checking the current context…';
    try {
      const { data, error } = await client.rpc('get_my_wave2_advisor_context', { p_request_id: id });
      if (run !== authRun) return;
      if (error || !data) throw error || new Error('Missing advisor context');
      const sources = [];
      if (data.roadmap) sources.push(data.roadmap.report ? 'issued Vitality Roadmap' : 'Roadmap progress');
      if (data.scores?.length) sources.push(`${data.scores.length} current wellness scores`);
      if (data.journals?.length) sources.push(`${data.journals.length} recent journals`);
      if (data.coach_changes?.length) sources.push(`${data.coach_changes.length} coach changes`);
      if (data.conversation?.length) sources.push(`${data.conversation.length} earlier questions`);
      target.textContent = sources.length ? `Current context includes ${sources.join(', ')}.` : 'No personal context is available for this question.';
    } catch {
      if (run === authRun) target.textContent = 'The current context could not be loaded.';
    }
  }

  async function prepareDraft(id, target, run) {
    target.textContent = 'Checking AI draft availability…';
    try {
      const { data, error } = await client.functions.invoke('wave2-advisor', { body: { request_id: id } });
      if (run !== authRun) return;
      if (error || data?.status !== 'coach_review') {
        target.textContent = 'AI drafts are unavailable. Your question is saved.';
        return;
      }
      await loadWorkspace(run);
      if (run === authRun) byId('question-status').textContent = 'Your question is ready for coach review.';
    } catch {
      if (run === authRun) target.textContent = 'AI drafts are unavailable. Your question is saved.';
    }
  }

  function renderHistory(rows, run) {
    history.replaceChildren();
    byId('history-panel').hidden = rows.length === 0;
    for (const row of rows) {
      const item = node('li');
      item.append(node('p', row.question));
      const timestamp = date(row.created_at);
      if (timestamp) item.append(timestamp);
      item.append(node('small', knownStates[row.status] || 'Saved'));
      if (row.follow_up_to) item.append(node('p', 'Follow-up question'));
      if (row.answer) item.append(node('p', row.answer, 'ai-coach-answer'));

      const actions = node('div', '', 'ai-coach-history-actions');
      const status = node('p');
      status.setAttribute('role', 'status');
      const add = (label, action) => {
        const button = node('button', label);
        button.type = 'button';
        button.addEventListener('click', action);
        actions.append(button);
      };
      add('Follow up', () => {
        setFollowUp(row);
        byId('question').focus();
      });
      if (row.wave2) add('View context', () => inspectContext(row.id, status, run));
      if (row.wave2 && row.status === 'queued') add('Prepare AI draft', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try { await prepareDraft(row.id, status, run); }
        finally { if (run === authRun) button.disabled = false; }
      });
      item.append(actions, status);
      history.append(item);
    }
  }

  function renderTimeline(list, rows, description, emptyText) {
    list.replaceChildren();
    if (!rows.length) list.append(node('li', emptyText));
    for (const row of rows) {
      const item = node('li');
      item.append(node('p', description(row)));
      const timestamp = date(row.recorded_at);
      if (timestamp) item.append(timestamp);
      list.append(item);
    }
  }

  async function loadWorkspace(run) {
    const { data, error } = await client.rpc('get_my_wave2_advisor');
    if (run !== authRun) return;
    if (error) throw error;
    if (!data || !Array.isArray(data.history) || !Array.isArray(data.categories) ||
        !Array.isArray(data.journals) || !Array.isArray(data.coach_changes)) {
      throw new Error('Missing advisor workspace');
    }

    const category = byId('category');
    const earlierCategory = category.value;
    category.replaceChildren();
    for (const row of data.categories) {
      const option = node('option', row.label);
      option.value = row.key;
      category.append(option);
    }
    if ([...category.options].some(option => option.value === earlierCategory)) category.value = earlierCategory;
    byId('send').disabled = data.categories.length === 0;
    byId('personalization').checked = data.personalization?.enabled === true;
    byId('scores').checked = data.personalization?.scores === true;
    byId('journals').checked = data.personalization?.journals === true;
    syncConsent();
    renderHistory(data.history, run);
    renderTimeline(journalHistory, data.journals, row => row.entry, 'Your journal is empty.');
    renderTimeline(coachChanges, data.coach_changes,
      row => row.event === 'assigned' ? `Primary coach assigned — ${row.coach_name || 'Coach'}` :
        `Primary coach assignment ended — ${row.coach_name || 'Coach'}`,
      'There are no recorded coach changes.');
    gate.hidden = true;
    workspace.hidden = false;
  }

  async function verifyAccess(run, expectedUser) {
    if (run !== authRun) return;
    try {
      const user = await client.auth.getUser();
      if (run !== authRun) return;
      if (user.error || user.data?.user?.id !== expectedUser) {
        showGate('Sign in to open AI Coach.', { canSignIn: true });
        return;
      }
      byId('sign-out').hidden = false;
      await loadWorkspace(run);
    } catch (error) {
      if (run !== authRun) return;
      clearWorkspace();
      if (error?.code === '42501') {
        showGate('Your membership doesn’t currently include access to AI Coach.', { canSignIn: true });
      } else {
        showGate('AI Coach could not be loaded. Please try again.', { canRetry: true });
      }
    }
  }

  function checkAccess(nextUser) {
    const run = ++authRun;
    userId = nextUser;
    clearWorkspace();
    byId('sign-out').hidden = true;
    if (!userId) {
      showGate('Sign in to open AI Coach.', { canSignIn: true });
      return;
    }
    showGate('Checking your member access…');
    setTimeout(() => verifyAccess(run, nextUser), 0);
  }

  function bindForm(form, status, action) {
    byId(form).addEventListener('submit', async event => {
      event.preventDefault();
      const run = authRun;
      if (workspace.hidden) return;
      const button = event.currentTarget.querySelector('button[type=submit]');
      if (button.disabled) return;
      button.disabled = true;
      byId(status).textContent = 'Saving…';
      try {
        await action(run, () => run === authRun);
      } catch {
        if (run === authRun) byId(status).textContent = 'The save could not be confirmed. Please try again.';
      } finally {
        if (run === authRun) button.disabled = false;
      }
    });
  }

  bindForm('preferences', 'preferences-status', async (run, current) => {
    const { error } = await client.rpc('save_my_wave2_advisor_preferences', {
      p_enabled: byId('personalization').checked,
      p_scores: byId('scores').checked,
      p_journals: byId('journals').checked,
    });
    if (!current()) return;
    if (error) throw error;
    await loadWorkspace(run);
    if (current()) byId('preferences-status').textContent = 'Personal context preferences saved.';
  });

  bindForm('journal-form', 'journal-status', async (run, current) => {
    const input = byId('journal');
    const text = input.value.trim();
    if (!text) throw new Error('Empty journal entry');
    const key = journalKey ||= crypto.randomUUID();
    const { data, error } = await client.rpc('save_my_wave2_advisor_journal', { p_entry_id: key, p_entry: text });
    if (!current()) return;
    if (error || data !== key) throw error || new Error('Missing journal receipt');
    if (input.value.trim() === text) input.value = '';
    journalKey = undefined;
    byId('journal-status').textContent = 'Journal entry saved.';
    await loadWorkspace(run);
  });

  bindForm('question-form', 'question-status', async (run, current) => {
    const input = byId('question');
    const text = input.value.trim();
    if (text.length < 2) throw new Error('Question too short');
    const { data, error } = await client.rpc('submit_my_wave2_advisor_question', {
      p_client_request_id: requestKey ||= crypto.randomUUID(),
      p_category: byId('category').value,
      p_question: text,
      p_follow_up_to: followUp?.id ?? null,
    });
    if (!current()) return;
    if (error || typeof data !== 'string') throw error || new Error('Missing question receipt');
    if (input.value.trim() === text) input.value = '';
    setFollowUp();
    byId('question-status').textContent = 'Question saved.';
    await loadWorkspace(run);
  });

  byId('personalization').addEventListener('change', syncConsent);
  byId('question').addEventListener('input', () => { requestKey = undefined; });
  byId('category').addEventListener('change', () => { requestKey = undefined; });
  byId('journal').addEventListener('input', () => { journalKey = undefined; });
  byId('cancel-follow-up').addEventListener('click', () => setFollowUp());
  byId('retry').addEventListener('click', () => checkAccess(userId));
  byId('sign-out').addEventListener('click', async () => {
    const run = ++authRun;
    clearWorkspace();
    byId('sign-out').hidden = true;
    showGate('Signing out…');
    try {
      const { error } = await client.auth.signOut();
      if (run !== authRun) return;
      if (error) throw error;
      checkAccess(null);
    } catch {
      if (run !== authRun) return;
      byId('sign-out').hidden = false;
      showGate('Sign-out could not be completed. Try signing out again.');
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    const nextUser = session?.user?.id ?? null;
    if (event === 'SIGNED_OUT' || nextUser !== userId) checkAccess(nextUser);
  });

  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    authRun++;
    clearWorkspace();
    byId('sign-out').hidden = true;
    showGate('Checking your member access…');
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });
})();
