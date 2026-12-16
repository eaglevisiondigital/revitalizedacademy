import { element, notice, start } from '../walkthrough-display/page.mjs';
import { challengeCard, loadChallengeCards, loadChallengeDetail, showChallengeCards } from '../community/challenges.mjs';
import { loadSampleChallenge, sampleChallengeDetail, sampleChallengeSlug } from '../community/sample-challenge.mjs';

let renew;
window.addEventListener('rva:local-day', () => renew?.());

start('community', async ({ client, body, isCurrent }) => {
  // A response for the previous local day must not restore an old form.
  let revision = 0;
  async function refresh() {
    if (!isCurrent()) return;
    const run = ++revision;
    const active = () => run === revision && isCurrent();
    body.replaceChildren(element('p', 'Loading…'));
    try {
      await load({ client, body, isCurrent: active });
    } catch {
      if (active()) body.replaceChildren(notice('Challenge unavailable', 'Reload the page to try again.'));
    }
  }
  renew = () => {
    if (!isCurrent()) { renew = undefined; return; }
    // An open definition editor belongs to a staff member. Keep that
    // editor intact, but retire yesterday's progress controls.
    if (body.querySelector('.challenge-editor[open]')) {
      body.querySelector('#challenge-progress-form')?.replaceChildren(
        element('p', 'The local day changed. Finish editing, then reopen the challenge to log progress.'));
      return;
    }
    void refresh();
  };
  await refresh();
});

async function load({ client, body, isCurrent }) {
  const selection = new URLSearchParams(window.location.search);
  if (selection.has('sample')) {
    const key = selection.getAll('sample');
    const valid = key.length === 1 && key[0] === sampleChallengeSlug && !selection.has('enrollment') && !selection.has('space');
    const row = valid ? await loadSampleChallenge(client) : null;
    if (!isCurrent()) return;
    body.replaceChildren(row ? sampleChallengeDetail(row)
      : notice('Challenge unavailable', 'This challenge is unavailable for your account.'));
    return;
  }
  if (!selection.has('enrollment') && !selection.has('space')) {
    document.querySelector('.walk-title h1').textContent = 'Your challenges';
    const result = await loadChallengeCards(client);
    if (isCurrent()) showChallengeCards(body, result);
    return;
  }
  const row = await loadChallengeDetail(client, selection);
  if (!isCurrent()) return;
  if (!row) body.replaceChildren(notice('Challenge unavailable', 'This challenge is unavailable for your account.'));
  else renderDetail({ client, body, isCurrent }, row);
}

const dailyDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

function progressForm(row) {
  const form = element('form', '', 'walk-card challenge-form');
  form.id = 'challenge-progress-form';
  const title = element('h2', 'Your progress');
  const label = element('label', 'Your entry for ' + dailyDate.format(new Date(row.day)) + ' (local time)' +
    (row.unit ? ' · ' + row.unit : ''));
  const value = element('input');
  Object.assign(value, {
    type: 'number', id: 'challenge-progress-value', required: true, inputMode: 'decimal',
    min: '0', max: '999999999.99', step: '0.01', value: row.entry ?? '',
  });
  value.setAttribute('aria-describedby', 'challenge-progress-help');
  label.append(value);
  const help = element('small', 'Saving again replaces your entry for today. ' +
    (row.goal_type === 'metric' ? 'Tracked activity already counts. Enter only additional activity.' : '') +
    (row.aggregation === 'count' ? ' Each day with an entry counts once.' : ''));
  help.id = 'challenge-progress-help';
  const save = element('button', row.entry == null ? 'Add progress' : 'Update progress', 'member-challenge-action');
  save.type = 'submit';
  const status = element('p');
  status.id = 'challenge-progress-status';
  status.setAttribute('role', 'status');
  form.append(title, label, help, save, status);
  return form;
}

