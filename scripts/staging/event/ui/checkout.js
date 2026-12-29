(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const plans = {1:9900, 3:26700, 6:47400, 12:82800};
  const label = id => id === '1' ? 'Monthly' : id + ' months';
  const price = id => 'CA$' + plans[id] / 100;
  const path = id => '/q/' + id + '/';
  const element = (tag, text) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  if ($('codes')) {
    const origin = 'https://deploy-preview-457--revitalizedacademy.netlify.app';
    $('print').onclick = () => window.print();
    for (const id of Object.keys(plans)) {
      const item = element('article');
      const link = element('a');
      const qr = element('img');
      qr.alt = 'Open ' + label(id) + ' checkout';
      qr.src = '/qr/' + id + '.png';
      link.href = origin + path(id);
      link.append(qr, element('span', link.href));
      const copy = element('button', 'Copy link');
      copy.setAttribute('aria-live', 'polite');
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(link.href);
          copy.textContent = 'Copied';
        } catch {
          copy.textContent = 'Copy the link above manually';
        }
      };
      const amount = element('p', price(id));
      amount.className = 'price';
      item.append(element('h2', label(id)), amount, link, copy);
      $('codes').append(item);
    }
    return;
  }
  const plan = /^\/q\/(1|3|6|12)\/?$/.exec(location.pathname)?.[1];
  const message = value => { $('status').textContent = value; };
  if (location.search || location.hash || !plan) {
    if (/^\/q\/?$/.test(location.pathname) && !location.search && !location.hash) {
      $('title').textContent = 'Choose your plan';
      $('plans').hidden = false;
      for (const id of Object.keys(plans)) {
        const anchor = element('a', label(id));
        anchor.className = 'plan';
        anchor.href = path(id);
        const amount = element('span', price(id) + ' →');
        amount.className = 'price';
        anchor.append(amount);
        $('plans').append(anchor);
      }
    } else {
      message('This link is unavailable. Choose a plan to continue.');
      $('back').hidden = false;
    }
    return;
  }
  const details = $('details');
  const uuid = value => typeof value === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
  let bearer = '', session = 0, busy = false, release, invoice, saved = false, uncertain = false;
  $('title').textContent = label(plan);
  $('total').textContent = price(plan);
  $('caption').textContent = 'One TEST payment · No automatic renewal';
  $('login').hidden = $('back').hidden = false;

  async function post(action, body = {}) {
    const stamp = session;
    const headers = {'Content-Type':'application/json'};
    if (bearer) headers.Authorization = 'Bearer ' + bearer;
    const result = await fetch('/api/event/' + action, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'same-origin', redirect: 'error', cache: 'no-store', headers,
      body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
    });
    if (!result.ok) throw Object.assign(new Error(), {status:result.status});
    const data = await result.json();
    if (session !== stamp) throw new Error();
    return data;
  }
  function clear() {
    release?.();
    release = undefined;
    details.replaceChildren();
  }
  function logout() {
    if (bearer) post('logout').catch(() => {});
    session++;
    clear();
    bearer = '';
    invoice = undefined;
    busy = saved = uncertain = false;
    $('login').reset();
    $('login').hidden = $('back').hidden = false;
    $('logout').hidden = $('refresh').hidden = true;
    $('start').disabled = details.inert = false;
    message('');
  }
  async function run(work, mutation = false) {
    if (busy) return;
    const stamp = session;
    $('start').disabled = $('refresh').disabled = details.inert = busy = true;
    message('Please wait…');
    try {
      await work();
    } catch (error) {
      if (session !== stamp) return;
      clear();
      if (!bearer || error.status === 401) {
        logout();
        message(mutation ? 'Result unknown. Sign in to check status before taking any further action.' : 'Sign in with your synthetic TEST account.');
        return;
      }
      if (mutation) uncertain = true;
      message(uncertain ? 'Result unknown. Refresh status and check the invoice before taking any further action.'
        : 'Checkout unavailable. Refresh to check your invoice.');
    } finally {
      if (session === stamp) $('start').disabled = $('refresh').disabled = details.inert = busy = false;
    }
  }
  function action(id, text, onclick, secondary = false) {
    const button = element('button', text);
    button.type = 'button';
    button.id = id;
    button.onclick = onclick;
    if (secondary) button.className = 'link';
    details.append(button);
    return button;
  }
  function approval(id, text) {
    const wrapper = element('label');
    const input = element('input');
    input.id = id;
    input.type = 'checkbox';
    wrapper.append(input, element('span', text));
    details.append(wrapper);
    return input;
  }

  function edit(version) {
    clear();
    details.append(element('h2', 'Use a TEST card'));
    const consent = approval('storage', 'I authorize saving this card for this invoice only. This step will not charge my card.');
    const fields = element('div');
    details.append(fields);
    let epoch = 0;
    consent.onchange = () => {
      const current = ++epoch;
      const valid = () => consent.isConnected && consent.checked && current === epoch;
      release?.();
      release = undefined;
      if (!valid()) return;
      run(async () => {
        const config = await post('fields');
        if (!valid()) return;
        if (config.mode !== 'sandbox' || config.gateway !== 'nmi') throw new Error();
        message('');
        const close = await window.RVANmiCard.mount(fields, config, {
          buttonLabel: 'Save card for this invoice',
          onToken(token) {
            if (!valid()) return;
            return submit('replace', {invoice_id:invoice,plan,token,version,consent:true});
          },
        });
        if (valid()) release = close;
        else close();
      });
    };
    if (version) action('cancel', 'Back to invoice', () => run(refresh), true);
  }

  function submit(op, data) {
    return run(async () => {
      clear();
      if ((await post(op, data)).ok !== true) throw new Error();
      if (op === 'pay') uncertain = true;
      await refresh(op === 'replace' ? data.version : undefined);
    }, true);
  }
  async function refresh(replacedVersion) {
    clear();
    const s = await post('summary');
    if (s.agreement_ok !== true || s.currency !== 'CAD' || s.plan !== plan || s.amount_cents !== plans[plan] ||
        !uuid(s.invoice_id) || (invoice && invoice !== s.invoice_id)) {
      message('This plan does not match your approved invoice. Sign out and check your link.');
      return;
    }
    invoice = s.invoice_id;
    message('');
    if (s.state === 'paid' && uuid(s.receipt_id)) {
      details.append(element('h2', 'Payment confirmed'), element('p', price(plan) + ' paid · TEST'),
        element('p', 'Receipt ID ' + s.receipt_id));
      return;
    }
    if (s.state !== 'open' || uncertain || s.receipt_id != null) {
      message(s.state === 'declined' ? 'Payment declined. Check with staff before trying again.'
        : 'Payment under review. Refresh to check status. Do not pay again.');
      return;
    }
    const version = s.card === null ? 0 : s.card.version;
    if (s.card !== null && (!Number.isSafeInteger(version) || version < 1 ||
      typeof s.card.last4 !== 'string' || !/^\d{4}$/.test(s.card.last4))) throw new Error();
    if (replacedVersion !== undefined) {
      if (version !== replacedVersion + 1) throw new Error();
      saved = true;
      message('Card saved. Review and confirm the payment below.');
    }
    if (!version) {
      if (saved || s.can_save !== true) throw new Error();
      return edit(0);
    }
    details.append(element('h2', 'Review payment'), element('p', 'Saved card · •••• ' + s.card.last4));
    const consent = approval('authorize', 'I authorize one ' + price(plan) + ' TEST payment on this card.');
    const pay = action('pay', 'Pay ' + price(plan), () => {
      if (consent.checked && consent.isConnected) submit('pay', {invoice_id:invoice, plan, version, confirm:true});
    });
    pay.disabled = true;
    consent.onchange = () => { pay.disabled = !consent.checked; };
    if (!saved && s.can_save === true) action('replace', 'Use a different card', () => edit(version), true);
  }

  $('login').onsubmit = event => {
    event.preventDefault();
    if (bearer) return;
    run(async () => {
      const email = $('email').value.trim();
      const password = $('password').value;
      $('password').value = '';
      if (!/^member-[a-f0-9]{16}@recovery456\.invalid$/.test(email)) throw new Error();
      const {token} = await post('login', {email,password});
      if (typeof token !== 'string' || !token) throw new Error();
      bearer = token;
      $('login').reset();
      $('login').hidden = $('back').hidden = true;
      $('refresh').hidden = $('logout').hidden = false;
      await refresh();
    });
  };
  $('refresh').onclick = () => run(refresh);
  $('logout').onclick = logout;
  addEventListener('pagehide', logout);
})();
