'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const preview = 'https://deploy-preview-465--revitalizedacademy.netlify.app';
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const now = () => new Date().toISOString();

async function start(page, folder, receipt, key) {
  assert.equal(receipt.origin, preview);
  assert.equal(new URL(page.url()).origin, preview);
  const report = receipt[key] = { started:now(), viewport:{width:390,height:844}, network:[], screenshots:[] };
  fs.mkdirSync(folder, {recursive:true});
  await page.setViewportSize(report.viewport);
  async function rpc(name, action) {
    const [r, navigation] = await Promise.all([
      page.waitForResponse(r => r.url().split('?')[0] === project + '/rest/v1/rpc/' + name && r.request().method() === 'POST'),
      action()
    ]);
    report.network.push({time:now(), rpc:name, status:r.status(), request:r.headers()['sb-request-id'] || null});
    assert.ok(r.ok(), name + ' HTTP ' + r.status());
    assert.ok(r.headers()['sb-request-id']);
    if (navigation?.headers) {
      assert.equal(navigation.status(),200);
      assert.ok(navigation.headers()['x-nf-request-id']);
      report.network.push({time:now(), url:navigation.url(), status:navigation.status(), request:navigation.headers()['x-nf-request-id'] || null});
    }
    const skipBody = r.status() === 204 || name === 'delete_my_client_nutrition_item';
    return {args:r.request().postDataJSON(), data:skipBody ? null : await r.json()};
  }
  async function check() {
    assert.equal(new URL(page.url()).origin, preview);
    assert.ok(await page.evaluate(project => {
      const e = window.RVA_ENV;
      return e?.supabaseUrl === project && e.environment === 'staging' && e.paymentMode === 'synthetic';
    }, project), 'Expected synthetic TEST configuration');
  }
  async function capture(locator, name) {
    const file = key + '-' + name + '.png';
    const bytes = await locator.screenshot({path:path.join(folder,file), animations:'disabled',
      style:'.rvan-masthead, #nutrition-dock, #progress-dock, .progress-page-header {visibility:hidden!important}'});
    report.screenshots.push({file, time:now(), bytes:bytes.length});
  }
  return {report,rpc,check,capture};
}

function weekly(response) {
  const day = response.args.p_date;
  assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(response.data.date,day);
  const byDate = new Map(response.data.counts.map(row => [row.log_date, row]));
  assert.equal(byDate.size,response.data.counts.length);
  return Array.from({length:7}, (_,i) => {
    const date = new Date(Date.parse(day) - (6-i)*86400000).toISOString().slice(0,10);
    const {bowel,urine} = byDate.get(date) || {bowel:0,urine:0};
    assert.ok([bowel,urine].every(n=>Number.isSafeInteger(n)&&n>=0));
    return {date,bowel,urine};
  });
}

async function progress(page,folder,receipt,session) {
  const {report,rpc,check,capture} = await start(page,folder,receipt,'progress');
  const startUrl = preview + '/member/progress/?section=program';
  const paid = await rpc('member_paid_access_allowed',()=>page.goto(startUrl));
  await check();
  assert.equal(paid.data,true);
  report.paid_access = paid.data;
  // The existing paid diary fixture has no prearranged history. Exercise
  // both edges of the week, one repeated event, and one day just outside it.
  assert.equal(session.id,'d58fdba5-0a06-4aa8-b18d-c5e217f3942c');
  assert.match(session.email,/^[a-z0-9_.+-]+@example\.invalid$/i);
  const today = await page.evaluate(()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(new Date()));
  const date = n=>new Date(Date.parse(today)-n*86400000).toISOString().slice(0,10);
  const read = async()=>weekly({args:{p_date:today},data:await session.rpc('get_my_detox_markers',{p_date:today})});
  const initial = report.baseline = await read();
  const written = report.entries = [];
  try {
    for(const [ago,kind,time] of [[7,'bowel','07:00'],[6,'bowel','07:30'],[3,'urine','08:10'],
      [3,'urine','13:40'],[0,'bowel','09:00'],[0,'urine','10:00']]) {
      const bowel = kind==='bowel';
      const id = await session.rpc('save_my_detox_marker',{
        p_kind:kind,p_date:date(ago),p_time:time,p_color:bowel?null:2,p_ease:1,
        p_bristol_type:bowel?4:null,p_duration:bowel?1:null,p_note:'TEST 465 '+receipt.id
      });
      assert.match(id,/^[a-f0-9-]{36}$/);
      written.push({date:date(ago),kind,id});
    }
    await compareHistory(page,report,rpc,capture,check);
    const expected = structuredClone(initial);
    for(const entry of written){
      const day = expected.find(r=>r.date===entry.date);
      if(day) day[entry.kind]++;
    }
    assert.deepEqual(report.week,expected);
    assert.equal(report.week[6].date,today);
  } finally {
    report.removed = [];
    for(const {kind,id} of written) {
      const removed = await session.rpc(kind==='bowel'?'delete_my_bowel_entry':'delete_my_urination',{p_id:id});
      assert.equal(removed,true);
      report.removed.push(id);
    }
    assert.deepEqual(await read(),initial);
    report.baselineRestored = true;
  }
  report.finished = now();
  return report;
}

