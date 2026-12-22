(() => {
  'use strict';

  const fragment = window.location.hash.slice(1);
  const changing = /^change-[A-Za-z0-9_-]{43}$/.test(fragment);
  const token = changing ? fragment.slice(7) : fragment;
  // Keep the setup credential out of the page URL when loading hosted fields.
  if (token) window.history.replaceState(null, '', window.location.pathname);
  const el = id => document.getElementById('subscription-payment-' + id);
  const status = el('status');
  const details = el('details');
  const approval = el('approval');
  const consent = el('consent');
  const start = el('start');
  const refresh = el('refresh');
  const testSetup = window.location.origin === 'https://deploy-preview-350--revitalizedacademy.netlify.app' &&
    window.location.pathname === '/pay/subscription/';
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    status.textContent = 'Reopen your original payment setup link to view your payment status.';
    return;
  }
  let summary;
  let disposeCard;
  let cardVersion = 0;
  let busy = false;

  function closeCard() {
    cardVersion++;
    disposeCard?.();
    disposeCard = undefined;
  }

  function invalidate() {
    closeCard();
    summary = undefined;
    consent.checked = false;
    approval.hidden = true;
    start.disabled = true;
  }

  const money = cents => new Intl.NumberFormat('en-CA', {style: 'currency', currency: 'CAD'}).format(cents / 100);
  const date = value => new Intl.DateTimeFormat('en-CA', {dateStyle: 'long'}).format(new Date(value));
  const messages = {
    link_unavailable: 'This payment link is unavailable or has expired. Contact ReVitalized Academy for a new link.',
    nothing_due: 'There is no subscription payment due through this link.',
    payment_processing: 'Your payment is being checked. Check the payment status before trying again.',
    consent_required: 'Review and accept the billing terms before paying.',
    invalid_terms: 'Payment details could not be verified. Reopen your private payment link.',
    card_unavailable: 'Secure card entry is unavailable for this payment.',
    verified_sign_in_required: 'Sign in as the verified payer, then check your payment status and review the terms again.',
  };
  class CheckoutError extends Error {
    constructor(code) {
      super();
      this.code = code;
    }
  }
  function checkoutMessage(error) {
    return error instanceof CheckoutError && Object.hasOwn(messages, error.code) ? messages[error.code] :
      'We could not confirm your payment status. Check the status before trying again.';
  }

  async function request(action, fields = {}, session) {
    const result = await fetch('/api/billing-subscriptions/' + action, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: {'Content-Type': 'application/json', ...(session && {Authorization: 'Bearer ' + session.access_token})},
      body: JSON.stringify({token, ...fields}),
    });
    const data = await result.json();
    if (!result.ok) throw new CheckoutError(data?.error);
    return data;
  }

  // Read the existing session only after removing the private setup or change link.
  let client;
  async function payerSession() {
    const config = window.RVA_PUBLIC_CONFIG;
    if (!config?.managedBillingOnly || config.paymentMode !== 'synthetic') return null;
    if (!window.supabase) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
    }
    client ??= window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
      auth: {detectSessionInUrl: false},
    });
    const {data, error} = await client.auth.getSession();
    if (error || !data?.session?.access_token || !data.session.user?.id) return null;
    return data.session;
  }

  // A plan change has its own link and consent. Never initialize card entry
  // or start a payment from a change review, even after an ambiguous reply.
  function reviewChange() {
    const signIn = el('sign-in');
    let reviewingUser;
    document.querySelector('h1').textContent = 'Review your plan change';
    document.querySelector('.payment-disclosure').textContent = 'TEST · Approving a change does not take a payment.';
    start.textContent = 'TEST · Approve plan change';
    refresh.textContent = 'Check change status';
    const approved = (amount, count) => (amount === 9900 && count === 1) || (amount === 26700 && count === 3);
    const terms = (amount, count) => money(amount) + ' CAD ' + (count === 1 ? 'each month' : 'every three months');
    const matches = (a, b) => ['change_id', 'effective_at', 'amount_cents', 'interval_count',
      'current_amount_cents', 'current_interval_count'].every(key => a[key] === b[key]);
    const enabled = () => !busy && !!reviewingUser && summary?.status === 'proposed' && consent.checked;
    const update = async confirm => {
      if (busy || (confirm && !enabled())) return;
      const accepted = summary;
      busy = true;
      refresh.disabled = true;
      invalidate();
      signIn.hidden = true;
      start.hidden = true;
      status.textContent = confirm ? 'Checking your approval…' : 'Checking your plan change…';
      try {
        const session = confirm ? await payerSession() : null;
        if (confirm && session?.user.id !== reviewingUser) throw new CheckoutError('verified_sign_in_required');
        const data = confirm ? await request('confirm-change', {
          change_id: accepted.change_id, effective_at: accepted.effective_at, recurring_consent: true,
          consent_cents: accepted.amount_cents, consent_interval_months: accepted.interval_count,
        }, session) : await request('change-summary');
        if (!['proposed', 'scheduled'].includes(data.status) || !data.change_id || data.currency !== 'CAD' ||
            !approved(data.amount_cents, data.interval_count) || !approved(data.current_amount_cents, data.current_interval_count) ||
            data.amount_cents === data.current_amount_cents || !Number.isFinite(Date.parse(data.effective_at)) ||
            (confirm && (!matches(accepted, data) || data.status !== 'scheduled'))) throw new CheckoutError('invalid_terms');
        const effective = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'UTC', dateStyle: 'long', timeStyle: 'medium',
        }).format(new Date(data.effective_at)) + ' UTC';
        const next = terms(data.amount_cents, data.interval_count);
        el('plan').textContent = 'New plan · ' + next;
        el('terms').textContent = 'Current plan · ' + terms(data.current_amount_cents, data.current_interval_count) +
          '. The new plan begins at your next renewal on ' + effective + '.';
        el('consent-text').textContent = 'I authorize ReVitalized Academy to charge my saved payment method ' +
          next + ' starting on ' + effective + ' until I cancel.';
        reviewingUser = data.status === 'proposed' ? (await payerSession())?.user.id : undefined;
        summary = data;
        details.hidden = false;
        signIn.hidden = data.status !== 'proposed' || !!reviewingUser;
        start.hidden = approval.hidden = data.status !== 'proposed' || !reviewingUser;
        status.textContent = data.status === 'scheduled' ? 'Your plan change is scheduled.' :
          !reviewingUser ? 'Sign in as the payer to approve this change.' :
          'Your current terms continue unless you approve this change.';
      } catch (error) {
        details.hidden = false;
        el('terms').textContent = el('plan').textContent = '';
        const needsPayer = error instanceof CheckoutError && ['sign_in_required', 'invalid_session',
          'verified_sign_in_required', 'sandbox_recipient_not_allowed'].includes(error.code);
        signIn.hidden = !needsPayer;
        status.textContent = needsPayer ? 'Sign in as the verified payer and review the terms again.' :
          confirm ? 'We could not confirm your approval. Check the change status before trying again.' :
          'This plan change could not be verified. Check again or contact ReVitalized Academy.';
      } finally {
        busy = false;
        refresh.disabled = false;
      }
    };
    consent.addEventListener('change', () => { start.disabled = !enabled(); });
    refresh.addEventListener('click', () => update(false));
    start.addEventListener('click', () => update(true));
    void update(false);
  }

  if (changing) {
    reviewChange();
    return;
  }

  function render(data) {
    if (!Number.isSafeInteger(data.amount_cents) || data.amount_cents < 1 ||
        !Number.isSafeInteger(data.interval_count) || data.interval_count < 1 ||
        (data.currency && data.currency !== 'CAD') || (data.provider_mode && data.provider_mode !== 'sandbox')) {
      throw new CheckoutError('invalid_terms');
    }
    const cadence = data.interval_count === 1 ? 'each month' : 'every ' + data.interval_count + ' months';
    const amount = money(data.amount_cents);
    summary = data;
    details.hidden = false;
    el('plan').textContent = data.billing_plan_name;
    el('terms').textContent = amount + ' CAD ' + cadence + '.';
    el('consent-text').textContent = 'I authorize ReVitalized Academy to securely store my payment method and charge ' + amount +
      ' CAD today and automatically ' + cadence + ' until I cancel.';
    approval.hidden = !data.can_pay;
    start.hidden = !data.can_pay;
    start.disabled = busy || !data.can_pay || !consent.checked;
    if (data.failure_category === 'payment_method_pending_verification') {
      status.textContent = 'Payment received. Automatic payments are still being checked. Please do not pay again.';
    } else if (data.payment_in_progress) {
      status.textContent = 'Your payment is being checked. Check the status before trying again.';
    } else if (data.status === 'active') {
      status.textContent = 'Your payment was received and automatic payments are active. Next charge ' + date(data.next_charge_at) + '.';
    } else if (data.failure_category === 'payment_declined' || data.failure_category === 'insufficient_funds' ||
               data.failure_category === 'payment_method_unavailable') {
      status.textContent = data.can_pay
        ? 'Your payment was declined. Check your card details or use another card.'
        : 'Your payment was declined. Contact ReVitalized Academy for help with this payment.';
    } else {
      status.textContent = data.can_pay ? 'Review the terms and continue to secure card entry.'
        : 'There is no subscription payment due through this link.';
    }
  }

  async function load() {
    if (busy) return;
    busy = true;
    refresh.disabled = true;
    invalidate();
    try {
      const data = await request('summary');
      busy = false;
      render(data);
    } catch (error) {
      status.textContent = checkoutMessage(error);
    } finally {
      busy = false;
      refresh.disabled = false;
    }
  }

  consent.addEventListener('change', () => {
    closeCard();
    start.disabled = busy || !summary?.can_pay || !consent.checked;
  });
  refresh.addEventListener('click', load);
  start.addEventListener('click', async () => {
    if (busy || !consent.checked || !summary?.can_pay) return;
    busy = true;
    start.disabled = true;
    refresh.disabled = true;
    const accepted = summary;
    const version = cardVersion;
    const current = () => version === cardVersion && summary === accepted && consent.checked;
    try {
      const session = testSetup ? await payerSession() : null;
      if (testSetup && !session) throw new CheckoutError('verified_sign_in_required');
      if (!current()) return;
      const config = await request('checkout', {}, session);
      if (config.mode !== 'sandbox') throw new CheckoutError('card_unavailable');
      if (config.testCaptureReady === true && (!testSetup || accepted.status !== 'pending' ||
          accepted.can_pay !== true || accepted.currency !== 'CAD' || accepted.payment_in_progress)) {
        throw new CheckoutError('invalid_terms');
      }
      if (!current()) return;
      status.textContent = 'TEST · No live funds. Use a test card only.';
      const dispose = await window.RVANmiCard.mount(el('card'), config, {
        buttonLabel: 'Pay ' + money(accepted.amount_cents) + ' CAD',
        onToken: async paymentToken => {
          if (!current() || busy) return;
          if (testSetup && config.testCaptureReady !== true) return;
          busy = true;
          refresh.disabled = true;
          // Consume this authorization before the request. A timeout must
          // require a fresh status check, even if consent is toggled again.
          invalidate();
          status.textContent = 'TEST · Checking your payment…';
          try {
            const payer = testSetup ? await payerSession() : null;
            if (testSetup && payer?.user.id !== session.user.id) throw new CheckoutError('verified_sign_in_required');
            const data = await request('complete', {payment_token: paymentToken, recurring_consent: true,
              consent_cents: accepted.amount_cents, consent_interval_months: accepted.interval_count}, payer);
            busy = false;
            render(data);
          } catch (error) {
            status.textContent = checkoutMessage(error);
          } finally {
            busy = false;
            refresh.disabled = false;
          }
        },
      });
      if (current()) disposeCard = dispose;
      else dispose();
    } catch (error) {
      status.textContent = checkoutMessage(error);
    } finally {
      busy = false;
      refresh.disabled = false;
      start.disabled = !!disposeCard || !summary?.can_pay || !consent.checked;
    }
  });

  load();
})();
