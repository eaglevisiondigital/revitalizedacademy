import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import scope from '../config/gift-card-preview.json' with {type: 'json'};
import release from '../config/release-338-public-files.json' with {type: 'json'};
import {build} from '../scripts/build-site.cjs';
import {reviewedPaths} from '../scripts/prepare-release-338.cjs';
import {previewEnvironment} from '../netlify/gift-card-preview-functions/_shared/environment.mts';
import route from '../netlify/gift-card-preview-functions/gift-cards.mts';
import webhook from '../netlify/gift-card-preview-functions/nmi-payment-webhook.mts';
import {config as routes} from '../netlify/gift-card-preview-functions/payments.mts';
import {giftCards} from '../netlify/functions/_shared/gift-cards.mjs';
import {newGiftCode, giftCodeHash} from '../netlify/functions/_shared/gift-common.mjs';

const alias = 'https://deploy-preview-' + scope.review + '--' + scope.host;
const id = 'a'.repeat(24);
const immutable = 'https://' + id + '--' + scope.host;
const context = {site: {id: scope.siteId}, deploy: {id, context: 'deploy-preview', published: false}};
const values = {
  RVA_PAYMENTS_PREVIEW_ORIGINS: alias, RVA_PAYMENTS_MODE: 'sandbox',
  RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_ENABLED: 'true',
  RVA_PAYMENTS_SUPABASE_URL: 'https://' + scope.projectRef + '.supabase.co',
  RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'private-fixture-only',
};
const runtime = {get: name => values[name]};
const request = (body, origin = alias, path = 'balance') => new Request(alias + '/api/gift-cards/' + path, {
  method: 'POST', headers: {origin, 'Content-Type': 'application/json'}, body: JSON.stringify(body),
});

test('the draft serves the approved gift overlay and isolated checkout with public config only', t => {
  const out = mkdtempSync(join(tmpdir(), 'gift-preview-'));
  t.after(() => rmSync(out, {recursive: true, force: true}));
  const env = {
    ...values, NETLIFY: 'true', CONTEXT: 'deploy-preview', SITE_ID: scope.siteId,
    HEAD: scope.branch, REVIEW_ID: scope.review, COMMIT_REF: 'b'.repeat(40),
    DEPLOY_PRIME_URL: alias, DEPLOY_URL: immutable, RVA_R12_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  };
  assert.equal(build(env, out).environment, 'staging');
  const read = file => readFileSync(join(out, file), 'utf8');
  const config = JSON.parse(read('runtime-config.js').split(' = ')[1].slice(0, -2));
  assert.equal(config.projectRef, scope.projectRef);
  assert.equal(config.giftCheckoutPreview, true);
  assert.equal(config.paymentMode, 'synthetic');
  assert.deepEqual(config.allowedOrigins, [alias, immutable]);
  assert.ok(!JSON.stringify(config).includes(values.RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY));
  const reviewed = reviewedPaths();
  for (const file of [...release.gift_cards.overlay, ...release.gift_cards.existing]) {
    assert.ok(reviewed.includes(file), file);
    assert.ok(read(file).length, file);
  }
  for (const file of ['portal/index.html', 'member/app/index.html']) {
    assert.match(read(file), /src="\/js\/supabase\.min\.js"/);
  }
  assert.ok(read('js/supabase.min.js').length > 1000);
  assert.match(read('portal/index.html'), /portal-gift-cards\.js/);
  assert.match(read('pay/index.html'), /payment-gift-code/);
  assert.ok(routes.path.includes('/api/payments/gift-quote'));
  for (const change of [{CONTEXT:'production'}, {HEAD:'main'}, {REVIEW_ID:'300'}, {DEPLOY_PRIME_URL:immutable}]) {
    assert.throws(() => build({...env,...change}, out));
  }
});

test('gift API and signed webhook fail closed outside the pinned unpublished NMI sandbox', async t => {
  const saved = globalThis.Netlify;
  t.after(() => {globalThis.Netlify = saved;});
  const req = request({});
  for (const mismatch of [
    {RVA_PAYMENTS_PREVIEW_ORIGINS: ''}, {RVA_PAYMENTS_MODE: 'live'}, {RVA_PAYMENTS_ENABLED:'false'},
    {RVA_PAYMENT_GATEWAY:'unsupported'}, {RVA_PAYMENTS_SUPABASE_URL:'https://other.example.invalid'},
  ]) {
    globalThis.Netlify = {env: {get: name => ({...values,...mismatch})[name]}};
    for (const handler of [route, webhook]) assert.equal((await handler(req.clone(), context)).status, 503);
  }
  globalThis.Netlify = {env:runtime};
  for (const change of [{context:'production'}, {published:true}, {id:'untrusted'}]) {
    assert.equal((await route(req.clone(), {...context, deploy: {...context.deploy,...change}})).status, 503);
  }
  assert.equal((await webhook(req.clone(), context)).status, 401);
  assert.equal((await route(request({}, alias, 'staff-list'), context)).status, 401);
});

test('balance accepts formatted codes, sends only the hash, and returns only the three public fields', async () => {
  const env = previewEnvironment(request({}), context, runtime);
  const {code,code_hash} = newGiftCode();
  const input = code.toLowerCase().replaceAll('-', ' ');
  assert.equal(giftCodeHash(input), code_hash);
  let calls = 0;
  const fields = {balance_cents: 5200, currency: 'USD', status: 'active'};
  const fetcher = async (url, init) => {
    calls++;
    assert.equal(url, values.RVA_PAYMENTS_SUPABASE_URL + '/rest/v1/rpc/gift_card_command');
    assert.deepEqual(JSON.parse(init.body), {p_action:'balance', p_data:{code_hash}});
    return Response.json({...fields, purchaser_email:'private@example.invalid', code_hash, id:'private'});
  };
  const reply = await giftCards(request({code:input}), {env,fetcher});
  assert.equal(reply.status, 200);
  assert.equal(reply.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await reply.json(), fields);
  for (const invalid of [
    request({code}, 'https://other.example.invalid'), request({code,actor_id:'owner'}),
    request({code:'X'.repeat(16500)}), request({code:[]}), request({code:'RVA-0000-0000-0000-0000'}),
    request({code}, alias, 'issue'), request({code}, alias, 'balance?code=secret'),
  ]) assert.ok((await giftCards(invalid, {env,fetcher})).status >= 400);
  assert.equal(calls, 1);
});
