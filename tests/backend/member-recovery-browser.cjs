// Opt-in proof only. Run via RVA_RECOVERY_PREVIEW_PROOF=1 npm run test:backend.
// Auth uses generated users in the isolated RVA preview. The database, Edge
// handler, browser pages and sender capture run locally. No Resend transport.
'use strict';
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { Client } = require('pg');
const { createClient } = require('@supabase/supabase-js');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
const { createHandler } = require('../../supabase/functions/member-password-reset/handler.ts');
const { sendReset } = require('../../supabase/functions/member-password-reset/mail.ts');
const { permission_defaults } = require('../../supabase/baselines/2026-09-26/metadata.json');

const env = process.env;
const ref = 'ferlxtisjxdvkjkgkqiy';
const preview = 'https://' + ref + '.supabase.co';
const key = env.RVA_PR277_PREVIEW_SERVICE_ROLE_KEY;
const publishable = env.RVA_R12_PREVIEW_PUBLISHABLE_KEY;
if (env.RVA_RECOVERY_PREVIEW_PROOF !== '1' || env.PGHOST !== '127.0.0.1' ||
    !/^rva_gate_\d+_\d+$/.test(env.PGDATABASE) || env.PGDATABASE !== env.RVA_TEST_DATABASE ||
    !publishable?.startsWith('sb_publishable_') || !key ||
    JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).ref !== ref) {
  throw Error('Disposable loopback database and RVA preview keys required');
}
const db = new Client();
const sql = async (s, args) => (await db.query(s, args)).rows[0]?.result;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(preview, key, opts);
const admin = server.auth.admin;
const check = ({ data, error }) => {
  if (error) throw Error('Preview Auth failed: ' + error.status + ' ' + error.code);
  return data;
};
const password = () => randomUUID() + '!Az4';
const address = () => 'rva-proof-' + randomUUID() + '@example.com';
const created = [];
const origin = 'https://revitalizedacademy.com';
// Simulate the handler's host checks in memory. The browser uses .invalid
// and only whitelisted Auth requests are relayed to the fixed preview host.
global.Deno = { env: { get: name => ({
  RVA_ENVIRONMENT: 'production', RVA_APP_ORIGIN: origin,
  SUPABASE_URL: 'https://voalfpxiyznnqfcqcymd.supabase.co', RESEND_API_KEY: 'captured',
})[name] } };
const fixture = 'https://reset.invalid';
const read = path => readFileSync(path, 'utf8');

async function create(staff) {
  const email = address(), secret = password();
  const { user } = check(staff
    ? await admin.createUser({ email, password: secret, email_confirm: true })
    : await admin.generateLink({ type: 'signup', email, password: secret }));
  assert.ok(user.email === email);
  created.push(user.id);
  await sql('insert into auth.users (id,email) values ($1,$2)', [user.id,email]);
  if (staff) {
    await sql("insert into staff_access(user_id,role,contact_scope) values ($1,'owner','all')", [user.id]);
    const { session } = check(await createClient(preview,publishable,opts).auth.signInWithPassword({email,password:secret}));
    return { id:user.id, token:session.access_token };
  }
  check(await admin.updateUserById(user.id, {app_metadata:{
    rva_trial_reserved:false, rva_trial_confirm_before_invite:false, rva_trial_reservation_id:randomUUID(),
  }}));
  const before = check(await admin.getUserById(user.id)).user;
  assert.ok(before.confirmation_sent_at && !before.email_confirmed_at && !before.last_sign_in_at);
  const contact = await sql('select contact_id result from profiles where user_id=$1', [user.id]);
  await sql("insert into client_access(contact_id,user_id,status,needs_onboarding_claim) values ($1,$2,'onboarding',false)",[contact,user.id]);
  return {id:user.id, email, contact};
}

