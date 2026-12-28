'use strict';

// Browser proof against the PR assets. Only the synthetic session and unrelated
// dashboard reads are fixtures. Feature RPCs run as authenticated on loopback.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { previewOrigin, localOrigin, smokeBuild } = require('../../scripts/staging/round-preview/round-d-check.cjs');
const { Client } = require('pg');
const { chromium } = require('playwright-core');
const { PGHOST, PGDATABASE, RVA_TEST_DATABASE, REVIEW_ID, EXPECTED_COMMIT, RVA_PROOF_DIR } = process.env;
if (PGHOST !== '127.0.0.1' || PGDATABASE !== RVA_TEST_DATABASE || !/^rva_gate_\d+_\d+$/.test(PGDATABASE)) {
  throw Error('Disposable loopback database required');
}
const smoke = process.env.ROUND_D_CHECK === 'smoke';
const hosted = !smoke && Boolean(REVIEW_ID);
let origin = localOrigin, files;
if (process.env.CI || REVIEW_ID) {
  const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const preview = previewOrigin(process.env,event);
  if (hosted) origin = preview;
  else assert(smoke, 'CI requires an explicit Round D check');
}
const output = path.resolve(RVA_PROOF_DIR);
const db = new Client();
const staff = '68141214-0000-4000-8000-000000000001';
const female = '68141223-0000-4000-8000-000000000001';
const male = '68141223-0000-4000-8000-000000000002';

async function receipt() {
  if (smoke) {
    const local = JSON.parse(fs.readFileSync(files.asset(new URL('/weekly-build.json',origin)), 'utf8'));
    assert.deepEqual(local, {commit:EXPECTED_COMMIT,projectRef:'ferlxtisjxdvkjkgkqiy'});
    return;
  }
  if (!hosted) return;
  const res = await fetch(origin + '/round-d.json', { redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000) });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { commit:EXPECTED_COMMIT, projectRef:'ferlxtisjxdvkjkgkqiy' });
}

async function waitForPreview() {
  for (let attempt = 0; ; attempt++) {
    try { await receipt(); break; }
    catch (error) { if (!hosted || attempt >= 35) throw error; await pause(6000); }
  }
  for (const file of ['portal/portal-team-calendar.js','portal/portal-team-calendar.css','portal/portal-coaching.js',
    'portal/portal-action-center.js','member/progress/page.js','member/progress/progress.js',
    'member/progress/cycle.js','member/progress/weekly-checkin.css']) {
    if (smoke) {
      assert(fs.readFileSync(files.asset(new URL('/'+file,origin))).equals(fs.readFileSync(file)),file);
      continue;
    }
    const response = await fetch(origin + '/' + file, { redirect:'error' });
    assert.equal(response.status, 200, file);
    assert(Buffer.from(await response.arrayBuffer()).equals(fs.readFileSync(file)), file);
  }
}

// Named arguments exercise the same RPC contract as PostgREST. No arbitrary
// queries, accounts or function names come from a page.
const parameters = new Map([
  ['check_schedule_capacity','staff_id start contact_id exclude_id'],
  ['schedule_calendar_appointment','staff_id start end zone type format location_url contact_id first last email secondary_email frequency count until'],
  ['reschedule_calendar_item','item_type item_id start end zone expected_start secondary_email'],
  ['my_cycle_available','expected_contact_id'],
  ['get_my_cycle_month','expected_contact_id month'],
  ['set_my_cycle_day','expected_contact_id day period ovulation'],
]);
const calls = [];
async function rpc(name, args) {
  const fields = parameters.get(name)?.split(' ').map(k => 'p_' + k);
  assert(fields);
  assert.deepEqual(Object.keys(args).sort(), [...fields].sort());
  const params = fields.map((key, i) => key + ' => $' + (i+1));
  const { rows } = await db.query('select public.' + name + '(' + params + ') as data', fields.map(key => args[key]));
  calls.push(name);
  return rows[0];
}

