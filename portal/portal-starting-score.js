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

(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const section = document.getElementById('client-member-profile');
  if (!portal || !section) return;
  const grid = section.querySelector('.contact-info-grid');
  const status = section.querySelector('[role=status]');
  const refresh = section.querySelector('button');
  let contactId, refreshing = false, revision = 0;
  const urls = new Set();

  function clear() {
    ++revision;
    section.hidden = true;
    grid.replaceChildren();
    status.textContent = '';
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
  }

  // Keep the photo in private storage. Each view requires a fresh authorized download.
  function photoControl(cell, path, label) {
    const current = revision;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-button compact-action';
    button.textContent = 'View photo';
    button.setAttribute('aria-label', 'View ' + label.toLowerCase());
    const img = document.createElement('img');
    img.hidden = true;
    img.alt = label;
    button.addEventListener('click', async () => {
      if (current !== revision || button.disabled) return;
      if (!img.hidden) {
        urls.delete(img.src);
        URL.revokeObjectURL(img.src);
        img.removeAttribute('src');
        img.hidden = true;
        button.textContent = 'View photo';
        button.setAttribute('aria-label', 'View ' + label.toLowerCase());
        return;
      }
      button.disabled = true;
      button.textContent = 'Loading…';
      try {
        const {data, error} = await portal.authClient.storage.from('progress-photos').download(path);
        if (current !== revision) return;
        if (error || !data) throw error;
        img.src = URL.createObjectURL(data);
        urls.add(img.src);
        img.hidden = false;
        button.textContent = 'Hide photo';
        button.setAttribute('aria-label', 'Hide ' + label.toLowerCase());
      } catch {
        button.textContent = 'Photo unavailable · Retry';
      } finally {
        button.disabled = false;
      }
    });
    cell.append(button, img);
  }

  function render(data) {
    function field(key, label, value) {
      const cell = document.createElement('div');
      const heading = document.createElement('span');
      heading.textContent = label;
      cell.append(heading);
      const path = data.photos?.[key];
      if (typeof path === 'string' && path.startsWith(contactId + '/')) {
        photoControl(cell, path, label);
      } else {
        const text = document.createElement('strong');
        text.textContent = value || (data.items?.[key] === 'skipped' ? 'Skipped' : 'Not provided');
        cell.append(text);
      }
      grid.append(cell);
    }
    const bp = data.blood_pressure, pulse = data.resting_pulse, device = data.wearable;
    field('age', 'Age', data.age);
    field('height', 'Height', data.height);
    field('weight', 'Weight', data.weight);
    field('blood_pressure', 'Blood pressure', bp && bp.systolic + '/' + bp.diastolic + ' mmHg');
    field('resting_pulse', 'Resting pulse', pulse && pulse.value + ' bpm');
    field('wearable', 'Wearable device', device?.ownership === 'no' ? 'None'
      : [device?.name, device?.type].filter(Boolean).join(' · '));
    field('progress_before', 'Before progress photo');
    field('progress_after', 'After progress photo');
    const goals = (data.goals || []).map(goal => [goal.title, goal.description,
      goal.status === 'completed' && 'Completed'].filter(Boolean).join(' · '));
    if (data.goal_90) goals.push('90-day goal · ' + data.goal_90);
    if (data.priorities) goals.push('Priorities · ' + data.priorities);
    field('goals', 'Goals', goals.join('\n'));
  }

  async function load() {
    clear();
    if (!contactId || refreshing || !portal.hasPermission?.('health.private.view') ||
        !portal.hasPermission('coaching.view')) return;
    const current = revision;
    try {
      const {data,error} = await portal.authClient.rpc('coach_member_profile',{target:contactId});
      if (current !== revision || error?.code === '42501') return;
      if (error || !data) throw error;
      render(data);
      section.hidden = false;
    } catch {
      if (current !== revision) return;
      grid.replaceChildren();
      section.hidden = false;
      status.textContent = 'Client profile unavailable. Refresh to try again.';
    }
  }

  refresh.addEventListener('click',load);
  document.addEventListener('ra:contact-opened', event => { contactId = event.detail?.contactId; void load(); });
  document.addEventListener('ra:contact-closed', () => { contactId = null; clear(); });
  for (const event of ['ra:permissions-refresh','ra:staff-access-refreshing','ra:staff-access-unavailable']) {
    document.addEventListener(event, () => { refreshing = true; clear(); });
  }
  document.addEventListener('ra:permissions-loaded', () => { refreshing = false; void load(); });
})();
