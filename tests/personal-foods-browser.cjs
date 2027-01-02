'use strict';
// Isolated Chromium, PGlite and synthetic member. All requests are intercepted.
// The member library, copy and snapshot writer run the unmodified migrations.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
const { nutritionDb } = require('./fixtures/nutrition-db.cjs');
const { normalize } = require('../netlify/lib/fooddata.cjs');

const root = path.resolve(__dirname, '..');
const assets = process.env.RVA_MEAL_ASSET_ROOT || root;
const evidence = process.env.RVA_MEAL_PROOF;
const origin = 'https://nutrition.example.invalid';
const member = '00000000-0000-4000-8000-000000000001';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { foods } = require('./fixtures/usda-foods.json');
const apple = normalize(foods.find(f => f.fdcId === 1750340));
const banana = normalize(foods.find(f => f.fdcId === 173944));
const apples = [{ ...apple, id: 'usda:1750340', serving_unit: 'g', serving_size: 100, grams_per_serving: 100 }];

// Mirror the deployed day read shape over the actual persisted rows.
async function day(db, date) {
  const { rows: items } = await db.query(`
    select id, source='member' as can_remove, custom_label as label, meal_slot, quantity::float, serving_quantity::float,
           serving_unit, nutrient_snapshot as nutrients, note
    from public.nutrition_diary_items where contact_id = auth.uid() and log_date = $1
    order by meal_slot`, [date]);
  const { rows: targets } = await db.query(`
    select nutrient_key, name, category, unit from public.nutrition_nutrient_catalog
    where active order by sort_order`);
  const totals = {};
  for (const item of items) {
    for (const [key, value] of Object.entries(item.nutrients)) totals[key] = (totals[key] || 0) + value;
  }
  return { date, items, targets, totals };
}

async function rpc(db, name, args = {}) {
  switch (name) {
    case 'get_my_client_nutrition_contact': return member;
    case 'get_my_diary_highlights': return [];
    case 'get_my_bowel_day': return { items: [], count_7: 0, count_30: 0 };
    case 'get_my_client_nutrition':
      return { day: await day(db, args.p_log_date), sources: { foods: [], recipes: [] }, trends: [] };
    case 'lookup_my_nutrition_barcode': return null;
    case 'search_my_nutrition_foods': return [];
    case 'search_my_usda_foods': return /apple/i.test(args.p_query) ? apples : [];
  }
  const params = {
    edit_my_diary_entry: ['p_id','p_date','p_previous_quantity','p_previous_slot','p_previous_note','p_quantity','p_slot','p_note'],
    get_my_nutrition_library: [], get_my_meal_templates: [],
    browse_my_usda_foods: ['p_query','p_terms','p_offset'],
    save_my_personal_food: ['p_request_id', 'p_food'],
    save_my_meal_template: ['p_meal_slot', 'p_source_type', 'p_source_id', 'p_quantity', 'p_note',
      'p_weekdays', 'p_label', 'p_nutrients'],
    log_my_meal_template: ['p_template_id', 'p_log_date', 'p_request_id'],
    copy_my_nutrition_day: ['p_request_id', 'p_from', 'p_to', 'p_meal_slot'],
    log_my_client_nutrition_snapshot: ['p_request_id', 'p_log_date', 'p_meal_slot', 'p_label',
      'p_quantity', 'p_nutrients', 'p_basis', 'p_note'],
  };
  assert.ok(Object.hasOwn(params, name), name);
  const values = params[name].map(key => key === 'p_food' || key === 'p_nutrients' ? JSON.stringify(args[key]) : args[key]);
  return db.transaction(async tx => {
    await tx.exec('set local role authenticated');
    const placeholders = values.map((_, i) => '$' + (i + 1)).join(',');
    const { rows } = await tx.query(`select public.${name}(${placeholders}) as result`, values);
    return rows[0].result;
  });
}

