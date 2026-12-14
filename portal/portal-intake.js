(() => {
  'use strict';

  const portal = window.RA_PORTAL;
  const actions = document.querySelector('#client-coaching-section .client-coaching-actions');
  if (!portal || !actions) return;
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  let contactId, session, check, status, open;

  function clear() {
    check?.remove();
    status?.remove();
    open?.remove();
  }

  function allowed() {
    return portal.isStaffSessionCurrent(session) &&
      portal.hasPermission?.('coaching.view') && portal.hasPermission('health.private.view');
  }

  function render() {
    if (!contactId || !allowed()) return clear();
    if (check?.isConnected) return;
    check = document.createElement('button');
    check.id = 'client-intake-check';
    check.type = 'button';
    check.className = 'secondary-button compact-action';
    check.textContent = 'Check intake';
    status = document.createElement('span');
    status.id = 'client-intake-status';
    status.setAttribute('role', 'status');
    open = document.createElement('a');
    open.id = 'client-intake-open';
    open.textContent = 'Open intake';
    actions.append(check, status);

    // Fetch only on request. The MK4 RPC enforces assigned coach and private
    // health scope. Only completion status belongs in the coaching summary.
    check.onclick = async ({currentTarget: button}) => {
      if (!button.isConnected || !allowed()) return;
      button.disabled = true;
      open.remove();
      status.textContent = 'Checking intake…';
      try {
        const {data, error} = await portal.authClient.rpc('staff_intake_status', {target:contactId});
        if (!button.isConnected || !allowed()) return;
        if (error || !Number.isInteger(data?.revision)) throw new Error('Unavailable');
        status.textContent = data.completed ? 'Intake complete' :
          data.revision ? 'Intake in progress' : 'Intake not started';
        open.href = '/member/intake/?coach#contact=' + contactId;
        actions.append(open);
      } catch {
        if (button.isConnected && allowed()) status.textContent = 'Intake unavailable. Check access or retry.';
      } finally {
        button.disabled = false;
      }
    };
  }

  document.addEventListener('ra:contact-opened', ({detail}) => {
    clear();
    contactId = uuid.test(detail.contactId) && detail.contactId === detail.contact?.id ? detail.contactId : null;
    session = portal.captureStaffSession();
    render();
  });
  document.addEventListener('ra:permissions-loaded', render);
  for (const event of ['ra:staff-access-refreshing','ra:staff-access-unavailable','ra:permissions-refresh']) {
    document.addEventListener(event, clear);
  }
  for (const event of ['ra:staff-access-reset','ra:contact-closed']) {
    document.addEventListener(event, () => { contactId = session = null; clear(); });
  }
})();
