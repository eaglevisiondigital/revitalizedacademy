'use strict';

// Netlify serves the real pages. A synthetic session connects each browser
// to the same disposable PostgreSQL transaction. No requests leave the preview.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { Client } = require('pg');
const { chromium } = require('playwright-core');
const { PGHOST, PGDATABASE, RVA_TEST_DATABASE, REVIEW_ID, EXPECTED_COMMIT, RVA_PROOF_DIR } = process.env;
if (PGHOST !== '127.0.0.1' || PGDATABASE !== RVA_TEST_DATABASE || !/^rva_gate_\d+_\d+$/.test(PGDATABASE)) {
  throw Error('Disposable loopback database required');
}
assert.equal(REVIEW_ID, '434');
assert.match(EXPECTED_COMMIT, /^[0-9a-f]{40}$/);
const origin = 'https://deploy-preview-' + REVIEW_ID + '--revitalizedacademy.netlify.app';
const projectRef = 'nqijwrtgnivvkocwqkmh';
const coach = '68141214-0000-4000-8000-000000000002';
const member = '68141214-0000-4000-8000-000000000003';
const zoom = 'https://us02web.zoom.us/j/00000000000?pwd=TESTonly&from=coach';
const reply = 'https://example.invalid/plan/' + 'abc123'.repeat(13);
const db = new Client();
const rows = async (sql, args) => (await db.query(sql, args)).rows;
const files = ['member/coaching/coaching.js', 'member/coaching/coaching.css', 'member/messages/links.js',
  'member/messages/messages.js', 'member/messages/controls.js', 'member/messages/messages.css',
  'portal/portal-team-calendar.js', 'portal/portal-team-calendar.css', 'portal/portal-coaching.js',
  'portal/portal-member-messaging.js', 'portal/portal-member-messaging.css'];

async function receipt() {
  const res = await fetch(origin + '/coaching-links.json', { redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000) });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { commit: EXPECTED_COMMIT, projectRef });
}

async function waitForPreview() {
  for (let attempt = 0; ; attempt++) {
    try { await receipt(); break; }
    catch (error) { if (attempt >= 35) throw error; await pause(6000); }
  }
  const runtime = await fetch(origin + '/runtime-config.js', { redirect:'error', cache:'no-store' });
  assert.equal(runtime.status, 200);
  const config = JSON.parse((await runtime.text()).match(/^window.RVA_PUBLIC_CONFIG = (.*);/)[1]);
  assert.equal(config.appOrigin, origin);
  assert.equal(config.environment, 'staging');
  assert.equal(config.paymentMode, 'synthetic');
  assert.equal(config.supabaseUrl, 'https://' + projectRef + '.supabase.co');
  assert.equal(config.edgeBaseUrl, config.supabaseUrl + '/functions/v1');
  assert(config.supabaseKey === require('../../config/coaching-preview.json').supabaseKey);
  for (const file of files) {
    const response = await fetch(origin + '/' + file, { redirect:'error' });
    assert.equal(response.status, 200, file);
    assert(Buffer.from(await response.arrayBuffer()).equals(fs.readFileSync(file)), file);
  }
}

