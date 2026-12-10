const assert = require('node:assert/strict');
const {test} = require('node:test');
const {run} = require('../scripts/staging/r12-acceptance.cjs');

const origin = 'https://deploy-preview-89--revitalizedacademy-staging.netlify.app';
const head = '61c74e40c5eada1af0c095514f9d47a091c6267a';
const projectRef = 'ferlxtisjxdvkjkgkqiy';
const buildMarker = (patch = {}) => ({status: 200, body: JSON.stringify({head, projectRef, ...patch})});
const markerPath = '/scheduling-build.json';
const runtimePath = '/runtime-config.js';
const runtime = (patch = {}) => ({
  status: 200,
  body: 'window.RVA_PUBLIC_CONFIG = ' + JSON.stringify({
    environment: 'staging',
    appOrigin: origin,
    supabaseUrl: `https://${projectRef}.supabase.co`,
    paymentMode: 'synthetic',
    supabaseKey: 'sb_publishable_test_fixture',
    projectRef,
    ...patch,
  }) + ';\n',
});

test('Round 12 preview dry run executes the ordered local plan and makes no network request', () => {
  const log = [];
  run(['--dry-run', origin, head], {
    request: () => assert.fail('dry-run contacted the network'),
    write: (line) => log.push(line),
  });
  assert.match(log[0], /PRE-01 PASS plan=16 steps/);
  assert.match(log[1], /RLS-01[\s\S]+FOUNDER-01[\s\S]+BOOK-01[\s\S]+WORK-01[\s\S]+RLS-03/);
  assert.match(log.at(-1), /NET-01 BOUNDARY/);
});

test('Round 12 preview rejects a production origin or abbreviated candidate before network', () => {
  const request = () => assert.fail('invalid input contacted the network');
  assert.throws(() => run(['--check-preview', 'https://revitalizedacademy.netlify.app', head], {request}), /Preview origin/);
  assert.throws(() => run(['--check-preview', origin, '61c74e4'], {request}), /complete Git SHA/);
});

test('Round 12 preview stops at the build marker when head or project differs', () => {
  for (const patch of [{head: 'a'.repeat(40)}, {projectRef: 'bvooallokgfktssadsrv'}]) {
    assert.throws(() => run(['--check-preview', origin, head], {
      request: (url) => {
        assert.equal(url, origin + markerPath);
        return buildMarker(patch);
      },
      write: () => {},
    }), /NET-01 BLOCKED preview build marker does not match/);
  }
});

test('Round 12 preview rejects foreign projects, unapproved origins and live payment mode before checking Auth', () => {
  for (const patch of [
    {projectRef: 'bvooallokgfktssadsrv'},
    {supabaseUrl: 'https://bvooallokgfktssadsrv.supabase.co'},
    {appOrigin: 'https://beta.revitalizedacademy.com', fallbackOrigins: [origin]},
    {notificationOrigin: 'https://revitalizedacademy.com'},
    {supabaseKey: 'sb_secret_test_fixture'},
    {paymentMode: 'existing'},
    {environment: 'production'},
  ]) {
    const requests = [];
    assert.throws(() => run(['--check-preview', origin, head], {
      request: (url) => (requests.push(url), url.endsWith(markerPath) ? buildMarker() : runtime(patch)),
      write: () => {},
    }), /NET-01 BLOCKED/);
    assert.deepEqual(requests, [origin + markerPath, origin + runtimePath]);
  }
});

test('Round 12 preview checks only the requested preview runtime and exact Supabase Auth host', () => {
  const requests = [];
  const log = [];
  run(['--check-preview', origin, head], {
    request: (url) => {
      requests.push(url);
      if (url.endsWith(markerPath)) return buildMarker();
      if (url.endsWith(runtimePath)) return runtime();
      return {status: 401};
    },
    write: (line) => log.push(line),
  });
  assert.deepEqual(requests, [origin + markerPath, origin + runtimePath, `https://${projectRef}.supabase.co/auth/v1/health`]);
  assert.match(log.at(-2), /NET-01 PASS/);
  assert.match(log.at(-1), /NET-02 PASS.*401/);
});

test('Round 12 preview accepts an exact immutable Netlify deploy origin', () => {
  const immutable = 'https://0123456789abcdef01234567--revitalizedacademy-staging.netlify.app';
  const log = [];
  run(['--check-preview', immutable, head], {
    request: (url) => {
      if (url === immutable + markerPath) return buildMarker();
      if (url === immutable + runtimePath) return runtime({fallbackOrigins: [immutable]});
      return {status: 200};
    },
    write: (line) => log.push(line),
  });
  assert.match(log.at(-2), /NET-01 PASS/);
  assert.match(log.at(-1), /NET-02 PASS.*200/);
});

test('Round 12 preview preflight never echoes malformed runtime data', () => {
  assert.throws(() => run(['--check-preview', origin, head], {
    request: (url) => url.endsWith(markerPath) ? buildMarker()
      : {status: 200, body: 'window.RVA_PUBLIC_CONFIG = {"bad":KEY_CANARY};'},
    write: () => {},
  }), {message: 'NET-01 BLOCKED invalid preview JSON'});
});
