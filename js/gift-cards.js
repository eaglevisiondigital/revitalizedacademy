(() => {
  'use strict';

  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const hosted = /^https:\/\/(?:deploy-preview-[1-9]\d*|[0-9a-f]{24})--revitalizedacademy\.netlify\.app$/.test(location.origin);
  if (!local && !(hosted && window.RVA_ENV?.giftCheckoutPreview === true)) return;

  const shortcuts = document.querySelector('.ra85-jump');
  if (shortcuts) {
    const link = document.createElement('a');
    link.href = '/gift-cards.html';
    link.textContent = 'Gift cards';
    shortcuts.append(link);
    return;
  }

  const el = id => document.getElementById(id);
  const format = cents => '$' + (cents / 100).toLocaleString('en-US', {minimumFractionDigits: cents % 100 ? 2 : 0});
  function showValue(cents, currency) {
    el('face-value').textContent = cents === null ? '—' : format(cents);
    el('face-currency').textContent = currency;
  }

  async function post(action, data) {
    const response = await fetch('/api/gift-cards/' + action, {
      method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || 'unavailable');
    return result;
  }

  const feedback = el('form-status');
  const balance = el('balance');
  if (balance) {
    el('notice').textContent = 'TEST preview · Use a test gift card code only.';
    balance.hidden = false;
    const code = el('code');
    const button = balance.querySelector('button');
    window.addEventListener('pagehide', () => {
      code.value = '';
      el('result').hidden = true;
      feedback.textContent = '';
    });
    code.addEventListener('input', () => {
      el('result').hidden = true;
      feedback.textContent = '';
    });
    balance.addEventListener('submit', async event => {
      event.preventDefault();
      if (button.disabled) return;
      el('result').hidden = true;
      const normalized = code.value.replace(/[\s-]/g, '').toUpperCase();
      if (!/^RVA[A-HJ-NP-Z2-9]{16}$/.test(normalized)) {
        feedback.textContent = 'Enter the full code starting with RVA, followed by 16 letters or numbers.';
        return;
      }
      code.disabled = button.disabled = true;
      feedback.textContent = 'Checking balance…';
      try {
        const {balance_cents, currency, status} = await post('balance', {code: normalized});
        const labels = {active: 'Active', fully_redeemed: 'Fully redeemed', voided: 'Voided'};
        if (!Object.hasOwn(labels, status) || !Number.isSafeInteger(balance_cents) || balance_cents < 0 ||
            !['CAD', 'USD'].includes(currency)) throw new Error('unavailable');
        code.value = '';
        feedback.textContent = '';
        showValue(balance_cents, currency);
        el('status').textContent = labels[status];
        el('result').hidden = false;
      } catch (error) {
        feedback.textContent = error.message === 'gift_card_invalid'
          ? 'We couldn’t find that code. Check your gift card email and try again.'
          : 'Balance lookup is unavailable. Please try again later.';
      } finally {
        code.disabled = button.disabled = false;
      }
    });
    return;
  }

  const form = el('gift');
  if (!form) return;
  el('notice').textContent = 'TEST preview · Use a test payment card and approved test inboxes only.';
  form.hidden = false;
  const fields = form.elements;
  const custom = el('custom');
  const edit = el('edit');
  const refresh = el('refresh');
  const progress = el('progress');
  const details = el('details');
  const checkout = el('checkout');
  const title = el('checkout-title');
  let closeCard, token, timer, polls;

  function amountCents() {
    const value = fields.amount.value === 'custom' ? custom.value : fields.amount.value;
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
    const cents = Math.round(Number(value) * 100);
    return cents >= 1000 && cents <= 100000 ? cents : null;
  }

  function preview(event) {
    const isCustom = fields.amount.value === 'custom';
    el('custom-field').hidden = custom.disabled = !isCustom;
    const cents = amountCents();
    const currency = fields.currency.value;
    showValue(cents, currency);
    el('face-name').textContent = 'For ' + (fields.recipient_name.value.trim() || 'someone special');
    el('total').textContent = cents === null ? 'the selected amount' : format(cents) + ' ' + currency;
    el('currency-rule').textContent = currency === 'USD'
      ? 'USD cards work only for USD payments. This TEST preview currently supports CAD purchases only.'
      : 'The recipient can only use this gift card for CAD payments.';
    if (event?.target !== el('consent')) el('consent').checked = false;
    custom.setCustomValidity(isCustom && cents === null ? 'Enter $10 to $1,000 with up to two decimal places.' : '');
    feedback.textContent = '';
  }
  form.addEventListener('input', preview);
  preview();

  function editDetails() {
    closeCard?.();
    closeCard = token = undefined;
    checkout.hidden = true;
    form.hidden = details.disabled = false;
    preview();
    fields.purchaser_name.focus();
  }
  edit.addEventListener('click', editDetails);

  // Never repeat a sale, including on an interrupted response. Only a status
  // lookup for this exact order can turn a pending checkout into a confirmation.
  function showStatus(status) {
    refresh.hidden = true;
    if (status === 'issued') {
      title.textContent = 'Gift card issued';
      progress.textContent = 'Payment confirmed. Look for your receipt in your inbox. The recipient will receive a separate email with the code.';
      token = undefined;
    } else if (status === 'failed') {
      title.textContent = 'Payment failed';
      progress.textContent = 'No gift card was issued. Check your details before trying again.';
      edit.hidden = false;
    } else {
      title.textContent = status === 'review' ? 'Payment under review' : 'Awaiting confirmation';
      progress.textContent = 'Please don’t pay again. We’ll email the gift card and receipt once your payment is confirmed.';
      refresh.hidden = false;
      if (polls++ < 6) timer = setTimeout(checkStatus, 5000);
    }
  }

  async function checkStatus() {
    if (refresh.disabled || !token) return;
    clearTimeout(timer);
    refresh.disabled = true;
    try {
      showStatus((await post('status', {token})).status);
    } catch {
      showStatus('review');
      progress.textContent = 'We couldn’t confirm your payment status. Check again later without paying a second time.';
    } finally {
      refresh.disabled = false;
    }
  }
  refresh.addEventListener('click', checkStatus);

  async function pay(paymentToken) {
    if (!token || edit.hidden) return;
    edit.hidden = true;
    closeCard();
    title.textContent = 'Processing your payment…';
    title.focus();
    try {
      showStatus((await post('complete', {token, payment_token: paymentToken, consent: true})).status);
    } catch {
      await checkStatus();
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (details.disabled || !form.reportValidity()) return;
    const values = {
      currency: fields.currency.value, amount_cents: amountCents(), consent: el('consent').checked,
      purchaser_name: fields.purchaser_name.value.trim(), purchaser_email: fields.purchaser_email.value.trim(),
      recipient_name: fields.recipient_name.value.trim(), recipient_email: fields.recipient_email.value.trim(),
      recipient_message: fields.recipient_message.value.trim(),
    };
    details.disabled = true;
    feedback.textContent = 'Preparing secure payment…';
    try {
      const config = await post('begin', values);
      if (config.gateway !== 'nmi' || config.mode !== 'sandbox' || !/^[A-Za-z0-9_-]{43}$/.test(config.token) ||
          !config.tokenizationKey) throw new Error('unavailable');
      token = config.token;
      polls = 0;
      const amount = format(values.amount_cents) + ' ' + values.currency;
      el('gift-value').textContent = amount;
      el('delivery').textContent = values.recipient_name + ' · ' + values.recipient_email;
      el('receipt').textContent = values.purchaser_name + ' · ' + values.purchaser_email;
      el('message-title').hidden = el('note').hidden = !values.recipient_message;
      el('note').textContent = values.recipient_message;
      form.hidden = edit.disabled = true;
      progress.textContent = '';
      title.textContent = 'Review and pay';
      checkout.hidden = false;
      title.focus();
      closeCard = await window.RVANmiCard.mount(el('hosted-fields'), config, {
        onToken: pay, buttonLabel: 'Pay ' + amount + ' · TEST',
      });
    } catch (error) {
      editDetails();
      if (error.message === 'sandbox_recipient_not_allowed') {
        feedback.textContent = 'Use approved TEST inboxes for both email addresses.';
      } else if (error.message === 'invalid_request') {
        feedback.textContent = 'Check both names and email addresses, then try again.';
      } else if (values.currency === 'USD' && ['provider_not_configured', 'currency_not_supported'].includes(error.message)) {
        feedback.textContent = 'USD checkout is unavailable in this TEST preview. No payment was taken.';
        fields.currency[1].focus();
      } else {
        feedback.textContent = 'Secure TEST checkout is unavailable. No payment was taken.';
      }
    } finally {
      edit.disabled = false;
    }
  });
})();
