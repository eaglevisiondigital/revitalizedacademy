(() => {
  'use strict';

  const prices = { USD: '$89 USD', CAD: '$89 CAD' };
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function card(heading) {
    const section = node('section', '', 'member-billing-card');
    section.append(node('h2', heading));
    return section;
  }

  function planCard(plan) {
    const section = card('Current plan');
    const name = node('p', plan?.name || 'No current plan on file', 'member-billing-plan');
    section.append(name);
    if (Object.hasOwn(prices, plan?.price_currency)) {
      section.append(node('p', `${prices[plan.price_currency]} per month`, 'member-billing-plan-price'));
    } else if (plan) {
      section.append(node('p', 'Your plan price is unavailable here.'));
    }
    section.append(
      node('p', `Monthly membership rates are ${prices.USD} in the U.S. and ${prices.CAD} in Canada, with no currency conversion.`),
      node('p', 'This membership is unavailable in Québec.')
    );
    return section;
  }

  function paymentMethodCard(present) {
    const section = card('Payment method on file');
    section.append(node('p', present ? 'Payment method saved' : 'No payment method on file', 'member-billing-method'));
    section.append(
      node('p', 'Online payments and card updates are not yet available here.'),
      node('p', 'The Canadian payment gateway is still being set up.')
    );
    return section;
  }

  function money(cents, currency) {
    if (!Number.isInteger(cents) || !/^[A-Z]{3}$/.test(currency || '')) return 'Amount unavailable';
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'code' }).format(cents / 100);
  }

  function historyCard(payments) {
    const section = card('Payment history');
    if (payments.length === 0) {
      section.append(node('p', 'No payments have been recorded.'));
      return section;
    }

    const list = node('ul', '', 'member-billing-history');
    for (const payment of payments) {
      const row = node('li', '', 'member-billing-payment');
      const date = node('time', dateFormat.format(new Date(payment.occurred_at)));
      date.dateTime = payment.occurred_at;
      row.append(date, node('strong', money(payment.amount_cents, payment.currency)), node('span', payment.status));
      list.append(row);
    }
    section.append(list);
    return section;
  }

  function mount(container, client) {
    let generation = 0;

    function showStatus(message) {
      const status = node('p', message, 'member-billing-status');
      status.setAttribute('role', 'status');
      container.replaceChildren(status);
    }

    function reset() {
      generation += 1;
      container.replaceChildren();
    }

    async function load() {
      const request = ++generation;
      showStatus('Loading billing…');
      try {
        const { data, error } = await client.rpc('get_my_member_billing');
        if (request !== generation) return;
        if (error) throw error;
        if (!data) {
          showStatus('Billing details are unavailable for this account.');
          return;
        }
        container.replaceChildren(planCard(data.plan), paymentMethodCard(data.payment_method_present), historyCard(data.payments));
      } catch {
        if (request !== generation) return;
        showStatus('Billing could not be loaded.');
        const retry = node('button', 'Try again', 'member-billing-retry');
        retry.type = 'button';
        retry.addEventListener('click', () => {
          if (request === generation) load();
        });
        container.append(retry);
      }
    }

    return { load, reset };
  }

  window.RvaMemberBilling = { mount };
})();
