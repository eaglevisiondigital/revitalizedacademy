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

  const form = byId('search');
  const question = byId('question');
  const composer = form.querySelector('fieldset');
  const topic = byId('topic');
  const suggestions = byId('choices');
  const answer = byId('answer');
  let choices = [];
  let retryKey;
  let pending = false;

  function showSuggestions() {
    suggestions.replaceChildren();
    for (const item of choices.filter(item => item.topic === topic.value)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = item.question;
      button.addEventListener('click', () => {
        if (pending) return;
        question.value = item.question;
        answer.hidden = true;
        question.focus();
      });
      suggestions.append(button);
    }
  }
  topic.addEventListener('change', showSuggestions);

  function setPending(value) {
    pending = value;
    composer.disabled = topic.disabled = value || form.hidden;
    for (const button of suggestions.children) button.disabled = value;
  }

  // This is a separate, opt-in lookup of reviewed text. A missing migration
  // leaves the existing history and disclosures usable, without any composer.
  async function openLibrary(run) {
    try {
      const { data, error } = await client.rpc('search_my_advisor_knowledge', {
        p_question: null, p_request: null,
      });
      if (run !== authRun || error || !Array.isArray(data?.choices) || !data.choices.length ||
          data.choices.some(item => !item?.topic?.trim() || !item?.question?.trim())) return;
      choices = data.choices;
      for (const group of new Set(choices.map(item => item.topic))) topic.add(new Option(group, group));
      byId('status').textContent = data.first_name ? `Hi, ${data.first_name}. Ask the Academy.` : 'Ask the Academy';
      detail.textContent = 'Choose a question or write your own. Answers are excerpts from Justyn and Elle’s approved Academy library. For personal health advice, speak with a qualified professional.';
      showSuggestions();
      form.hidden = false;
      setPending(false);
    } catch {
      // The history-only layout remains visible.
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const value = question.value.trim();
    if (form.hidden || pending || value.length < 2 || value.length > 500) return;
    const run = authRun;
    if (retryKey?.value !== value) retryKey = { value, id: crypto.randomUUID() };
    setPending(true);
    answer.hidden = false;
    answer.textContent = 'Checking the Academy library…';
    try {
      const { data, error } = await client.rpc('search_my_advisor_knowledge', {
        p_question: value, p_request: retryKey.id,
      });
      if (run !== authRun) return;
      if (error?.code === '42501') {
        checkAccess(userId);
        return;
      }
      if (error?.message === 'Ask ReVitalized usage allowance has been reached for the current period') {
        answer.textContent = 'You’ve used your Advisor allowance for this period.';
        return;
      }
      if (error || !data) throw Error();
      if (data.status === 'clinical') {
        answer.textContent = 'Please bring personal health or medication questions to a qualified healthcare professional. For an emergency, contact local emergency services.';
      } else if (data.status === 'unsupported') {
        answer.textContent = 'I couldn’t find an approved excerpt for that question. Try another topic or ask your coach.';
      } else if (data.status === 'quoted' && data.answer?.trim() && data.title?.trim() && data.version &&
          ['Justyn Oliver', 'Elle Oliver'].includes(data.author)) {
        const asked = document.createElement('h2');
        asked.textContent = value;
        const excerpt = document.createElement('blockquote');
        excerpt.textContent = data.answer;
        const source = document.createElement('cite');
        source.textContent = `${data.title} · ${data.author} · ${data.version}`;
        answer.replaceChildren(asked, excerpt, source);
        question.value = '';
      } else throw Error();
      retryKey = undefined;
    } catch {
      if (run === authRun) answer.textContent = 'The library couldn’t be reached. Try sending your question again.';
    } finally {
      if (run === authRun) {
        setPending(false);
        answer.scrollIntoView({ block: 'nearest' });
      }
    }
  });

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

    async function load() {
      const token = ++revision;
      context.replaceChildren();
      const active = () => token === revision && panel.open && !panel.hidden && !workspace.hidden;
      if (!active()) return;
      context.textContent = loading;
      try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const { data, error } = rpc === 'get_my_advisor_nutrition'
          ? await client.rpc(rpc, { p_time_zone: zone }) : await client.rpc(rpc);
        if (!active()) return;
        if (error || !data) throw Error();
        context.replaceChildren();
        render(data, add, link, zone);
      } catch {
        if (active()) context.textContent = unavailable;
      }
    }
    panel.addEventListener('toggle', load);
    if (rpc === 'get_my_advisor_nutrition') {
      window.addEventListener('rva:local-day', () => {
        if (panel.open) void load();
      });
    }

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
    render(data, add, link, zone) {
      if (!Array.isArray(data.nutrients)) throw Error();
      add(`${data.start_date} to ${data.end_date} · ${zone} · ${data.logged_days} ${data.logged_days === 1 ? "day" : "days"} logged`);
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
    byId('status').textContent = 'AI Advisor isn’t available yet.';
    form.hidden = true;
    setPending(false);
    answer.hidden = true;
    answer.replaceChildren();
    topic.replaceChildren();
    suggestions.replaceChildren();
    choices = [];
    retryKey = undefined;
    question.value = '';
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
      if (data.status === 'generation_unavailable') void openLibrary(run);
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
