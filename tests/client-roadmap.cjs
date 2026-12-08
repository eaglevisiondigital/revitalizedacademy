'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const html = readFileSync('member/app/index.html', 'utf8');
const roadmapScript = readFileSync('member/client-roadmap.js', 'utf8');
const homeScript = readFileSync('member/app/client-home.js', 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const sentAt = '2026-12-08T11:00:00Z';

function member(t, snapshot) {
  const dom = new JSDOM(html, {
    url: 'https://member.example.invalid/member/app/#roadmap',
    runScripts: 'outside-only',
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  const requests = [];
  let memberId = 'synthetic-member-a';
  let authChange;
  window.RVA_ENV = { supabaseUrl: 'https://auth.example.invalid', supabaseKey: 'synthetic' };
  window.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: memberId } } }),
      onAuthStateChange(handler) { authChange = handler; },
    },
    async rpc(name, args) {
      requests.push({ name, args, memberId });
      if (name === 'get_my_client_migration_access') return { data: { contact_id: memberId } };
      assert.equal(name, 'get_my_client_roadmap');
      return snapshot(memberId);
    },
  }) };
  window.eval(roadmapScript);
  window.eval(homeScript);
  return {
    root: window.document.getElementById('client-feature'),
    pageTitle: window.document.getElementById('client-page-title'),
    requests,
    switchUser(nextId) {
      memberId = nextId;
      authChange('SIGNED_IN', { user: { id: nextId } });
    },
  };
}

test('the guarded Roadmap shows the issued score, chart and safe recommendation text', async t => {
  const hostile = '<img src=x onerror=alert(1)>';
  const app = member(t, () => ({ data: {
    assessment: { status: 'completed', completion_percent: 100 },
    report: {
      status: 'sent', sent_at: sentAt, message: 'Your report is ready.', score: 78,
      chart: [{ label: 'Nutrition', score: 81 }, { label: 'Sleep', score: 0 }, { label: 'Malformed', score: 120 }],
      recommendations: [{ title: 'Build a routine', description: hostile }],
    },
    journeys: [{ name: 'Assessment First', status: 'active', steps: [{ name: 'Open your report' }] }],
  } }));
  await flush();

  assert.equal(app.pageTitle.textContent, 'Vitality Roadmap');
  assert.deepEqual(app.requests.map(({ name, args }) => [name, args]), [
    ['get_my_client_migration_access', undefined], ['get_my_client_roadmap', undefined],
  ]);
  assert.match(app.root.querySelector('.roadmap-report-score').textContent, /78 \/ 100/);
  assert.deepEqual([...app.root.querySelectorAll('meter')].map(node => [node.getAttribute('aria-label'), node.value]),
    [['Nutrition', 81], ['Sleep', 0]]);
  assert.equal(app.root.querySelector('time').dateTime, sentAt);
  assert.match(app.root.textContent, /Your report is ready.*Recommendations.*Build a routine/);
  assert.match(app.root.textContent, /Open your report/);
  assert.ok(app.root.textContent.includes(hostile));
  assert.equal(app.root.querySelector('img, [onerror]'), null);
  assert.doesNotMatch(app.root.textContent, /Malformed/);
});

test('legacy reports remain readable and an unissued report stays hidden', async t => {
  const legacy = member(t, () => ({ data: { report: { status: 'sent', sent_at: sentAt, message: 'Legacy report.' } } }));
  const draft = member(t, () => ({ data: { report: { status: 'approved', score: 90, message: 'Private draft.' } } }));
  await flush();
  assert.match(legacy.root.textContent, /Legacy report/);
  assert.match(legacy.root.textContent, /no structured results/);
  assert.match(draft.root.textContent, /No Vitality report is available/);
  assert.doesNotMatch(draft.root.textContent, /Private draft|90/);
});

test('a previous member’s delayed response cannot populate the replacement member’s Roadmap', async t => {
  let releaseFirst;
  let observeReplacement;
  const first = new Promise(resolve => { releaseFirst = resolve; });
  const replacement = new Promise(resolve => { observeReplacement = resolve; });
  const app = member(t, uid => {
    if (uid === 'synthetic-member-a') return first;
    observeReplacement();
    return { data: { report: { status: 'sent', message: 'Current member report.', score: 84 } } };
  });
  await flush();
  app.switchUser('synthetic-member-b');
  assert.equal(app.root.childElementCount, 0);
  await replacement;
  releaseFirst({ data: { report: { status: 'sent', message: 'Previous member report.' } } });
  await flush();
  assert.match(app.root.textContent, /Current member report/);
  assert.doesNotMatch(app.root.textContent, /Previous member report/);
});