async function open(browser, db, width) {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 1000 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const writes = [];
  await page.exposeFunction('fixtureRpc', async (name, args) => {
    if (/^(log|save)_/.test(name)) writes.push(name);
    try { return await rpc(db, name, args); }
    catch (error) { errors.push(error.message); throw error; }
  });
  await page.addInitScript(id => {
    const user = { id };
    window.RVA_ENV = { supabaseUrl: location.origin, supabaseKey: 'fixture' };
    window.supabase = { createClient: () => ({
      auth: {
        getUser: async () => ({ data: { user } }), onAuthStateChange() {},
        getSession: async () => ({ data: { session: { user, access_token: 'synthetic' } } }),
      },
      rpc: async (name, args) => ({ data: await window.fixtureRpc(name, args) }),
    }) };
  }, member);
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname === 'cdn.jsdelivr.net' || ['/runtime-config.js', '/js/environment.js'].includes(url.pathname)) {
      return route.fulfill({ contentType: 'application/javascript', body: '' });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/.netlify/functions/member-food-lookup') {
      return route.fulfill({ json: { foods: /apple/i.test(request.postDataJSON().query) ? apples : [] } });
    }
    if (url.pathname === '/.netlify/functions/meal-photo-analysis') return route.fulfill({ json: { available: false } });
    const asset = url.pathname.replace(/\/$/, '/index.html');
    if (asset !== '/js/diary-preferences.js' && !/^\/(member|assets|css)\/[\w/-]+\.(html|js|css|woff2|png)$/.test(asset)) return route.abort();
    const file = path.join(assets, asset);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.goto(origin + '/member/nutrition/?date=2026-12-15');
  return { page, errors, writes };
}

