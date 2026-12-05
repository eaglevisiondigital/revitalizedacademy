const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.RVA_PLAYWRIGHT_MODULE || 'playwright');
const { build } = require('../scripts/build-rva-community-preview.cjs');

const origin = 'https://deploy-preview-123--revitalizedacademy-staging.netlify.app';
const previewUrl = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const browserKey = 'sb_publishable_community_browser_fixture';
function installFixture(expectedUrl, expectedKey) {
  let user = null;
  let inboxRead = false;
  let listener;
  window.rvaFixtureSendAttempts = 0;
  const result = data => ({data, error: null});
  const session = () => user ? { user, access_token: 'local-browser-session' } : null;
  function query(name) {
    const chain = new Proxy({}, { get(_target, method) {
      if (method === 'then') return (resolve, reject) => Promise.resolve(result(name === 'my_staff_permissions_view'
        ? ['messaging.manage','community.manage'].map(permission_key=>({permission_key, allowed:true}))
        : name === 'staff_directory' ? [{user_id:user?.id, role:'owner', display_name:'Staff Fixture'}]
        : name.endsWith('_metrics') ? {} : [])).then(resolve,reject);
      return () => chain;
    } });
    return chain;
  }
  const auth = {
    async getUser() { return result({user}); },
    async getSession() { return result({session: session()}); },
    onAuthStateChange(fn) {
      listener = fn;
      setTimeout(()=>fn('INITIAL_SESSION',session()),0);
      return {data:{subscription:{unsubscribe(){listener=null;}}}};
    },
    async signInWithPassword({email}) {
      user = {id: email.startsWith('staff') ? 'staff' : 'client', email, user_metadata: {}};
      listener?.('SIGNED_IN', session());
      return result({session:session(), user});
    },
    async signOut() { user=null; listener?.('SIGNED_OUT',null); return result(null); },
    stopAutoRefresh() {}
  };
  const rpc = async (name,args) => {
    if (name==='get_my_staff_access') return result(user?.id==='staff' ? [{role:'owner',status:'active',display_name:'Staff Fixture',onboarding_status:'complete'}] : []);
    if (name==='community_viewer_role') return result(user?.id);
    if (name==='community_list_threads') return result([{id:'care',kind:'care',title:'Care conversation',unread_count: inboxRead?0:1},{id:'group',kind:'group_chat',title:'Fixture group chat',unread_count:0}]);
    if (name==='community_list_messages') return result([{
      id: 'seen',
      sender_id: user?.id === 'staff' ? 'client' : 'staff',
      body: args.p_conversation_id === 'group' ? 'Private group chat fixture' : 'Private fixture message',
      created_at: '2026-11-30T10:00:00Z'
    }]);
    if (name==='community_mark_read') { inboxRead=true; return result(null); }
    if (name==='community_send') {
      window.rvaFixtureSendAttempts++;
      return { data: null, error: { code: '42501', message: 'Community posting is inactive.' } };
    }
    if (name==='community_get_terms') return result([{version:'1',body:'Fixture conduct terms',accepted:true}]);
    if (name==='community_peer_opt_in') return result(false);
    if (name==='community_list_groups') return result([
      { id: 'discussion-membership', conversation_id: 'discussion', title: 'Private fixture discussion', kind: 'discussion', membership_status: 'active' },
      { id: 'chat-membership', conversation_id: 'group', title: 'Fixture group chat', kind: 'group_chat', membership_status: 'active' }
    ]);
    if (name==='community_list_discussion') return result(args.p_parent_id ? [] : [{
      id: 'fixture-discussion-post', sender_id: 'staff', body: 'Private discussion feed fixture', created_at: '2026-11-30T10:00:00Z'
    }]);
    return result([]);
  };
  window.supabase = {
    createClient(url, key) {
      if (url !== expectedUrl || key !== expectedKey) throw Error('Unexpected Supabase binding');
      return { auth, rpc, from: query, functions: { async invoke() { return result({}); } } };
    }
  };
}
const fixture = `(${installFixture})(${JSON.stringify(previewUrl)}, ${JSON.stringify(browserKey)});`;

