'use strict';
// Chromium + PGlite. Every request is intercepted, including the local origin.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const memberProfileFixture = require('./member-profile-score-db.cjs');

const origin = 'http://127.0.0.1:4172';
const baseline = '48d0a0d3059b3a5a099b7fbee091875a9bbc12aa';
const output = process.env.RVA_B2_SCREENSHOTS;
const release = require('../config/release-338-public-files.json');
const assets = [
  ...[...release.review_338, ...release.review_342].filter(file => /^(member\/intake|assets\/fonts\/noto-sans)\//.test(file)),
  ...require('../config/public-files.json').filter(file => /^(?:js|css)\/health-profile/.test(file)),
  'health-profile.html','css/header87-continuity.css','css/enrollment82.css','js/environment.js',
  'portal/vitality-question-catalog.js','assets/images/revitalized-logo-dark-approved-v69.png','css/review-standard.css'
];
const migration = 'supabase/environment-migrations/member-profile/20261215170248_enrolled_profile_order.sql';
const basics = ['1988-06-08','Taylor Example','12 Example Street','Alex Example'];

// The historical page predates the preferences module.
const assetsFor = before => before ? assets : [...assets, ...release.acceptance_corrections.added];

function build(before) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(),'rva-b2-dist-'));
  for (const file of assetsFor(before)) {
    const target = path.join(dist,file);
    let bytes = before ? execFileSync('git',['show',baseline+':'+file]) : fs.readFileSync(file);
    // The normal build-site.cjs prepends the environment loader to Journey.
    if (file==='health-profile.html' && before) bytes = bytes.toString().replace('<head>',
      '<head><script src="/runtime-config.js"></script><script src="/js/environment.js"></script>');
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,bytes);
  }
  fs.writeFileSync(path.join(dist,'runtime-config.js'),'window.RVA_PUBLIC_CONFIG='+JSON.stringify({
    environment:'local', appOrigin:origin, supabaseUrl:origin, supabaseKey:'sb_publishable_fixture', paymentMode:'synthetic'
  }));
  return dist;
}

