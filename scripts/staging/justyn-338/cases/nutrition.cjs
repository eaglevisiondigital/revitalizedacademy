const assert = require("node:assert/strict");
module.exports=async({login,shot,base})=>{
  const page=await login('member');
  const prefix='Member (Rowan Testgarden) → Home → More → Nutrition / Meal Plans';
  const field=n=>page.locator('[data-nutrition="'+n+'"]');
  const ready=async()=>page.locator('[data-nutrition="diary-card"][aria-busy="false"] [data-nutrition="add-water"]:enabled').waitFor({timeout:20000});
  const status=async(pattern)=>{
    await field('diary-status').filter({hasText:pattern}).waitFor({timeout:18000});
    await ready();
  };
  const onScreen=locator=>locator.evaluate(el=>el.scrollIntoView({block:'center'}));
  const capture=async(name,path,locator)=>{
    if(locator) await onScreen(locator);
    await shot(page,name,prefix+' → '+path);
  };
  const value=async()=>Number((await field('water-total').textContent()).split(' mL')[0].replaceAll(',',''))||0;
  if(!page.url().startsWith(base+'/member/app/')) await page.goto(base+'/member/app/');
  await page.getByRole('button',{name:'More',exact:true}).first().click();
  await page.locator('a[href="/member/nutrition/"]:visible').first().click();
  await ready();
  const date=await field('date').inputValue();
  const before=await value();
  await field('add-water').click();
  await field('water-amount').fill('250');
  await field('water-unit').selectOption('ml');
  await field('water-form').locator('button').click();
  await status(/added to hydration/);
  assert.equal(await value(),before+250);
  await capture('20-water',date+' → Add water → 250 mL → Done. Hydration increased from '+before+' mL to '+(before+250)+' mL.',field('water-total'));
  await field('search').fill('water');
  await field('search-form').locator('button').click();
  const plain=field('results').getByRole('button',{name:/Plain water/}).first();
  await plain.waitFor({timeout:20000});
  await plain.click();
  await field('quantity').fill('2.5');
  await capture('20-food-search',date+' → Search foods → water → Search → Plain water → 2.5 servings of 100 mL.',field('source-state'));
  await field('log-form').locator('[type="submit"]').click();
  await status(/Entry added/);
  assert.equal(await value(),before+500);
  await page.reload();
  await ready();
  assert.equal(await value(),before+500);
  await capture('20-total',date+' → Add to Diary → reload. Both entries persisted and increased hydration to '+(before+500)+' mL.',field('water-total'));

  await field('summary-link').click();
  const all=page.locator('.rvan-nutrients');
  await all.locator('summary').click();
  const count=await all.locator('.rvan-nutrient').count();
  assert.ok(count>=101,'Expected all 101 tracked nutrients, got '+count);
  await capture('21-panel',date+' → View Nutrition Summary → All nutrients. Counted '+count+' nutrient rows.',all.locator('summary'));
  await all.locator('input').fill('water');
  await all.locator('.rvan-nutrient strong').first().waitFor();
  assert.match(await all.locator('.rvan-nutrient').first().textContent(),/Water.*g/);
  await capture('21-water',date+' → View Nutrition Summary → All nutrients → Find a nutrient or category → water.',all);
  await page.locator('#nutrition-back').click();
  await ready();

  const sunday=new Date(date+'T12:00:00');
  sunday.setDate(sunday.getDate()+((7-sunday.getDay())%7));
  const ymd=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const match=ymd(sunday);
  const monday=new Date(sunday);monday.setDate(monday.getDate()+1);
  const other=ymd(monday);
  const changeDay=async day=>{
    if((await field('date').inputValue())!==day) {
      await field('date').fill(day);
      await field('date').press('Tab');
      await ready();
    }
  };
  await changeDay(match);
  const option=field('source').locator('option[value^="recipe:"]').first();
  const recipe=await option.textContent();
  const key=await option.getAttribute('value');
  const fixedNote='Saved breakfast';
  const weeklyNote='Sunday dinner';
  const rows=field('saved-list').locator('.rvan-saved-item');
  const weekly=rows.filter({hasText:weeklyNote}).first();
  const fixed=rows.filter({hasText:fixedNote}).first();
  const beforeCount=await field('diary-list').locator('article').count();
  for(const [mode,slot,note,meals] of [['fixed','breakfast',fixedNote,fixed],['weekly','dinner',weeklyNote,weekly]]) {
    if(await meals.count()) continue;
    await field('create-meal').click();
    await field('source').selectOption(key);
    await field('slot').selectOption(slot);
    await field('note').fill(note);
    await field('mode').selectOption(mode);
    if(mode==='weekly') {
      await field('weekdays').locator('label').filter({hasText:'Sun'}).click();
      await capture('22-setup','Save a meal → '+recipe+' → Dinner → Repeat on selected weekdays → Sun.',field('mode'));
    }
    await field('log-form').locator('[type="submit"]').click();
    await status(/Meal saved/);
  }
  assert.equal(await field('diary-list').locator('article').count(),beforeCount);
  assert.ok(await fixed.isVisible() && await weekly.isVisible());
  await capture('22-sunday',match+' → Save a meal → '+recipe+' → Breakfast → Save for any day → Save meal. Repeat for Dinner → Repeat on selected weekdays → Sun → Save meal. Both available without adding diary entries.',field('saved-list'));
  await changeDay(other);
  assert.ok(await fixed.isVisible() && !(await weekly.isVisible()));
  await capture('22-monday','Diary date → '+other+' (Monday). Only the undated breakfast is selectable.',field('saved-list'));
  await changeDay(match);
  const logged=field('diary-list').locator('article').filter({hasText:weeklyNote});
  const baseline=await logged.count();
  await weekly.getByRole('button',{name:'Add to diary'}).click();
  await status(/Saved meal added/);
  assert.equal(await logged.count(),baseline+1);
  await capture('22-log','Diary date → '+match+' (Sunday) → Sunday dinner → Add to diary → Food Diary. '+recipe+' is logged once more.',logged.last());
};