async function run() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-community-preview-browser-'));
  let browser;
  const escaped = [];
  const runtimeErrors = [];
  try {
    const output = path.join(temp, 'artifact');
    build(output, { RVA_COMMUNITY_PREVIEW_ORIGIN: origin, RVA_COMMUNITY_PREVIEW_PUBLISHABLE_KEY: browserKey });
    browser = await chromium.launch({ headless: true, executablePath: process.env.RVA_CHROMIUM_EXECUTABLE || undefined });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const media = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png' };
    await context.route('**/*', async route => {
      const current = new URL(route.request().url());
      if (current.hostname === 'cdn.jsdelivr.net' && current.pathname.includes('@supabase/supabase-js@')) {
        return route.fulfill({ contentType: 'application/javascript', body: fixture });
      }
      if (current.hostname === 'cdn.jsdelivr.net' && current.pathname.includes('tus-js-client@')) return route.fulfill({ body: '' });
      if (current.origin !== origin) {
        if (route.request().resourceType() !== 'stylesheet' && route.request().resourceType() !== 'font') escaped.push(current.origin);
        return route.abort();
      }
      const relative = decodeURIComponent(current.pathname).slice(1);
      const file = path.resolve(output, relative + (current.pathname.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(output + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ contentType: media[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => runtimeErrors.push(error.stack || error.message));

    await page.goto(`${origin}/portal/#messages`);
    await page.locator('#login-email').fill('staff@example.invalid');
    await page.locator('#login-password').fill('local-browser-fixture');
    await page.locator('#login-form button[type=submit]').click();
    await page.locator('#rva-community-staff-messages').getByRole('button', { name: /Care conversation.*1 unread/ }).click();
    await page.getByText('Private fixture message', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(await page.locator('#rva-community-staff-messages').getByRole('button', { name: 'Send message' }).count(), 0);
    assert.equal(await page.evaluate(() => window.rvaFixtureSendAttempts), 0);
    assert.equal(await page.locator('.staff-inbox-panel').count(), 1);
    assert.equal(await page.locator('#staff-message-modal').count(), 0);
    await page.locator('.ra-nav-item[data-workspace=community]').click();
    await page.getByRole('heading', { name: 'Announcements' }).waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'Moderation queue' }).waitFor({ state: 'visible' });
    await page.locator('#logout-button').click();
    await page.locator('#login-card').waitFor({ state: 'visible' });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/member/`);
    await page.getByRole('link', { name: 'Messages', exact: true }).click();
    await page.getByLabel('Email address').fill('member@example.invalid');
    await page.getByLabel('Password').fill('local-browser-fixture');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('heading', { name: 'Group Chats' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Open my family space' }).waitFor({ state: 'visible' });
    await page.getByRole('link', { name: 'Community', exact: true }).click();
    const community = page.locator('#rva-community-member-discussions');
    await community.getByText('contact@revitalizedacademy.com').waitFor({ state: 'visible' });
    await community.getByText('Private discussion feed fixture', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(await community.getByRole('textbox', { name: 'New discussion post' }).count(), 0);
    assert.equal(await page.locator('#rva-community-member-messages').isHidden(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await community.getByRole('button', { name: 'Fixture group chat' }).click();
    await community.getByRole('button', { name: 'Open chat' }).click();
    const messages = page.locator('#rva-community-member-messages');
    await messages.getByText('Private group chat fixture', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(await messages.getByRole('button', { name: 'Send message' }).count(), 0);
    assert.equal(await page.evaluate(() => window.rvaFixtureSendAttempts), 0);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor({ state: 'visible' });
    assert.equal(await page.locator('#rva-community-member-discussions').textContent(), '');
    assert.deepEqual(escaped, []);
    assert.deepEqual(runtimeErrors, []);
    console.log('Exact-built Chromium fixture passed: staff inbox, announcements and moderation, mobile member feed and group chat, closed posting, and sign-out.');
  } catch (error) {
    if (escaped.length || runtimeErrors.length) console.error({ escaped, runtimeErrors });
    throw error;
  } finally {
    await browser?.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
