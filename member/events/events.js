(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const filters = [...document.querySelectorAll('[data-kind]')];
  const content = el('events');
  const date = new Intl.DateTimeFormat('en-US', {month:'short',weekday:'short',day:'numeric',timeZone:'America/New_York'});
  const clock = new Intl.DateTimeFormat('en-US', {hour:'numeric',minute:'2-digit',timeZone:'America/New_York'});
  let generation = 0, schedule = [], kind = '';

  function lock(message, retry = false) {
    schedule = [];
    kind = '';
    content.replaceChildren();
    el('schedule').hidden = el('dock').hidden = true;
    el('gate').hidden = false;
    el('status').textContent = message;
    el('retry').hidden = !retry;
    el('sign-in').hidden = retry;
  }

  function node(tag, text, className) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text) item.textContent = text;
    return item;
  }

  function eventCard(item) {
    const start = new Date(item.starts_at), end = new Date(+start + item.minutes * 60000);
    const parts = Object.fromEntries(date.formatToParts(start).map(part => [part.type,part.value]));
    const card = node('article', '', 'card');
    const stamp = node('time', '', 'date');
    stamp.dateTime = item.starts_at;
    stamp.append(parts.month, node('strong',parts.day), parts.weekday);
    const label = item.kind === 'class' ? 'Group class' : 'Live event';
    const info = node('div');
    info.append(node('p', label + (item.weekly ? ' · Weekly' : ''), 'type'),
      node('h2', item.title),node('p',clock.formatRange(start,end) + ' ET','time'));
    const speaker = [item.guest_name && 'With ' + item.guest_name, item.guest_topic].filter(Boolean).join(' · ');
    if (speaker) info.append(node('p',speaker));
    if (item.description) info.append(node('p',item.description));
    card.append(stamp,info);
    return card;
  }

  function render() {
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    const matching = schedule.filter(item => !kind || item.kind === kind);
    content.replaceChildren(...matching.map(eventCard));
    if (!matching.length) content.append(node('p','No matching events are scheduled for the next eight weeks.','card'));
  }
  for (const filter of filters) filter.onclick = () => { kind = filter.dataset.kind; render(); };

  const env = window.RVA_ENV;
  if (!env || !window.supabase) return lock('The schedule is unavailable. Return to your account.');
  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey,
    {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:false}});

  async function load() {
    const run = ++generation;
    try {
      const result = await client.auth.getUser();
      if (generation !== run) return;
      if (!result.data?.user) return lock('Sign in to see your schedule.');
      const access = await client.rpc('member_paid_access_allowed');
      if (generation !== run) return;
      if (access.error) throw access.error;
      if (access.data !== true) return lock('Open your account to review member access.');
      const events = await client.rpc('my_member_events');
      if (generation !== run) return;
      if (events.error || !Array.isArray(events.data)) throw Error('Schedule unavailable');
      schedule = events.data;
      render();
      el('gate').hidden = true;
      el('schedule').hidden = el('dock').hidden = false;
    } catch {
      if (generation === run) lock('The schedule could not load.',true);
    }
  }
  el('retry').onclick = load;
  client.auth.onAuthStateChange(event => {
    if (event === 'INITIAL_SESSION') return;
    ++generation;
    lock('Checking member access…');
    if (event !== 'SIGNED_OUT') setTimeout(load,0);
    else lock('Sign in to see your schedule.');
  });
  window.addEventListener('pagehide', () => { ++generation; lock('Checking member access…'); });
  window.addEventListener('pageshow', event => { if (event.persisted) void load(); });
  void load();
})();
