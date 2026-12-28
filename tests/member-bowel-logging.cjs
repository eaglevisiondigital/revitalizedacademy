'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '../member/nutrition', file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const today = '2026-12-21';

async function fixture(t, intercept = () => undefined, legacy = true) {
  const dom = new JSDOM(read('index.html'), {runScripts:'outside-only', url:'https://test.invalid/member/nutrition/'});
  const w = dom.window;
  t.after(() => w.close());
  let clock = [2026, 11, 21, 23, 58];
  w.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : clock)); }
  };
  function midnight() {
    clock = [2026, 11, 22, 0, 0];
    w.dispatchEvent(new w.CustomEvent('rva:local-day'));
    return tick();
  }
  const calls = [], rows = new Map();
  const client = {rpc: async (name, args = {}) => {
    calls.push({name, args: structuredClone(args)});
    const response = intercept(name, args);
    if (response) return response;
    switch (name) {
      case 'get_my_client_nutrition':
        return {data:{day:{date:args.p_log_date, items:[], targets:[]}, sources:{foods:[],recipes:[]}, trends:[]}};
      case 'get_my_meal_templates':
        return {data:[]};
      case 'get_my_bowel_day': {
        const items = [...rows.values()].filter(row => row.log_date === args.p_date);
        return {data:{items, count_7:items.length, count_30:items.length}};
      }
      case 'save_my_bowel_entry': {
        const id = args.p_id ?? w.crypto.randomUUID();
        rows.set(id, {id, log_date:args.p_date, log_time:args.p_time+':00', bristol_type:args.p_bristol_type, note:args.p_note});
        return {data:id};
      }
      case 'delete_my_bowel_entry':
        return {data:rows.delete(args.p_id)};
      default: throw Error(name);
    }
  }};
  const root = w.document.querySelector('#nutrition-feature');
  const b = name => root.querySelector(`[data-bowel="${name}"]`);
  const n = name => root.querySelector(`[data-nutrition="${name}"]`);
  // The legacy shared editor still powers Progress. Exercise the original
  // calendar integration separately from the member-facing Meal Plans page.
  if (legacy) w.eval(read('bowel-logging.js'));
  for (const script of w.document.querySelectorAll('script[src]')) {
    const filename = new URL(script.src).pathname.split('/').pop();
    if (['diary.js','bowel-logging.js'].includes(filename)) w.eval(read(filename));
  }
  const dispose = w.RVAClientNutrition.mount({root, client, initialDate:today});
  await tick();
  return {w, b, n, rows, calls, root, dispose, midnight};
}

test('Meal Plans leaves bowel logging and reads on the dedicated tracking pages', async t => {
  const {root,calls,n} = await fixture(t, undefined, false);
  assert.equal(n('date').value, today);
  assert.equal(root.querySelector('[data-bowel], [data-nutrition="bowel"]'), null);
  assert.ok(calls.some(call => call.name === 'get_my_client_nutrition'));
  assert.equal(calls.some(call => call.name === 'get_my_bowel_day'), false);
});

test('Midnight preserves a bowel draft and saves it to the original diary date before showing Today', async t => {
  const {w, b, n, midnight, rows} = await fixture(t);
  b('details').click();
  b('note').value = 'Test note';
  b('note').dispatchEvent(new w.Event('input', {bubbles:true}));
  await midnight();
  assert.equal(b('date').value, today);
  assert.equal(b('time').value, '23:58');
  assert.equal(b('note').value, 'Test note');
  assert.match(n('diary-status').textContent, /Choose Today/);
  b('save').click();
  await tick();
  assert.equal(rows.size, 1);
  assert.equal([...rows.values()][0].log_date, today);
  assert.equal(n('date').value, '2026-12-22');
  assert.equal(b('list').childElementCount, 0);
  n('prev').click();
  await tick();
  assert.match(b('list').textContent, /23:58.*Test note/);
});

test('An in-flight one-tap log keeps its original timestamp and advances only after confirmation', async t => {
  let finish;
  const {b, n, midnight, calls} = await fixture(t, name => {
    if (name === 'save_my_bowel_entry') return new Promise(resolve => { finish = resolve; });
  });
  b('now').click();
  await midnight();
  assert.equal(n('date').value, today);
  assert.equal(n('prev').disabled, true);
  finish({data:'TEST'});
  await tick();
  assert.equal(n('prev').disabled, false);
  assert.equal(n('date').value, '2026-12-22');
  const saves = calls.filter(c => c.name === 'save_my_bowel_entry');
  assert.equal(saves.length, 1);
  assert.equal(saves[0].args.p_date, today);
  assert.equal(saves[0].args.p_time, '23:58');
  assert.deepEqual(calls.filter(c => c.name === 'get_my_bowel_day').map(c => c.args.p_date), [today, '2026-12-22']);
});

test('Canceling the bowel editor after midnight preserves a separate meal draft', async t => {
  const {w, b, n, midnight} = await fixture(t);
  n('search').value = 'Almonds';
  n('search').dispatchEvent(new w.Event('input', {bubbles:true}));
  b('details').click();
  await midnight();
  b('cancel').click();
  await tick();
  assert.equal(n('date').value, today);
  assert.equal(n('search').value, 'Almonds');
  n('today').click();
  await tick();
  assert.equal(n('date').value, '2026-12-22');
});

