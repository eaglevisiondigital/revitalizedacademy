import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test, { after } from 'node:test';
import repair from '../scripts/patch-recovered-referral.cjs';

const sourceRoot = process.env.RVA_RECOVERED_REFERRAL_ROOT;
const sourceTest = (name, fn) => test(name, { skip: !sourceRoot && 'Set RVA_RECOVERED_REFERRAL_ROOT to the verified private source' }, fn);
const origin = 'https://revitalizedacademy.com';
const code = 'RVA-0123456789';
const timestamp = Date.parse('2026-11-30T12:00:00Z');
const expires = new Date(timestamp + 30 * 86400000).toISOString();
const token = 'a'.repeat(64);
const previousToken = 'b'.repeat(64);
const secret = 'fictional-proxy-secret-for-isolated-tests';
const hash = value => createHash('sha256').update(value).digest('hex');
let originalBytes, patchedBytes, patched, baseline, fixtureRoot;

if (sourceRoot) {
  originalBytes = fs.readFileSync(path.join(sourceRoot, repair.SOURCE_PATH));
  patchedBytes = repair.patchSource(originalBytes);
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-referral-repair-'));
  fs.cpSync(path.join(sourceRoot, 'netlify/functions/_shared'), path.join(fixtureRoot, 'netlify/functions/_shared'), { recursive: true });
  fs.mkdirSync(path.join(fixtureRoot, 'config'));
  fs.copyFileSync(path.join(sourceRoot, 'config/affiliate-friday-preview.json'), path.join(fixtureRoot, 'config/affiliate-friday-preview.json'));
  const repairedFile = path.join(fixtureRoot, repair.SOURCE_PATH);
  const baselineFile = repairedFile.replace('.mjs', '-baseline.mjs');
  fs.writeFileSync(baselineFile, originalBytes);
  fs.writeFileSync(repairedFile, patchedBytes);
  patched = await import(pathToFileURL(repairedFile).href);
  baseline = await import(pathToFileURL(baselineFile).href);
}
after(() => { if (fixtureRoot) fs.rmSync(fixtureRoot, { recursive: true, force: true }); });

function configured(module = patched, { values = {}, rpc, fetcher } = {}) {
  const calls = [];
  const settings = {
    RVA_AFFILIATE_ORIGIN: origin,
    RVA_AFFILIATE_REFERRALS_ENABLED: 'true',
    RVA_AFFILIATE_FORM_PROXY_SECRET: secret,
    RVA_AFFILIATE_SUPABASE_ANON_KEY: 'fictional-public-key',
    ...values,
  };
  const handle = module.createAffiliatePublicReferralHandler({ get: key => settings[key] }, {
    now: () => timestamp,
    mint: () => token,
    rpc: async (...args) => {
      calls.push(args);
      return rpc ? rpc(...args) : { state: 'issued', expires_at: expires };
    },
    fetcher: fetcher || (() => { throw Error('Unexpected outbound request'); }),
  });
  return { handle, calls };
}
const click = (query = '', options = {}) => new Request(`${origin}/r/${code}${query ? '?' + query : ''}`, options);

async function assertHtmlFailure(result, status) {
  assert.equal(result.status, status);
  assert.match(result.headers.get('content-type'), /^text\/html/);
  assert.equal(result.headers.get('set-cookie'), null);
  assert.equal(result.headers.get('location'), null);
  assert.equal(result.headers.get('cache-control'), 'private, no-store');
  const body = await result.text();
  assert.match(body, /<h1>This referral link is unavailable<\/h1>/);
  assert.match(body, /href="\/"/);
  assert.ok(!body.includes(code));
  assert.ok(!body.includes('synthetic-internal-detail'));
  assert.ok(!body.includes('<script>'));
}

test('fails closed for a different or already-modified source', () => {
  assert.throws(() => repair.patchSource(Buffer.from('unreviewed source')), /SHA-256/);
});

sourceTest('reproduces the recovered strict-query bug, then accepts Facebook and UTM additions', async () => {
  const old = configured(baseline);
  const query = 'to=health-hope-live&fbclid=fictional-click&utm_source=facebook&utm_medium=social';
  const oldResponse = await old.handle(click(query));
  assert.equal(oldResponse.status, 404);
  assert.equal(oldResponse.headers.get('content-type'), 'application/json');
  assert.equal(old.calls.length, 0);
  const current = configured();
  const result = await current.handle(click(query));
  assert.equal(result.status, 303);
  assert.equal(result.headers.get('location'), `${origin}/health-hope-live`);
  assert.deepEqual(current.calls, [['touch', {
    code, destination_key: 'health-hope-live', prior_hash: null, next_hash: hash(token),
  }]]);
});

