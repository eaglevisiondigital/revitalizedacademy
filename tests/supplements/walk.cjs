'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const date = '2026-12-29';
const member = 'd58fdba5-0a06-4aa8-b18d-c5e217f3942c';
const test = 'https://bbpcaewczdovasqofhpo.supabase.co';
const now = () => new Date().toISOString();
const nutrients = ['energy_kcal', 'protein_g', 'carbohydrate_g', 'fat_g'];
const macros = row => nutrients.map(key => row[key]);
module.exports = async function walk(page, hash, report, dir) {
  const {origin, commit} = report;
  const url = origin + '/member/nutrition/?date=' + date;
  const local = origin === 'https://localhost:4197';
  assert(local || origin === 'https://deploy-preview-472--revitalizedacademy.netlify.app');
  const n = key => page.locator('[data-nutrition="' + key + '"]');
  const p = key => page.locator('[data-personal="' + key + '"]');
  const record = (name, values = {}) => {
    report.steps.push({name, at:now(), ...values});
    fs.writeFileSync(dir+'/run.json', JSON.stringify(report,null,2));
    console.log(name);
  };
  const capture = async (name, target) => {
    await target.screenshot({path:dir+'/'+name+'.png',animations:'disabled',
      style:'.rvan-masthead, #nutrition-dock { visibility:hidden !important }'});
    record(name,{text:await target.innerText()});
  };
  page.on('response', r => {
    if (r.request().method() === 'OPTIONS') return;
    const u = new URL(r.url());
    if (u.origin === test && /\/(verify|user|logout|get_my_client_nutrition_access|get_my_client_nutrition|search_my_usda_foods|search_my_nutrition_foods|log_my_client_nutrition_snapshot|delete_my_client_nutrition_item)$/.test(u.pathname)) {
      report.requests.push({path:u.pathname, status:r.status(), request:r.headers()['sb-request-id'], at:now()});
    }
  });
  const waitRpc = name => page.waitForResponse(r => r.url() === test + '/rest/v1/rpc/' + name && r.request().method() === 'POST');
  const load = async action => {
    const [r] = await Promise.all([waitRpc('get_my_client_nutrition'),action()]);
    assert(r.ok());
    const {day} = await r.json();
    assert.equal(day.date,date);
    await n('diary-card').and(page.locator('[aria-busy="false"]')).waitFor();
    assert.equal(page.url(),url);
    return day;
  };
  const saves = [];
  page.on('request', req => {
    if (req.url() !== test + '/rest/v1/rpc/log_my_client_nutrition_snapshot' || req.method() !== 'POST') return;
    const b = req.postDataJSON();
    if (b.p_log_date === date && [ 'Protein smoothie', 'NuMedica · Power Greens, Refreshing Mint' ].includes(b.p_label)) {
      saves.push(b.p_request_id);
    }
  });
  const log = async (slot, label, expected) => {
    await n('slot').selectOption(slot);
    const [r, day] = await Promise.all([waitRpc('log_my_client_nutrition_snapshot'),
      load(() => n('log-form').getByRole('button',{name:'Add to Diary'}).click())]);
    assert(r.ok());
    const id = await r.json(), saved = day.items.find(item=>item.id===id);
    assert(saves.includes(id));
    assert.equal(saved.label,label);
    assert.equal(saved.meal_slot,slot);
    assert.equal(saved.quantity,1);
    assert.equal(saved.serving_unit,'serving');
    assert.deepEqual(macros(saved.nutrients),expected);
    record('Saved '+slot,{id,label,slot,nutrients:saved.nutrients,note:saved.note});
    return id;
  };
  let authenticated = false;
  try {
    const doc = await page.goto(url);
    assert(doc.ok() && page.url() === url);
    assert(local || doc.headers()['x-nf-request-id']);
    await page.locator('#nutrition-sign-in:visible').waitFor();
    assert(await page.evaluate(({origin,test})=>{
      const config = window.RVA_ENV;
      return location.origin===origin && config.appOrigin===origin && config.supabaseUrl===test &&
        config.environment==='staging' && config.paymentMode==='synthetic' && !!window.RVASupplements;
    },{origin,test}));
    record('Signed-out gate',{url,commit,document:doc.status(),request:doc.headers()['x-nf-request-id']});
    const signed = await page.evaluate(async ({hash, test, member})=>{
      const sdk = window.supabase.createClient(test, window.RVA_ENV.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      const {data,error} = await sdk.auth.verifyOtp({token_hash:hash,type:'email'});
      return !error && data.user.id===member && data.user.email.endsWith('@example.invalid');
    },{hash,test,member});
    authenticated = signed;
    assert(signed);
    const initial = await load(()=>page.reload());
    assert.equal(initial.items.length,0);
    record('Signed in with the synthetic diary member',{initialCount:0,date,targets:initial.targets.length});
    await page.locator('[data-nutrition="more-tools"]:not([open]) > summary').click();
    await p('new-recipe').click();
    const query = p('ingredient-search').locator('input');
    const search = async term => {await query.fill(term); await query.press('Enter');};
    await p('recipe-form').locator('[name=title]').fill('Protein smoothie');
    await search('Pure Protein whey');
    const whey = p('matches').getByRole('button',{name:/Pure Protein · 100% Whey, Rich Chocolate/});
    await whey.waitFor();
    assert.match(await whey.innerText(), /41.2 g.*160 kcal.*25 g protein.*9 g carbs.*2.5 g fat/);
    await capture('01-powder',whey);
    await whey.click();
    await capture('02-one-scoop',p('recipe-form'));
    const apple = p('matches').getByRole('button',{name:/USDA #1750340\b/});
    const [fuji] = await Promise.all([waitRpc('search_my_usda_foods'), search('Fuji')]);
    report.fuji = (await fuji.json()).find(row=>row.fdc_id===1750340).nutrition;
    await apple.click();
    await capture('03-smoothie',p('recipe-form'));
    await p('recipe-form').getByRole('button',{name:'Use this recipe'}).click();
    assert.equal(await n('manual-label').inputValue(),'Protein smoothie');
    // Cross-check the complete smoothie against the FDC result and the package label.
    const blend = macros(report.fuji).map((v,i)=>Number((v+[160,25,9,2.5][i]).toFixed(6)));
    const breakfast = await log('breakfast','Protein smoothie',blend);
    await capture('04-breakfast',n('diary-list'));
    await n('search').fill('NuMedica Power Greens');
    await n('search').press('Enter');
    const greens = n('results').getByRole('button',{name:/NuMedica · Power Greens, Refreshing Mint/});
    await greens.waitFor();
    assert.match(await greens.innerText(), /10 g.*45 kcal.*1 g protein.*9 g carbs.*1 g fat/);
    await capture('05-greens',greens);
    await greens.click();
    await n('slot').selectOption('lunch');
    await capture('06-lunch-portion',n('log-form'));
    const lunch = await log('lunch','NuMedica · Power Greens, Refreshing Mint',[45,1,9,1]);
    const reread = await load(()=>page.reload());
    const smoothie = reread.items.find(x=>x.id===breakfast), drink = reread.items.find(x=>x.id===lunch);
    assert.equal(reread.items.length,2);
    assert.match(smoothie.note,/Pure Protein.*Whey.*fuji/i);
    assert.deepEqual(macros(smoothie.nutrients),blend);
    assert.deepEqual(macros(drink.nutrients),[45,1,9,1]);
    assert.match(drink.note,/NIH label #323678/);
    assert.deepEqual(macros(reread.totals),blend.map((v,i)=>Number((v+[45,1,9,1][i]).toFixed(6))));
    record('Both entries survived reload',{totals:reread.totals});
    await capture('07-after-reload',n('diary-list'));
    await capture('08-totals',n('summary'));
    report.verified = true;
  } finally {
    if (authenticated && saves.length) {
      const removed = await page.evaluate(async ({ids,test})=>{
        const sdk = window.supabase.createClient(test, window.RVA_ENV.supabaseKey,{auth:{autoRefreshToken:false}});
        const results=[];
        for (const id of ids) {
          const {data,error} = await sdk.rpc('delete_my_client_nutrition_item',{p_item_id:id});
          results.push(!error && data!==false);
        }
        return results;
      },{ids:[...new Set(saves)],test}).catch(()=>[]);
      const end = await load(()=>page.reload()).catch(()=>null);
      report.cleaned = end?.items.length===0 && removed.length===2 && removed.every(Boolean);
      record('Cleanup',{removed,remaining:end?.items.length});
    }
    if (authenticated) {
      report.logout = await page.evaluate(async test=>{
        const sdk = window.supabase.createClient(test,window.RVA_ENV.supabaseKey,{auth:{autoRefreshToken:false}});
        return !(await sdk.auth.signOut({scope:'local'})).error;
      },test).catch(()=>false);
      record('Signed out',{confirmed:report.logout});
    }
  }
  assert(report.verified && report.cleaned && report.logout);
};
