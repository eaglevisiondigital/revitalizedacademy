const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '')
    || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE
    || !['127.0.0.1', 'localhost', '/private/tmp', '/tmp'].includes(process.env.PGHOST || '')) {
  throw new Error('Disposable local scheduling test database required.');
}

const db = new Client();
const portalScript = file => readFileSync(join(__dirname, '..', '..', 'portal', file), 'utf8');
const scalar = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];

async function rpcAs(actor, name, args = {}) {
  const supported = {
    rva_scheduling_get_config: [],
    rva_scheduling_list_purposes: [],
    rva_scheduling_list_slots: ['p_purpose_id', 'p_range_start', 'p_range_end', 'p_host_user_id'],
    rva_scheduling_preview_config: ['p_change', 'p_range_start', 'p_range_end'],
    rva_scheduling_save_config: ['p_change', 'p_keep_existing'],
    rva_scheduling_book: ['p_purpose_id', 'p_host_user_id', 'p_starts_at', 'p_details'],
    rva_scheduling_calendar: ['p_from', 'p_until']
  };
  const fields = supported[name];
  assert(fields);
  await db.query('BEGIN');
  try {
    await db.query('SET LOCAL ROLE authenticated');
    await db.query(
      "SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)", [actor]
    );
    const placeholders = fields.map((field, index) => `$${index + 1}`).join(',');
    const call = `public.${name}(${placeholders})`;
    const inputs = fields.map(field => args[field]);
    const data = name === 'rva_scheduling_calendar'
      ? (await db.query(`SELECT item_id,status FROM ${call}`, inputs)).rows
      : await scalar(`SELECT ${call}`, inputs);
    await db.query('COMMIT');
    return { data, error: null };
  } catch (error) {
    await db.query('ROLLBACK');
    return { data: null, error: { code: error.code, message: error.message } };
  }
}

