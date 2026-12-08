(() => {
  'use strict';

  const config = window.RVA_ENV;
  if (config?.commerceCatalogEnabled !== true) return;

  const enrollmentChoices = document.getElementById('commerce-enrollment-plans');
  const membershipPlans = document.getElementById('commerce-membership-plans');
  const items = document.getElementById('commerce-items');
  if (!enrollmentChoices && !membershipPlans && !items) return;

  function money(amount, currency) {
    return new Intl.NumberFormat('en', {
      style: 'currency', currency, currencyDisplay: 'code'
    }).format(amount / 100);
  }

  function terms(plan) {
    const months = plan.minimum_term_months;
    const term = `${months} ${months === 1 ? 'month' : 'months'}`;
    return plan.billing_type === 'monthly'
      ? `${money(plan.amount_cents, plan.currency)} per month · ${term} minimum`
      : `${money(plan.amount_cents, plan.currency)} one time · ${term} prepaid`;
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function planChoice(plan) {
    const label = element('label', '', 'ra-program-choice commerce-plan-choice');
    const radio = element('input');
    radio.type = 'radio';
    radio.name = 'program_interest';
    radio.value = plan.title;
    radio.dataset.plan = plan.plan_code;
    radio.dataset.currency = plan.currency;
    const text = element('span');
    text.append(element('strong', plan.title), element('small', terms(plan)),
      element('small', plan.description, 'commerce-description'));
    label.append(radio, text);
    return label;
  }

  function offerCard(offer, details, linkText, href) {
    const card = element('article', '', 'ra85-card commerce-offer');
    const link = element('a', linkText, 'ra85-btn ra85-btn-primary');
    link.href = href;
    link.setAttribute('aria-label', `${linkText} ${offer.title} (${offer.currency})`);
    card.dataset.offerId = offer.id;
    card.append(element('h3', offer.title), element('p', offer.description, 'commerce-description'),
      element('p', details, 'commerce-offer-price'), link);
    return card;
  }

  function showCatalog(container, elements, emptyMessage) {
    if (!container) return;
    const status = container.previousElementSibling;
    container.replaceChildren(...elements);
    status.textContent = elements.length ? '' : emptyMessage;
    container.setAttribute('aria-busy', 'false');
  }

  function chooseRequestedPlan() {
    if (!enrollmentChoices) return;
    const form = enrollmentChoices.closest('form');
    const current = form.querySelector('[name="program_interest"]:checked');
    if (current && current.dataset.plan !== 'holistic-foundations') return;
    const search = new URLSearchParams(window.location.search);
    const requested = search.get('plan');
    const currency = search.get('currency');
    if (!requested) return;
    const choices = [...enrollmentChoices.querySelectorAll('input')];
    const choice = choices.find(radio => radio.dataset.plan === requested &&
      (!currency || radio.dataset.currency === currency));
    if (!choice) return;
    choice.checked = true;
    document.getElementById('program-source').value = 'plans-page-or-linked-cta';
    choice.dispatchEvent(new Event('change', { bubbles: true }));
  }

  document.querySelectorAll('[data-commerce-legacy]').forEach(node => {
    const input = node.querySelector('input');
    if (input) {
      input.checked = false;
      input.disabled = true;
    }
    node.hidden = true;
  });
  document.querySelectorAll('[data-commerce-preview]').forEach(node => { node.hidden = false; });

  const load = fetch(`${config.supabaseUrl}/rest/v1/rpc/selfserve_catalog`, {
    method: 'POST', cache: 'no-store',
    headers: { apikey: config.supabaseKey, 'Content-Type': 'application/json' },
    body: '{}'
  }).then(async response => {
    if (!response.ok) throw Error('Catalog request failed');
    const catalog = await response.json();
    if (!Array.isArray(catalog?.plans) || !Array.isArray(catalog?.items)) throw Error('Invalid catalog response');
    if (enrollmentChoices) {
      showCatalog(enrollmentChoices, catalog.plans.map(planChoice), 'No membership plans are available right now.');
      chooseRequestedPlan();
    }
    if (membershipPlans) {
      showCatalog(membershipPlans, catalog.plans.map(plan => offerCard(plan, terms(plan), 'Choose plan',
        `enroll.html?${new URLSearchParams({plan: plan.plan_code, currency: plan.currency})}`)),
      'No membership plans are available right now.');
    }
    if (items) {
      showCatalog(items, catalog.items.map(item => offerCard(item, money(item.amount_cents, item.currency),
        'Buy item', `/pay/?${new URLSearchParams({item: item.id})}`)), 'No items are available right now.');
    }
    return catalog;
  }).catch(() => {
    showCatalog(enrollmentChoices, [], 'Membership plans could not load. You can still choose another program or ask for help.');
    showCatalog(membershipPlans, [], 'Membership plans could not load. Refresh the page to try again.');
    showCatalog(items, [], 'Items could not load. Refresh the page to try again.');
    return { plans: [], items: [] };
  });

  window.RVA_COMMERCE_CATALOG = { load, terms };
})();
