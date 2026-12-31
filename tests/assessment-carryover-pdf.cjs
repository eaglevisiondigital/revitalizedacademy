'use strict';
// Offline browser test. Requires Playwright Chromium and Poppler's pdftotext.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright');

const record = {
  revision:3, mk4_edition:2, source:'linked', carried:{},
  answers:{lead1:'Synthetic Client',basic1:'BirthdayMarker',height:'174 cm',
    health67:'CoachOverride',health68:'LongStart '+ 'long answer '.repeat(200)+'LongEnd',discovery62:'FinalMarker',health123:'Café — déjà vu\nSecondLine'},
  roadmap:{most_concerning_symptoms:['SymptomMarker'],bowel_movement_frequency:['2–4/day'],
    regular_supplements:['Yes'],regular_supplements_details:['OriginalMarker'],
    primary_goals:['Energy','Sleep','Other'],primary_goals_other:['Mobility'],
    qol_sleep:[0],ninety_day_goal:['GoalMarker']}
};
async function open(t) {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page = await browser.newPage({offline:true});
  const root = 'member/intake/';
  const html = readFileSync(root+'index.html','utf8').replace(/<script.*?<\/script>|<link[^>]+>|<img[^>]+>/g,'');
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.goto('http://127.0.0.1/member/intake/?coach');
  await page.evaluate(data=>{
    window.RVA_ENV={};
    window.supabase={createClient:()=>({
      auth:{onAuthStateChange(){},getUser:async()=>({data:{user:{id:'staff'}}})},
      rpc:async(name,{op,target})=>{
        if(name==='review_member_profile' && op==='clients') return {data:[
          {name:'Synthetic Client',id:'one',email:'fake@example.invalid'},
          {name:'Second Client',id:'two',email:'second@example.invalid'}]};
        if(op==='read' && target==='one') return {data};
        if(op==='read' && target==='two') return {data:{answers:{},carried:{},source:null,roadmap:{}}};
        throw Error('Unexpected RPC');
      }
    })};
  },record);
  for(const path of [root+'intake.css','css/review-standard.css']) await page.addStyleTag({path});
  for(const path of ['portal/vitality-question-catalog.js',root+'questions.js',root+'health-questions.js',
    root+'health-guide.js',root+'intake.js']) await page.addScriptTag({path});
  await page.selectOption('select','one');
  await page.waitForSelector('dl',{state:'attached'});
  return page;
}

test('coach review resolves matching Roadmap fields and keeps saved answers',async t=>{
  const page=await open(t);
  const value=label=>page.locator('dt').filter({hasText:label}).locator('+ dd').textContent({timeout:2000});
  assert.equal(await value(/^67\. What supplements/),'CoachOverride');
  assert.equal(await value(/^3\. What symptoms/),'SymptomMarker · Vitality Roadmap');
  assert.equal(await value(/^93\./),'2–4/day · Vitality Roadmap');
  assert.equal(await page.getByText('Energy, Sleep, Mobility · Vitality Roadmap',{exact:true}).count(),1);
});

test('Chromium PDF contains every review heading, prompt and value even with closed groups',async t=>{
  const page=await open(t);
  await page.locator('details:has(dl) summary').first().click();
  const groups=page.locator('details:has(dl)');
  const states=()=>groups.evaluateAll(items=>items.map(item=>item.open));
  const before=await states();
  const rows=await page.locator('details:has(dl) :is(summary,dt,dd)').allTextContents();
  assert.ok(rows.length>400);
  const compact=s=>s.normalize('NFKC').replace(/\s/g,'');
  const pdf=async()=>compact(execFileSync('pdftotext',['-raw','-','-'],{input:await page.pdf(),encoding:'utf8'}));
  const text=await pdf();
  let offset=0;
  const missing=rows.filter(row=>{
    const expected=compact(row);
    const found=text.indexOf(expected,offset);
    if(found===-1) return true;
    offset=found+expected.length;
    return false;
  });
  t.diagnostic(rows.length+' headings, questions and values checked in order');
  assert.equal(missing.length,0,JSON.stringify(missing.slice(0,3)));
  assert.deepEqual(await states(),before);
  assert.ok(text.includes('fake@example.invalid'));
  assert.ok(!text.includes('second@example.invalid'));
  assert.ok(!text.includes('Coachingplan'));
  await page.evaluate(()=>{window.print=()=>{window.printCalled=true;};});
  await page.getByRole('button',{name:'Print assessment / Save as PDF'}).click();
  assert.equal(await page.evaluate(()=>window.printCalled),true);
  await page.selectOption('select','two');
  assert.ok(!(await pdf()).includes('SymptomMarker'));
});
