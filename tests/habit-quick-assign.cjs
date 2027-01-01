'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { JSDOM } = require('jsdom');

const source = file => readFileSync(resolve(__dirname, '../portal', file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const member = (contact_id, member_name) => ({contact_id, member_name, program_code:'demo', program_name:'Demo'});
const targets = [member('a', 'Aster'), member('b', 'River'), member('b', 'River'), member('c', 'River')];

async function library(t, options = {}) {
  const dom = new JSDOM(source('index.html'), {url:'https://example.invalid/portal/',runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window, d = w.document;
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const get = key => d.getElementById('habit-assign' + (key ? '-' + key : ''));
  const calls = [];
  const db = {
    from(table) {
      const query = {
        order:() => query, eq:() => query, select:() => query,
        then:ok => ok({data:table === 'standard_habits' ? [{id:'walk',title:'Walk',instructions:'Go outside.'}] : []})
      };
      return query;
    },
    async rpc(name, args) {
      if (name === 'habit_assignment_targets') return options.roster || {data:targets};
      calls.push({name, ...JSON.parse(JSON.stringify(args))});
      return options.assign ? options.assign(args, calls.length) : {data:args.p_expected.length};
    }
  };
  w.RA_PORTAL = {
    authClient:db, currentUserId:() => 'staff', hasPermission:name => name !== options.denied,
    showStatus:(node,message) => { node.textContent = message; },
    titleCase:value => value, captureStaffSession:() => 'session', isStaffSessionCurrent:() => !options.revoked
  };
  w.eval(source('portal-programs.js'));
  await tick();
  d.querySelector('[data-program-content="habits"]').click();
  const buttons = d.querySelectorAll('#program-content-list button');
  const button = Array.from(buttons).find(b => b.textContent === 'Assign habit');
  if (!options.denied) {
    button.click();
    await tick();
    assert.equal(get().open,true);
  }
  const pick = id => get('options').querySelector('input[value="' + id + '"]').click();
  function change(key, value) {
    get(key).value = value;
    get(key).dispatchEvent(new w.Event(key === 'search' ? 'input' : 'change'));
  }
  return {w,d,get,calls,pick,change,button};
}

test('search across a deduplicated roster, assign only checked clients, report existing habits', async t => {
  const {get, pick, change, calls, w} = await library(t, {assign:args => ({data:args.p_target === 'a' ? 0 : 1})});
  assert.equal(get('scope').value, 'clients');
  assert.equal(get('submit').disabled, true);
  assert.equal(get('options').childElementCount, 3);
  pick('a');
  change('search', 'rIvEr');
  assert.equal(get('options').firstElementChild.hidden, true);
  assert.equal(get('options').querySelectorAll('label:not([hidden])').length, 2);
  pick('c');
  assert.equal(get('roster').textContent, 'Aster, River · c');
  assert.equal(get('submit').textContent, 'Assign to 2 members');
  assert.equal(get('search').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',cancelable:true})),false);
  assert.equal(calls.length, 0);
  get('submit').click();
  get('submit').click();
  await tick();
  assert.deepEqual(calls, ['a','c'].map(id => ({
    name:'assign_habit_template', p_template_id:'walk', p_scope:'member', p_target:id, p_expected:[id]
  })));
  assert.match(get('status').textContent,/Assigned to 1 member\. Already assigned or paused for 1\./);
  assert.equal(get('submit').disabled, true);
  assert.equal(get('roster').textContent,'');
});

test('single-client and whole program assignment have distinct and exact server-checked rosters', async t => {
  const {get, pick, change, calls} = await library(t);
  pick('a');
  get('clear').click();
  assert.equal(get('submit').disabled, true);
  change('search', 'no match');
  assert.equal(get('empty').hidden,false);
  change('search', '');
  pick('c');
  get('submit').click();
  await tick();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].p_expected, ['c']);
  pick('a');
  change('scope','program');
  assert.equal(get('clients').disabled,true);
  assert.equal(get('submit').disabled, true);
  change('target','demo');
  get('submit').click();
  await tick();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], {
    name:'assign_habit_template', p_template_id:'walk', p_scope:'program', p_target:'demo', p_expected:['a','b','c']
  });
});

test('uncertain response stops a batch and retains only unconfirmed clients for retry', async t => {
  const {get, pick, calls} = await library(t, {assign:(_, n) => {
    if (n === 2) throw new Error('Response lost.');
    return {data:n === 3 ? 0 : 1};
  }});
  ['a','b','c'].forEach(pick);
  get('submit').click();
  await tick();
  assert.deepEqual(calls.map(c => c.p_target), ['a','b']);
  assert.match(get('status').textContent,/2 unconfirmed/);
  assert.equal(get('roster').textContent,'River · b, River · c');
  get('submit').click();
  await tick();
  assert.deepEqual(calls.map(c => c.p_target), ['a','b','b','c']);
  assert.match(get('status').textContent,/Assigned to 1 member\. Already assigned or paused for 1\./);
});

test('a staff reset wipes names and halts a batch before any more writes', async t => {
  let resolve;
  const {get, pick, calls, d, w} = await library(t, {assign:() => new Promise(done => { resolve = done; })});
  pick('a'); pick('b');
  get('submit').click();
  assert.equal(get('clients').disabled,true);
  d.dispatchEvent(new w.Event('ra:staff-access-reset'));
  resolve({data:1});
  await tick();
  assert.equal(calls.length,1);
  assert.equal(get().open,false);
  for (const id of ['options','roster','status']) assert.equal(get(id).textContent,'');
});

test('no button without coaching permission', async t => {
  const {button,calls} = await library(t, {denied:'coaching.manage'});
  assert.equal(button,undefined);
  assert.equal(calls.length,0);
});

test('a rejected roster never enables assignment', async t => {
  const {get,calls} = await library(t,{roster:{data:[], error:{code:'42501'}}});
  assert.match(get('status').textContent,/Unable to load members/);
  assert.equal(get('submit').disabled,true);
  assert.equal(calls.length,0);
});

test('an empty roster names the scope issue and never enables assignment', async t => {
  const {get,calls} = await library(t,{roster:{data:[]}});
  assert.match(get('status').textContent,/No matching active members/);
  assert.equal(get('submit').disabled,true);
  assert.equal(calls.length,0);
});

test('stopping a group retains the unprocessed clients and does not duplicate confirmed work', async t => {
  let resolve;
  const {get, pick, calls} = await library(t, {assign:() => new Promise(done => { resolve = done; })});
  pick('a'); pick('b');
  get('submit').click();
  get('close').click();
  resolve({data:1});
  await tick();
  assert.equal(calls.length,1);
  assert.equal(get().open,true);
  assert.match(get('status').textContent,/1 unconfirmed/);
  assert.equal(get('roster').textContent,'River · b');
});
