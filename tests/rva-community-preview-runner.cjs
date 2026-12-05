const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { accept, acceptHosted } = require('../scripts/accept-rva-community-preview.cjs');
const { build } = require('../scripts/build-rva-community-preview.cjs');

test('the full write scenario requires an injected fixture transport', async () => {
  await assert.rejects(accept({}), /requires an injected local fixture transport/);
  await assert.rejects(accept({ fetcher: globalThis.fetch }), /requires an injected local fixture transport/);
});

test('hosted reads require an immutable staging deploy before using a transport', async () => {
  await assert.rejects(acceptHosted({
    origin: 'https://deploy-preview-1--revitalizedacademy-staging.netlify.app',
    fetcher() { assert.fail('Mutable preview must be rejected before a request'); }
  }), /immutable staging deploy URL/);
});

test('hosted proof reads the candidate and existing fixtures through read-only Community RPCs', async t => {
  const origin = 'https://111111111111111111111111--revitalizedacademy-staging.netlify.app';
  const directory = mkdtempSync(path.join(tmpdir(), 'rva-community-preview-runner-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = path.join(directory, 'candidate');
  build(output, { RVA_COMMUNITY_PREVIEW_ORIGIN: origin, RVA_COMMUNITY_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_runner_fixture' });

  const roles = { staff: 'staff', coach: 'coach', healthAdvocate: 'health_advocate', clientA: 'client', clientB: 'client', familyA: 'client', familyB: 'client' };
  const identities = Object.fromEntries(Object.keys(roles).map(name => [name, randomUUID()]));
  const accounts = Object.fromEntries(Object.keys(roles).map(name => [name, { email: `${name}@example.invalid`, password: 'fixture-password' }]));
  const fixtures = Object.fromEntries(['peerThread', 'familyThread', 'groupChat', 'groupMessage', 'discussion', 'discussionPost'].map(name => [name, randomUUID()]));
  const messagesDenied = Response.json({ code: '42501' }, { status: 403 });
  const logs = [];

  function fetcher(url, init) {
    if (url.origin === origin) {
      assert.equal(init.method, undefined);
      const file = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
      return new Response(readFileSync(path.join(output, file)));
    }
    assert.equal(url.origin, 'https://ferlxtisjxdvkjkgkqiy.supabase.co');
    if (url.pathname === '/auth/v1/token') {
      const name = JSON.parse(init.body).email.split('@')[0];
      return Response.json({ user: { id: identities[name] }, access_token: name });
    }
    const name = init.headers.Authorization.split(' ')[1];
    if (url.pathname === '/rest/v1/rva_community_conversations') {
      assert.equal(init.method, 'GET');
      return Response.json([]);
    }
    assert.equal(init.method, 'POST');
    switch (url.pathname) {
      case '/rest/v1/rpc/community_viewer_role':
        return Response.json(roles[name]);
      case '/rest/v1/rpc/community_list_groups':
        return Response.json([fixtures.groupChat, fixtures.discussion].map(id => ({ conversation_id: id, membership_status: 'active' })));
      case '/rest/v1/rpc/community_list_messages':
        return JSON.parse(init.body).p_conversation_id === fixtures.groupChat
          ? Response.json([{ id: fixtures.groupMessage }]) : messagesDenied.clone();
      case '/rest/v1/rpc/community_list_discussion':
        return Response.json([{ id: fixtures.discussionPost }]);
      case '/rest/v1/rpc/community_list_threads':
        return Response.json([{ id: name.startsWith('client') ? fixtures.peerThread : fixtures.familyThread }]);
      default:
        assert.fail(`Unexpected hosted request ${url.pathname}`);
    }
  }

  await acceptHosted({ origin, accounts, fixtures, fetcher, log: line => logs.push(line) });
  assert.match(logs.at(-2), /peer non-participant and cross-household denials/);
  assert.match(logs.at(-1), /OWED hosted posting/);
});
