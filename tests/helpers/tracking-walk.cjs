'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const backend = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const field = (page,name) => page.locator('[data-marker="'+name+'"]');
const rpc = (page,name) => page.waitForResponse(r=>r.request().method()==='POST' &&
  r.url().split('?')[0] === backend+'/rest/v1/rpc/'+name);
const shot = (element,folder,name) => element.screenshot({path:path.join(folder,name+'.png'),animations:'disabled',style:'.rvan-masthead, #nutrition-dock { visibility:hidden !important }'});
async function pageRead(page, route, name) {
  const {origin}=new URL(page.url());
  // Detox and Meal Plans can request the same diary. A late response from
  // the departing page can lose its body when Chromium replaces the frame.
  const target=origin+route;
  const [response, entry]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==='POST' && r.url().split('?')[0]===backend+'/rest/v1/rpc/'+name &&
      r.request().frame().url()===target, {timeout:30000}),
    page.goto(target)
  ]);
  assert(entry.ok() && response?.ok() && page.url()===target);
  const request=entry.headers()['x-nf-request-id'];
  if (origin.startsWith('https:')) assert(request);
  return {data:await response.json(),request};
}

// Run the panel beside Nutrition with a member already provisioned for TEST
// intake. Compare the rendered values to that session's actual response.
async function intake(page,folder,receipt) {
  const {data,request}=await pageRead(page,'/member/detox/','member_health_questions');
  const panel=field(page,'intake');
  await panel.locator('dl').waitFor();
  const checks=[];
  for (const [key,label] of [['health71','Daily water intake'],['health92','Bowel consistency'],
        ['health93','Bowel movements per day'],['health98','Urinations per day']]) {
    const answer=data.answers?.[key] ?? data.carried?.[key];
    if (answer==null || answer==='') continue;
    const value=await panel.getByText(label,{exact:true}).locator('+ dd').textContent();
    assert.equal(value,String(answer));
    checks.push(label);
  }
  for (const [key,label] of [['bristol_stool_types','Common stool types'],['bowel_movement_frequency','Bowel frequency']]) {
    const answer=data.roadmap?.[key];
    if (!Array.isArray(answer) || !answer.length) continue;
    const value=await panel.getByText('Roadmap · '+label,{exact:true}).locator('+ dd').textContent();
    assert.equal(value,answer.join(', '));
    checks.push(label);
  }
  assert(checks.length>=2);
  await shot(panel,folder,'intake');
  receipt.intake={url:page.url(),request,matched:checks,displayed:await panel.locator('dd').count()};
}

