const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const { JSDOM } = require('jsdom');
const { build, previewConfig } = require('../scripts/build-rva-community-preview.cjs');
const publicFiles = require('../config/production-public-files.json');
const siteFiles = require('../config/public-files.json');

const env = {
  RVA_COMMUNITY_PREVIEW_ORIGIN: 'https://deploy-preview-123--revitalizedacademy-staging.netlify.app',
  RVA_COMMUNITY_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_preview_test_fixture'
};
const netlify = {
  NETLIFY: 'true',
  SITE_ID: '071b252e-a922-4846-a784-8dca1edad377',
  CONTEXT: 'deploy-preview',
  BRANCH: 'codex/rva-cl22-community-consolidation'
};
const config = previewConfig(env);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-community-preview-test-'));
const output = path.join(temporary, 'candidate');
const result = build(output, env);
const fromBuild = file => fs.readFileSync(path.join(output, file), 'utf8');
after(() => fs.rmSync(temporary, { recursive: true, force: true }));

test('build binds the staging candidate to the exact preview project and omits candidate files from the production manifest', () => {
  assert.equal(result.projectRef, 'ferlxtisjxdvkjkgkqiy');
  assert.equal(result.environment, 'staging');
  assert.equal(result.appOrigin, env.RVA_COMMUNITY_PREVIEW_ORIGIN);
  assert.match(fromBuild('runtime-config.js'), /ferlxtisjxdvkjkgkqiy/);
  assert.match(fromBuild('_headers'), /noindex, nofollow, noarchive/);
  assert.doesNotMatch(fromBuild('portal/portal.js'), /voalfpxiyznnqfcqcymd|https:\/\/revitalizedacademy\.com/);
  assert.doesNotMatch(fromBuild('portal/portal-messaging.js'), /voalfpxiyznnqfcqcymd|https:\/\/revitalizedacademy\.com/);
  assert.doesNotMatch(fromBuild('v/video-message.js'), /voalfpxiyznnqfcqcymd/);
  assert.ok(fs.existsSync(path.join(output, 'portal/portal-mfa.js')));
  assert.ok(fs.existsSync(path.join(output, 'portal/portal-dashboard-switcher.js')));
  assert.ok(fs.existsSync(path.join(output, 'portal/manifest.webmanifest')));
  assert.ok([...publicFiles, ...siteFiles].every(file => !/rva-community-|member\/messages\//.test(file)));
  assert.throws(() => build(output, env), /must not already exist/);
});

test('build refuses public production hosts, other sites or branches, and secret browser keys', () => {
  assert.throws(() => previewConfig({ ...env, RVA_COMMUNITY_PREVIEW_ORIGIN: 'https://revitalizedacademy.com' }));
  assert.throws(() => previewConfig({ ...env, RVA_COMMUNITY_PREVIEW_ORIGIN: 'https://deploy-preview-123--revitalizedacademy.netlify.app' }));
  assert.throws(() => previewConfig({ ...env, RVA_COMMUNITY_PREVIEW_PUBLISHABLE_KEY: 'sb_secret_test_fixture' }));
  assert.equal(previewConfig({ ...env, ...netlify }).projectRef, config.projectRef);
  for (const override of [
    { SITE_ID: 'another-site' },
    { CONTEXT: 'production' },
    { CONTEXT: 'branch-deploy' },
    { BRANCH: 'codex/staging' },
    { BRANCH: 'codex/rva-community-c6-acceptance' }
  ]) assert.throws(() => previewConfig({ ...env, ...netlify, ...override }));
});

test('one staff inbox replaces the legacy composer while the independent outreach and announcements remain available', () => {
  const html = new JSDOM(fromBuild('portal/index.html'));
  const { document } = html.window;
  assert.equal(document.querySelectorAll('.staff-inbox-panel').length, 1);
  assert.equal(document.querySelectorAll('#rva-community-staff-messages').length, 1);
  assert.equal(document.querySelector('#staff-message-modal'), null);
  assert.equal(document.querySelector('script[src*="portal-member-messaging.js"]'), null);
  assert.ok(document.querySelector('script[src*="portal-messaging.js"]'));
  assert.ok(document.querySelector('script[src*="portal-community.js"]'));
  assert.equal(document.querySelectorAll('script[src="/runtime-config.js"]').length, 1);
  assert.equal(document.querySelectorAll('script[src="/js/environment.js"]').length, 1);
  assert.equal(document.querySelector('#community-admin-title').textContent, 'Announcements');
  assert.ok(document.querySelector('#contact-messages-list'));
  html.window.close();
});

function installControllers(window) {
  const mounts = [];
  function module(name, method = 'mount') {
    return { [method](root, options) {
      root.textContent = `Mounted ${name}`;
      const record = { name, root, options, destroyed: false, refreshed: 0, opened: [] };
      mounts.push(record);
      return {
        destroy() { record.destroyed = true; root.replaceChildren(); },
        refresh() { record.refreshed++; },
        openConversation(id) { record.opened.push(id); }
      };
    } };
  }
  window.RVACommunityMessages = module('messages');
  window.RVACommunityGroups = module('groups');
  window.RVACommunityPeer = module('peer');
  window.RVACommunitySafety = module('moderation', 'mountModeration');
  return mounts;
}

function dispatch(window, type, detail) {
  window.document.dispatchEvent(new window.CustomEvent(type, { detail }));
}

async function staffWorkspace(t, { role, staffRole = 'support', canModerate = false, initial = '#messages', approved = true }) {
  const dom = new JSDOM(fromBuild('portal/index.html'), { url: `${config.appOrigin}/portal/${initial}`, runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  t.after(() => window.close());
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.RVA_ENV = config;
  let token = { epoch: 1, userId: 'session-account' };
  const calls = [];
  window.RA_PORTAL = {
    authClient: { async rpc(name) {
      calls.push(name);
      return { data: name === 'get_my_staff_access' ? [{ status: 'active', role: staffRole }] : approved ? role : null };
    } },
    captureStaffSession: () => token,
    isStaffSessionCurrent: candidate => token === candidate,
    hasPermission: () => canModerate
  };
  const mounts = installControllers(window);
  window.eval(fromBuild('portal/portal-shell.js'));
  window.eval(fromBuild('js/rva-community-preview-routes.js'));
  await new Promise(resolve => setImmediate(resolve));
  return { window, document: window.document, mounts, calls, setToken(value) { token = value; } };
}

test('staff Messages and Community share the authenticated staff session and only authorized staff see moderation', async t => {
  const { window, document, mounts, calls } = await staffWorkspace(t, { role: 'staff', staffRole: 'owner', canModerate: true });
  assert.deepEqual(calls, ['get_my_staff_access', 'community_viewer_role']);
  const inbox = mounts[0];
  assert.equal(inbox.root.id, 'rva-community-staff-messages');
  assert.equal(inbox.options.viewerId, 'session-account');
  assert.equal(inbox.options.readOnly, true);
  assert.deepEqual(Array.from(inbox.options.conversationKinds), ['care', 'group_chat']);
  document.querySelector('.ra-nav-item[data-workspace="community"]').click();
  const groups = mounts.find(item => item.name === 'groups');
  assert.equal(groups.options.canCreateGroups, true);
  assert.equal(groups.options.readOnly, true);
  assert.equal(groups.options.showChat, false);
  assert.ok(mounts.some(item => item.name === 'moderation'));
  groups.options.onOpenChat('group-thread');
  assert.equal(window.location.hash, '#messages');
  assert.deepEqual(inbox.opened, ['group-thread']);
  dispatch(window, 'ra:staff-access-reset');
  assert.ok(mounts.every(item => item.destroyed));
  assert.equal(inbox.root.textContent, '');
  assert.equal(document.querySelector('#rva-community-staff-moderation').hidden, true);
});

for (const role of ['coach', 'health_advocate']) {
  test(`${role} opens the same Messages route from the existing Work Desk`, async t => {
    const { document, window, mounts } = await staffWorkspace(t, { role, initial: '#coaching' });
    const office = document.querySelector('#rva-community-office-shortcut');
    assert.equal(office.hidden, false);
    assert.equal(mounts.length, 0);
    office.click();
    assert.equal(window.location.hash, '#messages');
    assert.equal(mounts.filter(item => item.name === 'messages').length, 1);
    assert.equal(document.querySelector('#rva-community-staff-moderation').hidden, true);
  });
}

test('main staff access refresh clears the old inbox and rechecks the authenticated Community role', async t => {
  const { window, document, mounts, calls, setToken } = await staffWorkspace(t, { role: 'staff' });
  const inboxRoot = document.querySelector('#rva-community-staff-messages');
  setToken(null);
  dispatch(window, 'ra:staff-access-refreshing');
  assert.equal(mounts[0].destroyed, true);
  assert.equal(inboxRoot.textContent, '');
  dispatch(window, 'ra:staff-access-unavailable');
  assert.equal(calls.length, 2);
  setToken({ epoch: 2, userId: 'session-account' });
  dispatch(window, 'ra:staff-access-refreshed');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.filter(name => name === 'community_viewer_role').length, 2);
  assert.equal(mounts[1].root, inboxRoot);
  assert.equal(mounts[1].destroyed, false);
});

test('an ineligible staff session cannot mount the inbox, group spaces or office shortcut', async t => {
  const { document, mounts } = await staffWorkspace(t, { role: 'coach', approved: false });
  assert.equal(mounts.length, 0);
  assert.equal(document.querySelector('#rva-community-office-shortcut').hidden, true);
  assert.equal(document.querySelector('#rva-community-staff-spaces').hidden, true);
  assert.match(document.querySelector('#rva-community-staff-messages').textContent, /unavailable/);
});

test('client entry points expose the separate Messages and Community panels and clear account data on reset', async t => {
  assert.match(fromBuild('member/index.html'), /href="\/member\/messages\/">Messages/);
  assert.match(fromBuild('member/index.html'), /href="\/member\/messages\/#community">Community/);
  const dom = new JSDOM(fromBuild('member/messages/index.html'), { url: `${config.appOrigin}/member/messages/#community`, runScripts: 'outside-only' });
  const { window } = dom;
  const { document } = window;
  t.after(() => window.close());
  window.RVA_ENV = config;
  const mounts = installControllers(window);
  let careRefreshes = 0;
  window.eval(fromBuild('js/rva-community-preview-routes.js'));
  dispatch(window, 'rva:community-session-ready', { supabase: {}, viewerId: 'member-account', messages: { refresh() { careRefreshes++; } } });
  const peer = mounts.find(item => item.name === 'peer');
  const group = mounts.find(item => item.name === 'groups');
  const chat = mounts.find(item => item.name === 'messages');
  assert.equal(peer.options.viewerId, 'member-account');
  assert.equal(peer.options.readOnly, true);
  assert.equal(chat.options.readOnly, true);
  assert.equal(group.options.readOnly, true);
  assert.deepEqual(Array.from(chat.options.conversationKinds), ['group_chat']);
  assert.equal(chat.options.showRecipients, false);
  assert.equal(group.options.showTerms, false);
  assert.equal(group.options.showChat, false);
  assert.equal(document.querySelector('#rva-community-member-messages').hidden, true);
  assert.equal(document.querySelector('#rva-community-member-discussions').hidden, false);
  assert.equal(document.querySelector('#rva-community-discussions-link').getAttribute('aria-current'), 'page');
  dispatch(window, 'rva:community-terms-accepted');
  assert.equal(peer.refreshed, 1);
  dispatch(window, 'rva:community-blocks-changed');
  assert.equal(peer.refreshed, 2);
  assert.equal(careRefreshes, 1);
  const navigation = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }));
  group.options.onOpenChat('member-group');
  await navigation;
  assert.deepEqual(chat.opened, ['member-group']);
  assert.equal(document.querySelector('#rva-community-member-messages').hidden, false);
  dispatch(window, 'rva:community-session-reset');
  assert.ok(mounts.every(item => item.destroyed));
  assert.equal(document.querySelector('#rva-community-member-extras').textContent, '');
  assert.equal(document.querySelector('#rva-community-member-discussions').textContent, '');
});

test('the integration does not mount when hosted on a mismatched origin', t => {
  const dom = new JSDOM(fromBuild('member/messages/index.html'), { url: 'https://www.revitalizedacademy.com/member/messages/', runScripts: 'outside-only' });
  const { window } = dom;
  t.after(() => window.close());
  window.RVA_ENV = config;
  const mounts = installControllers(window);
  window.eval(fromBuild('js/rva-community-preview-routes.js'));
  dispatch(window, 'rva:community-session-ready', { supabase: {}, viewerId: 'member-account' });
  assert.equal(mounts.length, 0);
});