// Restrict the browser to these fixed queries. The member-specific inbox name
// in TEST maps to the recovered participant view for this single conversation.
async function query(actor, table, insert) {
  if (insert) {
    assert.equal(table, 'member_messages');
    assert.equal(insert.sender_user_id, actor);
    assert.equal(insert.body, actor === coach ? 'Here is the link for our call: ' + zoom : 'Thanks! Here is my plan: ' + reply);
    await rows('insert into public.member_messages(id,conversation_id,sender_user_id,sender_contact_id,body,created_at) values($1,$2,$3,$4,$5,clock_timestamp())',
      [insert.id, insert.conversation_id, actor, insert.sender_contact_id, insert.body]);
    return null;
  }
  switch (table) {
    case 'admin_team_calendar': return rows('select * from public.admin_team_calendar');
    case 'admin_staff_inbox': return rows('select * from public.admin_staff_inbox');
    case 'my_coaching_sessions': return rows("select * from public.my_coaching_sessions where status='scheduled' and scheduled_end >= now()");
    case 'my_coaching_requests': return rows('select * from public.my_coaching_requests');
    case 'my_member_dashboard': return rows('select * from public.my_member_dashboard');
    case 'client_access': return rows('select contact_id,membership_id from public.client_access where user_id=auth.uid()');
    case 'my_client_coach_conversations': return rows("select * from public.my_conversations where conversation_type='coach_client'");
    case 'member_messages': return rows('select * from public.member_messages where deleted_at is null order by created_at,id');
    case 'member_paid_access_allowed': return (await rows('select public.member_paid_access_allowed() as paid'))[0].paid;
    case 'get_my_member_primary_coach': return { coach_user_id: coach, display_name: 'Calendar coach' };
    case 'get_my_client_coach_message_people': return [{ user_id: coach, person_role: 'coach', display_name: 'Calendar coach' }];
    case 'mark_my_conversation_read': return true;
    case 'rva_scheduling_member_workspace': return { appointments: [] };
    default: return [];
  }
}

async function open(browser, actor) {
  await db.query("select set_config('request.jwt.claim.sub',$1,true)", [actor]);
  const staff = actor === coach;
  const page = await browser.newPage({
    viewport: staff ? { width: 1240, height: 920 } : { width: 390, height: 844 },
    timezoneId: 'America/Chicago', locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  page.setDefaultTimeout(12000);
  const failures = [];
  page.on('pageerror', e => { failures.push(e.message); console.error(e.message); });
  await page.exposeFunction('testReadWrite', async (name, insert) => {
    try { return await query(actor, name, insert); }
    catch (error) { failures.push(error.message); console.error(name, error.message); throw error; }
  });
  await page.context().route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== 'GET') return route.abort();
    // Use the fixture client instead of a live Supabase connection. Only mount
    // the two relevant workspaces in the staff shell.
    if (request.resourceType() === 'script' && url.pathname !== '/runtime-config.js' &&
        url.pathname !== '/js/environment.js' && !files.includes(url.pathname.slice(1)) &&
        !(url.pathname.startsWith('/member/') && !staff)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({ id, staff }) => {
    const user = { id, app_metadata: {} };
    const client = {
      auth: { onAuthStateChange(fn) { fn('INITIAL_SESSION', { user }); }, async getUser() { return { data: { user } }; } },
      async rpc(name) { return { data: await window.testReadWrite(name) }; },
      from(name) {
        let insert, single = false;
        const q = {
          insert(row) { insert = row; return q; },
          maybeSingle() { single = true; return q; },
          then(resolve, reject) {
            window.testReadWrite(name, insert).then(data => resolve({ data: single ? data[0] : data }), reject);
          },
        };
        for (const key of ['select','eq','gte','lt','limit','range','order','or','is','in','update']) q[key] = () => q;
        return q;
      },
    };
    window.supabase = { createClient: () => client };
    if (staff) {
      const session = { userId: id };
      window.RA_PORTAL = {
        authClient: client, currentUserId: () => id, captureStaffSession: () => session,
        isStaffSessionCurrent: s => s === session, hasPermission: () => true,
        staffDirectory: () => [{ user_id: id, role: 'coach', display_name: 'Calendar coach' }],
        createAuthenticatedTaskGuard() {
          let active;
          return { begin: () => active = { session }, current: task => task === active, cancel: () => { active = null; } };
        },
        showStatus: (target, text) => target.textContent = text, titleCase: s => s.replaceAll('_',' '),
        formatDate: s => new Date(s).toLocaleString('en-US', { dateStyle:'medium', timeStyle:'short' }),
      };
    }
  }, { id: actor, staff });
  const url = origin + (staff ? '/portal/' : '/member/coaching/');
  const res = await page.goto(url);
  assert.equal(res.status(), 200);
  assert.equal(page.url(), url);
  assert.equal(await page.evaluate(() => window.RVA_ENV?.projectRef), projectRef);
  if (staff) await page.evaluate(() => {
    document.querySelector('#shared-portal-page').hidden = true;
    for (const selector of ['#team-calendar-panel', '.staff-inbox-panel', '#staff-message-modal']) {
      document.body.append(document.querySelector(selector));
    }
    document.dispatchEvent(new Event('ra:permissions-loaded'));
  });
  return { page, async close() { await page.close(); assert.deepEqual(failures, []); } };
}

async function capture(page, name) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
  await page.screenshot({ path: path.join(RVA_PROOF_DIR, name + '.png'), animations:'disabled' });
}