async function walkthrough(browser, db, width) {
  const { page, errors } = await open(browser, db, width);
  const field = name => page.locator(`[data-personal="${name}"]`);
  const diary = name => page.locator(`[data-nutrition="${name}"]`);
  const submit = form => form.locator('[type=submit]').click();
  async function tools() {
    const panel=diary('more-tools');
    await panel.waitFor();
    if(!await panel.evaluate(el=>el.open)) await panel.locator(':scope > summary').click();
  }
  async function show(group) {
    await tools();
    await field('library').locator(':scope > summary').click();
    await field('lists').getByText(group).click();
  }
  async function check(node, name) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    if (evidence) {
      await node.evaluate(n => n.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await node.screenshot({ path: path.join(evidence, name + '-' + width + '.png') });
    }
  }
  try {
    await tools();
    await field('new-food').waitFor();
    await diary('barcode').fill('036000291452');
    await submit(diary('barcode-form'));
    await diary('results').getByText('Create custom food from label').click();
    const label = field('label-form');
    await label.waitFor();
    assert.equal(await field('amounts').locator('input').count(), 102);
    assert.equal(await field('amounts').locator('[name=taurine_g]').count(), 1);
    assert.equal(await label.locator('[name=barcode]').inputValue(), '036000291452');
    // Exercise an isolated GTIN miss using only recorded values from USDA 173944.
    const { energy_kcal, protein_g, lactose_g } = banana.nutrition;
    for (const [key, value] of Object.entries({ label: 'Banana', grams: 100,
      description: 'USDA #173944', energy_kcal, protein_g, lactose_g })) {
      await label.locator(`[name="${key}"]`).fill(String(value));
    }
    await field('amounts').evaluate(n => { n.scrollTop = 0; });
    await check(label, 'label');
    await submit(label);
    await label.waitFor({ state: 'hidden' });
    await field('new-recipe').waitFor();
    await diary('barcode').fill('00036000291452');
    await submit(diary('barcode-form'));
    await diary('manual-label').waitFor();
    assert.equal(await diary('manual-label').inputValue(), 'Banana');
    await field('new-recipe').click();
    const recipe = field('recipe-form');
    await recipe.locator('[name=title]').fill('Fruit salad');
    await recipe.locator('[name=yield]').fill('2');
    for (const term of ['Banana', 'Apple']) {
      await field('ingredient-search').locator('input').fill(term);
      await submit(field('ingredient-search'));
      await field('matches').locator('button').first().click();
    }
    const fruit = field('ingredients').locator('fieldset').last();
    await fruit.locator('select').selectOption({ label: 'Grams' });
    await fruit.locator('input').fill('150');
    assert.match(await field('summary').innerText(), /88\.152295/);
    assert.equal((await day(db, '2026-12-15')).items.length, 0);
    await check(recipe, 'recipe');
    await submit(recipe);
    await recipe.waitFor({ state: 'hidden' });
    await show(/^My foods and recipes/);
    const bowl = field('lists').locator('article:visible').filter({ hasText: 'Fruit salad' });
    await bowl.getByText('Quick add').click();
    await diary('diary-list').getByText('Fruit salad').waitFor();
    await page.reload();
    await show(/^Recent \(/);
    await field('lists').locator('article:visible').getByText('Favorite', { exact: true }).click();
    await field('library').locator('details').filter({ hasText: 'Favorites (1)' }).waitFor({ state: 'attached' });
    await show(/^Favorites \(/);
    await field('slot').selectOption('lunch');
    await field('lists').locator('article:visible').getByText('Quick add').click();
    await diary('diary-list').getByText('Lunch').waitFor();

    for (const [date, meal] of [['2026-12-16', 'breakfast'], ['2026-12-17', '']]) {
      await diary('next').click();
      await field('copy').click();
      const copy = field('copy-form');
      await copy.locator('[name=from]').fill('2026-12-15');
      await copy.locator('[name=slot]').selectOption(meal);
      await submit(copy);
      await diary('diary-list').getByText('Fruit salad').first().waitFor();
      const rows = (await day(db, date)).items;
      assert.deepEqual(rows.map(row => row.meal_slot), meal ? ['breakfast'] : ['breakfast', 'lunch']);
      assert.equal(rows[0].nutrients.energy_kcal, 88.152295);
      assert.equal(rows[0].nutrients.protein_g, 0.656328);
      assert.equal(rows[0].nutrients.lactose_g, 0);
      assert.equal(rows[0].nutrients.water_g, undefined);
    }
    await check(diary('diary-list'), 'copied');
    // A repeatable personal recipe must keep its serving basis, even with a known gram weight.
    await show(/^My foods and recipes/);
    await bowl.getByText('Adjust portion').click();
    await diary('quantity').fill('1.5');
    await diary('mode').selectOption('fixed');
    await submit(diary('log-form'));
    await diary('saved-list').getByText('Fruit salad').waitFor();
    assert.equal((await day(db, '2026-12-17')).items.length, 2);
    await diary('next').click();
    await diary('saved-list').getByText('Add to diary').click();
    await diary('diary-list').getByText('Fruit salad').waitFor();
    const { items: [saved] } = await day(db, '2026-12-18');
    assert.equal(saved.quantity, 1.5);
    assert.equal(saved.serving_quantity, 1);
    assert.equal(saved.serving_unit, 'serving');
    assert.equal(saved.nutrients.protein_g, 0.984492);

    // The member's recipe makes two servings. Log one whole serving, then
    // expand a second serving into its two measured ingredients in Lunch 2.
    await diary('next').click();
    await field('new-recipe').waitFor();
    await page.locator('[data-hot=meal]').click();
    await diary('meal-select').selectOption('dinner');
    await diary('meal-picker').locator('[data-meal-recipe]').click();
    await diary('diary-list').getByText('Fruit salad',{exact:true}).waitFor();
    await diary('add-type').click();
    await diary('type-name').fill('Lunch 2');
    await diary('type-slot').selectOption('lunch');
    await submit(diary('type-form'));
    await page.getByRole('button',{name:'Add to Lunch 2',exact:true}).click();
    await check(diary('meal-picker'),'meal-picker');
    await diary('meal-picker').getByRole('button',{name:'Add all ingredients'}).click();
    await diary('diary-list').getByText('Lunch 2',{exact:true}).waitFor();
    const logged = await day(db,'2026-12-19');
    assert.equal(logged.items.length,3);
    const dinner = logged.items.find(row=>row.meal_slot==='dinner');
    const parts = logged.items.filter(row=>row.meal_slot==='lunch');
    assert.equal(dinner.label,'Fruit salad');
    assert.equal(dinner.nutrients.energy_kcal,88.152295);
    assert.deepEqual(parts.map(row=>row.quantity).sort(),[0.5,0.75]);
    assert.ok(parts.every(row=>row.note.startsWith('Meal · Lunch 2\nRecipe · Fruit salad\n')));
    assert.equal(Number(parts.reduce((total,row)=>total+row.nutrients.energy_kcal,0).toFixed(6)),dinner.nutrients.energy_kcal);
    await check(diary('diary-list'),'meal-ingredients');
    await page.goto(origin + '/member/nutrition/?date=2026-12-19');
    await diary('diary-list').getByText('Lunch 2',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Add to Lunch 2',exact:true}).waitFor();
    assert.deepEqual(errors, []);
    console.log(width, 'px · private label, recipe, quick add, recent, favorite, meal and day copy, repeatable template passed');
  } catch (error) {
    console.error(errors, await page.locator('body').innerText().then(text => text.slice(0, 1500)));
    throw error;
  } finally { await page.close(); }
}

test('the diary saves, retrieves and copies personal foods on mobile and desktop', async t => {
  const db = await nutritionDb({ fullCatalog: true });
  t.after(() => db.close());
  await db.exec(read('supabase/environment-migrations/client-nutrition/20261216001540_member_personal_foods.sql'));
  await db.exec(read('supabase/environment-migrations/client-nutrition/20261216002220_member_nutrition_taurine.sql'));
  await db.exec('alter table public.nutrition_diary_items add column updated_at timestamptz');
  await db.exec(read('supabase/environment-migrations/client-nutrition/20261231233000_diary_edit_history.sql'));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  t.after(() => browser.close());
  for (const width of [390, 1440]) {
    await db.exec('truncate nutrition_diary_items, private.member_personal_foods, private.member_nutrition_copies, private.member_saved_meals');
    await walkthrough(browser, db, width);
  }
});

test('full-page search finds USDA names and brands, filters and repeats a private saved lunch', async t => {
  const db = await nutritionDb({ fullCatalog: true });
  t.after(() => db.close());
  await db.exec(read('supabase/environment-migrations/client-nutrition/20261216001540_member_personal_foods.sql'));
  await db.exec(read('supabase/migrations/20261216001235_usda_reference_foods.sql'));
  await db.exec(read('supabase/migrations/20261228004839_member_food_browse.sql'));
  await db.query('select public.import_usda_foods($1::jsonb)', [JSON.stringify(foods.map(normalize))]);
  await db.exec('alter table public.nutrition_diary_items add column updated_at timestamptz');
  await db.exec(read('supabase/environment-migrations/client-nutrition/20261231233000_diary_edit_history.sql'));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  t.after(() => browser.close());
  for (const width of [320, 390, 1440]) {
    await db.exec('truncate nutrition_diary_items, private.member_saved_meals, private.member_personal_foods');
    const { page, errors } = await open(browser, db, width);
    const search = page.locator('.rvan-food-browser');
    const term = search.locator('input[type=search]');
    const results = search.locator('[data-food=results]');
    const diary = key => page.locator('[data-nutrition="' + key + '"]');
    const meal = diary('quick-slots').locator('[value=lunch]');
    const filter = name => search.locator('[data-food=filter]').selectOption(name);
    const proof = async name => {
      if (evidence) await page.screenshot({ path: path.join(evidence, name + '-' + width + '.png') });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    };
    try {
      await meal.click();
      await diary('save-slot').click();
      await term.fill('Fuji');
      await term.press('Enter');
      await results.getByText(/Apples, fuji/i).waitFor();
      assert.equal(await search.locator('[data-food=slot]').inputValue(),'lunch');
      assert.equal(await search.locator('[data-food=categories] button').count(),18);
      await results.locator('article button:last-child').first().click();
      await search.locator('[data-food=commit]').click();
      await diary('quick-items').getByText(/Apples, fuji/i).waitFor();
      assert.equal((await day(db, '2026-12-15')).items.length, 0);
      await page.reload();
      await meal.click();
      await proof('quick-add');
      await diary('quick-items').getByText(/Apples, fuji/i).click();
      await diary('diary-list').getByText(/Apples, fuji/i).waitFor();
      await diary('browse').click();
      assert.equal(new URL(page.url()).hash, '#food-search');
      await page.goBack();
      await search.waitFor({ state: 'hidden' });
      await page.locator('#nutrition-open-search').click();
      await results.getByText(/Apples, fuji/i).waitFor();
      await filter('Processed');
      await results.getByText(/Bread, white/).waitFor();
      await filter('Vegetables & Fruits');
      await results.getByText(/Bananas, raw/).waitFor();
      assert.equal(await results.getByText(/Bread, white/).count(),0);
      await term.fill('Treecrisp');
      await term.press('Enter');
      const brand = results.locator('[data-fdc-id="454004"]');
      await brand.getByText(/TREECRISP 2 GO/).waitFor();
      await proof('search-brand');
      assert.ok(await search.evaluate(n => n.clientWidth >= innerWidth - 20 && n.scrollWidth === n.clientWidth && n.clientHeight === innerHeight));
      await brand.locator('button:last-child').click();
      await diary('diary-list').getByText(/TREECRISP 2 GO/).waitFor();
      await page.reload();
      await diary('diary-list').getByText(/TREECRISP 2 GO/).waitFor();
      const entries = (await day(db, '2026-12-15')).items;
      assert.deepEqual(entries.map(row => [row.meal_slot, row.serving_quantity, row.quantity]), [['lunch',100,1],['lunch',100,1]]);
      assert.deepEqual(entries.map(row => row.note).sort(), ['USDA FDC #1750340','USDA FDC #454004']);
      await diary('more-tools').locator(':scope > summary').click();
      await page.locator('[data-personal=library] > summary').click();
      await page.locator('[data-personal=lists]').getByText(/^Recent \(/).click();
      await page.locator('[data-personal=lists] article:visible').getByText('Favorite',{exact:true}).first().click();
      await page.locator('[data-personal=library]').getByText('Favorites (1)').waitFor({state:'attached'});
      await diary('browse').click();
      await filter('Favorites');
      assert.equal(await results.locator('article').count(),1);
      await search.locator('[data-food=close]').click();
      const entry=diary('diary-list').locator('[data-entry-id]').filter({hasText:/TREECRISP 2 GO/});
      await entry.locator('summary').first().click();
      await entry.locator('.rvan-nutrient-list').waitFor();
      await entry.locator('input[type=number]').fill('1.5');
      await entry.getByText('Save changes').click();
      await diary('diary-status').getByText('Entry updated.').waitFor();
      await page.reload();
      await entry.getByText(/1.5 ×/).waitFor();
      await proof('updated-serving');
      assert.deepEqual(errors, []);
    } catch (error) {
      console.error(width, errors, await search.innerText().then(text => text.slice(0, 900)));
      throw error;
    } finally { await page.close(); }
  }
});

test('cream of tartar stays relevant with organic, with and without an explicit match', async t=>{
  const db=await nutritionDb({fullCatalog:true});
  t.after(()=>db.close());
  for(const file of [
    'supabase/environment-migrations/client-nutrition/20261216001540_member_personal_foods.sql',
    'supabase/migrations/20261216001235_usda_reference_foods.sql',
    'supabase/migrations/20261228004839_member_food_browse.sql',
  ]) await db.exec(read(file));
  // Synthetic names and measurements exercise the real PostgreSQL search.
  const add=async(fdcId,description)=>{
    const food=normalize({fdcId,description,dataType:'Branded',
      foodNutrients:[{nutrient:{id:1092,unitName:'mg'},amount:1}]});
    await db.query('select public.import_usda_foods($1::jsonb)',[JSON.stringify([food])]);
  };
  await add(901,'Cream of tartar');
  await add(902,'Baking ingredients, cream of tartar');
  await add(903,'Organic sour cream with tartar sauce');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  t.after(()=>browser.close());
  const {page,errors}=await open(browser,db,390);
  await page.locator('[data-hot=food]').click();
  const dialog=page.locator('.rvan-food-browser');
  const term=dialog.locator('input[type=search]');
  async function run(query){
    await term.fill(query);
    await term.press('Enter');
    const hits=dialog.locator('[data-food=results] article');
    await hits.first().waitFor();
    return hits.evaluateAll(rows=>rows.map(row=>row.dataset.fdcId));
  }
  const base=await run('cream of tartar');
  const described=await run('organic cream of tartar');
  console.log('Synthetic USDA matches', {base,described});
  assert.deepEqual(base,['901','902']);
  assert.deepEqual(described,base);
  assert.match(await dialog.locator('[role=status]').innerText(),/organic status not confirmed/i);
  await add(904,'Organic cream of tartar');
  assert.deepEqual(await run('cream of tartar'),['901','904','902']);
  assert.deepEqual(await run('organic cream of tartar'),['904']);
  assert.doesNotMatch(await dialog.locator('[role=status]').innerText(),/not confirmed/i);
  assert.deepEqual(errors,[]);
});
test('review multiple foods, log once, save for later and reuse the same meal', async t => {
  const db = await nutritionDb({ fullCatalog: true });
  t.after(() => db.close());
  await db.exec(read('supabase/environment-migrations/client-nutrition/20261216001540_member_personal_foods.sql'));
  await db.exec(read('supabase/migrations/20261216001235_usda_reference_foods.sql'));
  await db.exec(read('supabase/migrations/20261228004839_member_food_browse.sql'));
  await db.query('select public.import_usda_foods($1::jsonb)', [JSON.stringify(foods.map(normalize))]);
  await db.exec('alter table public.nutrition_diary_items add column updated_at timestamptz');
  await db.exec(read('supabase/environment-migrations/client-nutrition/20261231233000_diary_edit_history.sql'));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  t.after(() => browser.close());
  for (const width of [320, 1440]) {
    await db.exec('truncate nutrition_diary_items, private.member_saved_meals');
    const { page, errors, writes } = await open(browser, db, width);
    const field = key => page.locator('[data-nutrition=' + key + ']');
    const get = key => page.locator('[data-food=' + key + ']');
    const readDay = () => day(db, '2026-12-15');
    const add = async (query, id) => {
      const term = page.locator('.rvan-food-browser input[type=search]');
      await term.fill(query);
      await term.press('Enter');
      await get('results').locator('[data-fdc-id="' + id + '"] button:last-child').click();
      assert.ok(await get('review').isVisible());
    };
    try {
      for (const save of [false, true]) {
        if (save) {
          await field('quick-slots').locator('[value=lunch]').click();
          await field('save-slot').click();
        } else {
          await page.locator('[data-meal-add=lunch]').click();
          await field('build-meal').click();
        }
        assert.equal(await get('slot').inputValue(),'lunch');
        await add('Fuji',1750340);
        await add('Gala',1750341);
        await get('lines').getByRole('button',{name:/Remove.*gala/i}).click();
        await add('Bananas',173944);
        const portions = get('lines').locator('input');
        assert.equal(await portions.count(),2);
        await portions.first().fill('0');
        assert.ok(await get('commit').isDisabled());
        await portions.first().fill('1.5');
        await get('name').fill('Fruit bowl');
        assert.match(await get('total').innerText(),/176.3 kcal.*1.31 g protein/);
        assert.equal(await get('review').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
        assert.equal(writes.length,save ? 1 : 0);
        if (evidence) await get('review').screenshot({path:path.join(evidence,'meal-'+width+'.png')});
        await get('commit').evaluate(btn=>{btn.click();btn.click();});
        await field(save ? 'quick-items':'diary-list').getByText(/Fruit bowl/).waitFor();
        assert.equal((await readDay()).items.length,1);
        await page.reload();
        await field('diary-list').getByText(/Fruit bowl/).waitFor();
      }
      await field('quick-slots').locator('[value=lunch]').click();
      await field('quick-items').getByText(/Fruit bowl/).click();
      await field('diary-list').getByText(/Fruit bowl/).nth(1).waitFor();
      const {items,totals} = await readDay();
      assert.deepEqual(writes,['log_my_client_nutrition_snapshot','save_my_meal_template','log_my_meal_template']);
      assert.equal(items.length,2);
      for (const item of items) {
        assert.equal(item.meal_slot,'lunch');
        assert.equal(item.quantity,1);
        assert.match(item.note,/150 g Apples.*100 g Bananas/i);
        assert.equal(item.nutrients.energy_kcal,176.30459);
        assert.equal(item.nutrients.protein_g,1.312656);
      }
      assert.deepEqual(items[0].nutrients,items[1].nutrients);
      assert.equal(totals.energy_kcal,352.60918);
      assert.deepEqual(errors,[]);
    } finally { await page.close(); }
  }
});

test('food categories stay compact on phones and wrap on desktop', async t => {
  const db = await nutritionDb({ fullCatalog: true });
  t.after(() => db.close());
  await db.exec(read('supabase/environment-migrations/client-nutrition/20261216001540_member_personal_foods.sql'));
  await db.exec(read('supabase/migrations/20261216001235_usda_reference_foods.sql'));
  await db.exec(read('supabase/migrations/20261228004839_member_food_browse.sql'));
  await db.query('select public.import_usda_foods($1::jsonb)', [JSON.stringify(foods.map(normalize))]);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  t.after(() => browser.close());
  const { page, errors } = await open(browser, db, 390);
  await page.locator('[data-hot=food]').click();
  const dialog = page.locator('.rvan-food-browser');
  const categories = dialog.locator('[data-food=categories]');
  const filter = dialog.locator('[data-food=filter]');
  const summary = dialog.locator('summary');
  const result = dialog.locator('[data-food=results] article').first();
  await filter.selectOption('Vegetables & Fruits');
  await result.waitFor();
  const names = await categories.locator('button').allTextContents();
  assert.equal(names.length,18);
  assert.deepEqual(await filter.locator('option').allTextContents(), names);
  for (const [width,height] of [[320,640],[390,844],[480,850],[1440,900]]) {
    await page.setViewportSize({width,height});
    await dialog.evaluate(n => n.scrollTop = 0);
    await page.mouse.move(0,0);
    const closed = (await result.boundingBox()).y;
    if (evidence) await page.screenshot({path:path.join(evidence,'closed-'+width+'.png')});
    await summary.click();
    const expanded = (await result.boundingBox()).y;
    const strip = await categories.evaluate(n=>({
      rows:new Set(Array.from(n.children,b=>b.offsetTop)).size,
      overflow:n.scrollWidth > n.clientWidth,
      height:n.offsetHeight
    }));
    console.log({width,closed,expanded,...strip});
    if (evidence) await page.screenshot({path:path.join(evidence,'expanded-'+width+'.png')});
    assert.ok(await dialog.evaluate(n=>n.scrollWidth === n.clientWidth));
    if (width <= 480) {
      assert.equal(strip.rows,1);
      assert.ok(strip.overflow && strip.height <= 64);
      assert.ok(expanded < height);
    } else {
      assert.ok(strip.rows > 1 && !strip.overflow);
    }
    await summary.click();
  }
  await page.setViewportSize({width:390,height:844});
  await summary.click();
  await categories.locator('button').last().click();
  assert.equal(await filter.inputValue(),names.at(-1));
  await filter.selectOption('Supplements');
  await dialog.locator('[data-food=brand]').waitFor();
  assert.ok(await dialog.evaluate(n=>n.scrollWidth === n.clientWidth));
  assert.deepEqual(errors,[]);
});
