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
    rva_scheduling_preview_config: ['p_change', 'p_range_start', 'p_range_end'],
    rva_scheduling_save_config: ['p_change', 'p_keep_existing'],
    rva_scheduling_book: ['p_purpose_id', 'p_host_user_id', 'p_starts_at', 'p_details']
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
    const data = await scalar(`SELECT public.${name}(${placeholders})`, fields.map(field => args[field]));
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
  const [justyn, elle, advocate] = [randomUUID(), randomUUID(), randomUUID()];
  await db.query(`INSERT INTO auth.users(id,email,email_confirmed_at)
    SELECT id,id||'@example.invalid',now() FROM unnest($1::uuid[]) id`, [[justyn, elle, advocate]]);
  await db.query(`INSERT INTO public.staff_access(user_id,role,display_name)
    VALUES ($1,'owner','Fixture Justyn'),($2,'owner','Fixture Elle')`, [justyn, elle]);
  await db.query(`INSERT INTO public.scheduling_hosts(user_id,host_type,time_zone)
    VALUES ($1,'founder','America/Chicago'),($2,'founder','America/New_York')`, [justyn, elle]);
  await db.query("INSERT INTO public.scheduling_advocates(user_id,display_name) VALUES ($1,'Fixture Advocate')", [advocate]);
  const first = await scalar("SELECT date_trunc('week',now() + interval '8 days')::date::text");
  const closed = await scalar("SELECT ($1::date + 1)::text", [first]);
  const justynUi = await browser(t, justyn);
  assert.equal(justynUi.el('host').value, justyn);
  assert.equal(justynUi.el('setup').hidden, false);
  for (const day of [1, 2, 3, 4, 5]) {
    justynUi.set('availability', 'day', day);
    justynUi.set('availability', 'effective_from', first);
    justynUi.set('availability', 'start', '09:00');
    justynUi.set('availability', 'end', '12:00');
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
  justynUi.el('setup').querySelector('[data-editor="purposes"]').click();
  justynUi.set('purpose', 'title', '3 Way SQL Fixture');
  justynUi.field('purpose', 'either_founder').click();
  for (const host of [justyn, elle]) {
    justynUi.el('purpose-form').querySelector(`[name="eligible_host_ids"][value="${host}"]`).click();
  }
  justynUi.el('purpose-form').querySelector('[data-repeat="reminders"]').click();
  justynUi.el('preview-start').value = first;
  await justynUi.click(justynUi.el('preview-button'));
  assert.equal(justynUi.el('status').textContent, 'Preview ready.');
  assert.equal(justynUi.el('preview').hidden, false);
  const preview = justynUi.log.findLast(item => item.name === 'rva_scheduling_preview_config').data;
  assert.ok(preview.slots.length > 0);
  assert.equal(await scalar("SELECT count(*)::int FROM public.scheduling_purposes WHERE purpose_key='call_3_way_sql_fixture'"), 0);
  justynUi.field('purpose', 'active').click();
  await justynUi.submit('purpose');
  assert.equal(justynUi.el('status').textContent, 'Call purpose saved.');
  const [purpose] = (await db.query(`SELECT id,description,reminders FROM public.scheduling_purposes
    WHERE purpose_key='call_3_way_sql_fixture'`)).rows;
  assert.equal(purpose.description, '');
  assert.deepEqual(purpose.reminders, [{ minutes_before: 60 }]);
  t.diagnostic(`Justyn saved five weekly windows and one closure. The draft returned ${preview.slots.length} slots and wrote zero purposes. The saved purpose included one reminder.`);
  const elleUi = await browser(t, elle);
  assert.match(elleUi.el('weekly').textContent, /Fixture Elle has no open availability/);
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
  const booked = await rpcAs(advocate, 'rva_scheduling_book', {
    p_purpose_id: purpose.id, p_host_user_id: justyn, p_starts_at: instant.starts_at,
    p_details: { client_name: 'Jordan SQL Fixture', client_email: 'jordan@example.invalid', answers: {} }
  });
  assert.equal(booked.error, null, JSON.stringify(booked.error));
  assert.equal(booked.data.status, 'scheduled');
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
  t.diagnostic('The warning named Jordan SQL Fixture. Confirmation saved the availability change while preserving the booked time and status.');
  const advocateUi = await browser(t, advocate);
  assert.equal(advocateUi.el('setup').hidden, true);
  assert.equal(advocateUi.log[0].error.code, '42501');
  t.diagnostic('The database denied advocate configuration access with 42501 and the UI stayed hidden.');
});
