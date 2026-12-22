(() => {
  'use strict';
  const acceptance = window.location.origin === 'https://deploy-preview-350--revitalizedacademy.netlify.app';

  const unavailable = 'Secure card entry is unavailable. Please try again.';
  const tokenizationFailed = 'Check your card details and try again.';
  const collectSources = {
    live: 'https://secure.nmi.com/token/Collect.js',
    sandbox: 'https://sandbox.nmi.com/token/Collect.js',
  };
  const cardFields = {
    ccnumber: {title: 'Card number', placeholder: 'Card number'},
    ccexp: {title: 'Expiration date', placeholder: 'MM / YY'},
    cvv: {title: 'Security code', placeholder: 'Security code', display: 'required'},
  };
  let scriptPromise, scriptKey, scriptSource, closeActive, mountNumber = 0;

  // The field host and public key stay pinned even for an approved TEST sale.
  async function pinnedTestFields(config) {
    const build = window.RVA_PUBLIC_CONFIG;
    if (build?.environment !== 'staging' || build.paymentMode !== 'synthetic' ||
        build.managedBillingOnly !== true || config.mode !== 'sandbox' ||
        build.appOrigin !== window.location.origin || !window.crypto?.subtle ||
        !/^[0-9a-f]{64}$/.test(build.testFieldsKeySha256)) throw new Error(unavailable);
    const bytes = new TextEncoder().encode(config.tokenizationKey);
    const digest = new Uint8Array(await window.crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
    if (hex !== build.testFieldsKeySha256) throw new Error(unavailable);
    return 'https://secure.nmi.com/token/Collect.js';
  }

  function loadCollect(key, source) {
    if (scriptPromise && (scriptKey !== key || scriptSource !== source)) throw new Error(unavailable);
    if (scriptPromise) return scriptPromise;

    scriptKey = key;
    scriptSource = source;
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = source;
      script.dataset.tokenizationKey = key;
      const timer = setTimeout(fail, 12000);
      function fail() {
        clearTimeout(timer);
        script.remove();
        reject(new Error(unavailable));
      }
      script.addEventListener('error', fail, {once: true});
      script.addEventListener('load', () => {
        if (!window.CollectJS?.configure || !window.CollectJS?.startPaymentRequest) return fail();
        clearTimeout(timer);
        resolve(window.CollectJS);
      }, {once: true});
      document.head.append(script);
    }).catch(error => {
      scriptKey = scriptSource = scriptPromise = undefined;
      throw error;
    });
    return scriptPromise;
  }

  async function mount(container, config, {onToken, onError, buttonLabel = 'Pay securely'}) {
    const sandboxOnly = window.RVA_PUBLIC_CONFIG?.managedBillingOnly || window.RVA_ENV?.paymentMode === 'synthetic' ||
      window.RVA_PUBLIC_CONFIG?.paymentMode === 'synthetic';
    if (!container || config?.gateway !== 'nmi' || !Object.hasOwn(collectSources, config.mode) ||
        (sandboxOnly && config.mode !== 'sandbox') ||
        typeof config.tokenizationKey !== 'string' || !config.tokenizationKey || typeof onToken !== 'function') {
      throw new Error(unavailable);
    }

    const pinned = window.RVA_PUBLIC_CONFIG?.testFieldsKeySha256 !== undefined &&
      window.location.pathname.startsWith('/pay/');
    const capture = config.testCaptureReady === true;
    const checkout = window.location.href;
    const staffInvoice = /^\/pay\/[A-Za-z0-9_-]{43}$/.test(window.location.pathname) &&
      window.location.search === '?staff_checkout=1' &&
      Number.isSafeInteger(config.invoice_amount_cents) && config.invoice_amount_cents > 0;
    const enrollment = config.testEnrollmentReady === true &&
      /^\/pay\/[A-Za-z0-9_-]{43}$/.test(window.location.pathname) &&
      !window.location.search && !window.location.hash && config.invoice_amount_cents === undefined &&
      ((config.enrollment_payment_option === 'monthly' && config.initial_amount_cents === 9900) ||
       (config.enrollment_payment_option === 'prepaid' && config.initial_amount_cents === 26700));
    const setup = window.location.pathname === '/pay/subscription/' && !window.location.search &&
      !window.location.hash && config.invoice_amount_cents === undefined;
    if (capture && (!pinned || !acceptance ||
        !(config.testEnrollmentReady === true ? enrollment : staffInvoice || setup))) {
      throw new Error(unavailable);
    }
    const fieldsOnly = pinned && !capture;
    closeActive?.();
    const area = document.createElement('div');
    area.className = 'nmi-card-entry';
    const note = document.createElement('p');
    note.setAttribute('role', 'status');
    note.textContent = 'Loading secure card fields…';
    const fields = {};
    const mountId = ++mountNumber;
    for (const [name, options] of Object.entries(cardFields)) {
      const wrapper = document.createElement('div');
      const caption = document.createElement('span');
      caption.textContent = options.title;
      const field = document.createElement('div');
      field.id = `rva-nmi-${mountId}-${name}`;
      wrapper.append(caption, field);
      area.append(wrapper);
      fields[name] = {...options, selector: '#' + field.id};
    }

    const button = document.createElement('button');
    button.type = 'button';
    // Keep mode on the action itself even when the summary scrolls off screen
    // or an inline validation error replaces the status message.
    button.textContent = fieldsOnly ? 'TEST · Check test card without paying' :
      (config.mode === 'sandbox' ? 'TEST · ' : '') + buttonLabel;
    button.disabled = true;
    area.append(button, note);
    container.append(area);
    let phase = 'idle', ready = false, closed = false, setupTimer;
    function cleanup() {
      closed = true;
      clearTimeout(setupTimer);
      area.remove();
      if (closeActive === cleanup) closeActive = undefined;
    }
    function fail(message) {
      if (closed) return;
      if (capture) ready = false;
      phase = capture ? 'stopped' : 'idle';
      button.disabled = !ready;
      note.textContent = message;
      onError?.(message);
    }
    closeActive = cleanup;

    try {
      const source = pinned ? await pinnedTestFields(config) : collectSources[config.mode];
      if (closed) return cleanup;
      const collect = await loadCollect(config.tokenizationKey, source);
      if (closed) return cleanup;

      setupTimer = setTimeout(() => fail(unavailable), 12000);
      collect.configure({
        variant: 'inline',
        blockEval: 'true',
        fields,
        fieldsAvailableCallback() {
          if (closed || phase !== 'idle') return;
          clearTimeout(setupTimer);
          ready = true;
          button.disabled = phase !== 'idle';
          note.textContent = fieldsOnly ? 'Test cards only. No payment will be taken.' : '';
        },
        timeoutDuration: 10000,
        timeoutCallback() {
          if (phase === 'tokenizing') fail(tokenizationFailed);
        },
        async callback(result) {
          if (closed || phase !== 'tokenizing') return;
          if (!result?.token || typeof result.token !== 'string') return fail(tokenizationFailed);
          if (capture && (window.location.href !== checkout ||
              !/^[A-Za-z0-9_.~+/=:-]{8,512}$/.test(result.token) || /^(?:\d-?)+$/.test(result.token))) {
            collect.clearInputs?.();
            return fail(tokenizationFailed);
          }

          if (fieldsOnly) {
            phase = 'checked';
            ready = false;
            collect.clearInputs?.();
            note.textContent = 'Test card accepted for secure entry. No payment was submitted.';
            return;
          }

          // Only the single-use token crosses the hosted-field boundary.
          phase = 'submitting';
          if (capture) ready = false;
          try {
            note.textContent = 'Processing payment…';
            await onToken(result.token);
            if (!closed) note.textContent = '';
          } catch {
            if (!closed) {
              ready = false;
              fail('Check your payment status before trying again.');
            }
          } finally {
            if (!closed) {
              collect.clearInputs?.();
              phase = capture ? 'submitted' : 'idle';
              button.disabled = !ready;
            }
          }
        },
      });

      button.addEventListener('click', () => {
        if (phase !== 'idle' || closed || !ready) return;
        phase = 'tokenizing';
        button.disabled = true;
        note.textContent = 'Checking card details…';
        try {
          collect.startPaymentRequest();
        } catch {
          fail(tokenizationFailed);
        }
      });
      return cleanup;
    } catch {
      cleanup();
      throw new Error(unavailable);
    }
  }

  window.RVANmiCard = {mount, acceptance};
})();
