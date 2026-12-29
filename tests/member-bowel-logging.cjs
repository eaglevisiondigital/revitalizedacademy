'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '../member', file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const today = '2026-12-21';

const logRoute = 'progress/?section=program&action=bowel';
const recipe = {id:'13131313-0000-4111-9111-555555555555', title:'Berry yogurt bowl', meal_type:'breakfast'};

async function fixture(t, intercept = () => undefined, route = logRoute) {
  const url = new URL(route, 'https://test.invalid/member/');
  const dom = new JSDOM(read(url.pathname.slice('/member/'.length) + 'index.html'), {runScripts:'outside-only', url});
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
  let authChange, clients = 0;
  const client = {
    auth: {
      getUser: async () => ({data:{user:{id:'member'}}}),
      onAuthStateChange(handler) { authChange = handler; },
    },
    from: () => ({
      select() { return this; }, eq() { return this; }, in() { return this; },
      not() { return this; }, order() { return this; }, limit: () => ({data:[]}),
      maybeSingle: () => ({data:{contact_id:'member'}}),
    }),
    async rpc(name, args = {}) {
      calls.push({name, args: structuredClone(args)});
      const response = intercept(name, args);
      if (response) return response;
      switch (name) {
        case 'member_paid_access_allowed': return {data:true};
        case 'get_my_client_progress': return {data:{weight:[], habits:[]}};
        case 'get_my_progress_measurement_fields':
        case 'get_my_client_workout_progress':
        case 'get_my_weekly_progress_checkin': return {data:null};
        case 'get_my_client_nutrition_contact': return {data:'member'};
        case 'get_my_client_recipes': return {data:[recipe]};
        case 'get_my_client_recipe': return {data:{...recipe, instructions:'Add the berries.'}};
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
    },
  };
  w.RVA_ENV = {};
  w.supabase = {createClient() { clients++; return client; }};
  w.HTMLDialogElement.prototype.show = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const root = w.document.querySelector('main');
  const b = name => root.querySelector(`[data-bowel="${name}"]`);
  const n = name => root.querySelector(`[data-nutrition="${name}"]`);
  for (const script of w.document.querySelectorAll('script[src^="/member/"]')) {
    const filename = new URL(script.src).pathname.slice('/member/'.length);
    if (['navigation/member-dock.js','nutrition/bowel-logging.js','progress/progress.js','progress/page.js',
      'nutrition/diary.js','nutrition/nutrition.js','member-recipes.js'].includes(filename)) w.eval(read(filename));
  }
  await tick();
  assert.equal(clients, 1);
  return {w, b, n, rows, calls, root, dispose:() => authChange('SIGNED_OUT'), midnight};
}

test('Midnight preserves a bowel draft and saves it to the original diary date before showing Today', async t => {
  const {w, b, midnight, rows} = await fixture(t);
  b('details').click();
  b('note').value = 'Test note';
  b('note').dispatchEvent(new w.Event('input', {bubbles:true}));
  await midnight();
  assert.equal(b('date').value, today);
  assert.equal(b('time').value, '23:58');
  assert.equal(b('note').value, 'Test note');
  assert.equal(b('day').value, today);
  b('save').click();
  await tick();
  assert.equal(rows.size, 1);
  assert.equal([...rows.values()][0].log_date, today);
  assert.equal(b('day').value, '2026-12-22');
  assert.equal(b('list').childElementCount, 0);
  b('prev').click();
  await tick();
  assert.match(b('list').textContent, /23:58.*Test note/);
});

test('An in-flight one-tap log keeps its original timestamp and advances only after confirmation', async t => {
  let finish;
  const {b, midnight, calls} = await fixture(t, name => {
    if (name === 'save_my_bowel_entry') return new Promise(resolve => { finish = resolve; });
  });
  b('now').click();
  await midnight();
  assert.equal(b('day').value, today);
  assert.equal(b('prev').closest('.rva-bowel-log').inert, true);
  finish({data:'TEST'});
  await tick();
  assert(!b('prev').closest('.rva-bowel-log').inert);
  assert.equal(b('day').value, '2026-12-22');
  const saves = calls.filter(c => c.name === 'save_my_bowel_entry');
  assert.equal(saves.length, 1);
  assert.equal(saves[0].args.p_date, today);
  assert.equal(saves[0].args.p_time, '23:58');
  assert.deepEqual(calls.filter(c => c.name === 'get_my_bowel_day').map(c => c.args.p_date), [today, '2026-12-22']);
});

test('Nutrition keeps food and water, preserves meal drafts and never loads the bowel log', async t => {
  const {w, n, root, midnight, calls} = await fixture(t, undefined, 'nutrition/');
  assert.equal(w.document.querySelector('script[src*="bowel-logging"]'), null);
  assert.equal(root.querySelector('[data-bowel], [data-nutrition="bowel"]'), null);
  assert.doesNotMatch(root.textContent, /Bowel movements/i);
  assert.equal(n('add-water').disabled, false);
  assert.equal(n('search').disabled, false);
  n('search').value = 'Almonds';
  n('search').dispatchEvent(new w.Event('input', {bubbles:true}));
  await midnight();
  assert.equal(n('date').value, today);
  assert.equal(n('search').value, 'Almonds');
  assert.match(n('diary-status').textContent, /Choose Today/);
  n('today').click();
  await tick();
  assert.equal(n('date').value, '2026-12-22');
  assert(!calls.some(({name}) => /bowel|client_recipes/.test(name)));
});

test('Nutrition opens the recipe library with search, meal filters and detail links inside Nutrition', async t => {
  const meals = await fixture(t, undefined, 'nutrition/');
  const links = meals.root.querySelectorAll('#nutrition-views a');
  assert.deepEqual([...links].map(a => a.textContent), ['Meal Plans', 'Recipes']);
  assert.equal(links[0].getAttribute('aria-current'), 'page');
  assert.equal(links[1].getAttribute('href'), '/member/nutrition/?view=recipes');
  const {w, root, calls, dispose} = await fixture(t, undefined, links[1].href);
  assert.equal(root.querySelector('#nutrition-views').hidden, false);
  assert.equal(root.querySelector('#nutrition-views [aria-current]').textContent, 'Recipes');
  assert.equal(root.querySelector('#nutrition-views a').href, meals.w.location.href);
  assert.equal(root.querySelector('[data-nutrition="diary-card"], [data-bowel]'), null);
  assert.deepEqual(calls.map(c => c.name), ['get_my_client_recipes']);
  const list = root.querySelector('#rm-recipes-list');
  assert.match(list.textContent, /Berry yogurt bowl/);
  root.querySelector('[data-meal-type="lunch"]').click();
  assert.match(list.textContent, /No recipes match/);
  root.querySelector('[data-meal-type="breakfast"]').click();
  const search = root.querySelector('#rm-recipes-search');
  w.document.querySelector('#nutrition-open-search').click();
  assert.equal(w.document.activeElement, search);
  search.value = 'yogurt';
  search.dispatchEvent(new w.Event('input'));
  const link = list.querySelector('a');
  assert.equal(link.getAttribute('href'), '/member/nutrition/?view=recipes&recipe=' + recipe.id);
  link.click();
  await tick();
  const dialog = root.querySelector('#rm-recipe-detail-modal');
  assert.equal(dialog.open, true);
  assert.match(dialog.textContent, /Add the berries/);
  assert.equal(w.location.href, link.href);
  const returned = new Promise(resolve => w.addEventListener('popstate', resolve, {once:true}));
  root.querySelector('[data-recipe-detail-close]').click();
  await returned;
  assert.equal(w.location.href, links[1].href);
  assert.equal(dialog.open, false);
  assert.equal(search.value, 'yogurt');
  dispose();
  assert.equal(list.childElementCount, 0);
  assert.equal(root.querySelector('#nutrition-views').hidden, true);
});

test('A Nutrition recipe link cannot fetch details without recipe access', async t => {
  const {calls, root} = await fixture(t, name => name === 'get_my_client_recipes' ? {data:null} : undefined,
    'nutrition/?view=recipes&recipe=' + recipe.id);
  assert.deepEqual(calls.map(c => c.name), ['get_my_client_recipes']);
  assert.match(root.querySelector('#nutrition-access-status').textContent, /unavailable/);
  assert.equal(root.querySelector('#nutrition-views').hidden, false);
  assert.equal(root.querySelector('#rm-recipes-card').hidden, true);
  assert.equal(root.querySelector('#rm-recipe-detail-content').textContent, '');
});

test('A member without meal plans still has the route to the separately gated library', async t => {
  const {calls, root} = await fixture(t, name => name === 'get_my_client_nutrition_contact' ? {data:null} : undefined,
    'nutrition/');
  assert.deepEqual(calls.map(c => c.name), ['get_my_client_nutrition_contact']);
  assert.equal(root.querySelector('#nutrition-feature').hidden, true);
  assert.equal(root.querySelector('#nutrition-views').hidden, false);
  assert.equal(root.querySelector('#nutrition-recipes').getAttribute('href'), '/member/nutrition/?view=recipes');
});

test('One tap logs the actual local date and time once, including from a historical day', async t => {
  const {b, calls} = await fixture(t);
  b('prev').click();
  await tick();
  assert.equal(b('day').value, '2026-12-20');
  b('now').click();
  b('now').click();
  assert.equal(b('prev').closest('.rva-bowel-log').inert, true);
  await tick();
  assert.deepEqual(calls.filter(c => c.name === 'save_my_bowel_entry').map(c => c.args), [
    {p_id:null, p_date:today, p_time:'23:58', p_bristol_type:null, p_note:null},
  ]);
  assert.equal(b('day').value, today);
  assert.match(b('list').textContent, /23:58/);
  assert.doesNotMatch(b('list').textContent, /Bristol/);
  assert.match(b('counts').textContent, /1 entry · 1 in 7 days · 1 in 30 days/);
  assert(!b('prev').closest('.rva-bowel-log').inert);
});

test('Optional details are plain text, editable across days, and deleted only on confirmation', async t => {
  const {b, w, rows, calls} = await fixture(t);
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
  assert.equal(b('day').value, '2026-12-20');
  b('next').click();
  await tick();
  assert.equal(b('list').childElementCount, 0);
  b('prev').click();
  await tick();
  assert.match(b('list').textContent, /19:03/);
  b('delete').click();
  assert.match(b('list').textContent,/Delete the bowel movement at [0-9:]+ on [0-9-]+[?]/);
  const stale = b('remove');
  b('keep').dispatchEvent(new w.KeyboardEvent('keydown', {key:'Escape'}));
  assert.equal(b('remove'),null);
  stale.click();
  b('delete').click();
  b('keep').click();
  assert.equal(rows.size, 1);
  b('delete').click();
  b('remove').click();
  await tick();
  assert.deepEqual(calls.find(c => c.name === 'delete_my_bowel_entry').args, {p_id:id});
  assert.equal(rows.size, 0);
  assert.match(b('counts').textContent, /0 entries · 0 in 7 days · 0 in 30 days/);
});

test('Only selected-day entries and its trailing counts render despite out-of-order responses', async t => {
  let finish;
  const {b} = await fixture(t, (name, {p_date}) => {
    if (name !== 'get_my_bowel_day') return;
    if (p_date === today) return new Promise(resolve => { finish = resolve; });
    return {data:{items:[{id:'TEST', log_date:p_date, log_time:'07:00:00'}], count_7:9, count_30:31}};
  });
  b('prev').click();
  await tick();
  finish({data:{items:[{id:'earlier', log_date:today, log_time:'11:00:00', note:'PRIVATE'}], count_7:2, count_30:4}});
  await tick();
  assert.match(b('counts').textContent, /1 entry · 9 in 7 days · 31 in 30 days/);
  assert.match(b('list').textContent, /07:00/);
  assert.doesNotMatch(b('list').textContent, /PRIVATE/);
});

test('Unconfirmed writes require a read before retry, and denied reads hide the log', async t => {
  let denied = false;
  const {b, calls} = await fixture(t, name => {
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
  assert.equal(b('list').childElementCount, 0);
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
  assert.equal(root.querySelector('#progress-workspace').childElementCount, 0);
  assert.equal(calls.filter(c => c.name === 'get_my_bowel_day').length, 1);
});
