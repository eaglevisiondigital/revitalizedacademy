(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const access = el('habit-access');
  const accessStatus = el('habit-access-status');
  const workspace = el('habit-workspace');
  const list = el('habit-list');
  const status = el('habit-status');
  const editor = el('habit-editor');
  const input = el('habit-name');
  const editorStatus = el('habit-editor-status');
  const save = el('habit-submit');
  const cancel = el('habit-cancel');
  const retry = el('habit-retry');
  const environment = window.RVA_ENV;

  if (!environment || !window.supabase) {
    accessStatus.textContent = 'Habit Tracker is unavailable. Reload the page to try again.';
    return;
  }

  const client = window.supabase.createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  // These are already-local calendar dates. Format ISO dates in UTC so
  // a cached formatter cannot shift them when the device changes zones.
  const dateLabel = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
  const shortDateLabel = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'short' });
  const requestKeys = new Map();
  const pendingByDay = new Map();
  function pendingFor(day) {
    if (!pendingByDay.has(day)) pendingByDay.set(day, new Set());
    return pendingByDay.get(day);
  }
  let identity;
  let authRun = 0;
  let scope = 0;
  let readRun = 0;
  let loadedDay;
  let createRequest;

  function localDay(date = new Date()) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, '0')).join('-');
  }

  function addDays(day, amount) {
    const date = new Date(`${day}T12:00:00`);
    date.setDate(date.getDate() + amount);
    return localDay(date);
  }

  function node(tag, className, text) {
    const child = document.createElement(tag);
    if (className) child.className = className;
    if (text !== undefined) child.textContent = text;
    return child;
  }

  function editorBusy(busy) {
    input.disabled = busy;
    save.disabled = busy;
    cancel.disabled = busy;
  }

  function lock(message) {
    identity = undefined;
    scope += 1;
    readRun += 1;
    loadedDay = undefined;
    workspace.hidden = true;
    el('habit-momentum').textContent = '';
    access.hidden = false;
    accessStatus.textContent = message;
    list.replaceChildren();
    el('habit-history').replaceChildren();
    el('habit-completion').hidden = true;
    status.textContent = '';
    el('habit-history-status').textContent = '';
    retry.hidden = true;
    requestKeys.clear();
    pendingByDay.clear();
    createRequest = undefined;
    input.value = '';
    editorBusy(false);
    editorStatus.textContent = '';
    if (editor.open) editor.close();
  }

  function renderHabits(rows, day, focusId) {
    const complete = rows.filter(row => row.completed === true).length;
    el('habit-date').dateTime = day;
    el('habit-date').textContent = dateLabel.format(Date.parse(day));
    el('habit-completion').hidden = !rows.length;
    el('habit-completion-label').textContent = `${complete} of ${rows.length} complete`;
    el('habit-completion-progress').max = rows.length || 1;
    el('habit-completion-progress').value = complete;
    const focused = [];

    list.replaceChildren(...rows.map(habit => {
      const done = habit.completed === true;
      const target = Number(habit.target);
      const actionable = !done && Number.isFinite(target) && target > 0;
      const item = node('li');
      const row = node(actionable ? 'button' : 'div', `habit-row${done ? ' habit-done' : ''}`);
      const mark = node('span', 'habit-mark', done ? '✓' : '');
      mark.setAttribute('aria-hidden', 'true');
      const label = node('span', 'habit-row-name', habit.name);
      const caption = [habit.target, habit.unit, habit.frequency].filter(Boolean).join(' ');
      if (caption) label.append(node('small', '', caption));
      if (habit.description) label.append(node('small', '', habit.description));
      row.append(mark, label);
      if (actionable) {
        const savingHabits = pendingFor(day);
        row.type = 'button';
        row.setAttribute('aria-label', `Check in for ${habit.name}`);
        row.setAttribute('aria-disabled', String(savingHabits.has(habit.id)));
        row.append(node('span', 'habit-result', savingHabits.has(habit.id) ? 'Saving…' : ''));
        row.addEventListener('click', () => void checkIn(habit, day, row));
      } else if (done) {
        const completeLabel = node('span', 'habit-sr', 'Checked in');
        row.append(node('span', 'habit-result', '✓'), completeLabel);
        row.lastElementChild.previousElementSibling.setAttribute('aria-hidden', 'true');
        row.tabIndex = -1;
      }
      if (habit.id === focusId) focused.push(row);
      item.append(row);
      return item;
    }));
    if (focused.length && (document.activeElement === document.body || list.contains(document.activeElement))) {
      focused[0].focus();
    }
    return rows.length;
  }

  function renderHistory(data, day) {
    const history = el('habit-history');
    const byDay = new Map(data.map(row => [row.action_date, row]));
    history.replaceChildren(...Array.from({length: 7}, (_, index) => {
      const date = addDays(day, index - 6);
      const total = Number(byDay.get(date)?.habits_assigned);
      const completed = Number(byDay.get(date)?.habits_completed);
      const scheduled = Number.isInteger(total) && total > 0 && Number.isInteger(completed) && completed >= 0 && completed <= total;
      const row = node('li');
      const stamp = Date.parse(date);
      const title = node('time', '', shortDateLabel.format(stamp));
      title.dateTime = date;
      title.setAttribute('aria-label', dateLabel.format(stamp));
      row.append(title);
      if (scheduled) {
        const meter = node('meter');
        meter.max = total;
        meter.value = completed;
        meter.setAttribute('aria-label', `${completed} of ${total} habits complete`);
        const count = node('span', 'habit-count', `${completed}/${total}`);
        count.setAttribute('aria-hidden', 'true');
        row.append(meter, count);
      } else {
        const none = node('span', '', '—');
        none.setAttribute('aria-label', 'No habits scheduled');
        row.append(none);
      }
      return row;
    }));
  }

  async function loadDay(focusId, quiet = false, confirmation) {
    if (!identity) return;
    const currentScope = scope;
    const version = ++readRun;
    const current = () => currentScope === scope && version === readRun;
    const day = localDay();
    if (!quiet) status.textContent = 'Loading your habits…';
    retry.hidden = true;
    const first = addDays(day, -6);
    const [today, history] = await Promise.allSettled([
      client.rpc('get_my_habit_progress', { p_date: day, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      client.from('my_daily_plan_history_30d').select('action_date,habits_assigned,habits_completed')
        .gte('action_date', first).lte('action_date', day),
    ]);
    if (!current()) return;
    if (day !== localDay()) return loadDay();
    const momentum = el('habit-momentum');
    if (today.status !== 'fulfilled' || today.value.error || today.value.data?.date !== day ||
        !Array.isArray(today.value.data.habits) || !today.value.data.habits.every(item =>
          typeof item?.id === 'string' && item.id.trim() && typeof item.name === 'string' &&
          item.name.trim() && typeof item.completed === 'boolean')) {
      momentum.hidden = true;
      list.replaceChildren();
      el('habit-completion').hidden = true;
      status.textContent = confirmation ? `${confirmation} The list could not be refreshed.` : 'Couldn’t load your habits.';
      retry.hidden = false;
    } else {
      loadedDay = day;
      const { streak, dashboard_level } = today.value.data;
      momentum.hidden = false;
      momentum.textContent = `${streak}-day streak · Level ${dashboard_level}`;
      const length = renderHabits(today.value.data.habits, day, focusId);
      status.textContent = confirmation || (length ? '' : 'No habits are scheduled for today.');
    }
    const historyReady = history.status === 'fulfilled' && !history.value.error && Array.isArray(history.value.data);
    if (historyReady) {
      const rows = [...history.value.data];
      if (!momentum.hidden) {
        const habits = today.value.data.habits;
        rows.push({ action_date: day, habits_assigned: habits.length,
          habits_completed: habits.filter(habit => habit.completed).length });
      }
      renderHistory(rows, day);
    }
    else el('habit-history').replaceChildren();
    el('habit-history-status').textContent = historyReady ? '' : 'Habit history is temporarily unavailable.';
  }

  async function checkIn(habit, day, button) {
    const attempt = `${habit.id}:${day}`;
    const savingHabits = pendingFor(day);
    if (!identity || savingHabits.has(habit.id)) return;
    if (day !== localDay()) {
      void loadDay();
      return;
    }
    const currentScope = scope;
    if (!requestKeys.has(attempt)) requestKeys.set(attempt, crypto.randomUUID());
    savingHabits.add(habit.id);
    button.setAttribute('aria-disabled', 'true');
    button.lastElementChild.textContent = 'Saving…';
    try {
      const { data, error } = await client.rpc('sync_my_habit_checkin', {
        p_idempotency_key: requestKeys.get(attempt),
        p_habit_id: habit.id,
        p_checkin_date: day,
        p_value: Number(habit.target),
      });
      if (currentScope !== scope) return;
      if (error || data?.status !== 'ok' || !data.record_id || data.checkin_date !== day) throw error || Error('Missing check-in receipt');
      requestKeys.delete(attempt);
      savingHabits.delete(habit.id);
      if (day !== localDay()) return;
      await loadDay(habit.id, true, 'Check-in saved.');
    } catch {
      if (day !== localDay()) {
        savingHabits.delete(habit.id);
        return;
      }
      if (currentScope !== scope) return;
      savingHabits.delete(habit.id);
      button.setAttribute('aria-disabled', 'false');
      button.lastElementChild.textContent = '';
      status.textContent = 'Couldn’t save your check-in. Try again.';
    }
  }

  async function authorize() {
    const version = ++authRun;
    try {
      const auth = await client.auth.getUser();
      if (version !== authRun) return;
      const user = auth.data?.user;
      if (!user) {
        const transient = auth.error && auth.error.name !== 'AuthSessionMissingError' && ![400, 401, 403].includes(auth.error.status);
        if (transient) throw auth.error;
        lock('Sign in through your account to track your habits.');
        return;
      }
      if (identity !== user.id) lock('Checking your account access…');
      const paid = await client.rpc('member_paid_access_allowed');
      if (version !== authRun) return;
      if (paid.error) throw paid.error;
      if (paid.data !== true) {
        lock('Habit Tracker is available once your membership is active.');
        return;
      }
      identity = user.id;
      access.hidden = true;
      workspace.hidden = false;
      await loadDay(undefined, loadedDay === localDay());
    } catch {
      if (version === authRun) lock('Habit access could not be checked. Reload the page to try again.');
    }
  }

  el('habit-add').addEventListener('click', () => {
    if (!identity) return;
    editorStatus.textContent = '';
    editor.showModal();
    input.focus();
  });
  cancel.addEventListener('click', () => editor.close());
  editor.addEventListener('cancel', event => { if (save.disabled) event.preventDefault(); });
  retry.addEventListener('click', () => void loadDay());
  window.addEventListener('rva:local-day', () => {
    if (!identity) return;
    // Never leave yesterday's actionable buttons visible during a slow read.
    list.replaceChildren();
    el('habit-completion').hidden = el('habit-momentum').hidden = true;
    el('habit-history').replaceChildren();
    void loadDay();
  });
  el('habit-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!identity || save.disabled) return;
    const title = input.value.trim();
    if (!title) {
      editorStatus.textContent = 'Enter a habit name.';
      input.focus();
      return;
    }
    const currentScope = scope;
    if (createRequest?.title !== title) createRequest = { id: crypto.randomUUID(), day: localDay(), title };
    editorBusy(true);
    editorStatus.textContent = 'Adding your habit…';
    try {
      const { data, error } = await client.rpc('create_my_habit_idempotent', {
        p_request_id: createRequest.id, p_title: title, p_starts_on: createRequest.day,
      });
      if (currentScope !== scope) return;
      if (error || data !== createRequest.id) throw error || Error('Missing habit receipt');
      createRequest = undefined;
      input.value = '';
      editorBusy(false);
      editor.close();
      await loadDay(undefined, true, 'Habit added.');
    } catch {
      if (currentScope !== scope) return;
      editorBusy(false);
      editorStatus.textContent = 'Couldn’t add your habit. Try again.';
    }
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      authRun += 1;
      lock('You are signed out.');
    } else if (event !== 'INITIAL_SESSION' && session?.user?.id && identity !== session.user.id) {
      authRun += 1;
      lock('Checking your account access…');
      setTimeout(authorize, 0);
    }
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) {
      authRun += 1;
      lock('Checking your account access…');
    }
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void authorize(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void authorize(); });
  void authorize();
})();
