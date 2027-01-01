'use strict';

// Use only the two pinned TEST deployments. Never substitute local files or API responses.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { setTimeout: pause } = require('node:timers/promises');
const project = 'ferlxtisjxdvkjkgkqiy';
const before = 'https://6b2afc6deeaef8f9f98b9d92--revitalizedacademy.netlify.app';
const after = 'https://deploy-preview-425--revitalizedacademy.netlify.app';
const baseSHA = '725edac3bf216f6568c6ccdc0c9aa3b9cda39b22';
const headSHA = process.env.EXPECTED_COMMIT;
const options = { viewport: { width:390, height:844 }, timezoneId:'America/Chicago',
  locale:'en-US', reducedMotion:'reduce', serviceWorkers:'block' };

async function check(origin, commit) {
  const r = await fetch(origin + '/round-a.json', { redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000) });
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(), {commit, projectRef:project});
  const runtime = await fetch(origin + '/runtime-config.js', {redirect:'error'});
  const config = JSON.parse((await runtime.text()).match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert(config.allowedOrigins.includes(origin) && config.environment === 'staging' && config.paymentMode === 'synthetic');
  assert.equal(config.supabaseUrl, 'https://' + project + '.supabase.co');
  assert.match(config.supabaseKey, /^sb_publishable_/);
}

async function open(page, origin, route) {
  const url = origin + '/member/' + route;
  const response = await page.goto(url, {waitUntil:'domcontentloaded'});
  assert.equal(response.status(),200);
  assert.equal(new URL(page.url()).origin,origin);
  assert.equal(await page.evaluate(() => window.RVA_ENV?.projectRef),project);
  return response.headers()['x-nf-request-id'];
}

async function gates(browser) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(15000);
  const routes = [
    ['app/', 'Sign in through your account to continue.'],
    ['progress/', 'Sign in through your account to view your progress.'],
    ['habits/', 'Sign in through your account to track your habits.'],
    ['courses/?view=detox', 'Sign in through your account to view your courses.'],
    ['workouts/', 'Sign in through your account to continue.']
  ];
  for (const origin of [before, after]) {
    await open(page, origin, '');
    await page.locator('#login-form').waitFor();
    for (const [route, message] of routes) {
      const id = await open(page, origin, route);
      await page.getByText(message, {exact:true}).first().waitFor();
      assert.equal(await page.locator('.shell-dock:visible, #health-score:visible, [data-workout-id]:visible').count(),0);
      console.log('Signed out', origin, route, id);
    }
    assert.equal(await page.locator('#shell-menu nav[aria-label="Sections"] a').count(),5);
    const js = await fetch(origin + '/member/progress/progress.js', {redirect:'error'});
    assert(js.ok);
    const bytes = Buffer.from(await js.arrayBuffer());
    if (origin === before) {
      const hash = require('node:crypto').createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
      assert.equal(hash, '1bc60733ca4ba0aaa3ff9959035accc022ccc4c3');
    } else {
      assert(bytes.equals(require('node:fs').readFileSync('member/progress/progress.js')));
      for (const route of ['coaching/', 'files/', 'messages/', 'nutrition/', 'recipes/', 'community/', 'family/',
        'events/', 'courses/?view=mine', 'ai-coach/', 'program-library/']) {
        const result = await fetch(origin + '/member/' + route, {redirect:'error'});
        assert.equal(result.status,200,route);
        assert((await result.text()).includes('member-dock.js'),route);
      }
    }
    console.log('Verified Progress script',origin,bytes.length);
  }
  await page.close();
}