async function open(browser, user, route, viewport) {
  const page = await browser.newPage({ viewport, offline:smoke, timezoneId:'America/Chicago', locale:'en-US', serviceWorkers:'block' });
  page.setDefaultTimeout(40000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await db.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);
  const actor = await db.query('select contact_id from public.profiles where user_id=$1',[user]);
  await page.exposeFunction('runRoundD', rpc);
  await page.exposeFunction('listBookings', async (start, end) => {
    assert.equal(user, staff);
    const { rows } = await db.query('select * from public.admin_team_calendar where scheduled_start >= $1 and scheduled_start < $2 order by scheduled_start', [start,end]);
    return rows;
  });
  // No external requests, real credentials, hosted data or outbound messages.
  await page.route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin !== origin || r.request().method() !== 'GET') return r.abort();
    if (r.request().resourceType() === 'script' &&
        !/^\/(member\/|portal\/portal-team-calendar\.js|js\/environment\.js|runtime-config\.js)/.test(url.pathname)) {
      return r.abort();
    }
    if (smoke) {
      const file = files.asset(url);
      return file ? r.fulfill({path:file}) : r.abort();
    }
    return r.continue();
  });
  await page.addInitScript(({ id, contact, coach }) => {
    const client = {
      auth:{ onAuthStateChange() {}, getUser:async () => ({ data:{ user:{ id } } }) },
      async rpc(name, args) {
        if (name === 'member_paid_access_allowed') return { data:true };
        if (name === 'get_my_client_progress') return { data:{ start_date:args.p_start_date, end_date:args.p_end_date,
          weight:[], habits:[], nutrition:{ planned:0,completed:0 } } };
        if (name === 'member_health_questions') return { data:null };
        if (name.startsWith('get_my_') && !name.includes('cycle')) return { data:null };
        return window.runRoundD(name, args);
      },
      from(table) {
        let start, end;
        const query = {
          gte(k,v) { start = v; return query; }, lt(k,v) { end = v; return query; },
          maybeSingle() { return { data:{ contact_id:contact } }; },
          async then(resolve) {
            if (table === 'bowel_entries') return resolve({ data:[], count:0 });
            resolve({ data:table === 'admin_team_calendar' ? await window.listBookings(start,end) : [] });
          }
        };
        for (const method of ['select','eq','in','not','order','limit','range','is','lte']) query[method] = () => query;
        return query;
      }
    };
    window.supabase = { createClient:() => client };
    if (coach) window.RA_PORTAL = {
      authClient:client, currentUserId:() => id,
      hasPermission:key => ['coaching.view','coaching.manage','crm.view','crm.manage'].includes(key),
      captureStaffSession:() => id,
      isStaffSessionCurrent:token => token === id, staffDirectory:() => [{ user_id:id, display_name:'Calendar owner', role:'owner' }],
      createAuthenticatedTaskGuard() { let rev=0; return { begin:() => ++rev, current:n => n === rev, cancel:() => rev++ }; },
      showStatus:(target, text) => { target.textContent=text; }, loadDashboard:async () => {},
      formatDate:s => new Date(s).toLocaleString('en-US',{ dateStyle:'medium',timeStyle:'short' }),
      titleCase:s => s.replaceAll('_',' ').replace(/\b\w/g, l => l.toUpperCase())
    };
  }, { id:user, contact:actor.rows[0].contact_id, coach:user === staff });
  const res = await page.goto(origin + route);
  assert.equal(res.status(),200);
  assert.equal(page.url(), origin + route);
  const runtime = await page.evaluate(() => {
    const config = window.RVA_ENV;
    return [config?.projectRef, config?.environment, config?.paymentMode, config?.appOrigin];
  });
  assert.deepEqual(runtime, ['ferlxtisjxdvkjkgkqiy', hosted ? 'staging' : 'local', 'synthetic', origin]);
  console.log(origin + route, res.headers()['x-nf-request-id'] || 'local');
  if (user === staff) await page.evaluate(() => {
    // Mount the real Calendar panel without initializing other staff workspaces.
    document.querySelector('#shared-portal-page').hidden = true;
    document.body.append(document.querySelector('#team-calendar-panel'));
    document.dispatchEvent(new Event('ra:permissions-loaded'));
  });
  return { page, async close() { await page.close(); assert.deepEqual(errors, []); } };
}