function editPanel(row) {
  const panel = element('details', '', 'walk-card challenge-editor');
  const form = element('form', '', 'challenge-form');
  form.innerHTML = `
    <small>Changes apply to everyone enrolled. Dates and goal type determine which entries count.</small>
    <label>Title<input name="title" maxlength="240" required></label>
    <div class="challenge-form-pair">
      <label>Starts on<input name="starts_on" type="date" required></label>
      <label>Ends on<input name="ends_on" type="date" required></label>
      <label>Goal<input name="target_value" type="number" step="0.01" min="0.01" required></label>
      <label>Unit<input name="unit" maxlength="60"></label>
      <label>Goal type<select name="goal_type"><option value="custom">Custom</option><option value="metric">Metric</option></select></label>
      <label>Metric key<input name="target_key" maxlength="80" placeholder="steps"></label>
    </div>
    <button type="submit" class="member-challenge-action">Save changes</button>
    <p role="status"></p>`;
  const fields = form.elements;
  for (const field of fields) if (field.name) field.value = row[field.name] ?? '';
  const configure = () => {
    fields.target_key.required = fields.goal_type.value === 'metric';
    if (!fields.target_key.required) fields.target_key.setCustomValidity('');
    fields.target_key.closest('label').hidden = !fields.target_key.required;
    fields.ends_on.min = fields.starts_on.value;
  };
  configure();
  form.onchange = configure;
  panel.append(element('summary', 'Edit challenge'), form);
  return panel;
}

export function renderDetail(context, row, message = '') {
  const { body, client, isCurrent } = context;
  const card = challengeCard(row, true);
  body.replaceChildren(card);
  if (!row.enrollment_id) return;
  let pending = false;
  const current = () => isCurrent() && body.contains(card);
  const bind = (form, submit, success) => {
    const status = form.querySelector('[role=status]');
    form.onsubmit = async event => {
      event.preventDefault();
      if (!current() || pending) return;
      pending = true;
      const buttons = body.querySelectorAll('button[type=submit]');
      buttons.forEach(button => { button.disabled = true; });
      status.textContent = 'Saving…';
      try {
        const next = await submit(form.elements);
        if (!current()) return;
        if (!next || next.actor !== row.actor) throw Error();
        renderDetail(context, next, success);
      } catch (error) {
        if (!current()) return;
        status.textContent = ['40001', 'PT409'].includes(error?.code)
          ? 'The challenge changed. Reload before saving.'
          : error?.code === '42501' ? 'You can no longer save this challenge. Reload to check your access.'
          : 'Could not confirm the save. Reload to check your challenge.';
      } finally {
        pending = false;
        buttons.forEach(button => { button.disabled = false; });
      }
    };
  };
  if (row.can_record) {
    const form = progressForm(row);
    if (message === 'Progress saved.') form.querySelector('[role=status]').textContent = message;
    body.append(form);
    bind(form, async fields => {
      const { data, error } = await client.rpc('member_challenges', {
        p_enrollment: row.enrollment_id, p_day: row.day, p_value: fields['challenge-progress-value'].valueAsNumber,
        p_revision: row.revision ?? null, p_definition: row.definition, p_actor: row.actor,
        p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (error) throw error;
      const next = data?.[0];
      return next && { ...next, name: next.title };
    }, 'Progress saved.');
  } else {
    card.append(element('p', row.enrollment_status === 'paused'
      ? 'This challenge is paused.' : 'Progress entry is closed for this challenge.', 'walk-meta'));
  }
  if (row.can_edit) {
    if (message === 'Challenge saved.') {
      const receipt = element('p', message);
      receipt.setAttribute('role', 'status');
      card.append(receipt);
    }
    const editor = editPanel(row);
    const form = editor.querySelector('form');
    form.oninput = () => {
      for (const field of [form.elements.title, form.elements.target_key]) {
        field.setCustomValidity(field.required && !field.value.trim() ? 'Enter a value.' : '');
      }
    };
    body.append(editor);
    bind(form, async fields => {
      const metric = fields.goal_type.value === 'metric';
      const { error, data } = await client.from('wellness_challenges').update({
        title: fields.title.value.trim(), starts_on: fields.starts_on.value, ends_on: fields.ends_on.value,
        target_value: fields.target_value.valueAsNumber, unit: fields.unit.value.trim() || null,
        goal_type: fields.goal_type.value, target_key: metric ? fields.target_key.value.trim() : null,
        updated_at: new Date().toISOString(),
      }).eq('id', row.challenge_id).eq('updated_at', row.definition).select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw Object.assign(Error(), { code: '40001' });
      if (current()) return loadChallengeDetail(client, new URLSearchParams({ enrollment: row.enrollment_id }));
    }, 'Challenge saved.');
  }
}
