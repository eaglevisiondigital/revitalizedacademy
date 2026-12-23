(() => {
  'use strict';

  const byId = name => document.getElementById('ai-coach-' + name);
  const gate = byId('gate');
  const signIn = byId('sign-in');
  const signOut = byId('sign-out');
  const retry = byId('retry');
  const workspace = byId('workspace');
  const dock = byId('dock');
  const list = byId('history');
  const clear = byId('clear');
  const question = byId('question');
  const send = byId('send');
  const status = byId('status');
  const examples = byId('examples');
  const intro = byId('intro').textContent;
  let token;
  let pending;
  let sessionRun = 0;

  function showGate(message, action) {
    gate.hidden = false;
    byId('gate-status').textContent = message;
    signIn.hidden = action !== 'sign-in';
    retry.hidden = action !== 'retry';
    signIn.querySelector('button').disabled = false;
  }

  const env = window.RVA_ENV;
  if (!['staging', 'local'].includes(env?.environment) || !window.supabase) {
    showGate('AI Health Advisor is currently unavailable.');
    return;
  }
  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  function updateComposer() {
    byId('count').textContent = question.value.length + ' / ' + question.maxLength;
    send.disabled = workspace.hidden || Boolean(pending) || !question.value.trim()
      || question.value.length > question.maxLength;
  }

  // History lives only in this document. A change of route never serializes a question.
  function renderView() {
    const history = new URLSearchParams(location.search).get('action') === 'history';
    const empty = list.childElementCount === 0;
    byId('title').textContent = history ? 'Conversation History' : 'AI Health Advisor';
    byId('intro').textContent = history ? 'Questions and answers from this visit. Reloading or signing out clears them.' : intro;
    byId('history-panel').classList.toggle('latest', !history);
    byId('empty').hidden = !history || !empty;
    byId('ask').hidden = history;
    examples.hidden = !empty;
    clear.hidden = empty;
    for (const link of dock.querySelectorAll('a')) {
      if (Boolean(link.search) === history) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function clearChat() {
    pending?.abort();
    pending = null;
    list.replaceChildren();
    question.value = '';
    question.readOnly = false;
    status.textContent = '';
    updateComposer();
    renderView();
  }

  function closeWorkspace() {
    workspace.hidden = dock.hidden = question.disabled = true;
    clearChat();
    signIn.reset();
  }

  const hasText = value => typeof value === 'string' && value.trim().length > 0;
  const isCitation = source => /^KB-\d{3}$/.test(source?.id)
    && hasText(source.title) && hasText(source.locator);

  function showReply(prompt, data) {
    if (!Array.isArray(data?.sources)) throw Error('Missing sources');
    const refusal = data.status === 'refused' && !data.sources.length;
    const supported = data.status === 'answered' && hasText(data.answer)
      && data.sources.length && data.sources.every(isCitation);
    if (!refusal && !supported) throw Error('Invalid reply');
    const entry = document.createElement('li');
    const member = document.createElement('p');
    member.className = 'member-question';
    member.textContent = prompt;
    const reply = document.createElement('div');
    reply.className = 'ai-coach-bubble';
    const answer = document.createElement('p');
    answer.className = 'advisor-answer';
    answer.textContent = refusal ? 'I can’t answer that from the RVA knowledge base.' : data.answer;
    reply.append(answer);
    if (!refusal) {
      const sources = document.createElement('div');
      sources.className = 'sources';
      const heading = document.createElement('h2');
      heading.textContent = data.sources.length === 1 ? 'Source' : 'Sources';
      sources.append(heading);
      for (const source of data.sources) {
        const title = document.createElement('p');
        title.textContent = source.title;
        const locator = document.createElement('small');
        locator.textContent = source.id + ' · ' + source.locator;
        title.append(locator);
        sources.append(title);
      }
      reply.append(sources);
    }
    entry.append(member, reply);
    list.append(entry);
    question.value = '';
    status.textContent = '';
    renderView();
    entry.scrollIntoView({ block: 'start' });
  }

  async function request(prompt) {
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    if (prompt) {
      question.readOnly = true;
      status.textContent = 'Checking the Academy knowledge base…';
      updateComposer();
    }
    try {
      const response = await fetch('/.netlify/functions/member-assistant', {
        method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'omit',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(prompt ? { question: prompt } : { action: 'access' }),
        signal: controller.signal,
      });
      if (pending !== controller) return;
      if (response.status === 401 || response.status === 403) {
        closeWorkspace();
        if (response.status === 401) {
          signOut.hidden = true;
          token = null;
          showGate('Please sign in again to continue.', 'sign-in');
        } else {
          showGate('Your account does not have access to AI Health Advisor.');
        }
        return;
      }
      if (!response.ok) throw Error();
      const data = await response.json();
      if (pending !== controller) return;
      if (prompt) {
        showReply(prompt, data);
      } else {
        if (data?.available !== true) throw Error();
        gate.hidden = true;
        workspace.hidden = dock.hidden = question.disabled = false;
        renderView();
      }
    } catch {
      if (pending !== controller) return;
      if (prompt) status.textContent = 'I couldn’t check the knowledge base. Please try again.';
      else showGate('AI Health Advisor is unavailable. Please try again.', 'retry');
    } finally {
      clearTimeout(timeout);
      if (pending === controller) {
        pending = null;
        question.readOnly = false;
        updateComposer();
      }
    }
  }

  function openSession(nextToken) {
    sessionRun++;
    closeWorkspace();
    token = nextToken;
    signOut.hidden = !token;
    if (!token) return showGate('Sign in with your member account.', 'sign-in');
    showGate('Checking your member access…');
    void request();
  }

  question.addEventListener('input', updateComposer);
  byId('form').addEventListener('submit', event => {
    event.preventDefault();
    updateComposer();
    if (!send.disabled) void request(question.value.trim());
  });
  examples.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || pending || workspace.hidden) return;
    question.value = button.textContent;
    updateComposer();
    question.focus();
  });
  clear.addEventListener('click', () => {
    clearChat();
    byId('title').focus();
  });
  dock.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.href !== location.href) history.pushState(null, '', link.href);
    renderView();
    byId('title').focus();
  });
  window.addEventListener('popstate', renderView);

  retry.addEventListener('click', () => openSession(token));
  signIn.addEventListener('submit', async event => {
    event.preventDefault();
    if (signIn.hidden || signIn.querySelector('button').disabled) return;
    signIn.querySelector('button').disabled = true;
    byId('gate-status').textContent = 'Signing in…';
    const run = ++sessionRun;
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: byId('email').value.trim(), password: byId('password').value,
      });
      if (error || !data?.session?.access_token) throw Error();
      if (run === sessionRun) openSession(data.session.access_token);
    } catch {
      if (run !== sessionRun) return;
      byId('password').value = '';
      showGate('Sign-in failed. Check your email and password and try again.', 'sign-in');
    }
  });
  signOut.addEventListener('click', async () => {
    const run = ++sessionRun;
    closeWorkspace();
    signOut.hidden = true;
    showGate('Signing out…');
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      if (run === sessionRun) openSession(null);
    } catch {
      if (run !== sessionRun) return;
      signOut.hidden = false;
      showGate('Sign-out could not be completed. Try signing out again.');
    }
  });
  client.auth.onAuthStateChange((event, session) => {
    const nextToken = session?.access_token ?? null;
    if (event === 'SIGNED_OUT' || nextToken !== token) openSession(nextToken);
  });
  window.addEventListener('pagehide', () => {
    sessionRun++;
    closeWorkspace();
    showGate('Checking your member access…');
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });
})();