async function browser(t, actor) {
  const dom = new JSDOM('<section id="staff-scheduling-setup" hidden></section>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  let pending = Promise.resolve();
  const log = [];
  async function tick() {
    let request;
    do {
      request = pending;
      await request;
      await new Promise(resolve => setImmediate(resolve));
    } while (request !== pending);
  }
  const el = name => document.getElementById('staff-scheduling-' + name);
  const field = (form, name) => el(`${form}-form`).elements.namedItem(name);
  const set = (form, name, value) => {
    field(form, name).value = value;
    for (const type of ['input', 'change']) field(form, name).dispatchEvent(new window.Event(type, { bubbles: true }));
  };
  const submit = async form => {
    el(`${form}-form`).requestSubmit();
    await tick();
  };
  const click = async button => {
    button.click();
    await tick();
  };
  window.RA_PORTAL = {
    currentUserId: () => actor,
    authClient: {
      rpc(name, args) {
        const task = pending.then(async () => {
          const response = await rpcAs(actor, name, args);
          log.push({ name, ...response });
          return response;
        });
        pending = task;
        return task;
      }
    }
  };
  window.eval(portalScript('portal-advocate-booking.js'));
  window.eval(portalScript('portal-scheduling-setup.js'));
  await tick();
  return { el, field, set, submit, click, log };
}

test('founder scheduling screen persists synthetic setup with the actual scheduling RPCs', async t => {
  await db.connect();
  t.after(() => db.end());
  const [justyn, elle, advocate, peer] = Array.from({ length: 4 }, () => randomUUID());
  await db.query(`INSERT INTO auth.users(id,email,email_confirmed_at)
    SELECT id,id||'@example.invalid',now() FROM unnest($1::uuid[]) id`, [[justyn, elle, advocate, peer]]);
  await db.query(`INSERT INTO public.staff_access(user_id,role,display_name)
    VALUES ($1,'owner','Fixture Justyn'),($2,'owner','Fixture Elle')`, [justyn, elle]);
  await db.query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone)
    VALUES ($1,'founder','America/Chicago'),($2,'founder','America/New_York')`, [justyn, elle]);
  await db.query(`INSERT INTO public.scheduling_advocates(user_id,display_name)
    VALUES ($1,'Fixture Advocate A'),($2,'Fixture Advocate B')`, [advocate, peer]);
  const first = await scalar("SELECT date_trunc('week',now() + interval '8 days')::date::text");
  const closed = await scalar("SELECT ($1::date + 1)::text", [first]);
  const dated = await scalar("SELECT ($1::date + 5)::text", [first]);
  const weeklyLimits = {
    max_bookings: 2, buffer_before_minutes: 30, buffer_after_minutes: 15,
    minimum_notice_minutes: 60, booking_horizon_days: 14
  };
  const datedLimits = {
    max_bookings: 3, buffer_before_minutes: 45, buffer_after_minutes: 0,
    minimum_notice_minutes: 120, booking_horizon_days: 16
  };
  const windowFields = 'time_zone,max_bookings,buffer_before_minutes,buffer_after_minutes,minimum_notice_minutes,booking_horizon_days';
  const justynUi = await browser(t, justyn);
  assert.equal(justynUi.el('host').value, justyn);
  assert.equal(justynUi.el('setup').hidden, false);
  for (const day of [1, 2, 3, 4, 5]) {
    justynUi.set('availability', 'day', day);
    justynUi.set('availability', 'effective_from', first);
    justynUi.set('availability', 'start', '09:00');
    justynUi.set('availability', 'end', '12:00');
    if (day === 1) {
      for (const [name, setting] of Object.entries(weeklyLimits)) justynUi.set('availability', name, setting);
    }
    await justynUi.submit('availability');
    assert.equal(justynUi.el('status').textContent, 'Availability updated.');
  }
  justynUi.set('availability', 'mode', 'closed');
  justynUi.set('availability', 'date', closed);
  justynUi.set('availability', 'reason', 'Synthetic travel');
  await justynUi.submit('availability');
  assert.equal(justynUi.el('status').textContent, 'Availability updated.');
  assert.equal(await scalar('SELECT count(*)::int FROM public.staff_availability_rules WHERE user_id=$1', [justyn]), 5);
  assert.equal(await scalar('SELECT count(*)::int FROM public.staff_availability_exceptions WHERE user_id=$1', [justyn]), 1);
  justynUi.set('availability', 'mode', 'available');
  justynUi.set('availability', 'date', dated);
  justynUi.set('availability', 'time_zone', 'America/Los_Angeles');
  justynUi.set('availability', 'start', '09:00');
  justynUi.set('availability', 'end', '13:00');
  for (const [name, setting] of Object.entries(datedLimits)) justynUi.set('availability', name, setting);
  await justynUi.submit('availability');
  assert.equal(justynUi.el('status').textContent, 'Availability updated.');
  const [weeklyReadback] = (await db.query(
    `SELECT ${windowFields} FROM public.staff_availability_rules WHERE user_id=$1 AND day_of_week=1`, [justyn])).rows;
  const [datedReadback] = (await db.query(
    `SELECT ${windowFields} FROM public.staff_availability_exceptions WHERE user_id=$1 AND exception_type='available'`, [justyn])).rows;
  assert.deepEqual(weeklyReadback, { time_zone: 'America/Chicago', ...weeklyLimits });
  assert.deepEqual(datedReadback, { time_zone: 'America/Los_Angeles', ...datedLimits });
  t.diagnostic('Persisted window settings: ' + JSON.stringify({ weekly: weeklyReadback, dated: datedReadback }));

  justynUi.el('setup').querySelector('[data-editor="purposes"]').click();
  justynUi.set('purpose', 'title', '3 Way SQL Fixture');
  justynUi.set('purpose', 'description', 'Synthetic scheduling acceptance');
  justynUi.set('purpose', 'location', 'Preview fixture room');
  justynUi.set('purpose', 'meeting_url', 'https://example.invalid/fixture-room');
  justynUi.el('purpose-form').querySelector('[name="required_participants"][value="advocate"]').click();
  justynUi.field('purpose', 'either_founder').click();
  for (const host of [justyn, elle]) {
    justynUi.el('purpose-form').querySelector(`[name="eligible_host_ids"][value="${host}"]`).click();
  }
  for (const key of ['preparation_questions', 'reminders', 'follow_up_tasks']) {
    justynUi.el('purpose-form').querySelector(`[data-repeat="${key}"]`).click();
  }
  justynUi.el('purpose-form').querySelector('[data-field="label"]').value = 'What should we prepare?';
  justynUi.el('purpose-form').querySelector('[data-field="required"]').click();
  justynUi.el('purpose-form').querySelector('[data-field="title"]').value = 'Record fixture next steps';
  justynUi.el('purpose-form').querySelector('[data-field="due_offset_minutes"]').value = '1440';
  justynUi.el('preview-start').value = first;
  await justynUi.click(justynUi.el('preview-button'));
  assert.equal(justynUi.el('status').textContent, 'Preview ready.');
  assert.equal(justynUi.el('preview').hidden, false);
  const preview = justynUi.log.findLast(item => item.name === 'rva_scheduling_preview_config').data;
  assert.ok(preview.slots.length > 0);
  assert.equal(await scalar("SELECT count(*)::int FROM public.scheduling_purposes WHERE purpose_key='call_3_way_sql_fixture'"), 0);
  await justynUi.submit('purpose');
  assert.equal(justynUi.el('status').textContent, 'Call purpose saved.');
  const [purpose] = (await db.query(`
    SELECT id,active,description,duration_minutes,eligible_host_ids,bookable_by,required_participants,
      location,meeting_url,preparation_questions,reminders,follow_up_tasks
    FROM public.scheduling_purposes WHERE purpose_key='call_3_way_sql_fixture'
  `)).rows;
  assert.equal(purpose.active, false);
  assert.equal(purpose.description, 'Synthetic scheduling acceptance');
  assert.equal(purpose.duration_minutes, 30);
  assert.deepEqual(new Set(purpose.eligible_host_ids), new Set([justyn, elle]));
  assert.deepEqual(purpose.bookable_by, ['advocate']);
  assert.deepEqual(new Set(purpose.required_participants), new Set(['advocate', 'client', 'host']));
  assert.equal(purpose.location, 'Preview fixture room');
  assert.equal(purpose.meeting_url, 'https://example.invalid/fixture-room');
  assert.deepEqual(purpose.preparation_questions,
    [{ key: 'what_should_we_prepare', label: 'What should we prepare?', required: true }]);
  assert.deepEqual(purpose.reminders, [{ minutes_before: 60 }]);
  assert.deepEqual(purpose.follow_up_tasks,
    [{ title: 'Record fixture next steps', assignee_role: 'advocate', due_offset_minutes: 1440, instructions: '' }]);
  t.diagnostic('Persisted inactive purpose: ' + JSON.stringify(purpose));
  const beforeActivation = await rpcAs(advocate, 'rva_scheduling_list_purposes');
  assert.equal(beforeActivation.error, null);
  assert.ok(!beforeActivation.data.some(item => item.id === purpose.id));
  const editPurpose = [...justynUi.el('purposes').querySelectorAll('button')].find(button => button.textContent === 'Edit');
  editPurpose.click();
  justynUi.field('purpose', 'active').click();
  await justynUi.submit('purpose');
  const afterActivation = await rpcAs(advocate, 'rva_scheduling_list_purposes');
  assert.equal(afterActivation.error, null);
  assert.ok(afterActivation.data.some(item => item.id === purpose.id));
  t.diagnostic(`Before activation the read-only draft returned ${preview.slots.length} slots and wrote zero purposes. The Health Advocate catalog omitted the saved inactive purpose and included it after activation.`);
  const elleUi = await browser(t, elle);
  assert.match(elleUi.el('weekly').textContent, /Fixture Elle has no open availability/);
  const slotInputs = {
    p_purpose_id: purpose.id,
    p_range_start: first + 'T00:00:00Z',
    p_range_end: first + 'T23:59:59Z',
    p_host_user_id: elle
  };
  const emptyHostResponse = await rpcAs(advocate, 'rva_scheduling_list_slots', slotInputs);
  assert.deepEqual(emptyHostResponse, { data: [], error: null });
  t.diagnostic('Bookable founder with no windows: ' + JSON.stringify(emptyHostResponse));
  elleUi.set('availability', 'mode', 'available');
  elleUi.set('availability', 'date', first);
  elleUi.set('availability', 'start', '15:00');
  elleUi.set('availability', 'end', '15:45');
  await elleUi.submit('availability');
  assert.equal(elleUi.el('status').textContent, 'Availability updated.');
  assert.equal(await scalar('SELECT count(*)::int FROM public.staff_availability_exceptions WHERE user_id=$1', [elle]), 1);
  t.diagnostic('Elle started with empty availability and saved a limited extra window.');
  justynUi.el('setup').querySelector('[data-editor="availability"]').click();
  justynUi.el('preview-purpose').value = purpose.id;
  justynUi.el('preview-start').value = first;
  justynUi.set('availability', 'mode', 'closed');
  justynUi.set('availability', 'date', closed);
  await justynUi.click(justynUi.el('preview-button'));
  assert.equal(justynUi.el('status').textContent, 'Preview ready.');
  const { slots } = justynUi.log.findLast(item => item.name === 'rva_scheduling_preview_config').data;
  const availableHostIds = new Set(slots.map(slot => slot.host_user_id));
  assert.deepEqual(availableHostIds, new Set([justyn, elle]));
  t.diagnostic('Availability draft preview includes both eligible founders’ genuine slots.');
  const instant = preview.slots.find(slot => slot.host_user_id === justyn && slot.booking_mode === 'instant');
  assert.ok(instant, 'Justyn has an instant slot in the window being edited');
  const bookingInput = {
    p_purpose_id: purpose.id, p_host_user_id: justyn, p_starts_at: instant.starts_at,
    p_details: {
      client_name: 'Jordan SQL Fixture', client_email: 'jordan@example.invalid',
      answers: { what_should_we_prepare: 'Review synthetic booking acceptance' }
    }
  };
  const booked = await rpcAs(advocate, 'rva_scheduling_book', bookingInput);
  assert.equal(booked.error, null, JSON.stringify(booked.error));
  assert.equal(booked.data.status, 'scheduled');
  const replay = await rpcAs(advocate, 'rva_scheduling_book', bookingInput);
  assert.deepEqual(replay.error, { code: '23P01', message: 'SLOT_TAKEN' });
  assert.equal(await scalar(`SELECT count(*)::int FROM public.scheduling_bookings
    WHERE host_user_id=$1 AND starts_at=$2`, [justyn, instant.starts_at]), 1);
  const [followUp] = (await db.query(`SELECT id,booking_id,title,assigned_to FROM public.scheduling_booking_tasks
    WHERE booking_id=$1`, [booked.data.id])).rows;
  assert.deepEqual(followUp, {
    id: followUp.id, booking_id: booked.data.id, title: 'Record fixture next steps', assigned_to: advocate
  });

  const peerSlots = await rpcAs(peer, 'rva_scheduling_list_slots', slotInputs);
  const peerInstant = peerSlots.data.find(slot => slot.booking_mode === 'instant');
  assert.ok(peerInstant);
  const peerBooking = await rpcAs(peer, 'rva_scheduling_book', {
    ...bookingInput, p_host_user_id: elle, p_starts_at: peerInstant.starts_at,
    p_details: { ...bookingInput.p_details, client_name: 'Peer SQL Fixture' }
  });
  assert.equal(peerBooking.error, null, JSON.stringify(peerBooking.error));
  const calendarInputs = { p_from: slotInputs.p_range_start, p_until: slotInputs.p_range_end };
  const advocateCalendar = await rpcAs(advocate, 'rva_scheduling_calendar', calendarInputs);
  const peerCalendar = await rpcAs(peer, 'rva_scheduling_calendar', calendarInputs);
  const hostCalendar = await rpcAs(justyn, 'rva_scheduling_calendar', calendarInputs);
  const bookedItem = { item_id: booked.data.id, status: 'scheduled' };
  assert.deepEqual(advocateCalendar, { data: [bookedItem], error: null });
  assert.deepEqual(peerCalendar, { data: [{ item_id: peerBooking.data.id, status: 'scheduled' }], error: null });
  assert.deepEqual(hostCalendar, { data: [bookedItem], error: null });
  t.diagnostic('Booking and scoped effects: ' + JSON.stringify({
    booking: bookedItem, replay: replay.error, survivors: 1, followUp,
    advocateCalendar: advocateCalendar.data, peerCalendar: peerCalendar.data, hostCalendar: hostCalendar.data
  }));
  justynUi.el('setup').querySelector('[data-editor="availability"]').click();
  const edit = [...justynUi.el('weekly').querySelectorAll('button')].find(button => button.textContent === 'Edit');
  edit.click();
  justynUi.set('availability', 'start', '10:00');
  await justynUi.submit('availability');
  assert.match(justynUi.el('conflict-list').textContent, /Jordan SQL Fixture/);
  const mondayStart = 'SELECT start_time::text FROM public.staff_availability_rules WHERE user_id=$1 AND day_of_week=1';
  assert.equal(await scalar(mondayStart, [justyn]), '09:00:00');
  await justynUi.click(justynUi.el('keep-existing'));
  assert.equal(justynUi.el('status').textContent, 'Availability updated.');
  assert.equal(await scalar(mondayStart, [justyn]), '10:00:00');
  const [final] = (await db.query('SELECT starts_at,status FROM public.scheduling_bookings WHERE id=$1', [booked.data.id])).rows;
  assert.equal(+final.starts_at, +new Date(instant.starts_at));
  assert.equal(final.status, 'scheduled');
  const [audit] = (await db.query(`
    SELECT id,actor_user_id,record_id,operation,previous_value->>'start_time' AS previous_start,
      new_value->>'start_time' AS updated_start
    FROM public.scheduling_config_audit
    WHERE configuration='staff_availability_rules' AND actor_user_id=$1 AND operation='UPDATE'
  `, [justyn])).rows;
  assert.equal(audit.actor_user_id, justyn);
  assert.equal(audit.record_id, await scalar('SELECT id FROM public.staff_availability_rules WHERE user_id=$1 AND day_of_week=1', [justyn]));
  assert.equal(audit.previous_start, '09:00:00');
  assert.equal(audit.updated_start, '10:00:00');
  t.diagnostic('The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.');
  t.diagnostic('Window-change audit: ' + JSON.stringify(audit));
  const advocateUi = await browser(t, advocate);
  assert.equal(advocateUi.el('setup').hidden, true);
  assert.equal(advocateUi.log[0].error.code, '42501');
  t.diagnostic('The database denied advocate configuration access with 42501 and the UI stayed hidden.');
});
