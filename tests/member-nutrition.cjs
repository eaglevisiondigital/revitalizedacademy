const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const source = readFileSync(path.join(__dirname, '../member/client-nutrition.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function diary(date, changes = {}) {
  return {
    day: {
      date,
      totals: { energy_kcal: 200, protein_g: 10, fat_g: 0 },
      targets: [
        { nutrient_key: 'energy_kcal', name: 'Calories', unit: 'kcal', minimum: 0, target: 2000, maximum: 2500, source: 'program' },
        { nutrient_key: 'protein_g', name: 'Protein', unit: 'g', minimum: 50, target: 100, maximum: null, source: 'coach' },
      ],
      items: [{
        id: 'own-item', label: '<img src=x>Test food', meal_slot: 'breakfast', quantity: 2,
        serving_quantity: 1, serving_unit: 'cup', note: '<script>Text only</script>',
        nutrients: { energy_kcal: 200, fat_g: 0 }, can_remove: true,
      }],
    },
    sources: {
      foods: [{ id: 'food-1', name: 'Published food', brand: 'Brand', serving_size: 2, serving_unit: 'cup', grams_per_serving: 100 }],
      recipes: [{ id: 'recipe-1', title: 'Published recipe' }],
    },
    trends: [{ date, totals: { energy_kcal: 200, protein_g: 10, fiber_g: 0, water_g: 50 } }],
    plan: { title: 'My assigned plan', notes: '<img src=x>Client note', items: [{ meal_slot: 'lunch', title: 'Planned lunch' }] },
    ...changes,
  };
}

function fixture(t, handler) {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const window = dom.window;
  const root = window.document.querySelector('main');
  const calls = [];
  const client = {
    async rpc(name, args) {
      calls.push(JSON.parse(JSON.stringify({ name, args })));
      if (handler) return handler(name, args);
      return { data: name === 'get_my_client_nutrition' ? diary(args.p_log_date) : 'written-id' };
    },
  };
  window.eval(source);
  const mount = isCurrent => window.RVAClientNutrition.mount({ root, client, isCurrent });
  return {
    root, calls, mount,
    el: id => root.querySelector(`[data-nutrition="${id}"]`),
    change: input => input.dispatchEvent(new window.Event('change')),
    submit: input => input.dispatchEvent(new window.Event('submit', { cancelable: true })),
  };
}

test('client nutrition renders actual diary, plan, trends and effective targets through the scoped snapshot', async t => {
  const { root, calls, mount, el } = fixture(t);
  assert.deepEqual(calls, []);
  mount();
  await tick();
  const date = el('date').value;
  assert.deepEqual(calls, [{ name: 'get_my_client_nutrition', args: { p_log_date: date } }]);
  assert.equal(el('summary').children.length, 6);
  assert.match(el('summary').textContent, /200 kcal/);
  assert.match(el('summary').textContent, /0 g/);
  assert.match(el('summary').textContent, /Not logged/);
  assert.match(el('targets').textContent, /Minimum: 0 kcal/);
  assert.match(el('targets').textContent, /Coach override/);
  assert.match(el('targets').textContent, /Program default/);
  assert.match(el('targets').textContent, /10% of target/);
  assert.equal(el('trends').children.length, 7);
  assert.equal([...el('trends').children].filter(day => day.textContent.includes('No entries')).length, 6);
  assert.match(el('trends').textContent, /Fiber: 0 g/);
  assert.match(el('full-profile').textContent, /Calories200 kcal/);
  assert.match(el('plan').textContent, /My assigned plan.*Client note.*Planned lunch/s);
  assert.match(el('diary-list').textContent, /<script>Text only<\/script>/);
  assert.equal(root.querySelectorAll('img, script').length, 0);
});

test('client nutrition submits one own diary entry and refreshes summaries after confirmation', async t => {
  let finish;
  const { calls, mount, el, change, submit } = fixture(t, (name, args) => {
    if (name === 'get_my_client_nutrition') return { data: diary(args.p_log_date) };
    return new Promise(resolve => { finish = resolve; });
  });
  mount();
  await tick();
  el('source').value = 'food:food-1';
  change(el('source'));
  assert.match(el('source-state').textContent, /2 cup \(100 g\)/);
  el('source').value = 'recipe:recipe-1';
  change(el('source'));
  assert.match(el('source-state').textContent, /one recipe serving/);
  el('quantity').value = '2.5';
  el('slot').value = 'lunch';
  el('note').value = '  Test note  ';
  submit(el('log-form'));
  submit(el('log-form'));
  assert(el('prev').disabled);
  assert.deepEqual(calls.slice(1), [{
    name: 'log_my_client_nutrition_item',
    args: {
      p_log_date: el('date').value, p_meal_slot: 'lunch', p_source_type: 'recipe',
      p_source_id: 'recipe-1', p_quantity: 2.5, p_note: 'Test note',
    },
  }]);
  finish({ data: 'created-id' });
  await tick();
  assert.equal(calls[2].name, 'get_my_client_nutrition');
  assert.match(el('diary-status').textContent, /Entry added to your diary/);
  assert.equal(el('note').value, '');
  assert.equal(el('quantity').value, '1');
  assert(!el('prev').disabled);
});

test('client nutrition requires a fresh read after an unconfirmed write before enabling retry', async t => {
  const { calls, mount, el, submit } = fixture(t, (name, args) => name === 'get_my_client_nutrition'
    ? { data: diary(args.p_log_date) }
    : { error: { message: 'Socket closed' } });
  mount();
  await tick();
  el('source').value = 'food:food-1';
  el('note').value = 'Draft note';
  submit(el('log-form'));
  await tick();
  assert.equal(el('summary').children.length, 0);
  assert.match(el('diary-status').textContent, /could not be confirmed/);
  assert(el('log-form').querySelector('button').disabled);
  el('retry').click();
  await tick();
  assert.deepEqual(calls.map(call => call.name), ['get_my_client_nutrition', 'log_my_client_nutrition_item', 'get_my_client_nutrition']);
  assert.equal(el('note').value, 'Draft note');
  assert(!el('log-form').querySelector('button').disabled);
});

test('client nutrition can remove a client-authored item and never exposes staff item removal', async t => {
  const { calls, mount, el } = fixture(t, (name, args) => {
    if (name !== 'get_my_client_nutrition') return { data: true };
    const result = diary(args.p_log_date);
    result.day.items.push({ ...result.day.items[0], id: 'staff-entry', label: 'Care team entry', can_remove: false });
    return { data: result };
  });
  mount();
  await tick();
  assert.equal(el('diary-list').querySelectorAll('button').length, 1);
  el('diary-list').querySelector('button').click();
  await tick();
  assert.deepEqual(calls[1], { name: 'delete_my_client_nutrition_item', args: { p_item_id: 'own-item' } });
});

test('client nutrition clears old data and ignores stale date and unmounted responses', async t => {
  const pending = [];
  const { root, mount, el, change } = fixture(t, (_name, args) => new Promise(resolve => pending.push({ args, resolve })));
  const dispose = mount();
  el('date').value = '2026-01-02';
  change(el('date'));
  const newest = diary(pending[1].args.p_log_date);
  newest.day.totals.energy_kcal = 333;
  pending[1].resolve({ data: newest });
  await tick();
  pending[0].resolve({ data: diary(pending[0].args.p_log_date) });
  await tick();
  assert.match(el('summary').textContent, /333 kcal/);
  el('next').click();
  dispose();
  pending[2].resolve({ data: diary(pending[2].args.p_log_date) });
  await tick();
  assert.equal(root.children.length, 0);
});

test('client nutrition fails closed and explains an empty catalog', async t => {
  let available = false;
  const { mount, el } = fixture(t, (_name, args) => available
    ? { data: diary(args.p_log_date, { sources: { foods: [], recipes: [] }, plan: null }) }
    : { error: { message: 'Forbidden' } });
  mount();
  await tick();
  assert.equal(el('summary').children.length, 0);
  assert.match(el('diary-status').textContent, /could not be loaded/);
  assert(el('log-form').querySelector('button').disabled);
  available = true;
  el('retry').click();
  await tick();
  assert.match(el('source-state').textContent, /No published foods or recipes/);
  assert.match(el('plan').textContent, /has not assigned a meal plan/);
  assert(el('log-form').querySelector('button').disabled);
});

test('meal plan CTA preserves the selected day on the separate summary route', async t => {
  const { mount, el, change } = fixture(t);
  mount();
  await tick();
  el('date').value = '2026-12-08';
  change(el('date'));
  await tick();
  assert.equal(el('summary-link').hidden, false);
  assert.equal(el('summary-link').getAttribute('href'), '/member/app/nutrition-summary/?date=2026-12-08');
  assert.equal(el('week-days').querySelectorAll('button').length, 7);
  assert.equal(el('week-days').querySelector('[aria-pressed="true"]').dataset.date, '2026-12-08');
});

test('separate summary reads own plan again and recalculates known values for the selected day', async t => {
  const dom = new JSDOM('<main></main>', {
    runScripts: 'outside-only', url: 'https://staging.example.invalid/member/app/nutrition-summary/?date=2026-12-08',
  });
  t.after(() => dom.window.close());
  dom.window.eval(source);
  const root = dom.window.document.querySelector('main');
  const requests = [];
  const recipes = [
    { title: 'Planned breakfast', nutrition: { energy_kcal: 180.2, fat_g: 0 } },
    { title: 'Planned lunch', nutrition: { energy_kcal: 240.5 } },
  ];
  const client = {
    async rpc(name, args) {
      requests.push([name, args.p_log_date]);
      return { data: {
        day: { date: args.p_log_date },
        plan: { title: 'Own plan', items: [
          { meal_slot: 'breakfast', recipe: recipes[0] },
          { meal_slot: 'lunch', recipe: recipes[1] },
        ] },
      } };
    },
  };
  const open = () => dom.window.RVAClientNutrition.mountSummary({ root, client, initialDate: '2026-12-08' });
  const close = open();
  await tick();
  assert.equal(root.querySelector('h1').textContent, 'Nutrition Summary');
  assert.equal(root.querySelector('time').dateTime, '2026-12-08');
  assert.equal(root.querySelector('a').getAttribute('href'), '/member/app/?date=2026-12-08#nutrition');
  assert.match(root.textContent, /420\.7 kcal/);
  assert.match(root.textContent, /Fat0 g1 of 2 planned meals have values/);
  assert.deepEqual(requests, [['get_my_client_nutrition', '2026-12-08']]);
  close();
  recipes[1].nutrition.energy_kcal = 300.1;
  open();
  await tick();
  assert.equal(requests.length, 2);
  assert.match(root.textContent, /480\.3 kcal/);
  assert.doesNotMatch(root.textContent, /420\.7 kcal/);
});

test('food database search ignores stale results and logs the selected scoped food', async t => {
  let resolveStale;
  const { calls, mount, el, submit } = fixture(t, (name, args) => {
    if (name === 'get_my_client_nutrition') return { data: diary(args.p_log_date) };
    if (name === 'log_my_client_nutrition_item') return { data: 'created' };
    if (args.p_query === 'oat') return new Promise(resolve => { resolveStale = resolve; });
    return { data: [{ id: 'search-only-food', name: 'Banana', serving_size: 1, serving_unit: 'medium' }] };
  });
  mount();
  await tick();
  el('food-query').value = 'oat';
  submit(el('food-search'));
  el('food-query').value = 'banana';
  submit(el('food-search'));
  await tick();
  resolveStale({ data: [{ id: 'stale-food', name: 'Oats' }] });
  await tick();
  assert.equal(el('food-results').textContent, 'Banana');
  el('food-results').querySelector('button').click();
  assert.equal(el('source').value, 'food:search-only-food');
  submit(el('log-form'));
  await tick();
  assert.equal(calls.find(call => call.name === 'log_my_client_nutrition_item').args.p_source_id, 'search-only-food');
});
