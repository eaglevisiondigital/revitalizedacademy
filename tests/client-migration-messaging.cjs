const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const script = readFileSync('member/client-messaging.js', 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const emptyThread = { conversation_available: true, messages: [], has_older: false };

function surface(rpc, isCurrent = () => true) {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only', url: 'https://fixture.example.invalid/member/' });
  dom.window.eval(script);
  const root = dom.window.document.querySelector('main');
  const mounted = dom.window.RvaClientMessaging.mount({ root, client: { rpc }, isCurrent });
  return { dom, root, mounted };
}

test('care-team messages are plain text and an uncertain send retries the same request', async () => {
  const requests = [];
  const unsafeText = '<img src=x onerror=alert(1)>';
  const { dom, root, mounted } = surface(async (rpc, args) => {
    if (rpc === 'send_my_client_migration_message') {
      requests.push(args);
      return requests.length === 1 ? { error: { message: 'Response lost' } } : { data: args.p_request_id };
    }
    return { data: requests.length === 2 ? {
      ...emptyThread,
      messages: [{ id: requests[1].p_request_id, body: unsafeText, is_mine: true, created_at: '2026-12-04T12:00:00Z' }],
    } : emptyThread };
  });
  try {
    await mounted;
    const body = root.querySelector('textarea');
    const send = root.querySelector('button[type="submit"]');
    body.value = unsafeText;
    send.click();
    await flush();
    assert.match(root.querySelector('[role="status"]').textContent, /could not be sent/);
    assert.equal(body.value, unsafeText);

    send.click();
    await flush();
    assert.equal(requests[0].p_request_id, requests[1].p_request_id);
    assert.equal(body.value, '');
    assert.equal(root.querySelector('.rva-message p').textContent, unsafeText);
    assert.equal(root.querySelector('img'), null);
    assert.match(root.querySelector('[role="status"]').textContent, /Message sent/);
  } finally {
    dom.window.close();
  }
});

test('a response from the previous signed-in client cannot paint an inactive surface', async () => {
  let current = true;
  let completeRequest;
  const response = new Promise(resolve => { completeRequest = resolve; });
  const { dom, root, mounted } = surface(() => response, () => current);
  try {
    current = false;
    completeRequest({ data: {
      ...emptyThread,
      messages: [{ id: 'private', body: 'Prior client data', created_at: '2026-12-04T12:00:00Z' }],
    } });
    await mounted;
    assert.equal(root.querySelector('.rva-message'), null);
    assert.equal(root.querySelector('form').hidden, true);
  } finally {
    dom.window.close();
  }
});
