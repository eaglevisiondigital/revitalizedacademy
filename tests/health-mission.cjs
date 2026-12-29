'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => readFileSync(resolve(__dirname, '..', file), 'utf8');
const settle = () => new Promise(done => setImmediate(done));
const empty = { can_manage: true, can_edit_start: true, milestones: [] };

function editor(t, rpc) {
  const { window } = new JSDOM(read('portal/index.html'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  const document = window.document;
  Object.defineProperty(document, 'fonts', { value: new window.EventTarget() });
  const panel = document.getElementById('client-health-mission');
  const details = panel.querySelector('details');
  const form = panel.querySelector('form');
  const fields = () => Array.from(form.querySelectorAll('textarea'));
  const fire = event => document.dispatchEvent(new window.CustomEvent(event, { detail: { contactId: 'fixture' } }));
  window.RA_PORTAL = { authClient: { rpc } };
  window.eval(read('portal/portal-health-mission.js'));
  async function open() {
    fire('ra:contact-opened');
    await settle();
    details.open = true;
  }
  function fill(input, text) {
    input.value = text;
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  return { panel, form, fields, fire, open, fill };
}

test('four targets and sixteen habits round-trip past their old limits, including line breaks and markup', async t => {
  let data = empty;
  const calls = [];
  const { open, panel, form, fields, fire, fill } = editor(t, async (name, args) => {
    calls.push([name, args.p_contact_id]);
    if (name === 'set_client_health_mission') {
      data = { ...empty, starts_on: args.p_starts_on, milestones: args.p_milestones.map(row => ({
        ...row, can_edit: row.day !== 10, habits: row.habits.map(title => ({ title }))
      })) };
    }
    return { data };
  });
  await open();
  form.querySelector('input[type=date]').value = '2040-01-02';
  assert.equal(fields().length, 20);
  const values = fields().map((input, index) => {
    const text = index + ' <i>First line</i>\n  ' + 'A longer description. '.repeat(index % 5 === 0 ? 16 : 6) + 'End.';
    fill(input, text);
    return text;
  });
  form.requestSubmit();
  await settle();
  assert.equal(panel.querySelector('[role=status]').textContent, 'Health Mission saved.');
  assert.deepEqual(Array.from(data.milestones, row => row.day), [10,20,30,40]);
  fire('ra:contact-closed');
  assert.equal(fields().length, 0);
  await open();
  assert.deepEqual(fields().map(input => input.value), values);
  assert.equal(panel.querySelector('i'), null);
  assert.equal(fields()[0].matches(':disabled'), true);
  assert.equal(fields()[5].matches(':disabled'), false);
  assert.deepEqual(calls, ['get_client_health_mission','set_client_health_mission','get_client_health_mission']
    .map(name => [name, 'fixture']));
});

test('overlong pastes remain editable, Unicode counts as in Postgres, and whitespace cannot bypass distinct habits', async t => {
  const calls = [];
  const { form, fields, fill, open, panel } = editor(t, async name => {
    calls.push(name);
    return { data: empty };
  });
  await open();
  form.querySelector('input[type=date]').value = '2040-01-02';
  fields().forEach((input, i) => fill(input, 'Step ' + i));
  const [target, first, second] = fields();
  for (const [field, limit] of [[target, 2000], [first, 1000]]) {
    const atLimit = '🚲'.repeat(limit);
    fill(field, atLimit + 'x');
    assert.equal(field.value, atLimit + 'x');
    assert.equal(field.checkValidity(), false);
    form.requestSubmit();
    fill(field, atLimit);
    assert.equal(field.checkValidity(), true);
  }
  fill(first, 'Morning\nwalk');
  fill(second, '  MORNING  walk  ');
  form.requestSubmit();
  await settle();
  assert.match(panel.querySelector('[role=status]').textContent, /four different habits for Day 10/);
  assert.deepEqual(calls, ['get_client_health_mission']);
});

test('fallback sizing grows and shrinks, and stale saves cannot repopulate the drawer after sign-out', async t => {
  let finish;
  const { panel, form, open, fields, fill, fire } = editor(t, async name => {
    if (name === 'get_client_health_mission') return { data: empty };
    return new Promise(resolve => { finish = resolve; });
  });
  await open();
  form.querySelector('input[type=date]').value = '2040-01-02';
  fields().forEach((input, i) => fill(input, 'Step ' + i));
  const field = fields()[0];
  Object.defineProperties(field, {
    clientWidth: { value: 240 }, clientHeight: { value: 60 }, offsetHeight: { value: 62 },
    scrollHeight: { get: () => field.value.length > 100 ? 180 : 60 }
  });
  fill(field, 'A longer target. '.repeat(20));
  assert.equal(field.style.height, '182px');
  fill(field, 'Shorter target');
  assert.equal(field.style.height, '62px');
  form.requestSubmit();
  fire('ra:staff-access-reset');
  finish({ data: { ...empty, starts_on: '2040-01-02' } });
  await settle();
  assert.equal(panel.hidden, true);
  assert.equal(fields().length, 0);
  assert.equal(panel.querySelector('[role=status]').textContent, '');
});

test('late fonts remeasure all visible fallback fields without changing the mission or reopening a closed record', async t => {
  const { open, panel, fields, fill, fire } = editor(t, async () => ({ data: empty }));
  await open();
  const doc = panel.ownerDocument;
  const inputs = fields();
  let lines = 3;
  for (const input of inputs) {
    Object.defineProperties(input, {
      clientWidth: { value: 258 }, clientHeight: { value: 60 }, offsetHeight: { value: 62 },
      scrollHeight: { get: () => lines * 20 }
    });
    fill(input, 'Keep a journal. Write down what helped.');
  }
  const notify = () => doc.fonts.dispatchEvent(new doc.defaultView.Event('loadingdone'));
  assert.ok(inputs.every(input => input.style.height === '62px'));
  lines = 4;
  notify();
  assert.equal(inputs.length, 20);
  assert.ok(inputs.every(input => input.style.height === '82px'));
  assert.ok(inputs.every(input => input.value === 'Keep a journal. Write down what helped.'));
  fire('ra:contact-closed');
  lines = 5;
  notify();
  assert.ok(inputs.every(input => input.style.height === '82px'));
  assert.equal(fields().length, 0);
});

test('a started mission lets the coach change all three parts without unlocking earlier stages', async t => {
  const data = {
    can_manage: true, can_view_completion: true, can_edit_start: false, state: 'active',
    revision: '2026-12-24T14:30:12.034321Z', starts_on: '2026-12-12',
    milestones: [10,20,30,40].map(day => ({
      day, status: day===10?'elapsed':day===20?'active':'upcoming',
      can_edit: day>20, can_revise: day===20, target: 'Walk more',
      focus_areas:'', recommendations:'',
      habits:['A','B','C','D'].map(title => ({title,completed_days:1,target_days:10}))
    }))
  };
  let writes=0;
  const {form,panel,fields,fill,open}=editor(t,async (name,args)=>{
    if(name==='set_client_health_mission'){
      writes++;
      assert.equal(args.p_milestones[1].revision,data.revision);
      assert.equal(args.p_milestones[1].habits[0],'Evening walk');
      assert.equal(args.p_milestones[1].focus_areas,'Movement');
      assert.equal(args.p_milestones[1].recommendations,'Start slowly');
      return {error:{code:'PT409'}};
    }
    return {data};
  });
  await open();
  assert.equal(form.querySelector('input[type=date]').disabled,true);
  assert.equal(fields()[1].matches(':disabled'),true);
  assert.equal(fields()[8].matches(':disabled'),false);
  assert.match(panel.textContent,/1 of 10 days completed/);
  fill(fields()[8],'Evening walk');
  fill(fields()[12],'Movement');
  fill(fields()[13],'Start slowly');
  form.requestSubmit();
  await settle();
  assert.equal(writes,1);
  assert.match(panel.querySelector('[role=status]').textContent,/latest version/);
  assert.equal(fields()[8].value,'Evening walk');
});