async function checkLink(link, expected) {
  await link.waitFor();
  assert.equal(await link.getAttribute('href'), expected);
  assert.equal(await link.getAttribute('target'), '_blank');
  assert.match(await link.getAttribute('rel'), /noopener noreferrer/);
  assert.equal(await link.evaluate(a => !!a.closest('button')), false);
}

// Exercise the unmodified app and bundled SDK first. The fixture below is
// separate from this signed-out check and cannot establish live acceptance.
async function checkSignInScreens(browser) {
  for (const staff of [true, false]) {
    const page = await browser.newPage({
      viewport: staff ? { width:1240, height:920 } : { width:390, height:844 },
      serviceWorkers:'block', reducedMotion:'reduce',
    });
    await page.context().route('**/*', route => {
      const req = route.request();
      return req.method() === 'GET' && new URL(req.url()).origin === origin ? route.continue() : route.abort();
    });
    const response = await page.goto(origin + (staff ? '/portal/#calendar' : '/member/coaching/#appointments'));
    assert.equal(response.status(), 200);
    assert.equal(await page.evaluate(() => window.RVA_ENV?.projectRef), projectRef);
    const policy = response.headers()['content-security-policy'] || '';
    const connect = policy.split(';').map(s => s.trim()).find(s => s.startsWith('connect-src '));
    assert.equal(connect, "connect-src 'self' https://" + projectRef + '.supabase.co wss://' + projectRef + '.supabase.co');
    if (!staff) await page.locator('#sign-in').click();
    await page.locator('#login-form input[type=password]').waitFor();
    assert.equal(await page.evaluate(() => window.RVA_ENV?.projectRef), projectRef);
    assert.equal(await page.getByRole('link', { name:'Join Zoom meeting' }).count(), 0);
    await capture(page, staff ? 'signed-out-coach' : 'signed-out-member');
    await page.close();
  }
}

// A real click must request the full destination, including the query string.
// The context's external-request rule aborts navigation before it reaches Zoom.
const joinClicks = {};
async function checkJoin(page, link, role) {
  await checkLink(link, zoom);
  assert((await link.boundingBox()).height >= 44);
  const [request] = await Promise.all([
    page.context().waitForEvent('request', {
      predicate: req => req.isNavigationRequest() && req.method() === 'GET' && req.url() === zoom,
      timeout: 8000,
    }),
    link.click(),
  ]);
  joinClicks[role] = request.url();
  await page.bringToFront();
}

async function sendFromCoach(browser) {
  const { page, close } = await open(browser, coach);
  await page.locator('.team-calendar-person button').first().click();
  const dialog = page.locator('dialog[open]');
  const join = dialog.getByRole('link', {name:'Join Zoom meeting'});
  await join.waitFor();
  await capture(page, '01-coach-calendar');
  await checkJoin(page, join, 'coach');
  await page.keyboard.press('Escape');
  await page.locator('.staff-inbox-actions button').first().click();
  await page.locator('#staff-message-body').fill('Here is the link for our call: ' + zoom);
  await page.locator('#staff-message-form [type=submit]').click();
  await checkLink(page.locator('#staff-message-thread .mine p a'), zoom);
  await checkLink(page.locator('.staff-inbox-copy a'), zoom);
  await capture(page, '02-coach-sent');
  await close();
}

