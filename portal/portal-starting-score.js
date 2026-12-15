(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const section = document.getElementById('client-starting-score');
  if (!portal || !section) return;
  const result = section.querySelector('output');
  const form = section.querySelector('form');
  const input = form.querySelector('input');
  const submit = form.querySelector('button');
  const status = section.querySelector('[role=status]');
  let revision = 0, contactId, assignment, refreshing = false;

  function clear() {
    ++revision;
    section.hidden = form.hidden = true;
    assignment = undefined;
    result.textContent = status.textContent = '';
    form.reset();
    submit.disabled = false;
  }

  function paint(row) {
    assignment = row.assignment_id;
    section.hidden = false;
    result.textContent = row.score_source === 'roadmap' ? row.starting_score + ' / 100 · Vitality Roadmap'
      : row.score_source === 'coach' ? row.starting_score + ' / 100 · Coach-assigned'
      : 'Awaiting a starting score';
    form.hidden = row.can_assign !== true;
    form.reset();
  }

  async function load() {
    clear();
    if (!contactId || refreshing || !portal.hasPermission?.('health.private.view')) return;
    const current = revision;
    try {
      const {data,error} = await portal.authClient.rpc('review_member_profile',{op:'score',target:contactId});
      if (current !== revision || error?.code === '42501') return;
      if (error) throw error;
      paint(data);
    } catch {
      if (current !== revision) return;
      section.hidden = false;
      status.textContent = 'Starting score unavailable. Reopen the record to retry.';
    }
  }

  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (form.hidden || !contactId || submit.disabled || !form.reportValidity()) return;
    const current = revision;
    submit.disabled = true;
    status.textContent = 'Saving…';
    try {
      const {data,error} = await portal.authClient.rpc('review_member_profile',{
        op:'assign',target:contactId,payload:{score:input.valueAsNumber,assignment_id:assignment}
      });
      if (current !== revision) return;
      if (error) throw error;
      paint(data);
      status.textContent = 'Starting score saved.';
    } catch (error) {
      if (current !== revision) return;
      if (['40001','55000','42501'].includes(error?.code)) {
        await load();
        if (current+1 === revision && !section.hidden) status.textContent = 'This record changed. Review the latest score.';
      } else status.textContent = 'Unable to save. Check the score and try again.';
    } finally {
      if (current === revision) submit.disabled = false;
    }
  });
  document.addEventListener('ra:contact-opened',event => { contactId = event.detail?.contactId; void load(); });
  document.addEventListener('ra:contact-closed',() => { contactId = null; clear(); });
  for (const event of ['ra:permissions-refresh','ra:staff-access-refreshing','ra:staff-access-unavailable']) {
    document.addEventListener(event,() => { refreshing = true; clear(); });
  }
  document.addEventListener('ra:permissions-loaded',() => { refreshing = false; void load(); });
})();
