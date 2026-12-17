const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync('portal/portal-scheduling-setup.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const plain = item => JSON.parse(JSON.stringify(item));

async function fixture(t, user, { denyConfig = false, findings = false } = {}) {
  const dom = new JSDOM('<section id="staff-scheduling-setup" hidden></section>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  window.Date.now = () => Date.parse('2026-11-30T15:00:00Z');
  const state = {
    hosts: [
      { user_id: 'justyn', display_name: 'Justyn fixture', host_type: 'founder', time_zone: 'America/Chicago', can_edit: user === 'justyn' },
      { user_id: 'elle', display_name: 'Elle fixture', host_type: 'founder', time_zone: 'America/New_York', can_edit: user === 'elle' }
    ],
    purposes: [], rules: [], exceptions: []
  };
  const calls = [];
  const previews = [];
  const booking = { id: 'booking-1', person_name: 'Jordan Preview Client', scheduled_start: '2026-12-07T15:00:00Z' };
  let affected = findings ? [booking] : [];
  let id = 0;
  window.RA_PORTAL = {
    currentUserId: () => user,
    authClient: {
      async rpc(name, args) {
        calls.push({ name, args: args && plain(args) });
        if (name === 'rva_scheduling_get_config') return denyConfig
          ? { data: null, error: { code: '42501', message: 'Scheduling configuration is restricted.' } }
          : { data: plain(state), error: null };
        if (name === 'rva_scheduling_preview_config') {
          return { data: { conflicts: [], slots: [{ host_user_id: user, host_name: user, starts_at: '2026-12-01T15:00:00Z' }] } };
        }
        assert.equal(name, 'rva_scheduling_save_config');
        const { p_change: change, p_keep_existing: keep } = plain(args);
        if (change.rules?.some(rule => rule.id) && affected.some(row => !keep || !change.confirmed_conflict_ids.includes(row.id))) {
          return { data: { saved: false, conflicts: affected } };
        }
        let purposeId;
        if (change.purpose) {
          const row = change.purpose;
          purposeId = row.id || `purpose-${++id}`;
          state.purposes = [...state.purposes.filter(item => item.id !== purposeId), { ...row, id: purposeId }];
        }
        for (const [type, plural] of [['rule', 'rules'], ['exception', 'exceptions']]) {
          const changes = change[plural] || [];
          const remove = [...(change[`delete_${type}_ids`] || []), ...changes.map(row => row.id)];
          state[plural] = [...state[plural].filter(row => !remove.includes(row.id)),
            ...changes.map(row => ({ id: row.id || `${type}-${++id}`, user_id: change.host_user_id, ...row }))];
        }
        return { data: { saved: true, purpose_id: purposeId, conflicts: [] } };
      }
    }
  };
  window.RVA_BOOKING_PREVIEW = {
    render(element, data) {
      previews.push(plain(data));
      element.textContent = data.purpose.title;
    }
  };
  window.eval(source);
  document.dispatchEvent(new window.CustomEvent('ra:scheduling-access', {detail: {configure: false}}));
  await tick();
  assert.equal(calls.length, 0);
  document.dispatchEvent(new window.CustomEvent('ra:scheduling-access', {detail: {configure: true}}));
  await tick();
  const el = id => document.getElementById('staff-scheduling-' + id);
  const select = (form, name) => el(form + '-form').elements.namedItem(name);
  const value = (form, name, next) => {
    const field = select(form, name);
    field.value = next;
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
    field.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  const submit = async form => {
    el(form + '-form').requestSubmit();
    await tick();
  };
  return { window, document, state, calls, previews, el, select, value, submit, setAffected: rows => { affected = rows; }, booking };
}

function button(element, label) {
  return [...element.querySelectorAll('button')].find(item => item.textContent === label);
}

async function makePurpose(fx) {
  const { el, value, select, submit } = fx;
  el('setup').querySelector('[data-editor="purposes"]').click();
  value('purpose', 'title', 'Founder fixture three-way call');
  value('purpose', 'duration_minutes', '40');
  value('purpose', 'location', 'Online');
  value('purpose', 'meeting_url', 'https://example.invalid/preview');
  value('purpose', 'buffer_before_minutes', '5');
  value('purpose', 'buffer_after_minutes', '10');
  value('purpose', 'minimum_notice_minutes', '120');
  value('purpose', 'booking_horizon_days', '35');
  value('purpose', 'max_bookings_per_host_per_day', '3');
  el('purpose-form').querySelector('[name="required_participants"][value="advocate"]').click();
  el('purpose-form').querySelector('[name="bookable_by"][value="founder"]').click();
  for (const key of ['preparation_questions', 'reminders', 'follow_up_tasks']) el('purpose-form').querySelector(`[data-repeat="${key}"]`).click();
  el('purpose-form').querySelector('[data-field="label"]').value = 'What brings you here?';
  el('purpose-form').querySelector('[data-field="required"]').click();
  el('purpose-form').querySelector('[data-field="minutes_before"]').value = '45';
  el('purpose-form').querySelector('[data-field="title"]').value = 'Send call summary';
  el('purpose-form').querySelector('[data-field="due_offset_minutes"]').value = '60';
  el('purpose-form').querySelector('[data-field="instructions"]').value = 'Include next steps';
  el('preview-button').click();
  await tick();
  assert.equal(fx.state.purposes.length, 0, 'preview did not change configuration');
  assert.equal(fx.previews[0].slots[0].starts_at, '2026-12-01T15:00:00Z');
  assert.deepEqual(fx.previews[0].hosts.map(host => host.user_id), ['justyn', 'elle']);
  select('purpose', 'active').click();
  await submit('purpose');
  assert.equal(fx.state.purposes.length, 1);
  for (const [key, expected] of Object.entries({ duration_minutes: 40, location: 'Online',
    meeting_url: 'https://example.invalid/preview', buffer_before_minutes: 5, buffer_after_minutes: 10,
    minimum_notice_minutes: 120, booking_horizon_days: 35, max_bookings_per_host_per_day: 3, active: true })) {
    assert.equal(fx.state.purposes[0][key], expected, key);
  }
  assert.deepEqual(fx.state.purposes[0].required_participants, ['advocate', 'client', 'host']);
  assert.deepEqual(fx.state.purposes[0].bookable_by, ['advocate', 'founder']);
  assert.deepEqual(fx.state.purposes[0].preparation_questions, [{ key: 'what_brings_you_here', label: 'What brings you here?', required: true }]);
  assert.deepEqual(fx.state.purposes[0].reminders, [{ minutes_before: 45 }]);
  assert.deepEqual(fx.state.purposes[0].follow_up_tasks, [{ title: 'Send call summary', assignee_role: 'advocate', due_offset_minutes: 60, instructions: 'Include next steps' }]);
}

test('Justyn fixture previews and creates a purpose, saves Monday–Saturday windows and closes one date', async t => {
  const fx = await fixture(t, 'justyn');
  const { el, state, value, submit } = fx;
  assert.equal(el('host').value, 'justyn');
  assert.match(el('weekly').textContent, /Justyn fixture has no open availability/);
  await makePurpose(fx);
  el('setup').querySelector('[data-editor="availability"]').click();
  assert.deepEqual([...fx.select('availability', 'day').options].map(option => option.textContent),
    ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  for (const weekday of [1, 2, 3, 4, 5, 6]) {
    value('availability', 'day', weekday);
    value('availability', 'start', '09:00');
    value('availability', 'end', '12:00');
    value('availability', 'effective_from', '2026-11-30');
    value('availability', 'effective_until', '2027-12-31');
    await submit('availability');
  }
  assert.deepEqual(state.rules.map(row => row.day_of_week), [1, 2, 3, 4, 5, 6]);
  assert.ok(state.rules.every(row => row.user_id === 'justyn' && row.effective_until === '2027-12-31'));
  el('period').value = '31';
  el('period').dispatchEvent(new fx.window.Event('change'));
  value('availability', 'mode', 'closed');
  value('availability', 'date', '2026-12-18');
  value('availability', 'reason', 'Travel fixture');
  el('preview-button').click();
  await tick();
  assert.equal(state.exceptions.length, 0);
  assert.deepEqual(fx.calls.at(-1).args.p_change.exceptions[0], {
    starts_at: '2026-12-18T06:00:00.000Z', ends_at: '2026-12-19T06:00:00.000Z', time_zone: 'America/Chicago',
    exception_type: 'unavailable', reason: 'Travel fixture'
  });
  await submit('availability');
  assert.match(el('dates').textContent, /2026-12-18 · Closed · Travel fixture/);
});

test('founder saves editable coaching, Meet and Greet, health consultation and private meeting templates as inactive purposes', async t => {
  const { el, select, state, submit, value } = await fixture(t, 'justyn');
  el('setup').querySelector('[data-editor="purposes"]').click();
  const templates = [
    { key: 'coaching30', title: '30-minute coaching', duration: 30 },
    { key: 'coaching60', title: '60-minute coaching', duration: 60 },
    { key: 'meetAndGreet', title: 'Meet and Greet', duration: 15 },
    { key: 'healthConsultation', title: 'Health consultation', duration: 30 },
    { key: 'healthConsultation', title: 'Extended health consultation', duration: 45, customize: true },
    { key: 'privateMeeting', title: 'Private planning session', duration: 50, customize: true, bookableBy: ['founder'] }
  ];
  for (const [index, template] of templates.entries()) {
    el('purpose-template').value = template.key;
    el('new-purpose').click();
    assert.equal(state.purposes.length, index, 'a template opens an unsaved draft');
    assert.equal(select('purpose', 'active').checked, false);
    if (template.customize) {
      value('purpose', 'title', template.title);
      value('purpose', 'duration_minutes', template.duration);
    }
    await submit('purpose');
    const saved = state.purposes.at(-1);
    assert.equal(state.purposes.length, index + 1);
    assert.deepEqual([saved.title, saved.duration_minutes, saved.active, saved.bookable_by],
      [template.title, template.duration, false, template.bookableBy || ['advocate']]);
  }
});

test('Elle fixture opens her first limited window and cannot edit another founder’s window', async t => {
  const { el, submit, state, value, window } = await fixture(t, 'elle');
  assert.equal(el('host').value, 'elle');
  assert.match(el('weekly').textContent, /Elle fixture has no open availability/);
  assert.ok(button(el('weekly'), 'Add first window'));
  button(el('weekly'), 'Add first window').click();
  value('availability', 'mode', 'available');
  value('availability', 'date', '2027-03-15');
  value('availability', 'start', '15:00');
  value('availability', 'end', '15:45');
  await submit('availability');
  assert.equal(state.rules.length, 0);
  assert.deepEqual(state.exceptions[0], { id: 'exception-1', user_id: 'elle', starts_at: '2027-03-15T19:00:00.000Z',
    ends_at: '2027-03-15T19:45:00.000Z', time_zone: 'America/New_York', exception_type: 'available', reason: null,
    max_bookings: null, buffer_before_minutes: null, buffer_after_minutes: null, minimum_notice_minutes: null, booking_horizon_days: null });
  el('host').value = 'justyn';
  el('host').dispatchEvent(new window.Event('change'));
  assert.equal(el('availability-form').hidden, true);
  assert.equal(el('copy-form').hidden, true);
  assert.match(el('weekly').textContent, /Justyn fixture manages their own availability/);
});

test('weekly and date-specific openings retain window limits, including zero, while closures omit them', async t => {
  const { el, select, state, submit, value } = await fixture(t, 'justyn');
  const limits = {
    max_bookings: 2, buffer_before_minutes: 0, buffer_after_minutes: 15, minimum_notice_minutes: 0, booking_horizon_days: 30
  };
  const panel = el('window-limits');
  for (const [name, setting] of Object.entries(limits)) value('availability', name, setting);
  value('availability', 'day', '1');
  await submit('availability');
  for (const [name, setting] of Object.entries(limits)) assert.equal(state.rules[0][name], setting, name);

  button(el('weekly'), 'Edit').click();
  assert.equal(panel.querySelector('details').open, true);
  for (const [name, setting] of Object.entries(limits)) assert.equal(select('availability', name).value, String(setting), name);
  value('availability', 'buffer_after_minutes', '');
  await submit('availability');
  assert.equal(state.rules[0].buffer_after_minutes, null);

  value('copy', 'source', '2026-11-30');
  value('copy', 'target', '2026-12-03');
  await submit('copy');
  for (const name of Object.keys(limits)) assert.equal(state.exceptions[0][name], state.rules[0][name], name);

  button(el('dates'), 'Edit').click();
  assert.equal(select('availability', 'minimum_notice_minutes').value, '0');
  value('availability', 'max_bookings', 4);
  value('availability', 'time_zone', 'America/Los_Angeles');
  await submit('availability');
  assert.equal(state.exceptions[0].max_bookings, 4);
  assert.equal(state.exceptions[0].starts_at, '2026-12-03T17:00:00.000Z');
  assert.match(el('dates').textContent, /09:00–17:00 · America\/Los_Angeles/);

  value('copy', 'source', '2026-12-03');
  value('copy', 'target', '2026-12-04');
  await submit('copy');
  const copied = state.exceptions.find(row => row.starts_at === '2026-12-04T17:00:00.000Z');
  assert.equal(copied.time_zone, 'America/Los_Angeles');
  assert.equal(copied.max_bookings, 4);

  button(el('dates'), 'Edit').click();
  assert.equal(select('availability', 'time_zone').value, 'America/Los_Angeles');
  assert.equal(select('availability', 'start').value, '09:00');
  value('availability', 'mode', 'unavailable');
  assert.equal(panel.hidden, true);
  assert.equal(panel.querySelector('fieldset').disabled, true);
  await submit('availability');
  const closure = state.exceptions.find(row => row.exception_type === 'unavailable');
  assert.equal(closure.time_zone, 'America/Los_Angeles');
  for (const name of Object.keys(limits)) assert.equal(Object.hasOwn(closure, name), false, name);
});

test('named conflict warning blocks silent edits, supports cancel and requires confirmation of a new conflict', async t => {
  const fx = await fixture(t, 'justyn', { findings: true });
  const { el, state, submit, value } = fx;
  value('availability', 'day', '1');
  await submit('availability');
  button(el('weekly'), 'Edit').click();
  value('availability', 'start', '10:00');
  await submit('availability');
  assert.equal(state.rules[0].start_time, '09:00');
  assert.equal(el('conflicts').hidden, false);
  assert.match(el('conflict-list').textContent, /Jordan Preview Client/);
  el('cancel-change').click();
  assert.equal(el('conflicts').hidden, true);
  await submit('availability');
  fx.setAffected([fx.booking, { id: 'other', person_name: 'Second Preview Client', scheduled_start: '2026-12-07T16:00:00Z' }]);
  el('keep-existing').click();
  await tick();
  assert.equal(state.rules[0].start_time, '09:00');
  assert.match(el('conflict-list').textContent, /Second Preview Client/);
  el('keep-existing').click();
  await tick();
  assert.equal(state.rules[0].start_time, '10:00');
  assert.equal(el('conflicts').hidden, true);
  const confirmed = fx.calls.filter(call => call.args?.p_keep_existing).at(-1);
  assert.deepEqual(confirmed.args.p_change.confirmed_conflict_ids, ['booking-1', 'other']);
});

test('founder can clone, deactivate and reactivate data-backed purposes', async t => {
  const fx = await fixture(t, 'justyn');
  const { el, submit, state, value } = fx;
  await makePurpose(fx);
  button(el('purpose-list'), 'Clone').click();
  value('purpose', 'title', 'Founder fixture three-way call');
  await submit('purpose');
  assert.equal(state.purposes.length, 2);
  assert.notEqual(state.purposes[0].purpose_key, state.purposes[1].purpose_key);
  assert.equal(state.purposes[1].active, false);
  button(el('purpose-list'), 'Reactivate').click();
  await tick();
  assert.ok(state.purposes.every(row => row.active));
  button(el('purpose-list'), 'Deactivate').click();
  await tick();
  assert.equal(state.purposes.filter(row => row.active).length, 1);
});

test('a minimal purpose and default reminder follow database field constraints', async t => {
  const { el, state, value, submit } = await fixture(t, 'justyn');
  el('setup').querySelector('[data-editor="purposes"]').click();
  value('purpose', 'title', '3 Way Call');
  el('purpose-form').querySelector('[data-repeat="reminders"]').click();
  await submit('purpose');
  assert.equal(state.purposes[0].description, '');
  assert.equal(state.purposes[0].purpose_key, 'call_3_way_call');
  assert.deepEqual(state.purposes[0].reminders, [{ minutes_before: 60 }]);
});

test('copy day and week preserve local hours through daylight changes and leave the source in place', async t => {
  const { state, submit, value } = await fixture(t, 'justyn');
  value('availability', 'mode', 'override');
  value('availability', 'date', '2027-03-12');
  value('availability', 'start', '09:00');
  value('availability', 'end', '10:00');
  value('availability', 'max_bookings', 1);
  value('availability', 'buffer_after_minutes', 0);
  await submit('availability');
  value('copy', 'source', '2027-03-12');
  value('copy', 'target', '2027-03-15');
  await submit('copy');
  assert.deepEqual(state.exceptions.map(row => row.starts_at), ['2027-03-12T15:00:00.000Z', '2027-03-15T14:00:00.000Z']);
  value('copy', 'days', '7');
  value('copy', 'source', '2027-03-12');
  value('copy', 'target', '2027-03-19');
  await submit('copy');
  assert.equal(state.exceptions.length, 9);
  assert.deepEqual(state.exceptions.filter(row => row.exception_type === 'override').map(row => row.starts_at),
    ['2027-03-12T15:00:00.000Z', '2027-03-15T14:00:00.000Z', '2027-03-19T14:00:00.000Z', '2027-03-22T14:00:00.000Z']);
  assert.ok(state.exceptions.filter(row => row.exception_type === 'override')
    .every(row => row.max_bookings === 1 && row.buffer_after_minutes === 0));
});

test('copy day and week preserve each opening time zone across different daylight transitions', async t => {
  const { state, submit, value } = await fixture(t, 'justyn');
  value('availability', 'day', '5');
  value('availability', 'time_zone', 'Europe/London');
  value('availability', 'start', '09:00');
  value('availability', 'end', '10:00');
  value('availability', 'max_bookings', '2');
  await submit('availability');

  value('copy', 'source', '2027-03-12');
  value('copy', 'target', '2027-03-15');
  await submit('copy');
  assert.deepEqual(state.exceptions.map(({ starts_at, ends_at, time_zone, max_bookings }) =>
    [starts_at, ends_at, time_zone, max_bookings]), [
    ['2027-03-15T09:00:00.000Z', '2027-03-15T10:00:00.000Z', 'Europe/London', 2]
  ]);

  value('availability', 'mode', 'override');
  value('availability', 'date', '2027-03-14');
  value('availability', 'time_zone', 'Asia/Tokyo');
  value('availability', 'start', '01:00');
  value('availability', 'end', '02:00');
  value('availability', 'minimum_notice_minutes', '45');
  await submit('availability');

  value('copy', 'days', '7');
  value('copy', 'source', '2027-03-12');
  value('copy', 'target', '2027-03-19');
  await submit('copy');
  assert.deepEqual(state.exceptions.filter(row => row.time_zone === 'Asia/Tokyo')
    .map(({ starts_at, ends_at, minimum_notice_minutes }) => [starts_at, ends_at, minimum_notice_minutes]), [
    ['2027-03-13T16:00:00.000Z', '2027-03-13T17:00:00.000Z', 45],
    ['2027-03-20T16:00:00.000Z', '2027-03-20T17:00:00.000Z', 45]
  ]);
});

test('copying an opening into a repeated local hour keeps both endpoints and booking controls', async t => {
  const { state, submit, value } = await fixture(t, 'justyn');
  value('availability', 'mode', 'override');
  value('availability', 'date', '2027-10-31');
  value('availability', 'time_zone', 'America/Los_Angeles');
  value('availability', 'start', '01:15');
  value('availability', 'end', '01:45');
  const limits = {
    max_bookings: 2,
    buffer_before_minutes: 0,
    buffer_after_minutes: 15,
    minimum_notice_minutes: 45,
    booking_horizon_days: 7
  };
  for (const [name, setting] of Object.entries(limits)) value('availability', name, setting);
  await submit('availability');

  value('copy', 'source', '2027-10-31');
  value('copy', 'target', '2027-11-07');
  await submit('copy');

  assert.equal(state.exceptions.length, 2);
  const [original, copied] = state.exceptions;
  assert.equal(original.starts_at, '2027-10-31T08:15:00.000Z');
  assert.deepEqual(Object.fromEntries(Object.keys(limits).map(name => [name, copied[name]])), limits);
  assert.deepEqual([copied.starts_at, copied.ends_at, copied.time_zone], [
    '2027-11-07T08:15:00.000Z', '2027-11-07T09:45:00.000Z', 'America/Los_Angeles'
  ]);
});

test('copy preview and save preserve wall time across the opening zone clock change', async t => {
  const fx = await fixture(t, 'justyn');
  const { calls, el, state, submit, value } = fx;
  await makePurpose(fx);
  el('setup').querySelector('[data-editor="availability"]').click();
  value('availability', 'day', '0');
  value('availability', 'time_zone', 'Europe/Berlin');
  value('availability', 'start', '10:00');
  value('availability', 'end', '11:30');
  value('availability', 'booking_horizon_days', '14');
  await submit('availability');
  const [originalRule] = state.rules;

  value('copy', 'source', '2027-03-21');
  value('copy', 'target', '2027-03-28');
  el('preview-copy').click();
  await tick();

  assert.equal(calls.at(-1).name, 'rva_scheduling_preview_config');
  assert.deepEqual(state.exceptions, []);
  const [previewed] = calls.at(-1).args.p_change.exceptions;
  assert.deepEqual([previewed.starts_at, previewed.ends_at, previewed.time_zone, previewed.booking_horizon_days], [
    '2027-03-28T08:00:00.000Z', '2027-03-28T09:30:00.000Z', 'Europe/Berlin', 14
  ]);

  await submit('copy');
  assert.deepEqual(state.rules, [originalRule]);
  assert.equal(state.exceptions.length, 1);
  const saved = calls.findLast(call => call.name === 'rva_scheduling_save_config');
  assert.deepEqual(saved.args.p_change.exceptions, [previewed]);
});

test('mixed-zone copying preserves the existing window past the destination day boundary', async t => {
  const { state, submit, value } = await fixture(t, 'justyn');
  value('availability', 'mode', 'override');
  value('availability', 'date', '2027-03-12');
  value('availability', 'time_zone', 'America/Phoenix');
  value('availability', 'start', '20:45');
  value('availability', 'end', '22:00');
  value('availability', 'max_bookings', '2');
  await submit('availability');

  value('availability', 'mode', 'available');
  value('availability', 'date', '2027-03-15');
  value('availability', 'through_date', '2027-03-16');
  value('availability', 'time_zone', 'America/Toronto');
  value('availability', 'start', '22:30');
  value('availability', 'end', '03:00');
  value('availability', 'minimum_notice_minutes', '60');
  await submit('availability');
  const [source, destination] = state.exceptions;
  assert.equal(destination.starts_at, '2027-03-16T02:30:00.000Z');

  value('copy', 'source', '2027-03-12');
  value('copy', 'target', '2027-03-15');
  await submit('copy');

  const [original, preserved, copied] = state.exceptions;
  assert.deepEqual(original, source);
  assert.notEqual(preserved.id, destination.id);
  assert.deepEqual([preserved.starts_at, preserved.ends_at, preserved.time_zone, preserved.minimum_notice_minutes], [
    '2027-03-16T05:00:00.000Z', '2027-03-16T07:00:00.000Z', 'America/Toronto', 60
  ]);
  assert.deepEqual([copied.starts_at, copied.ends_at, copied.time_zone, copied.max_bookings], [
    '2027-03-16T03:45:00.000Z', '2027-03-16T05:00:00.000Z', 'America/Phoenix', 2
  ]);
});

test('a denied RPC leaves scheduling setup hidden', async t => {
  const { el, calls } = await fixture(t, 'advocate', { denyConfig: true });
  assert.equal(el('setup').hidden, true);
  assert.deepEqual(calls.map(call => call.name), ['rva_scheduling_get_config']);
});

test('availability copy keeps the host-day selection and a half-hour repeated window boundary', async t => {
  const { state, submit, value } = await fixture(t, 'justyn');
  value('availability', 'mode', 'override');
  value('availability', 'date', '2027-03-28');
  value('availability', 'time_zone', 'Australia/Lord_Howe');
  value('availability', 'start', '01:35');
  value('availability', 'end', '01:45');
  value('availability', 'max_bookings', '2');
  value('availability', 'minimum_notice_minutes', '0');
  await submit('availability');
  const [source] = state.exceptions;
  assert.deepEqual([source.starts_at, source.ends_at], [
    '2027-03-27T14:35:00.000Z', '2027-03-27T14:45:00.000Z'
  ]);

  value('copy', 'source', '2027-03-27');
  value('copy', 'target', '2027-04-03');
  await submit('copy');

  assert.equal(state.exceptions.length, 2);
  const [original, copied] = state.exceptions;
  assert.deepEqual(original, source);
  assert.deepEqual([copied.starts_at, copied.ends_at, copied.time_zone, copied.max_bookings, copied.minimum_notice_minutes], [
    '2027-04-03T14:35:00.000Z', '2027-04-03T15:15:00.000Z', 'Australia/Lord_Howe', 2, 0
  ]);
});