async function track(a,b,folder,receipt,date) {
  const {origin}=new URL(a.url());
  assert.equal(new URL(b.url()).origin,origin);
  const route='/member/detox/?date='+date;
  const diary='/member/nutrition/?date='+date;
  const read='get_my_detox_markers';
  const mi=key=>field(a,key);
  const log=mi('list');
  const item=kind=>log.locator('article').filter({hasText:'TEST 465 '+kind});
  const report=receipt.detox={url:origin+route,date,ranges:[],steps:[]};
  const initial=await pageRead(a,route,read);
  report.request=initial.request;
  assert.equal(initial.data.date,date);
  assert.equal(initial.data.items.length,0);
  const form=mi('entry');
  for (const [kind,time] of [['bowel','08:15'],['urine','14:30']]) {
    await mi(kind).click();
    await form.locator('[name=time]').fill(time);
    if (kind==='bowel') {
      const types=form.locator('[name=type]');
      const labels=await types.locator('option').allTextContents();
      assert.equal(labels.length,8);
      for(let i=1;i<=7;i++) assert(labels[i].startsWith('Type '+i+' '));
      report.bristol=labels.slice(1);
      await types.selectOption('4');
      await form.locator('[name=duration]').selectOption('1');
    } else {
      await form.locator('[name=color]').press('Home');
      await form.locator('[name=color]').press('ArrowRight');
      await form.locator('[name=urineEase]').selectOption('1');
    }
    await form.locator('textarea').fill('TEST 465 '+kind);
    await shot(form,folder,kind);
    const [response]=await Promise.all([rpc(a,'save_my_detox_marker'),form.getByText('Save entry').click()]);
    assert(response.ok());
    await item(kind).waitFor();
    await mi('meals').filter({hasText:/kcal/}).waitFor();
    report.steps.push({kind,time,saved:await item(kind).innerText(),id:await response.json()});
  }
  const daily=rpc(a,'get_my_client_nutrition');
  const reloaded=await pageRead(a,route,read);
  assert.equal(reloaded.data.items.length,2);
  assert.deepEqual(reloaded.data.items.map(row=>row.id).sort(),report.steps.map(step=>step.id).sort());
  await item('bowel').getByText(/Bristol type 4/).waitFor();
  await item('urine').getByText(/Pale yellow · Relaxed/).waitFor();
  await shot(log,folder,'markers-reloaded');
  const expected=receipt.nutrition.totals;
  for (const [period,buckets,days] of [['Daily',4,1],['Weekly',7,7],['Monthly',5,30],['Annual',12,361]]) {
    const response=period==='Daily' ? await daily : (await Promise.all([
      rpc(a,'get_my_detox_nutrition'),mi('range').selectOption(period)
    ]))[0];
    assert(response.ok());
    const raw=await response.json();
    const rows=period==='Daily'?[raw.day]:raw;
    assert.deepEqual(rows.map(row=>row.date),[date]);
    await mi('meals').filter({hasText:/kcal/}).waitFor();
    const text=await mi('meals').innerText();
    const totals={};
    for (const [key,unit] of [['water_g','mL water'],['fiber_g','g fiber'],['protein_g','g protein'],['energy_kcal','kcal']]) {
      const amount=rows[0].totals[key];
      assert(Math.abs(expected[key]-amount)<0.00001,period+' '+key);
      totals[key]=amount;
      assert(text.includes(amount.toLocaleString('en-US',{maximumFractionDigits:1})+' '+unit));
    }
    assert.equal(await mi('chart').locator('li').count(),buckets);
    assert.equal(await mi('points').innerText(),'2 / '+(days*2));
    const counts={};
    for (const kind of ['bowel','urine']) {
      const values=await mi('chart').locator('.count.'+kind).evaluateAll(list=>list.map(n=>Number(n.lastChild.textContent)));
      const nonzero=period==='Daily'?(kind==='bowel'?1:2):buckets-1;
      assert.deepEqual(values,Array.from({length:buckets},(_,i)=>Number(i===nonzero)));
      counts[kind]=values;
    }
    report.ranges.push({period,dates:await mi('dates').innerText(),counts,score:await mi('points').innerText(),
      nutrition:text,totals,request:response.headers()['sb-request-id']});
    await shot(mi('frequency'),folder,period);
    if (period==='Daily') await a.screenshot({path:path.join(folder,'detox-viewport.png')});
  }
  const other=await pageRead(b,route,read);
  assert.deepEqual(other.data.items,[]);
  assert.deepEqual(other.data.counts,[]);
  await field(b,'list').getByText('No entries for this day.').waitFor();
  assert.equal(await field(b,'points').innerText(),'0 / 2');
  await field(b,'meals').filter({hasText:'No water'}).waitFor();
  await shot(field(b,'frequency'),folder,'second-member-markers');
  const [week]=await Promise.all([rpc(b,'get_my_detox_nutrition'),field(b,'range').selectOption('Weekly')]);
  assert(week.ok());
  assert.deepEqual(await week.json(),[]);
  await field(b,'meals').filter({hasText:'No water'}).waitFor();
  assert.equal(await field(b,'points').innerText(),'0 / 14');
  await shot(field(b,'frequency'),folder,'second-member-week');
  const templates=rpc(b,'get_my_meal_templates');
  const empty=await pageRead(b,diary,'get_my_client_nutrition');
  assert.deepEqual(empty.data.day.items,[]);
  assert.deepEqual(await (await templates).json(),[]);
  await b.locator('[data-nutrition=quick-slots] [value=lunch]').click();
  await shot(b.locator('[data-nutrition=quick]'),folder,'second-member-lunch');
  receipt.isolation={markers:0,score:'0 / 2',weeklyScore:'0 / 14',weeklyDiaryDays:0,diaryEntries:0,savedMeals:0,request:other.request,diaryRequest:empty.request};
  for(const kind of ['urine','bowel']){
    a.once('dialog',dlg=>dlg.accept());
    const [del]=await Promise.all([rpc(a,kind==='bowel'?'delete_my_bowel_entry':'delete_my_urination'),
      item(kind).getByText('Delete').click()]);
    assert(del.ok() && await del.json()===true);
    // Both the list and the graph clear while the new marker read is in flight.
    await mi('status').filter({hasText:/^Entry deleted\.$/}).waitFor();
    await mi('meals').filter({hasText:/kcal/}).waitFor();
    await mi('supplement-list').filter({hasText:'No supplements logged for this day.'}).waitFor();
    assert.equal(await item(kind).count(),0);
  }
  const final=await pageRead(a,route,read);
  assert.equal(final.data.items.length,0);
  await mi('list').getByText('No entries for this day.').waitFor();
  assert.equal(await mi('points').innerText(),'0 / 2');
  await mi('meals').filter({hasText:/kcal/}).waitFor();
  await shot(mi('frequency'),folder,'after-delete');
  report.deletedAfterReload=true;
  const persisted=await pageRead(a,diary,'get_my_client_nutrition');
  assert.deepEqual(persisted.data.day.items.map(i=>i.id).sort(),[...receipt.nutrition.entryIds].sort());
  for (const id of receipt.nutrition.entryIds) {
    const row=a.locator('[data-entry-id="'+id+'"]');
    const [removed]=await Promise.all([rpc(a,'delete_my_client_nutrition_item'),row.getByText('Remove').click()]);
    assert(removed.ok());
    await a.locator('[data-nutrition="browse"]:enabled').waitFor();
    assert.equal(await row.count(),0);
  }
  const saved=a.locator('[data-template-id="'+receipt.nutrition.templateId+'"]');
  const [forgotten]=await Promise.all([rpc(a,'delete_my_meal_template'),saved.getByText('Forget meal').click()]);
  assert(forgotten.ok());
  // refresh() clears every row before refetching. A detached element alone
  // cannot tell us whether a response belongs to this screen or the reload.
  await a.locator('[data-nutrition="diary-status"]').filter({hasText:'Saved meal removed.'}).waitFor();
  await a.locator('[data-nutrition="browse"]:enabled').waitFor();
  assert.equal(await saved.count(),0);
  const [none,cleared]=await Promise.all([
    rpc(a,'get_my_meal_templates').then(response=>response.json()),
    pageRead(a,diary,'get_my_client_nutrition')
  ]);
  assert.deepEqual(cleared.data.day.items,[]);
  assert.deepEqual(none,[]);
  await a.locator('[data-nutrition="browse"]:enabled').waitFor();
  assert.equal(await a.locator('[data-entry-id], [data-template-id]').count(),0);
  receipt.nutrition.removedAfterReload=true;
}
module.exports=track;
module.exports.intake=intake;