sourceTest('keeps all three canonical destinations and the omitted-to website default', async () => {
  for (const [key, destination] of Object.entries(patched.REFERRAL_DESTINATIONS)) {
    const current = configured();
    const result = await current.handle(click('to=' + key));
    assert.equal(result.status, 303);
    assert.equal(result.headers.get('location'), origin + destination);
    assert.match(result.headers.get('set-cookie'), /Path=\/; Secure; HttpOnly; SameSite=Lax/);
    assert.equal(current.calls[0][1].destination_key, key);
  }
  assert.equal((await configured().handle(click())).headers.get('location'), origin + '/');
});

sourceTest('ignores only the explicit tracking allowlist and never forwards its values', async () => {
  const keys = ['fbclid','gclid','dclid','gbraid','wbraid','msclkid','ttclid','twclid','li_fat_id','igshid',
    'utm_source','utm_medium','utm_campaign','utm_term','utm_content','utm_id','utm_source_platform','utm_creative_format','utm_marketing_tactic'];
  for (const key of keys) {
    const current = configured();
    const result = await current.handle(click('to=vitality-roadmap&' + key + '=https%3A%2F%2Fexample.invalid%2F%3Cscript%3E'));
    assert.equal(result.status, 303, key);
    assert.equal(result.headers.get('location'), origin + '/consult.html');
    assert.equal(current.calls[0][1].destination_key, 'vitality-roadmap');
    assert.ok(!JSON.stringify(current.calls).includes('example.invalid'));
  }
});

sourceTest('rejects duplicate destinations, off-site targets and unrecognized query keys before RPC', async () => {
  for (const query of ['to=website&to=website','to=website&to=vitality-roadmap','to=https%3A%2F%2Fexample.invalid',
    'to=%2F%2Fexample.invalid','to=website&redirect=https%3A%2F%2Fexample.invalid','to=website&utm_unknown=x','To=website']) {
    const current = configured();
    await assertHtmlFailure(await current.handle(click(query)), 404);
    assert.equal(current.calls.length, 0);
  }
});

sourceTest('keeps inactive or rejected referrals unavailable without exposing provider errors', async () => {
  const current = configured(patched, { rpc: () => { throw Error('synthetic-internal-detail'); } });
  await assertHtmlFailure(await current.handle(click('to=website&fbclid=ignored')), 503);
  assert.equal(current.calls.length, 1);
});

sourceTest('keeps malformed or expired attribution responses closed', async () => {
  for (const result of [{ state: 'unknown', expires_at: expires },
    { state: 'issued', expires_at: 'invalid' },
    { state: 'issued', expires_at: new Date(timestamp - 1).toISOString() },
    { state: 'issued', expires_at: expires, private_detail: 'synthetic-internal-detail' },
    { state: 'retained', expires_at: expires }]) {
    await assertHtmlFailure(await configured(patched, { rpc: () => result }).handle(click()), 503);
  }
});

sourceTest('retains first-touch token and expiry without letting tracking parameters override attribution', async () => {
  const retainedExpiry = new Date(timestamp + 86400000).toISOString();
  const current = configured(patched, { rpc: () => ({ state: 'retained', expires_at: retainedExpiry }) });
  const result = await current.handle(click('to=health-hope-live&fbclid=ignored&utm_source=another-advocate', {
    headers: { Cookie: `${patched.REFERRAL_COOKIE}=${previousToken}` },
  }));
  assert.equal(result.status, 303);
  assert.deepEqual(current.calls[0], ['touch', {
    code, destination_key: 'health-hope-live', prior_hash: hash(previousToken), next_hash: hash(token),
  }]);
  assert.match(result.headers.get('set-cookie'), new RegExp(`^${patched.REFERRAL_COOKIE}=${previousToken};`));
  assert.match(result.headers.get('set-cookie'), /Max-Age=86400;/);
  assert.ok(!JSON.stringify(current.calls).includes(previousToken));
});

sourceTest('does not turn duplicate or malformed browser cookies into prior attribution', async () => {
  for (const cookie of [`${patched.REFERRAL_COOKIE}=bad`, `${patched.REFERRAL_COOKIE}=${previousToken}; ${patched.REFERRAL_COOKIE}=${token}`]) {
    const current = configured();
    assert.equal((await current.handle(click('to=website&fbclid=ignored', { headers: { Cookie: cookie } }))).status, 303);
    assert.equal(current.calls[0][1].prior_hash, null);
  }
});

