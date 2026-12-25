(() => {
  'use strict';
  const plans = document.getElementById('plans');
  const check = document.getElementById('check');
  const fields = document.getElementById('fields');
  const examples = [
    ['holistic_foundations_monthly_99', 9900, 1],
    ['holistic_foundations_3_month', 26700, 3],
    ['holistic_foundations_6_month', 47400, 6],
    ['holistic_foundations_annual', 82800, 12],
  ];
  let sample;

  // Supply synthetic records to the unmodified Staff Portal module.
  window.RA_PORTAL = {
    hasPermission: key => ['finance.manage', 'finance.view'].includes(key),
    authClient: {
      auth: {getSession: async () => ({data: {session: {access_token: 'preview-only'}}})},
      async rpc(name, args) {
        if (name !== 'production_client_enrollment_state' || args.p_contact_id !== sample.contact.id) {
          throw Error('Unexpected enrollment request.');
        }
        return {data: sample.enrollment, error: null};
      },
    },
  };

  // Never delegate to the browser transport, including on unexpected actions.
  window.fetch = async (path, options) => {
    const body = JSON.parse(options.body);
    if (options.method !== 'POST' || body.contact_id !== sample.contact.id) throw Error('Invalid sample request.');
    const response = data => ({ok: true, json: async () => data});
    if (path === '/api/payments/staff-invoice-list') return response(sample.invoices);
    if (path !== '/api/payments/staff-invoice-create') throw Error('This action is disabled in preview.');
    const {enrollment} = sample;
    const keys = Object.keys(body).sort();
    if (keys.join(',') !== 'activation_id,contact_id,nonce,plan_code' ||
        body.activation_id !== enrollment.activation_id || body.plan_code !== enrollment.plan_code ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.nonce) ||
        sample.invoices.length) {
      check.textContent = 'The request did not match this enrollment.';
      throw Error('Invalid enrollment request.');
    }
    fields.textContent = keys.join(' · ');
    check.textContent = 'Four fields verified. The sample enrollment supplies the price.';
    const invoice = {id: body.nonce, status: 'draft', currency: 'CAD', total_cents: enrollment.amount_cents};
    sample.invoices.push({...invoice,
      description: 'Holistic Foundations · ' + window.RVAFoundationsPricing.tier(enrollment).name,
    });
    document.getElementById('review').classList.remove('hidden');
    return response(invoice);
  };

  function select(button, plan_code, amount_cents, billing_interval_months) {
    for (const option of plans.children) option.setAttribute('aria-pressed', String(button === option));
    document.getElementById('review').classList.add('hidden');
    fields.textContent = '';
    check.textContent = 'Waiting for the invoice request…';
    const current = sample = {
      contact: {id: crypto.randomUUID(), country: 'CA'},
      enrollment: {
        activation_id: crypto.randomUUID(), market_code: 'CA', currency: 'CAD',
        program_code: 'holistic-foundations', plan_code, amount_cents, billing_cadence: 'monthly',
        billing_interval_months, minimum_commitment_months: Math.max(3, billing_interval_months),
        agreement_mapping_ready: true, agreement_status: 'signed', payment_status: 'pending',
      },
      invoices: [],
    };
    document.dispatchEvent(new CustomEvent('ra:contact-opened', {detail: {contact: current.contact}}));
    // Allow the list and enrollment promises to finish before exercising the real button.
    setTimeout(() => {
      if (current !== sample) return;
      const issue = document.getElementById('invoice-enrollment-create');
      if (!issue || issue.disabled) {
        document.getElementById('review').classList.remove('hidden');
        check.textContent = 'The enrollment action is unavailable.';
      } else issue.click();
    }, 0);
  }

  document.addEventListener('DOMContentLoaded', () => {
    for (const example of examples) {
      const [, cents, months] = example;
      const button = document.createElement('button');
      const price = document.createElement('strong');
      price.textContent = 'CA$' + cents / 100;
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      button.append(price, months === 1 ? 'Monthly · 3-month minimum' : months + ' months up front');
      button.addEventListener('click', () => select(button, ...example));
      plans.append(button);
    }
  });
})();
