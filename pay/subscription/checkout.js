(() => {
  'use strict';

  const token = window.location.hash.slice(1);
  // Keep the setup credential out of the page URL when loading hosted fields.
  if (token) window.history.replaceState(null, '', window.location.pathname);
  const el = id => document.getElementById('subscription-payment-' + id);
  const status = el('status');
  const details = el('details');
  const approval = el('approval');
  const consent = el('consent');
  const start = el('start');
  const refresh = el('refresh');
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

  async function request(action, fields = {}) {
    const result = await fetch('/api/billing-subscriptions/' + action, {
      method: 'POST',
      cache: 'no-store',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({token, ...fields}),
    });
    const data = await result.json();
    if (!result.ok) {
      const messages = {
        link_unavailable: 'This payment link is unavailable or has expired. Contact ReVitalized Academy for a new link.',
        nothing_due: 'There is no subscription payment due through this link.',
        payment_processing: 'Your payment is being checked. Check the payment status before trying again.',
        consent_required: 'Review and accept the billing terms before paying.',
      };
      throw new Error(messages[data.error] || 'We could not confirm your payment status. Check the status before trying again.');
    }
    return data;
  }

  function render(data) {
    if (!Number.isSafeInteger(data.amount_cents) || data.amount_cents < 1 ||
        !Number.isSafeInteger(data.interval_count) || data.interval_count < 1 ||
        (data.currency && data.currency !== 'CAD') || (data.provider_mode && data.provider_mode !== 'sandbox')) {
      throw new Error('Payment details could not be verified. Reopen your private payment link.');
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
      status.textContent = error.message;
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
      const config = await request('checkout');
      if (config.mode !== 'sandbox') throw new Error('Secure card entry is unavailable for this payment.');
      if (!current()) return;
      status.textContent = 'TEST · No live funds. Use a test card only.';
      const dispose = await window.RVANmiCard.mount(el('card'), config, {
        buttonLabel: 'Pay ' + money(accepted.amount_cents) + ' CAD',
        onToken: async paymentToken => {
          if (!current() || busy) return;
          busy = true;
          refresh.disabled = true;
          // Consume this authorization before the request. A timeout must
          // require a fresh status check, even if consent is toggled again.
          invalidate();
          status.textContent = 'TEST · Checking your payment…';
          try {
            const data = await request('complete', {payment_token: paymentToken, recurring_consent: true,
              consent_cents: accepted.amount_cents, consent_interval_months: accepted.interval_count});
            busy = false;
            render(data);
          } catch (error) {
            status.textContent = error.message;
          } finally {
            busy = false;
            refresh.disabled = false;
          }
        },
      });
      if (current()) disposeCard = dispose;
      else dispose();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      refresh.disabled = false;
      start.disabled = !!disposeCard || !summary?.can_pay || !consent.checked;
    }
  });

  load();
})();
