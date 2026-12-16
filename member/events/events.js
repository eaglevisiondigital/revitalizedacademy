(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const filters = [...document.querySelectorAll('[data-kind]')];
  const content = el('events');
  const target = new URLSearchParams(location.search);
  const date = new Intl.DateTimeFormat('en-US', {month:'short',weekday:'short',day:'numeric',timeZone:'America/New_York'});
  const clock = new Intl.DateTimeFormat('en-US', {hour:'numeric',minute:'2-digit',timeZone:'America/New_York'});
  let generation = 0, cards = [], kind = '';

  function lock(message, retry = false) {
    cards = [];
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

  function meetingButton(panel, item, status) {
    const join = node('button', 'Join on Zoom', 'register');
    join.type = 'button';
    panel.append(join);
    const run = generation;
    join.onclick = async () => {
      if (join.disabled || run !== generation) return;
      join.disabled = true;
      try {
        const {data,error} = await client.rpc('my_class_zoom', {
          p_class_id:item.id, p_starts_at:item.starts_at
        }).abortSignal(AbortSignal.timeout(15000));
        if (run !== generation) return;
        if (error || typeof data !== 'string' ||
            !/^https:\/\/([a-zA-Z0-9-]+\.)*zoom\.(us|com)\/(j\/[0-9]{9,12}|my\/[a-zA-Z0-9._-]+)(\?[^\s#\\]*)?$/.test(data)) {
          throw Error('Unavailable');
        }
        window.location.assign(data);
      } catch {
        if (run === generation) {
          status.textContent = 'The meeting link is unavailable. Refresh Events and check your registration.';
          join.disabled = false;
        }
      }
    };
  }

  function classRegistration(panel, item, type, label) {
    const status = node('p', '', 'registration-status');
    status.setAttribute('role', 'status');
    panel.append(status);
    function confirmed() {
      type.textContent = label + ' · Registered';
      status.textContent = 'You’re registered for this class.';
      if (item.has_zoom && item.can_join !== false) meetingButton(panel,item,status);
    }
    if (item.purchase_required === true) {
      type.textContent = label + ' · Separate purchase';
      const offer = node('a','View class sales page','register');
      offer.href = '/member/events/?' + new URLSearchParams({class:item.id,starts:item.starts_at});
      panel.append(offer);
      return;
    }
    if (item.can_join === false) {
      status.textContent = 'View only. Registration and joining are unavailable for this class.';
      return;
    }
    if (item.registered === true) return confirmed();
    if (!item.id || Date.parse(item.starts_at) <= Date.now()) {
      status.textContent = 'Registration is closed for this class.';
      return;
    }
    const submit = node('button', 'Register for this class', 'register');
    submit.type = 'button';
    panel.append(submit);
    const run = generation;
    submit.onclick = async () => {
      if (submit.disabled || run !== generation) return;
      submit.disabled = true;
      status.textContent = 'Registering…';
      try {
        const {data,error} = await client.rpc('register_my_group_class', {
          p_class_id:item.id, p_starts_at:item.starts_at
        }).abortSignal(AbortSignal.timeout(15000));
        if (run !== generation) return;
        if (error || data !== true) throw error;
        submit.remove();
        confirmed();
      } catch (error) {
        if (run !== generation) return;
        const unavailable = ['22023','42501'].includes(error?.code);
        status.textContent = unavailable ? 'This class is no longer available. Refresh Events to see the latest schedule.'
          : 'We couldn’t confirm your registration. You can safely try again.';
        submit.disabled = unavailable;
      }
    };
  }

  // Always resolve the exact occurrence from a fresh, authorized schedule.
  // The URL cannot supply an offer, an identity, or evidence of ownership.
  function showClass(events) {
    const item = events.find(row => row.kind === 'class' && row.id === target.get('class')
      && row.starts_at === target.get('starts'));
    const back = node('a','← All events');
    back.href = '/member/events/';
    const panel = node('section','','card');
    panel.append(back);
    content.replaceChildren(panel);
    if (!item) {
      panel.append(node('p','This class is unavailable.'));
      return;
    }
    if (item.purchase_required !== true) {
      const card = eventCard(item);
      card.querySelector('details').open = true;
      content.append(card);
      return;
    }
    const start = new Date(item.starts_at);
    panel.append(node('p','Group class · Separate purchase','type'), node('h2',item.title),
      node('p',date.format(start) + ' at ' + clock.format(start) + ' ET · ' + item.minutes + ' minutes','time'));
    if (item.sales_summary) panel.append(node('p',item.sales_summary));
    if (start.getTime() <= Date.now()) {
      panel.append(node('p','Registration is closed for this class.'));
    } else if (typeof item.buy_path === 'string' && item.buy_path.length <= 256
        && /^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*(?:\.html)?\/?$/.test(item.buy_path)) {
      const buy = node('a','Buy this class','register');
      buy.href = item.buy_path;
      panel.append(buy);
    } else {
      panel.append(node('p','A purchase link is not available. Please contact your coach.'));
    }
  }

  function eventCard(item) {
    const start = new Date(item.starts_at), end = new Date(+start + item.minutes * 60000);
    const parts = Object.fromEntries(date.formatToParts(start).map(part => [part.type,part.value]));
    const card = node('article', '', 'card');
    const details = node('details'), summary = node('summary');
    const stamp = node('time', '', 'date');
    stamp.dateTime = item.starts_at;
    stamp.append(parts.month, node('strong',parts.day), parts.weekday);
    const label = (item.kind === 'class' ? 'Group class' : 'Live event') +
      (item.weekly ? ' · Weekly' : item.frequency === 'custom' ? ' · Selected weekdays' :
        ['monthly','monthly_weekday'].includes(item.frequency) ? ' · Monthly' : '');
    const info = node('div'), type = node('p',label,'type');
    info.append(type, node('h2', item.title), node('p',clock.formatRange(start,end) + ' ET','time'));
    const speaker = [item.guest_name && 'With ' + item.guest_name, item.guest_topic].filter(Boolean).join(' · ');
    if (speaker) info.append(node('p',speaker));
    const toggle = node('span', '', 'event-toggle');
    toggle.append(node('span','View details'),node('span','Hide details'));
    info.append(toggle);
    summary.append(stamp,info);
    const panel = node('div', '', 'event-details');
    if (item.description) panel.append(node('p',item.description));
    if (item.kind === 'health_hope') {
      panel.append(node('p','Free on Zoom. Confirmed guests receive joining details by email.'));
      if (item.id && start.getTime() > Date.now()) {
        const link = node('a', 'Register for this session', 'register');
        link.href = '/health-hope-live?session=' + encodeURIComponent(item.id) + '#hhl-registration-form';
        panel.append(link);
      } else panel.append(node('p','Registration is closed for this session.'));
    } else if (item.kind === 'class') {
      panel.append(node('p',item.minutes + ' minutes · ' + date.format(start) + ' at ' + clock.format(start) + ' ET'));
      classRegistration(panel, item, type, label);
    }
    details.append(summary,panel);
    card.append(details);
    return card;
  }

  function render() {
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    const matching = cards.filter(row => !kind || row.kind === kind);
    content.replaceChildren(...matching.map(row => row.card));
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
      const single = target.has('class');
      el('events-intro').hidden = el('events-filters').hidden = single;
      if (single) showClass(events.data);
      else {
        cards = events.data.map(item => ({kind:item.kind, card:eventCard(item)}));
        render();
      }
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
