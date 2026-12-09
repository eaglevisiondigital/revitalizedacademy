const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const script = readFileSync('member/client-community.js', 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function mount(rpc, environment = 'staging') {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only', url: 'https://preview.example.invalid/member/app/' });
  const { window } = dom;
  const root = window.document.querySelector('main');
  window.RVA_ENV = { environment, projectRef: 'ferlxtisjxdvkjkgkqiy', appOrigin: window.location.origin };
  window.RVACommunityGroups = { mount: () => ({ destroy() {} }) };
  window.eval(script);
  window.RVAClientCommunity.mount({ root, userId: 'fixture', isCurrent: () => true, client: { rpc } });
  return { dom, root };
}

const inputs = {
  classes_attended: 0, community_posts: 2, community_replies: 1,
  coach_reply_minutes: 15, coach_replies: 1, peer_connections: 1, through: '2026-12-09',
};

test('member views four inputs, logs a class and removes it through own-account RPCs', async t => {
  const calls = [];
  let attendance = [];
  const { dom, root } = mount(async (name, parameters) => {
    calls.push(name);
    if (name === 'get_my_wave2_lifestyle') return { data: { inputs: { ...inputs, classes_attended: attendance.length }, attendance } };
    if (name === 'save_my_wave2_class_attendance') {
      attendance = [{ id: 'class-id', class_name: parameters.p_class_name, attended_on: parameters.p_attended_on }];
      return { data: 'class-id' };
    }
    if (name === 'remove_my_wave2_class_attendance') {
      assert.equal(parameters.p_attendance_id, 'class-id');
      attendance = [];
      return { data: null };
    }
    throw new Error(`Unexpected RPC ${name}`);
  });
  t.after(() => dom.window.close());
  assert.equal(calls.length, 0);
  root.querySelector('.rva-lifestyle-open').click();
  await settle();
  assert.equal(root.querySelector('[data-lifestyle-classes]').textContent, '0');
  assert.match(root.querySelector('[data-lifestyle-community]').textContent, /2 posts/);
  assert.match(root.querySelector('[data-lifestyle-coach]').textContent, /15 min/);
  assert.equal(root.querySelector('[data-lifestyle-peers]').textContent, '1');
  assert.match(root.querySelector('[data-lifestyle-history]').textContent, /No classes/);

  root.querySelector('[name="className"]').value = 'Balance <b>class</b>';
  root.querySelector('[data-lifestyle-save]').click();
  await settle();
  const history = root.querySelector('[data-lifestyle-history]');
  assert.match(history.textContent, /Balance <b>class<\/b>.*Self-reported/);
  assert.equal(history.querySelector('b'), null);
  assert.equal(root.querySelector('[data-lifestyle-classes]').textContent, '1');
  history.querySelector('button').click();
  await settle();
  assert.match(history.textContent, /No classes/);
  assert.deepEqual(calls, ['get_my_wave2_lifestyle', 'save_my_wave2_class_attendance',
    'get_my_wave2_lifestyle', 'remove_my_wave2_class_attendance', 'get_my_wave2_lifestyle']);
});

test('late engagement results cannot repaint Community after navigation', async t => {
  let finish;
  const { dom, root } = mount(() => new Promise(resolve => { finish = resolve; }));
  t.after(() => dom.window.close());
  root.querySelector('.rva-lifestyle-open').click();
  root.querySelector('.rva-client-pills button').click();
  finish({ data: { inputs, attendance: [] } });
  await settle();
  assert.equal(root.querySelector('[data-community-view]').dataset.communityView, 'feed');
  assert.equal(root.querySelector('[data-lifestyle-history]'), null);
});

test('the production-bound Community mount never invokes engagement RPCs', t => {
  const { dom, root } = mount(() => assert.fail('Unexpected RPC'), 'production');
  t.after(() => dom.window.close());
  assert.equal(root.querySelector('.rva-lifestyle-open'), null);
});
