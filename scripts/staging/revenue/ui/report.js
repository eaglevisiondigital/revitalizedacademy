(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const node = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const cents = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'CAD'});
  const money = value => cents.format(value / 100);
  const count = value => value.toLocaleString('en-CA');
  const dateString = d => d.toISOString().slice(0, 10);
  const utc = str => new Date(str + 'T00:00:00Z');
  const dateText = (date, options) => date.toLocaleDateString('en-CA', {timeZone: 'UTC', ...options});
  const periods = ['day', 'week', 'month'];
  const dateInput = el('date');
  const firstDate = dateInput.min;
  const finalDate = dateInput.max;
  const defaultDate = dateInput.defaultValue;
  const shared = ['issued_count', 'issued_cents', 'paid_count', 'paid_cents',
    'outstanding_count', 'outstanding_cents', 'failed_count', 'recovered_count'];
  const full = ['gross_cents', 'refund_cents', 'void_cents', 'net_cents', 'signups',
    'renewal_count', 'renewal_cents', 'recovered_cents'];
  const plans = [[1, 9900], [3, 26700], [6, 47400], [12, 82800]];
  let period = 'month';
  let bearer = '';
  let revision = 0;
  let working;

  function range(day, unit) {
    const start = utc(day);
    if (unit === 'month') start.setUTCDate(1);
    if (unit === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
    const end = new Date(start);
    if (unit === 'month') end.setUTCMonth(end.getUTCMonth() + 1, 0);
    if (unit === 'week') end.setUTCDate(end.getUTCDate() + 6);
    const long = {month: 'long', year: 'numeric'};
    const short = {month: 'short', day: 'numeric', year: 'numeric'};
    let label = dateText(start, unit === 'month' ? long : short);
    if (unit === 'week') label += ' – ' + dateText(end, short);
    return {start: dateString(start), end: dateString(end), label};
  }
  function step(direction) {
    const date = utc(dateInput.value);
    if (period === 'month') {
      const day = date.getUTCDate();
      date.setUTCMonth(date.getUTCMonth() + direction + 1, 0);
      date.setUTCDate(Math.min(day, date.getUTCDate()));
    } else date.setUTCDate(date.getUTCDate() + direction * (period === 'week' ? 7 : 1));
    const next = dateString(date);
    dateInput.value = next < firstDate ? firstDate : next > finalDate ? finalDate : next;
    load();
  }

  // Only known labels and validated numbers can be displayed.
  function exact(obj, keys) {
    return obj && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
  }
  function assertReport(r, span) {
    const founder = r?.audience === 'founder';
    const keys = founder ? [...shared, ...full] : shared;
    if ((!founder && r?.audience !== 'staff') || !exact(r, ['audience', 'currency', 'period',
      'start', 'end', ...keys, ...(founder ? ['plans'] : [])]) ||
      r.start !== span.start || r.end !== span.end || r.currency !== 'CAD' || r.period !== period ||
      !keys.every(k => Number.isSafeInteger(r[k]) && (k === 'net_cents' || r[k] >= 0))) throw Error();
    if (founder && (r.net_cents !== r.gross_cents - r.refund_cents - r.void_cents ||
      !Array.isArray(r.plans) || r.plans.length !== plans.length ||
      !plans.every(([months, price], i) => {
        const p = r.plans[i];
        return exact(p, ['months', 'price_cents', 'active']) && p.months === months &&
          p.price_cents === price && Number.isSafeInteger(p.active) && p.active >= 0;
      }))) throw Error();
  }
  function pair(label, value) {
    const div = node('div');
    div.append(node('dt', label), node('dd', value));
    return div;
  }
  function summary(r) {
    const section = node('section', undefined, 'panel evergreen summary');
    const dl = node('dl');
    dl.append(pair('Gross revenue', money(r.gross_cents)), pair('Refunds', money(r.refund_cents)));
    if (r.void_cents) dl.append(pair('Voids', money(r.void_cents)));
    section.append(node('h2', 'Net revenue', 'eyebrow'), node('strong', money(r.net_cents), 'large'), dl);
    return section;
  }
  function membership(r) {
    const section = node('section', undefined, 'panel memberships');
    const totals = node('dl');
    const active = r.plans.reduce((sum, p) => sum + p.active, 0);
    totals.append(pair('Active at close', count(active)), pair('New sign-ups', count(r.signups)));
    const list = node('ul');
    for (const p of r.plans) {
      const li = node('li');
      const label = (p.months === 1 ? 'Monthly' : p.months + ' months') + ' · $' + p.price_cents / 100;
      const bar = node('meter');
      bar.min = 0;
      bar.max = active || 1;
      bar.value = p.active;
      bar.setAttribute('aria-hidden', 'true');
      li.append(node('span', label), bar, node('strong', count(p.active)));
      list.append(li);
    }
    section.append(node('h2', 'Subscriptions'), totals, list);
    return section;
  }
  function ledger(name, lines, description) {
    const section = node('section', undefined, 'panel ledger');
    const table = node('table');
    table.setAttribute('aria-label', name);
    const header = table.createTHead().insertRow();
    const hasAmount = lines.some(line => line.length === 3);
    for (const text of ['Activity', 'Count', ...(hasAmount ? ['CAD'] : [])]) {
      const h = node('th', text);
      h.scope = 'col';
      header.append(h);
    }
    const body = table.createTBody();
    for (const [label, number, amount] of lines) {
      const row = body.insertRow();
      const h = node('th', label);
      h.scope = 'row';
      row.append(h, node('td', count(number)));
      if (hasAmount) row.append(node('td', amount === undefined ? '—' : money(amount)));
    }
    section.append(node('h2', name), table, node('p', description, 'caption'));
    return section;
  }
  function render(r) {
    const founder = r.audience === 'founder';
    const body = document.createDocumentFragment();
    const activity = [['Failed attempts', r.failed_count], ['Recoveries', r.recovered_count]];
    if (founder) {
      body.append(summary(r), membership(r));
      activity.unshift(['Renewals collected', r.renewal_count, r.renewal_cents]);
      activity.at(-1).push(r.recovered_cents);
    }
    if (!shared.some(k => r[k]) && (!founder || (!full.some(k => r[k]) && !r.plans.some(p => p.active)))) {
      body.prepend(node('p', 'No activity or open balances for this period.', 'empty'));
    }
    body.append(
      ledger('Invoices', [
        ['Issued', r.issued_count, r.issued_cents],
        ['Paid in full', r.paid_count, r.paid_cents],
        ['Outstanding', r.outstanding_count, r.outstanding_cents]
      ], 'Issued and fully paid totals use their respective dates. Outstanding includes the balance on partially paid invoices at close.'),
      ledger('Payment activity', activity,
        'Each failed attempt counts once. A recovery is a previously declined cycle collected in this period.'),
    );
    el('audience').textContent = founder ? 'Founder view' : 'Staff view';
    el('headline').textContent = founder ? 'Revenue overview' : 'Billing activity';
    el('results').replaceChildren(body);
  }
  async function request(action, data, token, controller) {
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch('/api/revenue/' + action, {
        method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
        body: JSON.stringify(data), signal: controller.signal,
      });
      if (!res.ok) throw Object.assign(Error(), {status: res.status});
      return action === 'logout' ? null : await res.json();
    } finally { clearTimeout(timeout); }
  }
  function clear() {
    ++revision;
    working?.abort();
    el('results').replaceChildren();
    el('results').setAttribute('aria-busy', 'false');
    el('notice').textContent = '';
    el('error').textContent = '';
  }
  function exit(message = '') {
    const previous = bearer;
    bearer = '';
    clear();
    el('credentials').reset();
    el('workspace').hidden = true;
    el('sign-out').hidden = true;
    el('entry').hidden = false;
    el('sign-in').disabled = false;
    el('login-error').textContent = message;
    el('headline').textContent = 'Financial reports';
    el('audience').textContent = '';
    period = 'month';
    dateInput.value = defaultDate;
    el('email').focus();
    if (previous) request('logout', {}, previous, new AbortController()).catch(() => {});
  }
  async function load() {
    clear();
    if (!bearer) return;
    const valid = dateInput.validity.valid && dateInput.value;
    for (const unit of periods) el(unit).setAttribute('aria-pressed', String(unit === period));
    const span = valid ? range(dateInput.value, period) : null;
    el('period-label').textContent = span?.label ?? 'Select a date';
    el('previous').disabled = !valid || span.start <= firstDate;
    el('next').disabled = !valid || span.end >= finalDate;
    if (!valid) {
      el('error').textContent = 'Choose a date between 2020 and 2099.';
      return;
    }
    const ticket = revision;
    working = new AbortController();
    el('notice').className = '';
    el('notice').textContent = 'Loading report…';
    el('results').setAttribute('aria-busy', 'true');
    try {
      const r = await request('report', {period, date: dateInput.value}, bearer, working);
      if (ticket !== revision) return;
      assertReport(r, span);
      render(r);
      el('notice').textContent = 'Report loaded for ' + span.label + ' (UTC).';
      el('notice').className = 'sr-only';
    } catch (error) {
      if (ticket !== revision) return;
      if ([401, 403].includes(error.status)) return exit('Sign in again with an authorized test account.');
      el('notice').textContent = '';
      el('error').textContent = 'This report is unavailable. Select Refresh to try again.';
    } finally {
      if (ticket === revision) el('results').setAttribute('aria-busy', 'false');
    }
  }
  el('credentials').addEventListener('submit', async event => {
    event.preventDefault();
    if (bearer || el('sign-in').disabled) return;
    clear();
    const email = el('email').value.trim().toLowerCase();
    const password = el('password').value;
    el('password').value = '';
    if (!/^[^@\s]+@revenue-test\.invalid$/.test(email) || !password) {
      el('login-error').textContent = 'Use a synthetic TEST account.';
      return;
    }
    const ticket = revision;
    working = new AbortController();
    el('sign-in').disabled = true;
    el('login-error').textContent = '';
    el('sign-in').textContent = 'Signing in…';
    try {
      const data = await request('login', {email, password}, '', working);
      if (ticket !== revision) return;
      if (typeof data?.token !== 'string' || !data.token || /\s/.test(data.token)) throw Error();
      bearer = data.token;
      el('credentials').reset();
      el('entry').hidden = true;
      el('workspace').hidden = false;
      el('sign-out').hidden = false;
      el('headline').focus();
      await load();
    } catch {
      if (ticket === revision) exit('Sign-in failed. Check your test account and try again.');
    } finally {
      el('sign-in').disabled = false;
      el('sign-in').textContent = 'Sign in';
    }
  });
  for (const unit of periods) el(unit).addEventListener('click', () => { period = unit; load(); });
  el('previous').addEventListener('click', () => step(-1));
  el('next').addEventListener('click', () => step(1));
  el('today').addEventListener('click', () => { dateInput.value = dateString(new Date()); load(); });
  el('refresh').addEventListener('click', load);
  dateInput.addEventListener('input', clear);
  dateInput.addEventListener('change', load);
  el('sign-out').addEventListener('click', () => exit());
  window.addEventListener('pagehide', () => exit());
  el('sign-in').disabled = false;
})();
