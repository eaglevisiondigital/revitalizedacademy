(() => {
  'use strict';

  const token = location.hash.slice(1);
  const byId = id => document.getElementById(id);
  const status = byId('coaching-status');
  const form = byId('coaching-card-form');
  const card = byId('coaching-card');
  const cancel = byId('coaching-cancel');
  const refresh = byId('coaching-refresh');
  const submit = byId('coaching-continue');
  const signIn = byId('coaching-sign-in');
  const client = window.supabase?.createClient(window.RVA_PUBLIC_CONFIG.supabaseUrl, window.RVA_PUBLIC_CONFIG.supabaseKey);
  const states = {
    pending: 'Ready to start your membership.',
    processing: 'Your payment is processing. Check its status before trying again.',
    active: 'Your membership is active.',
    retry_scheduled: 'Your last payment did not go through. You can use another card or wait for the scheduled retry.',
    payment_method_required: 'Your last payment did not go through. Use another card to retry.',
    review: 'Your payment requires review. Contact ReVitalized Academy before trying again.',
    cancelled: 'Your membership is cancelled.',
  };
  const errors = {
    link_unavailable: 'This membership link is unavailable. Contact ReVitalized Academy for help.',
    payments_unavailable: 'Secure card entry is temporarily unavailable.',
    coaching_quebec_unavailable: 'This membership is unavailable in Québec.',
    coaching_province_mismatch: 'Your billing province must match your membership details. Contact ReVitalized Academy to update them.',
    coaching_market_unavailable: 'Your billing country must match your membership details.',
    verified_sign_in_required: 'Sign in with the verified email for this membership to continue.',
    sign_in_required: 'Sign in with the verified email for this membership to continue.',
    plan_not_available: 'This membership is unavailable for payment. Contact ReVitalized Academy.',
    payment_processing: states.processing,
    nothing_due: 'Check your membership status to see the next billing step.',
    consent_required: 'Confirm both the payment and the use of a saved card to continue.',
    provider_response_uncertain: states.review,
  };
  const canCharge = value => ['pending', 'retry_scheduled', 'payment_method_required'].includes(value);
  const live = location.origin === 'https://revitalizedacademy.com';
  const currentPrice = value => value?.provider_mode === 'live' && value.amount_cents === 9900 &&
    value.country === 'CA' && value.currency === 'CAD';
  const date = value => new Date(value).toLocaleDateString();
  let busy = false;
  let cleanup;
  let current;
  let country;
  let revision = 0;

  async function api(action, data = {}, authenticated = false) {
    const session = authenticated && client ? (await client.auth.getSession()).data.session : null;
    const result = await fetch('/api/payments/coaching/' + action, {
      method: 'POST', cache: 'no-store',
      headers: {'Content-Type': 'application/json', ...(session ? {Authorization: 'Bearer ' + session.access_token} : {})},
      body: JSON.stringify({token, ...data}),
    });
    const reply = await result.json();
    if (!result.ok) {
      const err = new Error(errors[reply.error] || 'This step could not be completed. Check your payment status before trying again.');
      err.code = reply.error;
      throw err;
    }
    return reply;
  }

  function toggleProvince() {
    const canadian = form.elements.country.value === 'CA';
    byId('coaching-province').hidden = !canadian;
    form.elements.region.required = canadian;
  }

  function closeCard() {
    revision++;
    cleanup?.();
    cleanup = undefined;
  }

  function render(membership) {
    closeCard();
    form.elements.consent.checked = false;
    form.elements.saved_method_consent.checked = false;
    current = membership;
    byId('coaching-details').hidden = false;
    status.textContent = states[membership.status];
    const price = new Intl.NumberFormat(undefined, {
      style: 'currency', currency: membership.currency, currencyDisplay: 'code',
    }).format(membership.amount_cents / 100);
    const available = live ? currentPrice(membership) : membership.provider_mode === 'sandbox';
    byId('coaching-price').textContent = available
      ? (membership.provider_mode === 'sandbox' ? 'Sandbox · ' : '') + price + ' per month' : '';
    if (!available && canCharge(membership.status)) status.textContent = errors.plan_not_available;
    byId('coaching-next').textContent = membership.next_retry_at
      ? 'Next retry ' + date(membership.next_retry_at)
      : membership.status === 'active' && membership.next_charge_at ? 'Next payment ' + date(membership.next_charge_at) : '';
    if (country !== membership.country) {
      country = membership.country;
      form.elements.country.value = country;
      form.elements.region.value = membership.region || '';
    }
    toggleProvince();
    form.hidden = !available || !canCharge(membership.status);
    cancel.hidden = !['active', 'retry_scheduled', 'payment_method_required', 'review'].includes(membership.status);
    signIn.hidden = true;
  }

  async function run(task) {
    if (busy) return;
    busy = true;
    cancel.disabled = refresh.disabled = submit.disabled = true;
    try {
      await task();
    } catch (error) {
      status.textContent = error.message;
      if (['verified_sign_in_required', 'sign_in_required'].includes(error.code)) signIn.hidden = false;
    } finally {
      busy = false;
      cancel.disabled = refresh.disabled = submit.disabled = false;
    }
  }

  form.elements.country.addEventListener('change', () => { closeCard(); toggleProvince(); });
  form.elements.region.addEventListener('change', closeCard);
  form.elements.consent.addEventListener('change', closeCard);
  form.elements.saved_method_consent.addEventListener('change', closeCard);

  function approvals() {
    if (!form.elements.consent.checked || !form.elements.saved_method_consent.checked) {
      throw new Error(errors.consent_required);
    }
    return {consent: true, saved_method_consent: true};
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      closeCard();
      if (form.hidden || !canCharge(current?.status)) throw new Error(errors.plan_not_available);
      if (form.elements.country.value === 'CA' && form.elements.region.value === 'QC') {
        throw new Error(errors.coaching_quebec_unavailable);
      }
      const started = revision;
      const billing = {country: form.elements.country.value, region: form.elements.region.value};
      const config = await api('checkout', {...billing, ...approvals()}, live);
      if (started !== revision) return;
      if (live && (config.mode !== 'live' || !currentPrice(config.membership) ||
          config.membership.id !== current.id || config.membership.region !== billing.region)) {
        throw new Error(errors.plan_not_available);
      }
      const unmount = await window.RVANmiCard.mount(card, config, {
        buttonLabel: current.status === 'pending' ? 'Start membership' : 'Pay with this card',
        onToken: async paymentToken => {
          if (started !== revision || busy) return;
          const consent = approvals();
          closeCard();
          await run(async () => {
            try {
              render(await api('charge', {...billing, ...consent, payment_token: paymentToken}, live));
            } catch (error) {
              if (!['provider_response_uncertain', 'payment_processing'].includes(error.code)) throw error;
              const latest = await api('status').catch(() => null);
              if (!latest) throw error;
              render(latest);
            }
          });
        },
        onError: message => { status.textContent = message; },
      });
      if (started !== revision) unmount();
      else cleanup = unmount;
    });
  });

  refresh.addEventListener('click', () => run(async () => render(await api('status'))));
  cancel.addEventListener('click', () => {
    if (window.confirm('Cancel your monthly coaching membership and stop future payments?')) {
      run(async () => render(await api('cancel', {}, true)));
    }
  });

  if (/^[A-Za-z0-9_-]{43}$/.test(token)) run(async () => render(await api('status')));
  else status.textContent = errors.link_unavailable;
})();
