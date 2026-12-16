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

  // Requested facts only. Both RPCs recheck Advisor and member access. No
  // facts are submitted to Companion, saved in history or sent to a model.
  function disclosure({ title, rpc, loading, unavailable, render }) {
    const panel = document.createElement('details');
    panel.className = 'ai-coach-bubble';
    panel.hidden = true;
    const heading = document.createElement('summary');
    heading.textContent = title;
    const context = document.createElement('div');
    context.setAttribute('aria-live', 'polite');
    panel.append(heading, context);
    historyPanel.before(panel);
    let revision = 0;

    function add(text, tag = 'p') {
      const line = document.createElement(tag);
      line.textContent = text;
      context.append(line);
    }

    function link(text, href) {
      const action = document.createElement('a');
      action.href = href;
      action.textContent = text;
      const actions = document.createElement('div');
      actions.className = 'ai-coach-gate-actions';
      actions.append(action);
      context.append(actions);
    }

    panel.addEventListener('toggle', async () => {
      const token = ++revision;
      context.replaceChildren();
      const active = () => token === revision && panel.open && !panel.hidden && !workspace.hidden;
      if (!active()) return;
      context.textContent = loading;
      try {
        const { data, error } = await client.rpc(rpc);
        if (!active()) return;
        if (error || !data) throw Error();
        context.replaceChildren();
        render(data, add, link);
      } catch {
        if (active()) context.textContent = unavailable;
      }
    });

    return {
      panel,
      clear() {
        revision++;
        panel.open = false;
        panel.hidden = true;
        context.replaceChildren();
      },
    };
  }

  const nutrition = disclosure({
    title: 'My last seven days of nutrition',
    rpc: 'get_my_advisor_nutrition',
    loading: 'Checking your diary…',
    unavailable: 'Diary summary unavailable. Close and reopen to try again.',
    render(data, add, link) {
      if (!Array.isArray(data.nutrients)) throw Error();
      add(`${data.start_date} to ${data.end_date} · Central Time · ${data.logged_days} days logged`);
      if (!data.nutrients.length) add('No current protein or water goals are assigned.');
      for (const row of data.nutrients) {
        const label = { protein_g: 'Protein', water_g: 'Water' }[row.nutrient_key];
        if (!label || !(row.goal > 0)) continue;
        const goal = row.goal_type === 'minimum' ? 'minimum' : 'target';
        add(`${label} · Current ${goal} ${row.goal} g · ${row.measured_days
          ? `Below on ${row.below_days} of ${row.measured_days} measured days` : 'No complete readings'}`);
      }
      add('Only days with recorded amounts for each relevant entry are compared. Water includes food sources. The summary shows only your recorded intake.');
      link('Review my diary', '/member/nutrition/');
    },
  });

  const plans = disclosure({
    title: 'My workout and nutrition plans',
    rpc: 'get_my_advisor_plans',
    loading: 'Checking your assigned plans…',
    unavailable: 'Plan summary unavailable. Close and reopen to try again.',
    render(data, add, link) {
      if (!Array.isArray(data.workouts) || !Object.hasOwn(data, 'nutrition')) throw Error();
      if (!data.workouts.length && !data.nutrition) return add('No personalized plans to show here.');
      for (const plan of data.workouts) {
        if (!plan.title?.trim() || !/^\d{4}-\d\d-\d\d$/.test(plan.starts_on) ||
            !Number.isInteger(plan.completed) || !Number.isInteger(plan.total) ||
            plan.completed < 0 || plan.completed > plan.total) throw Error();
        add(plan.title, 'h2');
        add(`Start date ${plan.starts_on}`);
        add(plan.total ? `${plan.completed} of ${plan.total} sessions completed` : 'No sessions available.');
      }
      if (data.workouts.length) link('Open my workouts', '/member/workouts/');
      if (data.nutrition) {
        const { title, notes, targets } = data.nutrition;
        if (!title?.trim()) throw Error();
        add(title, 'h2');
        if (notes) add(notes);
        const goals = [
          ['energy_kcal', 'Energy', 'kcal'], ['protein_g', 'Protein', 'g'],
          ['carbohydrate_g', 'Carbohydrates', 'g'], ['fat_g', 'Fat', 'g'],
        ].filter(([key]) => Number.isFinite(targets?.[key]) &&
          (key === 'energy_kcal' ? targets[key] > 0 : targets[key] >= 0));
        if (goals.length) {
          add('Daily targets set by your coach', 'h2');
          add(goals.map(([key, name, unit]) => `${name} ${targets[key]} ${unit}`).join(' · '));
        }
        link('Open my nutrition plan', '/member/nutrition/');
      }
    },
  });

  function clearWorkspace() {
    nutrition.clear();
    plans.clear();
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
      nutrition.panel.hidden = plans.panel.hidden = data.status !== 'generation_unavailable';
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
