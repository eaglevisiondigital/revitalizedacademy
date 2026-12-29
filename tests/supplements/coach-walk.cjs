'use strict';

// Caller supplies isolated browser contexts for the two synthetic TEST accounts,
// verifies the preview commit and signs both accounts out after the walk.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const test = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const coachId = 'f520bf03-ddfc-4216-95e2-041262e9cdfa';
const contactId = 'ef8637f6-8b80-4195-a55d-8e17b670924b';
const memberId = 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c';
const label = 'Pure Protein · 100% Whey, Rich Chocolate';
const now = () => new Date().toISOString();
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const macros = n => [n.energy_kcal, n.protein_g, n.carbohydrate_g, n.fat_g, n.sodium_mg];

module.exports = async function coachWalk(page, report, dir, {memberPage,day='2026-12-30'}={}) {
  const {origin,commit} = report;
  assert.equal(origin,'https://deploy-preview-472--revitalizedacademy.netlify.app');
  assert.match(day,/^\d{4}-\d{2}-\d{2}$/);
  const title = '01 TEST · Pure Protein chocolate shake ' + randomUUID().slice(0,8);
  const receipt = report.coach = {origin,commit,day,title,steps:[],requests:[],cleanup:{}};
  const write = () => fs.writeFileSync(path.join(dir,'coach.json'),JSON.stringify(receipt,null,2));
  function step(name,values={}) {
    receipt.stage = name;
    receipt.steps.push({name,at:now(),...values});
    write();
  }
  async function capture(file,node,text) {
    await node.screenshot({path:path.join(dir,file+'.png'),animations:'disabled'});
    // A select's innerText can include options unrelated to this run.
    step(file,{text:text ?? await node.innerText()});
  }
  function observe(actor,p) {
    p.setDefaultTimeout(25000);
    p.on('response',r=>{
      const u = new URL(r.url());
      const method = r.request().method();
      if (u.origin!==test || method==='OPTIONS' ||
          !/\/(user|get_my_staff_access|my_staff_permissions_view|client_coach_assignments|recipes|recipe_ingredients|recalculate_recipe_nutrition|food_catalog|client_meal_plans|client_meal_plan_items|coach_add_client_meal|update_my_meal_item|get_my_client_nutrition)$/.test(u.pathname)) return;
      receipt.requests.push({actor,method,path:u.pathname,status:r.status(),at:now(),request:r.headers()['sb-request-id']});
    });
  }
  observe('coach',page);
  if (memberPage) {
    assert.notEqual(page.context(),memberPage.context());
    observe('member',memberPage);
  }
  const portal = origin + '/portal/';
  const go = async url => {
    const r = url ? await page.goto(url) : await page.reload();
    assert(r.ok() && r.headers()['x-nf-request-id']);
    assert(await page.evaluate(({origin,test})=>{
      const config = window.RVA_ENV;
      return location.origin===origin && config?.appOrigin===origin &&
        config.environment==='staging' && config.paymentMode==='synthetic' &&
        config.supabaseUrl===test && !!window.RVASupplements;
    },{origin,test}));
    await page.waitForFunction(id=>window.RA_PORTAL?.currentUserId?.()===id &&
      window.RA_PORTAL.hasPermission?.('learning.manage'),coachId);
    step(url?'Opened TEST portal':'Reloaded TEST portal',{request:r.headers()['x-nf-request-id']});
  };
  const button = (root,name) => root.getByRole('button',{name,exact:true});
  const row = page.locator('.program-content-row').filter({hasText:title});
  const planItem = page.locator('[data-coach-meals="plan"] li').filter({hasText:title});
  const act = async (routes,click,method='POST') => {
    const urls = routes.map(route => test+'/rest/v1/'+route);
    const [res] = await Promise.all([page.waitForResponse(r=>
      r.request().method()===method && urls.includes(r.url().split('?')[0])),click()]);
    if (!res.ok()) receipt.failure = {status:res.status(),code:(await res.json().catch(()=>({})))?.code};
    assert(res.ok() && res.headers()['sb-request-id']);
    return res;
  };
  async function openPlan(reload=false) {
    await go(reload ? null : portal+'?record='+contactId+'#people');
    await page.locator('#client-meal-plan-toggle').click();
    const date = page.locator('#coach-meal-day');
    await date.waitFor();
    if (await date.inputValue()!==day) await date.fill(day);
    await page.locator('#coach-meal-save:enabled').waitFor();
    assert.equal(await date.inputValue(),day);
  }
  async function openLibrary() {
    await go(portal+'#content-library');
    await page.locator('#program-content-summary .program-content-stat').first().waitFor();
    await page.locator('[data-program-content="recipes"]').click();
  }
  let recipeId, itemId;
  try {
    step('Verify coach role, client assignment and TEST methodology');
    await openLibrary();
    const access = await page.evaluate(async ({coachId,contactId})=>{
      const portal = window.RA_PORTAL, client = portal.authClient;
      const {data:{user}} = await client.auth.getUser();
      if (user?.id!==coachId || !user.email.endsWith('@example.invalid')) return {};
      const [role,assignment,method,plan] = await Promise.all([
        client.rpc('get_my_staff_access'),
        client.from('client_coach_assignments').select('contact_id')
          .eq('coach_user_id',coachId).eq('contact_id',contactId).eq('status','active').maybeSingle(),
        client.from('nutrition_methodologies').select('id').eq('status','published').order('name').limit(1),
        client.from('client_meal_plans').select('id,starts_on,ends_on')
          .eq('contact_id',contactId).eq('status','active').order('starts_on',{ascending:false}).limit(1)
      ]);
      const staff = Array.isArray(role.data) ? role.data[0] : role.data;
      return {role:staff?.role,active:staff?.status==='active',assigned:assignment.data?.contact_id===contactId,
        method:method.data?.[0]?.id,plan:plan.data?.[0],errors:[role,assignment,method,plan].map(r=>r.error?.code||null),
        allowed:['learning.manage','health.private.view','coaching.view','health.progress.manage'].filter(key=>portal.hasPermission(key))};
    },{coachId,contactId});
    step('Signed in as the assigned synthetic coach',access);
    assert.equal(access.role,'coach');
    assert(access.active && access.assigned && access.allowed.length===4);
    assert.match(access.method,uuid);
    assert(access.plan && day>=access.plan.starts_on && (!access.plan.ends_on || day<=access.plan.ends_on));
    assert.equal(await row.count(),0);
    await page.locator('#program-content-new').click();
    assert.equal(await page.locator('#program-content-type').inputValue(),'recipes');
    await page.locator('#program-content-title-input').fill(title);
    await page.locator('#content-methodology').selectOption(access.method);
    await page.locator('#content-meal-type').selectOption('beverage');
    await page.locator('#content-servings').fill('1');
    await page.locator('#content-instructions').fill('Shake one scoop with cold water.');
    const draft = await act(['recipes'],()=>button(page.locator('#program-content-form'),'Save Draft').click());
    const sent = draft.request().postDataJSON();
    assert.equal(sent.title,title);
    assert.equal(sent.status,'draft');
    assert.equal(sent.created_by,coachId);
    recipeId = receipt.recipeId = (await draft.json())[0].id;
    assert.match(recipeId,uuid);
    step('Saved one-serving draft',{recipeId});
    await button(row,'Build Recipe').click();
    await page.locator('#recipe-builder-ingredients').filter({hasText:'No ingredients yet'}).waitFor();
    await page.locator('#recipe-builder-search').click();
    const search = page.locator('.food-database-search');
    await search.locator('select').selectOption('supplements');
    await search.locator('input').fill('Pure Protein whey');
    await button(search,'Search').click();
    const result = page.locator('.food-database-result').filter({hasText:label});
    await result.waitFor();
    assert.match(await result.innerText(),/41\.2 g.*160 kcal.*25 g protein.*9 g carbs.*2\.5 g fat/);
    await capture('coach-01-label',result);
    await button(result,'Use this supplement').click();
    await page.locator('#recipe-builder-food-hint').filter({hasText:'160 kcal'}).waitFor();
    const foodId = receipt.foodId = await page.locator('#recipe-builder-food').inputValue();
    assert.match(foodId,uuid);
    assert.equal(await page.locator('#recipe-builder-quantity').inputValue(),'1');
    assert.equal(await page.locator('#recipe-builder-unit').inputValue(),'servings');
    const selectedFood = await page.locator('#recipe-builder-food option:checked').textContent();
    assert(selectedFood.includes(label));
    await capture('coach-02-serving',page.locator('.recipe-builder-add'),
      selectedFood+' · '+await page.locator('#recipe-builder-food-hint').innerText());
    let ingredient;
    const calculation = await act(['rpc/recalculate_recipe_nutrition'],async()=>{
      ingredient = await act(['recipe_ingredients'],()=>page.locator('#recipe-builder-add').click());
    });
    const part = ingredient.request().postDataJSON();
    assert.deepEqual([part.recipe_id,part.food_id,part.ingredient,part.unit,part.quantity],[recipeId,foodId,label,'servings',1]);
    const values = await calculation.json();
    assert.equal(values.recipe_id,recipeId);
    assert.equal(values.complete,true);
    assert.deepEqual(macros(values.nutrition_per_serving),[160,25,9,2.5,200]);
    step('Calculated the coach recipe',{recipeId,foodId,perServing:values.nutrition_per_serving});
    await page.locator('#recipe-builder-calculation-state.complete').waitFor();
    await capture('coach-03-ingredient',page.locator('#recipe-builder-ingredients'));
    await capture('coach-04-nutrition',page.locator('.recipe-builder-nutrition'));
    await page.locator('.recipe-builder-close').click();
    // The plan picker accepts only published recipes under published methods.
    // Only this run's own recipe is made available on the isolated TEST project.
    const publish = await act(['recipes'],()=>button(row,'Publish').click(),'PATCH');
    assert.equal(new URL(publish.url()).searchParams.get('id'),'eq.'+recipeId);
    await row.locator('.program-content-status.published').waitFor();
    await capture('coach-05-recipe',row);
    await openPlan();
    await page.locator('#coach-meal-recipe').selectOption(recipeId);
    await page.locator('#coach-meal-slot').selectOption('breakfast');
    await page.locator('#coach-meal-notes').fill('Shake one scoop of '+label+' with cold water.');
    assert.equal(await page.locator('#coach-meal-recipe option:checked').textContent(),title);
    await capture('coach-06-assign',page.locator('[data-coach-meals="form"]'),title+' · Breakfast · '+day);
    const saved = await act(['client_meal_plan_items','rpc/coach_add_client_meal'],()=>page.locator('#coach-meal-save').click());
    const args = saved.request().postDataJSON();
    assert.equal(args.contact_id||args.p_contact_id,contactId);
    assert.equal(args.recipe_id||args.p_recipe_id,recipeId);
    assert.equal(args.scheduled_date||args.p_day,day);
    const body = await saved.json();
    itemId = receipt.itemId = args.id || args.p_request_id;
    assert.match(itemId,uuid);
    assert.equal(typeof body==='string'?body:(body[0]||body).id,itemId);
    step('Saved recipe to the assigned client’s breakfast',{recipeId,itemId,day});
    await planItem.waitFor();
    await openPlan(true);
    await capture('coach-07-after-reload',planItem);
    const savedData = await page.evaluate(async ({itemId,contactId,recipeId,foodId})=>{
      const client = window.RA_PORTAL.authClient;
      const meal = await client.from('client_meal_plan_items')
        .select('id,recipe_id,meal_plan_id,meal_slot,scheduled_date,status,recipes:recipe_id(title,nutrition,servings)')
        .eq('contact_id',contactId).eq('id',itemId).eq('recipe_id',recipeId).single();
      const part = await client.from('recipe_ingredients').select('id,ingredient,quantity,unit')
        .eq('recipe_id',recipeId).eq('food_id',foodId).single();
      return {meal:meal.data,part:part.data,error:meal.error?.code||part.error?.code};
    },{itemId,contactId,recipeId,foodId});
    step('Reloaded the same client, recipe and ingredient',savedData);
    const {meal,part:linked} = savedData;
    assert.equal(meal.meal_plan_id,access.plan.id);
    assert.equal(meal.meal_slot,'breakfast');
    assert.equal(meal.scheduled_date,day);
    assert.equal(meal.status,'planned');
    assert.equal(meal.recipes.title,title);
    assert.equal(meal.recipes.servings,1);
    assert.deepEqual(macros(meal.recipes.nutrition),[160,25,9,2.5,200]);
    assert.deepEqual([linked.ingredient,linked.quantity,linked.unit],[label,1,'servings']);
    receipt.verified = true;
    if (memberPage) {
      const url = origin+'/member/nutrition/?date='+day;
      const r = await memberPage.goto(url);
      assert(r.ok() && r.headers()['x-nf-request-id'] && memberPage.url()===url);
      const item = memberPage.locator('[data-nutrition="plan"] li').filter({hasText:title});
      await item.waitFor();
      await capture('coach-08-member-plan',item);
      receipt.memberVerified = true;
    }
  } finally {
    // TEST's coach policies do not allow deleting meal assignments or recipes.
    // Retire only this run's new items and retain IDs for scoped fixture cleanup.
    if (itemId && memberPage) {
      receipt.cleanup.skipped = await memberPage.evaluate(async ({test,origin,memberId,itemId})=>{
        if (location.origin!==origin || window.RVA_ENV?.supabaseUrl!==test) return false;
        const client = window.supabase.createClient(test,window.RVA_ENV.supabaseKey,{auth:{autoRefreshToken:false}});
        const {data:{user}} = await client.auth.getUser();
        if (user?.id!==memberId || !user.email.endsWith('@example.invalid')) return false;
        const {data,error} = await client.rpc('update_my_meal_item',{p_item_id:itemId,p_status:'skipped'});
        return !error && data===true;
      },{test,origin,memberId,itemId}).catch(()=>false);
    }
    if (recipeId) {
      receipt.cleanup.archived = await page.evaluate(async ({test,origin,coachId,recipeId,title})=>{
        const portal = window.RA_PORTAL;
        if (location.origin!==origin || window.RVA_ENV?.supabaseUrl!==test || portal?.currentUserId()!==coachId) return false;
        const {data,error} = await portal.authClient.from('recipes').update({status:'archived'})
          .eq('id',recipeId).eq('title',title).eq('created_by',coachId).select('id,status').single();
        return !error && data?.id===recipeId && data.status==='archived';
      },{test,origin,coachId,recipeId,title}).catch(()=>false);
    }
    receipt.finished = now();
    write();
  }
  assert(receipt.verified && receipt.cleanup.archived && (!memberPage || (receipt.memberVerified && receipt.cleanup.skipped)));
  return receipt;
};
