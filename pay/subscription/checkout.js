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
  if (!token) {
    status.textContent = 'Reopen your original payment setup link to view your payment status.';
    return;
  }
  let summary;
  let closeCard;
  let busy = false;

  const money = cents => new Intl.NumberFormat('en-CA', {style: 'currency', currency: 'CAD'}).format(cents / 100);
  const date = value => new Intl.DateTimeFormat('en-CA', {dateStyle: 'long'}).format(new Date(value));

  async function request(action, fields = {}) {
    const result = await fetch('/api/billing-subscriptions/' + action, {
      method: 'POST',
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
    } else if (data.status === 'active') {
      status.textContent = 'Your payment was received and automatic payments are active. Next charge ' + date(data.next_charge_at) + '.';
    } else if (data.failure_category === 'payment_declined' || data.failure_category === 'insufficient_funds' ||
               data.failure_category === 'payment_method_unavailable') {
      status.textContent = 'Your payment was declined. Check your card details or use another card.';
    } else if (data.payment_in_progress) {
      status.textContent = 'Your payment is being checked. Check the status before trying again.';
    } else {
      status.textContent = data.can_pay ? 'Review the terms and continue to secure card entry.'
        : 'There is no subscription payment due through this link.';
    }
  }

  async function load() {
    if (busy) return;
    busy = true;
    refresh.disabled = true;
    start.disabled = true;
    closeCard?.();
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
    closeCard?.();
    start.disabled = busy || !summary?.can_pay || !consent.checked;
  });
  refresh.addEventListener('click', load);
  start.addEventListener('click', async () => {
    if (busy || !consent.checked || !summary?.can_pay) return;
    busy = true;
    start.disabled = true;
    const accepted = summary;
    try {
      const config = await request('checkout');
      if (config.mode !== 'sandbox') throw new Error('Secure card entry is unavailable for this payment.');
      if (!consent.checked) return;
      status.textContent = 'TEST · No live funds. Use a test card only.';
      closeCard = await window.RVANmiCard.mount(el('card'), config, {
        buttonLabel: 'Pay ' + money(accepted.amount_cents) + ' CAD',
        onToken: async paymentToken => {
          if (!consent.checked || busy) return;
          busy = true;
          refresh.disabled = true;
          try {
            const data = await request('complete', {payment_token: paymentToken, recurring_consent: true,
              consent_cents: accepted.amount_cents, consent_interval_months: accepted.interval_count});
            closeCard?.();
            busy = false;
            render(data);
          } catch (error) {
            closeCard?.();
            start.disabled = true;
            status.textContent = error.message;
          } finally {
            busy = false;
            refresh.disabled = false;
          }
        },
      });
    } catch (error) {
      status.textContent = error.message;
      start.disabled = !consent.checked;
    } finally {
      busy = false;
    }
  });

  load();
})();