// Run outside CI with two disposable TEST members. Member A needs an incomplete
// profile, dated entries, a score and the 5x15 assignment. Member B has Core.
// The walk changes A's dashboard preference. It never writes health or workout data.
async function memberWalk(browser) {
  assert(!process.env.CI);
  const members = JSON.parse(process.env.RVA_ROUND_A_TEST_MEMBERS);
  assert.equal(members.length, 2);
  const [a,b] = members;
  assert(a.email !== b.email && a.assignment !== b.assignment);
  for (const m of members) {
    assert(/@example\.invalid$/.test(m.email) && m.password && m.assignment);
  }
  async function signIn(origin, member) {
    const page = await browser.newPage(options);
    page.setDefaultTimeout(15000);
    await open(page, origin, '');
    await page.fill('#email', member.email);
    await page.fill('#password', member.password);
    const loggedIn = page.waitForResponse(r => r.url().startsWith('https://' + project + '.supabase.co/auth/v1/token?grant_type=password') && r.status()===200);
    await page.click('#sign-in');
    await loggedIn;
    await page.locator('#account-panel:visible, #client-workspace:visible').first().waitFor();
    await page.waitForLoadState('networkidle');
    await open(page,origin,'app/');
    await page.locator('#client-workspace').waitFor();
    return page;
  }
  async function signOut(page, origin) {
    await open(page,origin,'app/');
    await page.click('.shell-toggle');
    await page.click('#client-sign-out');
    await page.waitForURL(origin + '/member/');
    await page.locator('#login-form').waitFor();
    await page.close();
  }
  for (const origin of [before,after]) {
    const page = await signIn(origin,a);
    try {
      const samples = {progress:[],habits:[]};
      for (let i=0;i<=5;i++) {
        for (const name of ['progress','habits']) {
          await open(page, origin, name + '/');
          const ready = name==='progress' ? '.rva-progress-weight strong' : '#habit-list li';
          await page.locator(ready).first().waitFor();
          if (name==='progress') await page.locator('.rva-progress-habits strong').first().waitFor();
          const elapsed = await page.evaluate(() => Math.round(performance.now()));
          if (i) samples[name].push(elapsed);
        }
      }
      console.log(origin, 'Navigation to populated view in ms', samples);
    } finally { await signOut(page,origin); }
  }
  const home = await signIn(after,a);
  try {
    await home.locator('#health-score').waitFor();
    assert.equal(Number(await home.innerText('#health-score')),a.score);
    await home.locator('#profile-dismiss:visible, #profile-remove:visible').first().waitFor();
    if (await home.isVisible('#profile-dismiss')) await home.click('#profile-dismiss');
    await home.click('#profile-remove');
    await home.locator('#profile-paused').waitFor({state:'hidden'});
    await home.reload();
    await removed(home);
  } finally { await signOut(home,after); }

  async function removed(page) {
    await page.locator('#health-score').waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#member-intake:visible, #profile-paused:visible').count(),0);
    assert.equal(Number(await page.innerText('#health-score')),a.score);
  }
  const routes = {
    Dashboard:['Today','Coaching','Biometrics','My Files','Messaging'],
    'My Program':['Biometrics','Nutrition','Detox','Workouts','Habits','Recipes','Progress'],
    Community:['Feed','Family Hub','Events','Challenges','Groups'],
    Learn:['My Courses','Core Content','Library'],
    Advisor:['AI Health Advisor','Conversation History']
  };
  for (const member of members) {
    const page = await signIn(after,member);
    try {
      if (member===a) {
        await removed(page);
        console.log('Today score and removal verified across reload and sign-in');
        for (const [section,labels] of Object.entries(routes)) {
          await page.click('.shell-toggle');
          await page.locator('#shell-menu').getByRole('link',{name:section,exact:true}).click();
          const dock = page.locator('.shell-dock[aria-label="' + section + ' shortcuts"]:visible');
          await dock.waitFor();
          for (const [i,label] of labels.entries()) {
            if (i>=4) await dock.getByRole('button',{name:'More'}).click();
            const source = i>=4 ? page.locator('#shell-more') : dock;
            const link = source.getByRole('link',{name:label,exact:true});
            const target = await link.getAttribute('href');
            await Promise.all([page.waitForEvent('domcontentloaded'),link.click()]);
            const fromProgram = section==='My Program' && label==='Biometrics';
            if (fromProgram) await page.locator('.rva-bio-score').waitFor();
            else await dock.waitFor();
            await page.locator('.shell-dock a[aria-current], #shell-more a[aria-current]').getByText(label,{exact:true}).waitFor({state:'attached'});
            assert.equal(new URL(page.url()).pathname, new URL(target,after).pathname);
            if (fromProgram) {
              assert.equal(page.url(), after+'/member/progress/');
              await page.click('.shell-toggle');
              await page.locator('#shell-menu').getByRole('link',{name:section,exact:true}).click();
              await dock.waitFor();
            }
            if (label==='Detox') {
              await page.locator('h1:text-is("Detox Markers Tracking")').waitFor();
              await page.locator('[data-marker="bowel"]').waitFor();
              await page.getByRole('link',{name:'Assigned guides'}).waitFor();
              assert.equal(page.url(),after+'/member/detox/');
            }
            console.log(section,label,target);
          }
        }
        await open(page,after,'progress/');
        for (const name of ['Weight history','Habit history']) {
          const panel = page.locator('details').filter({has:page.getByText(name,{exact:true})});
          await panel.locator('summary').click();
          const dates = panel.locator('tbody tr td:first-child');
          await dates.first().waitFor();
          const more = panel.getByRole('button',{name:'Show older entries'});
          while (await more.isVisible()) {
            const count = await dates.count();
            await more.click();
            await dates.nth(count).waitFor();
          }
          const rows = (await dates.allTextContents()).map(Date.parse);
          assert(rows.length>1 && rows.at(-1)<rows[0] && rows.every((v,i) => Number.isFinite(v) && (!i || v<=rows[i-1])));
          console.log(name,rows.length,await dates.first().innerText(),await dates.last().innerText());
        }
      }
      const read = page.waitForResponse(r => r.url().includes('/rpc/get_my_client_workouts') && r.status()===200);
      await open(page,after,'workouts/');
      const assigned = (await (await read).json()).workouts.filter(row=>row.status!=='cancelled');
      await page.getByRole('tab',{name:'Library',exact:true}).click();
      const cards = page.locator('#client-workouts-panel [data-workout-id]');
      await cards.first().waitFor();
      assert.deepEqual((await cards.evaluateAll(items=>items.map(el=>el.dataset.workoutId))).sort(),assigned.map(w=>w.id).sort());
      assert.equal(assigned.filter(w=>w.title===member.assignment).length,1);
      assert(!assigned.some(w=>w.title===(member===a?b:a).assignment));
      if (member===a) {
        await cards.filter({hasText:member.assignment}).click();
        await page.locator('.client-workouts-targets').waitFor();
        assert.equal((await page.locator('.client-workouts-player').innerText()).match(/5 sets of 15 reps/g)?.length,1);
      }
      console.log(member===a?'Member A':'Member B',assigned.length,'assignments verified');
    } finally { await signOut(page,after); }
  }
}

async function main() {
  assert.match(headSHA, /^[a-f0-9]{40}$/);
  await check(before,baseSHA);
  for (let attempt=0; ; attempt++) {
    try { await check(after,headSHA); break; }
    catch (error) { if (attempt >= 30) throw error; await pause(5000); }
  }
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE, headless:true});
  try {
    await gates(browser);
    if (process.env.RVA_ROUND_A_TEST_MEMBERS) await memberWalk(browser);
    await check(after,headSHA);
    console.log('Verified both hosted TEST builds and their signed-out gates.',baseSHA,headSHA);
  } finally { await browser.close(); }
}
main().catch(error => {
  console.error(process.env.RVA_ROUND_A_TEST_MEMBERS ? 'TEST member walk failed. Check the last completed step.' : error);
  process.exitCode = 1;
});