async function compareHistory(page,report,rpc,capture,check) {
  const markers = await rpc('get_my_detox_markers',()=>page.getByRole('tab',{name:'Metrics',exact:true}).click());
  const week = report.week = weekly(markers);
  const day = week[6].date;
  const totals = report.totals = ['bowel','urine'].map(k=>week.reduce((sum,row)=>sum+row[k],0));
  const labels = await page.evaluate(dates=>{
    const short = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',timeZone:'UTC'});
    const full = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'});
    const t = dates.map(d=>Date.parse(d));
    return {days:t.map(n=>short.format(n)),range:short.formatRange(t[0],t[6]),full:full.format(t[0])+' to '+full.format(t[6])};
  },week.map(r=>r.date));
  const card = page.locator('.rva-progress-detox');
  const link = card.getByRole('link',{name:'View Detox frequency graphs'});
  await link.waitFor();
  assert.equal(await card.getByRole('status').textContent(),'Last 7 days · '+labels.range);
  assert.deepEqual(await card.locator('dt').allTextContents(),['Bowel movements logged','Urinations logged']);
  report.card = await card.locator('dd').allTextContents();
  assert.deepEqual(report.card,totals.map(String));
  const target = report.link = '/member/detox/?date='+day+'#frequency';
  assert.equal(await link.getAttribute('href'),target);
  const grid = card.locator('..');
  await grid.locator('.rva-progress-nutrition').waitFor();
  await capture(grid,'metrics');
  const [detail] = await Promise.all([rpc('get_my_detox_markers',()=>link.click()),page.waitForURL(preview+target)]);
  await check();
  assert.deepEqual(weekly(detail),week);
  const section = page.locator('section#frequency');
  const marker = key=>section.locator('[data-marker="'+key+'"]');
  await section.waitFor();
  assert.equal(await marker('range').inputValue(),'Weekly');
  report.dates = await marker('dates').textContent();
  assert.equal(report.dates,labels.full);
  assert.equal(await marker('bowel-count').textContent(),'Bowel movements · '+totals[0]);
  assert.equal(await marker('urine-count').textContent(),'Urinations · '+totals[1]);
  report.points = await marker('points').textContent();
  assert.equal(report.points,week.reduce((sum,r)=>sum+Number(r.bowel>0)+Number(r.urine>0),0)+' / 14');
  const graph = marker('chart').locator('li');
  assert.deepEqual(await graph.evaluateAll(rows=>rows.map(row=>row.firstElementChild.textContent)),labels.days);
  report.chart = {};
  for(const k of ['bowel','urine']) {
    report.chart[k] = await graph.locator('.count.'+k).evaluateAll(nodes=>nodes.map(n=>n.lastChild.textContent));
    assert.deepEqual(report.chart[k],week.map(row=>String(row[k])));
  }
  await marker('meals').filter({hasNotText:/Loading/}).waitFor();
  assert.doesNotMatch(await marker('meals').textContent(),/unavailable/i);
  await capture(section,'weekly');
}