test('One tap logs the actual local date and time once, including from a historical day', async t => {
  const {b, n, calls} = await fixture(t);
  n('prev').click();
  await tick();
  assert.equal(n('date').value, '2026-12-20');
  b('now').click();
  b('now').click();
  assert.equal(n('prev').disabled, true);
  await tick();
  assert.deepEqual(calls.filter(c => c.name === 'save_my_bowel_entry').map(c => c.args), [
    {p_id:null, p_date:today, p_time:'23:58', p_bristol_type:null, p_note:null},
  ]);
  assert.equal(n('date').value, today);
  assert.match(b('list').textContent, /23:58/);
  assert.doesNotMatch(b('list').textContent, /Bristol/);
  assert.match(b('counts').textContent, /1 entry · 1 in 7 days · 1 in 30 days/);
  assert.equal(n('prev').disabled, false);
});

test('Optional details are plain text, editable across days, and deleted only on confirmation', async t => {
  const {b, n, w, rows, calls} = await fixture(t);
  b('details').click();
  assert.equal(b('date').value, today);
  assert.equal(b('time').value, '23:58');
  assert.equal(b('note').maxLength, 1000);
  assert.deepEqual(Array.from(b('type').options, item => item.value), ['', '1', '2', '3', '4', '5', '6', '7']);
  assert.match(b('type').options[1].text, /Separate hard lumps/);
  assert.match(b('type').options[7].text, /Watery/);
  b('time').value = '';
  b('save').click();
  assert.equal(rows.size, 0);
  b('time').value = '06:12';
  b('type').value = '4';
  b('note').value = '  <img src=x> TEST  ';
  b('save').click();
  await tick();
  const id = [...rows.keys()][0];
  assert.equal(rows.size, 1);
  assert.match(b('list').textContent, /06:12 · Bristol type 4<img src=x> TEST/);
  assert.equal(b('list').querySelector('img'), null);
  b('edit').click();
  assert.equal(b('time').value, '06:12');
  assert.equal(b('type').value, '4');
  assert.equal(b('note').value, '<img src=x> TEST');
  b('date').value = '2026-12-20';
  b('time').value = '19:03';
  b('type').value = '';
  b('note').value = ' ';
  b('save').click();
  await tick();
  assert.equal(rows.size, 1);
  assert.deepEqual(rows.get(id), {id, log_date:'2026-12-20', log_time:'19:03:00', bristol_type:null, note:null});
  assert.equal(n('date').value, '2026-12-20');
  n('next').click();
  await tick();
  assert.equal(b('list').childElementCount, 0);
  n('prev').click();
  await tick();
  assert.match(b('list').textContent, /19:03/);
  w.confirm = () => false;
  b('delete').click();
  assert.equal(rows.size, 1);
  w.confirm = () => true;
  b('delete').click();
  await tick();
  assert.deepEqual(calls.find(c => c.name === 'delete_my_bowel_entry').args, {p_id:id});
  assert.equal(rows.size, 0);
  assert.match(b('counts').textContent, /0 entries · 0 in 7 days · 0 in 30 days/);
});

test('Only selected-day entries and its trailing counts render despite out-of-order responses', async t => {
  let finish;
  const {b, n} = await fixture(t, (name, {p_date}) => {
    if (name !== 'get_my_bowel_day') return;
    if (p_date === today) return new Promise(resolve => { finish = resolve; });
    return {data:{items:[{id:'TEST', log_date:p_date, log_time:'07:00:00'}], count_7:9, count_30:31}};
  });
  n('prev').click();
  await tick();
  finish({data:{items:[{id:'earlier', log_date:today, log_time:'11:00:00', note:'PRIVATE'}], count_7:2, count_30:4}});
  await tick();
  assert.match(b('counts').textContent, /1 entry · 9 in 7 days · 31 in 30 days/);
  assert.match(b('list').textContent, /07:00/);
  assert.doesNotMatch(b('list').textContent, /PRIVATE/);
});

test('Unconfirmed writes require a read before retry, and denied reads leave food and water usable', async t => {
  let denied = false;
  const {b, n, calls} = await fixture(t, name => {
    if (name === 'save_my_bowel_entry') return Promise.reject(Error('network'));
    if (name === 'get_my_bowel_day' && denied) return {error:{code:'42501'}};
  });
  b('now').click();
  await tick();
  assert.match(b('status').textContent, /unconfirmed/);
  b('now').click();
  assert.equal(calls.filter(c => c.name === 'save_my_bowel_entry').length, 1);
  denied = true;
  b('retry').click();
  await tick();
  assert.equal(b('actions').hidden, true);
  assert.equal(b('counts').textContent, '');
  assert.equal(n('add-water').disabled, false);
  assert.equal(n('search').disabled, false);
  denied = false;
  b('retry').click();
  await tick();
  assert.equal(b('actions').hidden, false);
});

test('Account disposal clears the open editor and invalidates outstanding work', async t => {
  let finish;
  const {b, root, dispose, calls} = await fixture(t, name => {
    if (name === 'save_my_bowel_entry') return new Promise(resolve => { finish = resolve; });
  });
  b('details').click();
  const field = b('note');
  field.value = 'TEST private note';
  b('save').click();
  dispose();
  finish({data:'TEST'});
  await tick();
  assert.equal(field.value, '');
  assert.equal(root.childElementCount, 0);
  assert.equal(calls.filter(c => c.name === 'get_my_bowel_day').length, 1);
});