async function run(browser, staff) {
  const member = await create(false);
  const messages = [];
  const handler = createHandler({
    actor: async token => check(await server.auth.getUser(token)).user.id,
    begin: async r => sql('select public.begin_member_recovery($1,$2,$3) result',[r.email,r.contactId,r.actorId]),
    lookup: async id => check(await admin.getUserById(id)).user,
    generate: async email => {
      assert.ok(email === member.email);
      return check(await admin.generateLink({type:'recovery',email}));
    },
    mail: (to,url,id) => sendReset(to,url,id,async (_endpoint, options) => {
      messages.push(JSON.parse(options.body));
      return Response.json({id:'captured'});
    }),
    finish: async (id,outcome) => assert.ok(await sql('select public.finish_member_recovery($1,$2) result',[id,outcome])),
  });
  const invoke = async body => {
    const headers = {origin};
    if (staff) headers.authorization = 'Bearer ' + staff.token;
    const response = await handler(new Request(fixture,{method:'POST',headers,body:JSON.stringify(body)}));
    return {data:await response.json(),error:!response.ok};
  };
  const context = await browser.newContext({serviceWorkers:'block'});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  let login = false;
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    const js = body => route.fulfill({contentType:'application/javascript',body});
    if (url.hostname === 'cdn.jsdelivr.net') return js(read('node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
    if (url.origin !== fixture) return route.abort();
    const path = url.pathname;
    if (path === '/member/' || path === '/member/password-reset.html') {
      return route.fulfill({contentType:'text/html',body:read(path === '/member/' ? 'member/index.html' : path.slice(1))});
    }
    if (path === '/runtime-config.js') return js('window.RVA_ENV='+JSON.stringify({
      appOrigin:fixture,supabaseUrl:fixture,supabaseKey:publishable,
    }));
    if (path === '/js/environment.js') return js('');
    if (path === '/member/onboarding/onboarding.js') return js(read(path.slice(1)));
    if (path === '/functions/v1/member-password-reset') return route.fulfill({json:(await invoke(request.postDataJSON())).data});
    if (path === '/rest/v1/rpc/my_onboarding_context') return route.fulfill({json:{access_state:'onboarding'}});
    if (!['/auth/v1/verify','/auth/v1/user','/auth/v1/token','/auth/v1/logout'].includes(path)) return route.abort();
    const response = await fetch(preview+path+url.search,{
      method:request.method(),body:request.postData(),redirect:'error',
      headers:{apikey:publishable,authorization:request.headers().authorization,'content-type':'application/json'},
    });
    const body = await response.text();
    if (path === '/auth/v1/token' && response.ok) login = JSON.parse(body).user.id === member.id;
    return route.fulfill({status:response.status,contentType:'application/json',body});
  });
  if (staff) {
    await sql("select set_config('request.jwt.claim.sub',$1,true)", [staff.id]);
    await page.setContent(read('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>|<link[^>]*>/gi,''));
    await page.exposeFunction('invokeReset',invoke);
    await page.exposeFunction('latest',id => sql('select public.member_recovery_status($1) result',[id]));
    await page.evaluate(() => {
      for (const id of ['portal-view','contact-drawer','contact-content']) {
        const item = document.getElementById(id);
        item.classList.remove('hidden');
        item.setAttribute('aria-hidden','false');
      }
      window.RA_PORTAL = {
        authClient:{
          rpc:async (name,p) => ({data:name==='member_recovery_status'?await window.latest(p.p_contact_id):null}),
          functions:{invoke:(_name,p) => window.invokeReset(p.body)},
        },
        hasPermission:()=>true, currentStaffRole:()=>'owner', isStaffSessionCurrent:()=>true,
        createAuthenticatedTaskGuard:()=>({begin:()=>({}),current:()=>true,cancel:()=>{}}),
        showStatus:(node,value)=>node.textContent=value, formatDate:()=>'',
      };
    });
    await page.addScriptTag({content:read('portal/portal-member-recovery.js')});
    await page.evaluate(contactId => document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contactId}})),member.contact);
    await page.getByRole('button',{name:'Send password reset'}).click();
    await page.locator('#contact-member-reset-status').filter({hasText:'accepted'}).waitFor();
  } else {
    await page.goto(fixture+'/member/');
    await page.click('#open-recovery');
    await page.fill('#recovery-email',member.email);
    await page.click('#recovery-form button');
    await page.waitForSelector('#recovery-confirmation');
  }
  assert.equal(messages.length,1);
  const [mail] = messages, url = new URL(mail.text.split('\n')[1]);
  assert.ok(mail.to.length===1 && mail.to[0]===member.email && mail.html.includes(url.href));
  assert.ok(url.origin===origin && url.pathname==='/member/password-reset.html' && url.searchParams.has('token_hash'));
  assert.ok(await sql(`select outcome='accepted' and actor_id is not distinct from $2::uuid as result
    from private.member_recovery_attempts where contact_id=$1`,[member.contact,staff?.id]));
  const localLink = fixture+url.pathname+url.search;
  const previewPage = await context.newPage();
  await previewPage.goto(localLink);
  await previewPage.waitForSelector('#verify-link');
  assert.ok(previewPage.url()===fixture+url.pathname);
  assert.ok(await previewPage.isHidden('#new-password'));
  await previewPage.close();
  await page.goto(localLink);
  await page.click('#verify-link');
  await page.waitForSelector('#new-password');
  assert.ok(page.url()===fixture+url.pathname);
  const newPassword = password();
  await page.fill('#new-password',newPassword);
  await page.fill('#confirm-password',newPassword);
  await page.click('#reset-form button');
  await page.waitForURL(fixture+'/member/');
  await page.fill('#email',member.email);
  await page.fill('#password',newPassword);
  await page.click('#sign-in');
  await page.waitForSelector('#account-panel');
  assert.ok(login && check(await admin.getUserById(member.id)).user.email_confirmed_at);
  await page.goto(localLink);
  await page.click('#verify-link');
  await page.waitForSelector('#loading-status.error');
  assert.ok(await page.isHidden('#new-password'));
  await context.close();
  console.log((staff?'Staff':'Self-service')+' passed: released unconfirmed account, 1 captured email, audited, reset page, new-password sign-in, replay denied');
}

(async()=>{
  await db.connect();
  let browser;
  try {
    browser = await chromium.launch({executablePath:env.RVA_CHROMIUM_EXECUTABLE || undefined});
    await sql('begin');
    await sql("insert into staff_permission_catalog(permission_key,label,category) values ('crm.view','View','People'),('crm.manage','Manage','People') on conflict do nothing");
    for (const p of permission_defaults.filter(p=>p.role==='owner' && p.permission_key.startsWith('crm.'))) {
      await sql('insert into staff_role_permission_defaults(role,permission_key,allowed) values($1,$2,$3) on conflict do nothing',[p.role,p.permission_key,p.allowed]);
    }
    await run(browser,null);
    await run(browser,await create(true));
  } finally {
    const cleanup = await Promise.allSettled([
      browser?.close(), db.end(), // Closing the transaction rolls back the fixture.
      ...created.map(async id => check(await admin.deleteUser(id))),
    ]);
    assert.ok(cleanup.every(r=>r.status==='fulfilled'),'Proof cleanup failed');
    console.log('Deleted '+created.length+' synthetic preview Auth users');
  }
})().catch(error=>{
  // Playwright diagnostics may contain one-time URLs. Emit only the location.
  console.error(error.name, error.code || '', error.stack?.split('\n').find(line=>line.includes('member-recovery-browser.cjs:') && line.includes('at ')));
  process.exitCode=1;
});