async function memberWalk(browser) {
  const { page, close } = await open(browser, member);
  await checkLink(page.locator('#workspace a.primary'), zoom);
  await checkLink(page.locator('.coaching-message-copy a'), zoom);
  await capture(page, '03-next-appointment');
  await page.getByRole('link', {name:'Appointments', exact:true}).click();
  const join = page.locator('.appointments a.primary');
  await join.waitFor();
  await capture(page, '04-appointments');
  await checkJoin(page, join, 'member');
  await page.getByRole('link', {name:'My Coach', exact:true}).click();
  await page.getByRole('link', {name:'Open Coach Messages'}).click();
  await checkLink(page.locator('#messages-list .message-preview a'), zoom);
  await capture(page, '05-member-inbox');
  await page.locator('#messages-list button.message-conversation').click();
  const received = page.locator('.message-row:not(.is-mine) p a');
  await checkLink(received, zoom);
  await received.click({ trial:true });
  await page.locator('#messages-video').click();
  await checkLink(page.locator('#messages-dialog a[target=_blank]'), zoom);
  await page.keyboard.press('Escape');
  await page.locator('#messages-body').fill('Thanks! Here is my plan: ' + reply);
  await page.locator('#messages-send').click();
  await checkLink(page.locator('.message-row.is-mine p a'), reply);
  await capture(page, '06-member-thread');
  await page.setViewportSize({width:320, height:880});
  await page.locator('.message-row.is-mine p a').click({ trial:true });
  assert(await page.locator('.message-bubble').evaluateAll(items => items.length === 2 &&
    items.every(item => item.scrollWidth <= item.clientWidth && item.getBoundingClientRect().right <= innerWidth)));
  await capture(page, '07-narrow-thread');
  await close();
}

test('signed-out gates, then same meeting and two-way links with simulated sessions', async () => {
  fs.mkdirSync(RVA_PROOF_DIR, { recursive:true });
  await waitForPreview();
  await db.connect();
  const browser = await chromium.launch({executablePath: process.env.RVA_CHROMIUM_EXECUTABLE});
  try {
    await checkSignInScreens(browser);
    await db.query(fs.readFileSync(path.join(__dirname, 'team-calendar-fixture.sql'), 'utf8'));
    const person = (await rows('select contact_id, membership_id from public.client_access where user_id=$1',[member]))[0];
    await rows('select private.ensure_coach_client_conversation($1,$2,$3,$4)', [person.contact_id,person.membership_id,member,coach]);
    await db.query("set local role authenticated; set local request.jwt.claim.role='authenticated'; set local calendar.paid='yes'");
    await rows("select set_config('request.jwt.claim.sub',$1,true)", [coach]);
    await rows("insert into public.coaching_sessions(contact_id,membership_id,coach_user_id,status,scheduled_start,scheduled_end,format,location_url,created_by) values($1,$2,auth.uid(),'scheduled',now()+interval '1 hour',now()+interval '90 minutes','Zoom / video',$3,auth.uid())",
      [person.contact_id,person.membership_id,zoom]);
    await sendFromCoach(browser);
    await memberWalk(browser);
    const staff = await open(browser, coach);
    await checkLink(staff.page.locator('.staff-inbox-copy a'), reply);
    await staff.page.locator('.staff-inbox-actions button').first().click();
    await checkLink(staff.page.locator('#staff-message-thread .staff-message-bubble:not(.mine) p a'), reply);
    await capture(staff.page, '08-coach-received');
    await staff.close();
    await receipt();
    fs.writeFileSync(path.join(RVA_PROOF_DIR,'proof.json'), JSON.stringify({
      origin, commit: EXPECTED_COMMIT, projectRef, files, browser: browser.version(), joinClicks,
      data: 'Synthetic TEST sessions, isolated PostgreSQL and member access fixture. No shared writes.',
    }, null, 2));
  } finally {
    await browser.close();
    await db.query('rollback');
    await db.end();
  }
});