async function check(browser,{db,actor,call,health,id},mode,width,dist) {
  const before = mode==='before';
  const errors = [];
  const page = await browser.newPage({viewport:{width,height:width===390?844:960},reducedMotion:'reduce'});
  page.on('pageerror',error=>errors.push(error.message));
  const member = {id:id(3)};
  const profile = {saved_answers:{lead_08:'Prior lead answer'}, workflow:{current_step:'section_1'}};
  await db.exec("reset role; delete from private.mk4_profiles; set role authenticated");
  await actor(3);
  await page.addInitScript(user=>localStorage.setItem('sb-127-auth-token',JSON.stringify({
    user, access_token:'synthetic', refresh_token:'synthetic', expires_at:Math.floor(Date.now()/1000)+3600
  })),member);
  await page.route('**/*', async route=>{
    try {
      const request = route.request(), url = new URL(request.url());
      if(url.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js')
        return route.fulfill({path:'node_modules/@supabase/supabase-js/dist/umd/supabase.js'});
      assert.equal(url.origin,origin);
      if(url.pathname==='/auth/v1/user') return route.fulfill({json:member});
      if(url.pathname==='/rest/v1/my_client_files') return route.fulfill({json:[]});
      if(url.pathname==='/rest/v1/rpc/review_member_profile') {
        assert.equal(request.headers().authorization,'Bearer synthetic');
        const {op,payload,target} = request.postDataJSON();
        assert.equal(target,null);
        assert.ok(['read','save','finish'].includes(op));
        return route.fulfill({json:await call(op,null,payload)});
      }
      if(url.pathname==='/functions/v1/journey-link') return route.fulfill({json:{client_context:{
        full_name:'Rowan Example',email:'rowan@example.invalid',enrollment_for:'self',gender:'female'
      }}});
      if(url.pathname==='/functions/v1/health-profile-intake') {
        if(request.method()==='POST') {
          const {answers,current_step} = request.postDataJSON();
          assert.ok(!Object.keys(answers).some(key=>key.startsWith('lead_')));
          Object.assign(profile.saved_answers,answers);
          profile.workflow.current_step=current_step;
        }
        return route.fulfill({json:profile});
      }
      const file = url.pathname.slice(1).replace(/\/$/,'/index.html');
      assert.ok(assetsFor(before).includes(file) || file==='runtime-config.js',file);
      return route.fulfill({path:path.join(dist,file)});
    } catch(error) { errors.push(error.message); return route.abort(); }
  });
  const shot = async (surface,fullPage=false)=>{
    await page.evaluate(()=>document.fonts.ready);
    if (!before) assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),surface+' overflow');
    if(output) await page.screenshot({path:path.join(output,surface+'-'+mode+'-'+width+'.png'),fullPage,animations:'disabled'});
  };
  try {
    await page.goto(origin+'/member/intake/');
    await page.locator('[name=basic1]').waitFor();
    assert.equal(await page.locator('form [name^=lead]').count(),0);
    assert.equal(await page.locator('form [name]').count(),before?6:4);
    await shot('basic',true);
    for(const [i,answer] of basics.entries()) await page.locator('[name=basic'+(i+1)+']').fill(answer);
    const next = page.getByRole('button',{name:'Save and continue'});
    if(!before) await next.click();
    await page.locator('[name=height]').fill('172 cm');
    await page.locator('[name=weight]').fill('73 kg');
    await next.click();
    const heading = before?'Part 1 - Discovery Profile':'Part 1 - Health Diagnostic';
    await page.getByRole('heading',{name:heading}).waitFor();
    await page.reload();
    await page.getByRole('heading',{name:heading}).waitFor();
    if (!before) {
      const jump = page.getByRole('combobox',{name:'Go to profile page'});
      assert.deepEqual(await page.locator('form label select').evaluateAll(nodes=>nodes.map(n=>n.name)),
        ['rating2','rating1','rating4','rating5','rating3','rating6']);
      const form = page.locator('form');
      const first = await form.innerText();
      for (const phrase of ['past 30 days','The only wrong answer is a dishonest one',
        '1= Weak. Rarely doing it, with minimal results','10= Strong. Very consistent, with clear, reliable results',
        '1a. From 1-10, how consistently are you keeping hydrated, whole foods',
        'comfortable, regular bowel movements & urination?']) assert.ok(first.includes(phrase),phrase);
      await shot('diagnostic-ratings',true);
      await jump.selectOption({index:1});
      assert.match(await form.innerText(),/plant foods, fermented foods, and fibers that you digest well/);
      assert.match(await form.innerText(),/stable energy, mood, and libido by prioritizing your sleep/);
      await jump.selectOption({index:3});
      assert.match(await form.innerText(),/10\. Was there a specific illness,.*the health symptoms started\?/);
      await jump.selectOption({index:0});
    }
    assert.equal((await health('summary')).next_section,before?'Discovery Profile':'Health Diagnostic');
    const saved = await call('read');
    assert.deepEqual(basics.map((_,i)=>saved.answers['basic'+(i+1)]),basics);
    const summary = page.getByText('Basic Info · 4 of 4 saved',{exact:true});
    assert.equal(await summary.count(),before?0:1);
    if(!before) await summary.click();
    await page.locator('button').filter({hasText:'Edit saved answers'}).evaluate(el=>el.scrollIntoView({block:'center'}));
    await shot('resume');
    if(!before) {
      await page.getByRole('button',{name:'Edit saved answers'}).click();
      assert.equal(await page.locator('[name=basic1]').inputValue(),basics[0]);
      await page.locator('[name=basic4]').fill('Updated emergency contact');
      await page.getByRole('button',{name:'Save progress'}).click();
      await page.getByText('Progress saved.').waitFor();
      assert.equal((await call('read')).answers.basic4,'Updated emergency contact');
    }

    await page.goto(origin+'/health-profile.html?journey_token='+'a'.repeat(64));
    const stage=page.locator('[data-health91-stage]');
    await stage.locator('[name]').first().waitFor();
    await stage.evaluate(el=>{window.scrollTo({top:el.getBoundingClientRect().top+scrollY-112,behavior:'instant'});});
    assert.equal(await stage.locator('[name^=lead_]').count(),before?12:0);
    await shot('journey');
    if(!before) {
      assert.equal(await stage.locator('[name]').count(),4);
      for(const [i,answer] of basics.entries()) await stage.locator('[name=basic_0'+(i+1)+']').fill(answer);
      await page.locator('[data-health91-next]').click();
      await stage.locator('[name=diagnostic_01a]').first().waitFor();
      await page.reload();
      await stage.locator('[name=diagnostic_01a]').first().waitFor();
      assert.equal(profile.saved_answers.lead_08,'Prior lead answer');
      assert.deepEqual(basics.map((_,i)=>profile.saved_answers['basic_0'+(i+1)]),basics);
      // The legacy draft points to Discovery, but skipped the diagnostic.
      profile.workflow.current_step = 'section_4';
      profile.saved_answers.discovery_01 = 'Saved name';
      await page.reload();
      await stage.locator('[name=diagnostic_01a]').first().waitFor();
      for(let n=1;n<=11;n++) {
        assert.match(await stage.innerText(),/health diagnostic/i);
        const previous = await stage.locator('[name]').first().elementHandle();
        await page.locator('[data-health91-next]').click();
        await previous.waitForElementState('hidden');
      }
      assert.equal(await stage.locator('[name=discovery_01]').inputValue(),'Saved name');
      assert.match(await stage.innerText(),/part 2 · discovery profile/i);
    }
    assert.deepEqual(errors,[]);
    console.log('RVA B2 local',mode,width,'member save/reload and Journey order passed');
  } catch (error) {console.error(errors);throw error;} finally {await page.close();}
}

