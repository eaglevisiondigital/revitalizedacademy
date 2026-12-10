'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const bridge = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/rva-wearable-bridge.js'), 'utf8');

function page(mainFrame = true) {
  const queue = [];
  const calls = new Set();
  const channel = { postMessage: message => queue.push(JSON.parse(message)) };
  const window = { rvaHealthNative: channel };
  window.top = mainFrame ? window : {};
  vm.runInNewContext(bridge, {
    window,
    setTimeout: fn => { calls.add(fn); return fn; },
    clearTimeout: timer => calls.delete(timer)
  });
  function answer(call, value, error) {
    channel.onmessage({ data: JSON.stringify({ id: call.id, value, error }) });
  }
  return { bridge: window.RVAWearableBridge, queue, calls, answer };
}

test('same-document promise protocol sends selected signal keys and returns the matching reply', async () => {
  const env = page();
  const options = { signals: ['steps'], since: '2026-12-08T00:00:00Z' };
  const pending = env.bridge.readSamples(options);
  const call = env.queue.shift();
  assert.equal(call.method, 'readSamples');
  assert.deepEqual(call.params, options);
  env.answer({ id: 'unknown' }, { provider: 'spoof' });
  env.answer(call, { provider: 'health_connect' });
  assert.equal((await pending).provider, 'health_connect');
  assert.equal(env.calls.size, 0);
});

test('permission failures and calls without a reply reject with useful feedback', async () => {
  const env = page();
  const permission = env.bridge.requestPermissions({ signals: ['steps'] });
  env.answer(env.queue.shift(), null, 'Permission denied');
  await assert.rejects(permission, /Permission denied/);
  const status = env.bridge.getStatus();
  for (const timeout of env.calls) timeout();
  await assert.rejects(status, /did not respond/);
});

test('no bridge is exposed inside a frame', () => {
  assert.equal(page(false).bridge, undefined);
});