sourceTest('renders disabled and cross-origin public navigation errors as HTML, preserving denial statuses', async () => {
  await assertHtmlFailure(await configured(patched, { values: { RVA_AFFILIATE_REFERRALS_ENABLED: 'false' } }).handle(click()), 404);
  await assertHtmlFailure(await configured().handle(click('fbclid=ignored', { headers: { Origin: 'https://example.invalid' } })), 403);
  await assertHtmlFailure(await configured().handle(new Request(origin + '/r/<script>?utm_source=<script>')), 404);
});

sourceTest('preserves JSON error contracts for the Vitality API', async () => {
  for (const module of [baseline, patched]) {
    const current = configured(module);
    const result = await current.handle(new Request(origin + '/api/affiliate-referral/vitality', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{broken',
    }));
    assert.equal(result.status, 400);
    assert.equal(result.headers.get('content-type'), 'application/json');
    assert.deepEqual(await result.json(), { error: 'Invalid request' });
    const disabled = await configured(module, { values: { RVA_AFFILIATE_REFERRALS_ENABLED: 'false' } }).handle(
      new Request(origin + '/api/affiliate-referral/vitality', { method: 'POST' }));
    assert.equal(disabled.status, 404);
    assert.deepEqual(await disabled.json(), { error: 'Referral unavailable' });
  }
});

sourceTest('preserves the valid Vitality proxy body, response, cookie hash and signature', async () => {
  const body = JSON.stringify({ action: 'start', first_name: 'Fictional', last_name: 'Example', email: 'fictional@example.invalid',
    phone: '0000000000', referral_source: 'Facebook', request_id: '00000000-0000-4000-8000-000000000001', intake_version: 2 });
  const calls = [];
  for (const module of [baseline, patched]) {
    const current = configured(module, { fetcher: async (url, options) => {
      calls.push({ url, body: options.body, headers: options.headers, redirect: options.redirect });
      return Response.json({ ok: true, synthetic: true }, { status: 201 });
    } });
    const result = await current.handle(new Request(origin + '/api/affiliate-referral/vitality', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: `${module.REFERRAL_COOKIE}=${previousToken}` }, body,
    }));
    assert.equal(result.status, 201);
    assert.deepEqual(await result.json(), { ok: true, synthetic: true });
  }
  assert.deepEqual(calls[1], calls[0]);
  const stamp = String(Math.floor(timestamp / 1000));
  assert.equal(calls[1].headers['X-RVA-Affiliate-Signature'], createHmac('sha256', secret).update(stamp + '\n' + hash(previousToken) + '\n' + hash(body)).digest('hex'));
  assert.equal(calls[1].headers['X-RVA-Affiliate-Touch'], hash(previousToken));
});

sourceTest('preserves the HHL integration byte-for-byte', () => {
  const marker = '/** Same actual HHL handler:';
  assert.equal(patchedBytes.toString().slice(patchedBytes.indexOf(marker)), originalBytes.toString().slice(originalBytes.indexOf(marker)));
});

sourceTest('writes exactly the repaired source plus receipt, verifies bytes and refuses output reuse', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rva-referral-overlay-'));
  try {
    const outputRoot = path.join(temp, 'overlay');
    const result = repair.prepare({ sourceRoot, outputRoot });
    assert.equal(result.source_sha256, repair.SOURCE_SHA256);
    assert.equal(repair.sha256(fs.readFileSync(path.join(outputRoot, repair.SOURCE_PATH))), result.patched_sha256);
    assert.deepEqual(fs.readFileSync(path.join(sourceRoot, repair.SOURCE_PATH)), originalBytes);
    assert.deepEqual(result.files_in_overlay, [repair.SOURCE_PATH]);
    assert.equal(result.production_deployment_performed, false);
    assert.throws(() => repair.prepare({ sourceRoot, outputRoot }), /must not exist/);
    assert.throws(() => repair.patchSource(patchedBytes), /SHA-256/);
    const differentRoot = path.join(temp, 'different-source');
    fs.mkdirSync(path.dirname(path.join(differentRoot, repair.SOURCE_PATH)), { recursive: true });
    fs.writeFileSync(path.join(differentRoot, repair.SOURCE_PATH), Buffer.concat([originalBytes, Buffer.from('\n')]));
    const rejectedOutput = path.join(temp, 'must-not-be-created');
    assert.throws(() => repair.prepare({ sourceRoot: differentRoot, outputRoot: rejectedOutput }), /SHA-256/);
    assert.equal(fs.existsSync(rejectedOutput), false);
    const linkedRoot = path.join(temp, 'linked-source');
    fs.symlinkSync(sourceRoot, linkedRoot, 'dir');
    assert.throws(() => repair.prepare({ sourceRoot: linkedRoot, outputRoot: rejectedOutput }), /Symlink/);
    assert.equal(fs.existsSync(rejectedOutput), false);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