async function capture(page, name) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
  await page.screenshot({ path:path.join(output,name + '.png'), animations:'disabled' });
}
async function appointments(browser) {
  const { page, close } = await open(browser,staff,'/portal/',{ width:1320,height:1060 });
  const field = id => page.locator('#calendar-' + id);
  await field('create').click();
  await field('person-mode').selectOption('lead');
  for (const [key,value] of Object.entries({ first:'Jamie', last:'Rivera', email:'jamie@example.invalid',
    'secondary-email':'alex@example.invalid', start:'2028-01-31T09:00' })) await field(key).fill(value);
  await field('frequency').selectOption('monthly');
  await field('count').fill('4');
  await field('count').press('Tab');
  await capture(page,'01-booking');
  await field('book').click();
  await page.locator('.team-calendar-person button').click();
  const dialog = page.locator('dialog[open]');
  assert.match(await dialog.innerText(),/alex@example.invalid/);
  await capture(page,'02-details');
  await dialog.getByText('Reschedule',{ exact:true }).click();
  await field('start').fill('2028-02-01T10:30');
  await field('start').press('Tab');
  await page.setViewportSize({ width:390,height:844 });
  await capture(page,'03-move');
  await field('book').click();
  await field('result').filter({hasText:'Appointment updated'}).waitFor();
  await page.locator('.team-calendar-person button').waitFor();
  const result = await db.query("select to_char(scheduled_start at time zone 'America/Chicago','MM-DD HH24:MI') slot from public.admin_team_calendar where frequency='monthly' order by occurrence_number");
  assert.deepEqual(result.rows.map(r => r.slot), ['02-01 10:30','02-29 09:00','03-31 09:00','04-30 09:00']);
  assert.equal(await page.locator('[data-cycle-tab],.rva-cycle').count(),0);
  await close();
}
async function tracker(browser) {
  const mobile = { width:390,height:844 };
  const { page, close } = await open(browser,female,'/member/progress/?section=program',mobile);
  const tab = page.locator('[data-cycle-tab]');
  const ctl = key => page.locator('[data-cycle="' + key + '"]');
  const day = n => page.locator('.rva-cycle-grid button').nth(n-1);
  await tab.click();
  await ctl('previous').click();
  for (const n of [4,5,6,7,18]) {
    await day(n).click();
    await ctl(n === 18 ? 'ovulation' : 'period').check();
    await ctl('save').click();
    await page.getByText('Entry saved.',{exact:true}).waitFor();
  }
  await page.reload();
  await tab.click();
  await ctl('previous').click();
  await day(18).click();
  assert.equal(await ctl('ovulation').isChecked(),true);
  assert.equal(await page.locator('[data-day] .rva-cycle-period').count(),4);
  await capture(page,'04-cycle');
  await ctl('ovulation').uncheck();
  await ctl('save').click();
  await page.getByText('Entry removed.',{exact:true}).waitFor();
  await page.reload();
  await tab.click();
  await ctl('previous').click();
  await day(18).click();
  assert.equal(await ctl('ovulation').isChecked(),false);
  await close();

  const initial = calls.length;
  const partner = await open(browser,male,'/member/progress/',mobile);
  await partner.page.locator('[role=tab]').first().waitFor();
  for (let i=0; i<50 && !calls.slice(initial).includes('my_cycle_available'); i++) await pause(100);
  assert.deepEqual(calls.slice(initial),['my_cycle_available']);
  await partner.page.locator('#progress-search-toggle').click();
  assert.doesNotMatch(await partner.page.locator('body').innerText(),/cycle|ovulation|period and/i);
  await capture(partner.page,'05-partner');
  await partner.close();
}

test('Round D Calendar and private tracker in Chrome', async t => {
  if (smoke) {
    files = smokeBuild(EXPECTED_COMMIT);
    t.after(files.close);
  }
  fs.mkdirSync(output,{recursive:true});
  await waitForPreview();
  await db.connect();
  const browser = await chromium.launch({ executablePath:process.env.RVA_CHROMIUM_EXECUTABLE });
  try {
    for (const file of ['team-calendar-fixture.sql','member-cycle-fixture.sql']) {
      await db.query(fs.readFileSync(path.join(__dirname,file),'utf8'));
    }
    await db.query("set local role authenticated; select set_config('request.jwt.claim.role','authenticated',true)");
    await appointments(browser);
    await tracker(browser);
    await receipt();
    fs.writeFileSync(path.join(output,'proof.json'), JSON.stringify({
      scope:smoke?'offline smoke':hosted?'hosted assets':'local server', signedIn:false,
      origin, commit:EXPECTED_COMMIT, calls, data:'Synthetic sessions with disposable PostgreSQL. No shared writes.'
    },null,2));
  } finally {
    await browser.close();
    await db.query('rollback');
    await db.end();
  }
});
