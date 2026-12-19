(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const config = window.RVA_PUBLIC_CONFIG;
  const section = document.getElementById('client-billing-section');
  if (!portal || !section || !config?.managedBillingOnly || config.paymentMode !== 'synthetic') return;

  const canManage = () => portal.hasPermission('finance.view') && portal.hasPermission('finance.manage');
  let close, selected;
  function reset() { close?.(); close = undefined; selected = undefined; }

  function open(contactId) {
    reset();
    selected = contactId;
    if (!contactId || !canManage()) return;
    const session = portal.captureStaffSession();
    if (!session) return;
    const panel = document.createElement('section');
    panel.className = 'client-billing-history';
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    const content = document.createElement('div');
    const heading = document.createElement('h3');
    heading.textContent = 'TEST · Authorization only';
    const check = button('Check TEST hold', load);
    panel.append(heading, check, message, content);
    section.append(panel);
    let cleanup, busy = false;
    close = () => { cleanup?.(); panel.remove(); };
    const current = () => panel.isConnected && portal.isStaffSessionCurrent(session) && canManage();

    function button(label, handler) {
      const element = document.createElement('button');
      element.className = 'secondary-button compact-action';
      element.type = 'button';
      element.textContent = label;
      element.addEventListener('click', () => {
        if (element.isConnected && !busy && current()) void handler();
      });
      return element;
    }

    async function api(action, fields = {}) {
      const {data} = await portal.authClient.auth.getSession();
      if (!current() || data?.session?.user?.id !== session.userId) throw Error();
      const response = await fetch('/api/payments/test-hold', {
        method: 'POST', cache: 'no-store', redirect: 'error',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token},
        body: JSON.stringify({action, contact_id: contactId, mode: 'sandbox', ...fields}),
      });
      const result = await response.json();
      if (!response.ok || !current() || result.mode !== 'sandbox') throw Error();
      return result;
    }

    function render(record) {
      content.replaceChildren();
      check.textContent = 'Refresh TEST hold';
      const matched = flag => flag ? 'matched' : 'pending';
      const auth = 'Authorization webhook ' + matched(record.auth_event) + '.';
      if (record.status === 'held') {
        message.textContent = 'TEST · CAD 1.00 held. No capture. ' + auth;
        if (record.can_release) {
          content.append(button('TEST · Release CAD 1.00 hold', () => {
            if (window.confirm('TEST · Release this CAD 1.00 authorization?')) {
              return transact('release', {hold_id: record.hold_id});
            }
          }));
        } else message.textContent += ' Contact the staff member who placed this hold.';
      } else if (record.status === 'released') {
        message.textContent = 'TEST · CAD 1.00 hold released. ' + auth +
          ' Release webhook ' + matched(record.void_event) + '.';
      } else if (record.status === 'declined') {
        message.textContent = 'TEST · Authorization declined.';
      } else if (record.status === 'none') {
        message.textContent = 'TEST · No authorization on file.';
      } else {
        message.textContent = 'TEST · Outcome pending review. Check with Finance before another action.';
      }
      if (record.form?.mode === 'sandbox' && ['none', 'declined', 'released'].includes(record.status)) {
        content.append(button('TEST · Open authorization form', async () => {
          content.replaceChildren();
          check.disabled = busy = true;
          message.textContent = 'TEST · Use a test card only. CAD 1.00 authorization with no capture or membership change.';
          const nonce = crypto.randomUUID();
          try {
            const clear = await window.RVANmiCard.mount(content, record.form, {
              buttonLabel: 'Place CAD 1.00 hold',
              onToken: token => transact('place', {payment_token: token, nonce}),
            });
            if (!current()) clear();
            else cleanup = clear;
          } catch {
            if (current()) message.textContent = 'TEST · Secure fields unavailable.';
          } finally {
            check.disabled = busy = false;
          }
        }));
      }
    }

    async function load() {
      cleanup?.();
      content.replaceChildren();
      check.disabled = busy = true;
      message.textContent = 'Checking TEST mode…';
      try {
        render(await api('status'));
      } catch {
        if (current()) message.textContent = 'Authorization unavailable. TEST mode or staff access could not be verified.';
      } finally {
        check.disabled = busy = false;
      }
    }

    async function transact(action, fields) {
      if (!current() || busy) return;
      check.disabled = busy = true;
      cleanup?.();
      content.replaceChildren();
      message.textContent = 'TEST · Verifying authorization status…';
      try {
        render(await api(action, fields));
      } catch {
        if (current()) message.textContent = 'TEST · Outcome unconfirmed. Refresh the hold and check with Finance. Do not resubmit.';
      } finally {
        check.disabled = busy = false;
      }
    }
  }
  document.addEventListener('ra:contact-opened', event => open(event.detail.contactId ?? event.detail.contact?.id));
  document.addEventListener('ra:permissions-loaded', () => {
    if (selected && (!close || !canManage())) open(selected);
  });
  for (const event of ['ra:contact-closed', 'ra:staff-access-reset', 'ra:permissions-reset', 'ra:identity-reset']) {
    document.addEventListener(event, reset);
  }
  portal.authClient.auth.onAuthStateChange?.(event => {
    if (['SIGNED_OUT', 'USER_UPDATED'].includes(event)) reset();
  });
})();