async function checkSummary({db,actor,call,health,id}) {
  // Preserve prior lead answers while allowing a member to fill missing basics.
  await db.exec(`reset role;
    insert into private.mk4_profiles values('${id(13)}','{"lead8":"Existing response"}',1,now());
    set role authenticated`);
  await actor(3);
  const summary = await health('summary');
  assert.equal(summary.profile_complete,false);
  assert.equal(summary.next_section,'Basic Info');
  let p = await call('read');
  assert.deepEqual(p.answers,{});
  await assert.rejects(call('save',null,{...p,answers:{lead8:'Overwrite'}}));
  await assert.rejects(call('finish',null,p),{code:'22023'});
  p.answers = {basic1:basics[0],basic2:basics[1],basic3:basics[2],basic4:basics[3]};
  p = await call('save',null,p);
  assert.equal((await call('summary')).next_section,'Measurements');
  Object.assign(p.answers,{height:'172 cm',weight:'73 kg'});
  p = await call('save',null,p);
  assert.equal((await call('summary')).next_section,'Health Diagnostic');
  for (let n=1;n<=12;n++) p.answers['rating'+n]='5';
  for (let n=2;n<=133;n++) if(!p.carried['health'+n]) p.answers['health'+n]='N/A';
  p = await call('save',null,p);
  assert.equal((await call('summary')).next_section,'Discovery Profile');
  for (let n=1;n<=63;n++) if(!p.carried['discovery'+n]) p.answers['discovery'+n]='N/A';
  const complete = await call('finish',null,p);
  assert.ok(complete.completed);
  assert.equal((await call('summary')).next_section,null);
  assert.equal((await call('summary')).profile_complete,true);
  assert.equal((await call('read')).answers.basic4,basics[3]);
  await db.exec('reset role');
  assert.equal((await db.query("select answers->>'lead8' as prior from private.mk4_profiles")).rows[0].prior,'Existing response');
}

(async()=>{
  const fixture=await memberProfileFixture();
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  try {
    for(const mode of output?['before','after']:['after']) {
      if(mode==='after') {
        await fixture.db.exec('reset role');
        await fixture.db.exec(fs.readFileSync(migration,'utf8'));
        await fixture.db.exec('delete from private.mk4_profiles');
        await checkSummary(fixture);
      }
      const dist = build(mode==='before');
      try {for(const width of [390,1440]) await check(browser,fixture,mode,width,dist);}
      finally {fs.rmSync(dist,{recursive:true,force:true});}
    }
  } finally {await browser.close(); await fixture.db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