async function food(page,folder,receipt,fixtureEmail) {
  const {report,rpc,check,capture} = await start(page,folder,receipt,'food');
  const date = report.date = receipt.date;
  assert.match(date,/^\d{4}-\d{2}-\d{2}$/);
  const url = preview + '/member/nutrition/?date='+date;
  const field = key => page.locator('[data-nutrition="'+key+'"]');
  const dialog = page.locator('.rvan-food-browser');
  const get = name=>dialog.locator('[data-food="'+name+'"]');
  const term = dialog.locator('[type=search]');
  const category = name=>get('categories').getByRole('button',{name,exact:true});
  const hit = id=>get('results').locator('[data-fdc-id="'+id+'"]');
  const item = id=>field('diary-list').locator('[data-entry-id="'+id+'"]');
  const ready = ()=>page.locator('[data-nutrition=browse]:enabled').waitFor();
  async function diary() {
    const {data} = await rpc('get_my_client_nutrition',()=>page.goto(url));
    await check();
    await ready();
    assert.equal(data.day.date,date);
    return data.day.items;
  }
  async function authorize() {
    await check();
    const paid = fixtureEmail === 'rva-item2-791a80cec1d6-client@example.invalid' &&
      receipt.members.length === 1 && receipt.members[0] === fixtureEmail && receipt.progress?.paid_access === true;
    assert.ok(paid || /^rva-tracking-[a-f0-9-]{36}-0@example\.invalid$/.test(fixtureEmail),'Synthetic email required for writes');
    assert.ok(await page.evaluate(async email=>{
      const env = window.RVA_ENV;
      const client = window.supabase.createClient(env.supabaseUrl,env.supabaseKey,
        {auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      const result = await client.auth.getUser();
      return !result.error && result.data?.user?.email?.toLowerCase() === email.toLowerCase();
    },fixtureEmail),'Signed-in TEST fixture does not match designated synthetic account');
  }
  const ids = rows=>rows.map(row=>row.id).sort();
  const sameIds = (actual,expected)=>assert.ok(actual.length===expected.length && actual.every((id,i)=>expected[i]===id),
    'Diary IDs did not match the expected set');
  const before = ids(await diary());
  report.baselineItems = before.length;
  report.queries = [];
  await field('quick-slots').locator('button[value=lunch]').click();
  assert.equal(await field('date').inputValue(),date);
  await field('browse').click();
  await dialog.waitFor();
  assert.equal(new URL(page.url()).hash,'#food-search');
  report.fullPage = await dialog.evaluate(n=>n.clientWidth>=innerWidth-20 && n.scrollWidth===n.clientWidth && n.clientHeight===innerHeight);
  assert.ok(report.fullPage);
  assert.equal(await get('slot').inputValue(),'lunch');
  report.categories = await get('categories').locator('button').allTextContents();
  assert.equal(report.categories.length,13);
  async function browse(query,cat='All',offset=0) {
    const button = category(cat);
    if(!offset && cat==='All') await term.fill(query);
    const {args,data} = await rpc('browse_my_usda_foods',()=>offset ? get('more').click() :
      cat==='All' ? term.press('Enter') : button.click());
    assert.equal(args.p_query,query);
    assert.equal(args.p_offset,offset);
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    if(cat==='All') assert.deepEqual(args.p_terms,[]);
    else {
      assert.ok(args.p_terms.length>0);
      if(cat==='Fish & Seafood') assert.ok(args.p_terms.includes('salmon'));
      if(cat==='Vegetables & Fruits') assert.ok(args.p_terms.includes('apple'));
    }
    const shown = data.slice(0,24).map(f=>f.fdc_id);
    report.queries.push({query,category:cat,offset,returned:data.length,shown});
    if(shown.length) {
      await hit(shown.at(-1)).waitFor();
      const visible = await get('results').locator('[data-fdc-id]').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.fdcId)));
      assert.deepEqual(visible.slice(offset,offset+shown.length),shown);
    } else {
      await dialog.getByRole('status').filter({hasText:/No matches here/}).waitFor();
      assert.equal(await get('results').locator('[data-fdc-id]').count(),0);
    }
    return data;
  }
  // Broad categories previously timed out before the first page. Exercise
  // all eleven without narrowing the result set with a search string.
  for(const name of report.categories.slice(2)) {
    assert.equal((await browse('',name)).length,25);
  }
  await category('All').click();
  const fuji = (await browse('Fuji')).find(f=>f.fdc_id===1750340);
  assert.match(fuji.name,/Fuji/i);
  assert.match(await hit(fuji.fdc_id).innerText(),/Fuji/i);
  await capture(hit(fuji.fdc_id),'name');
  const tomato = (await browse('Tutturosso Green Italian Diced Tomatoes')).find(f=>f.fdc_id===344605);
  assert.match(tomato.name,/Italian Diced Tomatoes/i);
  assert.equal(tomato.brand,'Red Gold');
  report.tomatoes = await hit(tomato.fdc_id).innerText();
  assert.match(report.tomatoes,/USDA #344605/);
  await capture(hit(tomato.fdc_id),'tomatoes');
  const brand = (await browse('Treecrisp')).find(f=>f.fdc_id===454004);
  assert.equal(brand.name,'APPLE');
  assert.match(brand.brand,/Treecrisp/i);
  assert.match(await hit(brand.fdc_id).innerText(),/Treecrisp/i);
  assert.equal((await browse('Treecrisp','Fish & Seafood')).length,0);
  assert.ok((await browse('Treecrisp','Vegetables & Fruits')).some(f=>f.fdc_id===brand.fdc_id));
  await capture(dialog,'brand-filter');
  await term.clear();
  await category('All').click();
  const first = await browse('apple');
  const second = await browse('apple','All',24);
  assert.equal(first.length,25);
  assert.equal(second.length,25);
  assert.equal(first[24].fdc_id,second[0].fdc_id);
  assert.equal(new Set([...first.slice(0,24),...second.slice(0,24)].map(f=>f.fdc_id)).size,48);
  report.distinctPagedFoods = 48;
  await capture(hit(second[0].fdc_id),'page-two');
  const jam = (await browse('Jalanvina')).find(f=>f.fdc_id===356535);
  assert.equal(jam.name,'APRICOT JAM');
  assert.equal(jam.brand,'JALANVINA');
  assert.equal(jam.barcode,'8411187410025');
  assert.equal(jam.nutrition.energy_kcal,200);
  assert.equal(jam.source_version,'2bc156ecd872273e621d71a235f021506e3a9c65fb8a24de9176848691d5a518');
  assert.ok(jam.source_portions.some(p=>p.gram_weight===15));
  report.reference = {id:jam.fdc_id, sourceVersion:jam.source_version,
    barcode:jam.barcode, kcalPer100g:jam.nutrition.energy_kcal, labelGrams:15};
  const result = hit(jam.fdc_id);
  report.jam = await result.innerText();
  assert.match(report.jam,/JALANVINA/i);
  assert.match(report.jam,/USDA #356535/);
  await capture(dialog,'jalanvina');
  await authorize();
  const added = await rpc('log_my_client_nutrition_snapshot',()=>result.locator('button:last-child').click());
  const id = added.data;
  assert.match(id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i);
  assert.ok(!before.includes(id));
  report.added = id;
  const row = item(id);
  try {
    assert.equal(added.args.p_meal_slot,'lunch');
    assert.equal(added.args.p_log_date,date);
    assert.equal(added.args.p_note,'USDA FDC #356535');
    assert.equal(added.args.p_quantity,1);
    await row.waitFor();
    await ready();
    const saved = await diary();
    sameIds(ids(saved),[...before,id].sort());
    const entry = saved.find(r=>r.id===id);
    assert.equal(entry.meal_slot,'lunch');
    assert.equal(Number(entry.quantity),1);
    assert.match(entry.label,/JALANVINA/i);
    assert.equal(entry.nutrients.energy_kcal,200);
    report.persisted = {label:entry.label,slot:entry.meal_slot,quantity:entry.quantity,kcal:entry.nutrients.energy_kcal};
    await capture(row,'reloaded');
  } finally {
    if(!await row.isVisible()) await diary();
    await authorize();
    await row.waitFor();
    assert.match(await row.innerText(),/JALANVINA/i);
    const removed = await rpc('delete_my_client_nutrition_item',()=>row.getByRole('button',{name:/^Remove /}).click());
    assert.equal(removed.args.p_item_id,id);
    await row.waitFor({state:'detached'});
    await field('diary-status').filter({hasText:'Entry removed.'}).waitFor();
    await ready();
    sameIds(ids(await diary()),before);
    report.removed = id;
    report.baselineRestored = true;
  }
  report.finished = now();
  return report;
}
module.exports = {progress,food};
