(() => {
  'use strict';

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
    const label = window.RVAFoundationsPricing?.summary(plan);
    const name = node('p', label ? 'Holistic Foundations' : plan?.name || 'No current plan on file', 'member-billing-plan');
    section.append(name);
    if (plan) {
      const amount = money(plan.amount_cents, plan.currency);
      const unit = { weekly: 'week', monthly: 'month' }[plan.billing_interval];
      const count = plan.interval_count;
      const timing = unit ? (count > 1 ? ` every ${count} ${unit}s` : ` per ${unit}`) : '';
      const price = amount === 'Amount unavailable' ? 'Your plan price is unavailable here.' : amount + timing;
      section.append(node('p', label ?? price, 'member-billing-plan-price'));
      if (plan.subscription_status) {
        section.append(node('span', title(plan.subscription_status), 'member-billing-subscription'));
      }
    }
    return section;
  }

  function paymentMethodCard(present) {
    const section = card('Payment method on file');
    section.append(node('p', present ? 'Payment method saved' : 'No payment method on file', 'member-billing-method'));
    section.append(node('p', 'Contact ReVitalized Academy to update your payment method.'));
    return section;
  }

  function money(cents, currency) {
    if (!Number.isInteger(cents) || !/^[A-Z]{3}$/.test(currency || '')) return 'Amount unavailable';
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'code' }).format(cents / 100);
  }

  function title(value) {
    const text = String(value).replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function time(value) {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return node('span', 'Date unavailable');
    const element = node('time', dateFormat.format(date));
    element.dateTime = value;
    return element;
  }

  function invoiceLink(value) {
    const checkout = window.RVA_PAYMENT_URL?.(value);
    if (!checkout) return null;
    const link = node('a', 'View invoice', 'member-billing-invoice-link');
    link.href = checkout;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }

  function invoicesCard(invoices) {
    const section = card('Invoices');
    if (invoices.length === 0) {
      section.append(node('p', 'No invoices have been recorded.'));
      return section;
    }

    const list = node('ul', '', 'member-billing-history');
    for (const invoice of invoices) {
      const row = node('li', '', 'member-billing-invoice');
      const name = invoice.invoice_number ? `Invoice ${invoice.invoice_number}` : 'Membership invoice';
      const amount = invoice.status === 'paid' ? invoice.amount_paid_cents : invoice.amount_due_cents;
      row.append(
        node('strong', name),
        node('strong', money(amount, invoice.currency)),
        time(invoice.paid_at || invoice.due_at || invoice.created_at),
        node('span', title(invoice.status))
      );
      const link = invoiceLink(invoice.hosted_invoice_url);
      if (link) row.append(link);
      list.append(row);
    }
    section.append(list);
    return section;
  }

  function enrollmentCard(balance) {
    if (!balance) return null;
    const { credited_cents: credited, balance_cents: due, square_cents: square, currency } = balance;
    if (![credited, due, square].every(Number.isSafeInteger) || !['CAD', 'USD', 'GBP'].includes(currency)) return null;
    const section = card('Enrollment balance');
    section.append(node('p', money(credited, currency) + ' credited'));
    if (square > 0) section.append(node('p', 'Paid via Square · ' + money(square, currency)));
    section.append(node('strong', money(Math.abs(due), currency) + (due < 0 ? ' surplus credit' : ' remaining')));
    if (balance.schedule?.length) {
      const list = node('ul');
      for (const row of balance.schedule) list.append(node('li', row.due_on + ' · ' + money(row.amount_cents, currency)));
      section.append(node('h3', 'Scheduled payments'), list);
    }
    if (balance.staff_managed) {
      section.append(node('p', 'Contact ReVitalized Academy before paying an older invoice for this enrollment.'));
    }
    return section;
  }

  function historyCard(payments, enrollment) {
    const section = card('Payment history');
    if (payments.length === 0) {
      section.append(node('p', enrollment ? 'No other payment history is available.' : 'No payments have been recorded.'));
      return section;
    }

    const list = node('ul', '', 'member-billing-history');
    for (const payment of payments) {
      const row = node('li', '', 'member-billing-payment');
      row.append(time(payment.occurred_at), node('strong', money(payment.amount_cents, payment.currency)), node('span', payment.status));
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
      let enrollment;
      try {
        const [history, balance] = await Promise.allSettled([
          client.rpc('get_my_member_billing'), client.rpc('my_enrollment_balance')
        ]);
        if (request !== generation) return;
        const balanceFailed = balance.status !== 'fulfilled' || !balance.value || balance.value.error;
        if (!balanceFailed) enrollment = enrollmentCard(balance.value.data);
        const balanceNotice = balanceFailed
          ? node('p', 'Enrollment balance unavailable. Confirm any earlier payments with ReVitalized Academy.')
          : enrollment;
        if (history.status !== 'fulfilled' || history.value.error) throw Error('Billing history unavailable');
        const { data } = history.value;
        if (!data) {
          if (enrollment) {
            container.replaceChildren(enrollment, node('p', 'Other billing details are unavailable.'));
            return;
          }
          showStatus('Billing details are unavailable for this account.');
          return;
        }
        // The separately published Account page does not load the enrollment scripts.
        if (data.plan && !window.RVAFoundationsPricing) {
          await import('/js/foundations-pricing.js?v=1');
          if (request !== generation) return;
        }
        container.replaceChildren(
          planCard(data.plan),
          ...(balanceNotice ? [balanceNotice] : []),
          paymentMethodCard(data.payment_method_present),
          invoicesCard(data.invoices || []),
          historyCard(data.payments || [], balanceNotice)
        );
      } catch {
        if (request !== generation) return;
        showStatus(enrollment ? 'Other billing details could not be loaded.' : 'Billing could not be loaded.');
        if (enrollment) container.prepend(enrollment);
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
