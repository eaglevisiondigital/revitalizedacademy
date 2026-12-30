// Run with node --test tests/v4-lead-access.test.cjs. All identities, RPCs and payloads are synthetic.
// Execute the existing public and paid page scripts without a network or a report release.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const marker = 'SYNTHETIC_PRIVATE_DAY_40';
const issued = 'Synthetic issued message';

function page(t, file) {
  const w = new JSDOM(read(file), {
    url: 'https://example.invalid/' + file, runScripts: 'outside-only'
  }).window;
  t.after(() => w.close());
  w.RVA_ENV = { edgeBaseUrl: 'https://edge.invalid', supabaseKey: 'synthetic' };
  const requests = [];
  w.fetch = async url => { requests.push(url); throw Error('External request'); };
  w.XMLHttpRequest = class { constructor() { requests.push('XHR'); throw Error('External request'); } };
  t.after(() => assert.deepEqual(requests, []));
  return w;
}

function run(w, file) {
  assert.ok([...w.document.scripts].some(s => s.src && new URL(s.src).pathname === '/' + file), file);
  w.eval(read(file));
}

function noPrivateOutput(w) {
  const html = w.document.documentElement.outerHTML;
  assert.ok(!html.includes(marker));
  assert.doesNotMatch(html, /40[- ]day (?:revitalization )?plan|data-v4-(?:day|phase|plan)|FOUNDER-ONLY REVIEW NOTES/i);
  assert.equal(w.document.querySelector('a[download],iframe,embed,object'), null);
  for (const storage of [w.localStorage, w.sessionStorage]) {
    assert.ok(!JSON.stringify(storage).includes(marker));
  }
}

function member(t, { signedIn = true, allowed, report } = {}) {
  const w = page(t, 'member/roadmap/index.html');
  const calls = [];
  let event;
  w.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: signedIn ? { id: 'fixture' } : null } }),
      onAuthStateChange: callback => { event = callback; }
    },
    rpc: async name => {
      calls.push(name);
      if (name === 'my_onboarding_context') return { data: { agreements: [] } };
      if (name === 'member_paid_access_allowed') return allowed;
      if (name === 'get_my_client_roadmap') return report || {
        data: { report: { status: 'sent', message: issued, plan: marker },
          document: { plan: marker }, plan: marker }
      };
      throw Error('Unexpected RPC');
    }
  }) };
  for (const file of ['js/roadmap-copy.js', 'member/roadmap/client-roadmap.js', 'member/app/pending-agreement.js',
    'member/roadmap/route.js']) run(w, file);
  return { w, calls, event };
}

function locked(w) {
  assert.equal(w.document.getElementById('client-section-workspace').hidden, true);
  assert.equal(w.document.getElementById('client-section-content').childNodes.length, 0);
  assert.ok(!w.document.documentElement.outerHTML.includes(issued));
  noPrivateOutput(w);
}

const checkAccess = ['my_onboarding_context', 'member_paid_access_allowed'];
for (const [name, reply] of [
  ['unsigned visitor', undefined], ['lead without paid access', {data: false}],
  ['unknown access', {data: null}], ['missing answer', {}], ['string true', {data: 'true'}],
  ['numeric true', {data: 1}], ['access error despite true data', {data: true, error: {code:'42501'}}]
]) {
  test(name + ' cannot request Roadmap content or a score', async t => {
    const {w, calls} = member(t, { signedIn: !!reply, allowed: reply });
    await tick();
    assert.deepEqual(calls, reply ? checkAccess : []);
    locked(w);
  });
}

test('a delayed paid access check after sign-out cannot request a Roadmap', async t => {
  const check = Promise.withResolvers();
  const {w, calls, event} = member(t, { allowed: check.promise });
  await tick();
  assert.deepEqual(calls, checkAccess);
  locked(w);
  event('SIGNED_OUT');
  check.resolve({ data: true });
  await tick();
  assert.deepEqual(calls, checkAccess);
  locked(w);
});

test('a delayed response after sign-out cannot populate the cleared page', async t => {
  const check = Promise.withResolvers();
  const {w, calls, event} = member(t, { allowed: {data: true}, report: check.promise });
  await tick();
  assert.deepEqual(calls, [...checkAccess, 'get_my_client_roadmap']);
  event('SIGNED_OUT');
  check.resolve({data: {report: {status: 'sent', message: marker}}});
  await tick();
  locked(w);
});

test('paid control renders the issued message, ignores unrelated private fields and clears on sign-out', async t => {
  const {w, calls, event} = member(t, { allowed: {data: true} });
  await tick();
  assert.deepEqual(calls, [...checkAccess, 'get_my_client_roadmap']);
  assert.equal(w.document.querySelector('.roadmap-report-message').textContent, issued);
  noPrivateOutput(w);
  event('SIGNED_OUT');
  locked(w);
});

test('public assessment completion and sample preview make no report request', async t => {
  const w = page(t, 'consult.html');
  w.HTMLElement.prototype.scrollIntoView = w.scrollTo = () => {};
  w.CSS = {escape: text => String(text)};
  const calls = [];
  w.sessionStorage.setItem('rva_vitality_session_v1', 'b'.repeat(64));
  w.fetch = async (url, options) => {
    calls.push([url, JSON.parse(options.body).action]);
    return {ok: true, json: async () => ({status: 'completed'})};
  };
  for (const file of ['vitality-child.js', 'vitality55.js', 'vitality-resume.js',
    'revitalized-data.js', 'vitality-report-preview.js']) run(w, 'js/' + file);
  await tick();
  const done = w.document.querySelector('[data-complete-step]');
  assert.equal(done.hidden, false);
  assert.match(done.textContent, /Book your Vitality Roadmap Consultation/);
  w.document.querySelector('[data-rva-report-preview-open]').click();
  const sample = w.document.getElementById('rva-report-preview-dialog');
  assert.equal(sample.hidden, false);
  assert.match(sample.textContent, /Illustrative mockup only/);
  const asset = '/assets/images/vitality-roadmap-results-sample-v2.svg';
  assert.equal(sample.querySelector('img').getAttribute('src'), asset);
  assert.equal(sample.querySelector('.rva-report-preview-zoom').getAttribute('href'), asset);
  await tick();
  assert.deepEqual(calls, [['https://edge.invalid/vitality-resume', 'read']]);
  noPrivateOutput(w);
});

test('public next step opens only the standard video and records the synthetic view', async t => {
  const w = page(t, 'vitality-next.html');
  const calls = [];
  w.sessionStorage.setItem('ra_vitality_identity_v1', JSON.stringify({email:'fixture@example.invalid'}));
  w.fetch = async (url, options) => {
    const event = JSON.parse(options.body);
    calls.push([url, options.method, event.type]);
    return {ok: true, json: async () => ({ok: true})};
  };
  run(w, 'js/vitality-next106.js');
  noPrivateOutput(w);
  w.document.getElementById('vn106-play').click();
  await tick();
  assert.deepEqual(calls, [['https://edge.invalid/public-intake', 'POST', 'vsl_viewed']]);
  const frames = w.document.querySelectorAll('iframe');
  assert.equal(frames.length, 1);
  assert.equal(frames[0].src, 'https://www.youtube-nocookie.com/embed/ti0p-qibQao?autoplay=1&rel=0');
  assert.equal(w.document.documentElement.outerHTML.includes(marker), false);
  assert.doesNotMatch(w.document.documentElement.outerHTML, /40[- ]day (?:revitalization )?plan|data-v4-/i);
});

const retiredRows = ['Prayer', 'Affirmations', 'Training', 'Healthy foods', 'Supplements', 'Sleep']
  .map(name => name[0] + ' | ' + name + ': SYNTHETIC_OLD_ROW');
for (const heading of ['P.A.T.H.S | DAILY REGIMEN', 'Keep these P.A.T.H.S. steps gentle this week',
  'Paths steps', 'P A T H S', 'PATHS', 'P.\u200BA.T.H.S.']) {
  test('a member never sees a stored regimen headed ' + heading, async t => {
    const message = [heading, ...retiredRows].join('\n\n');
    const {w} = member(t, {allowed:{data:true}, report:{data:{
      report:{status:'sent',message},
      journeys:[{name:heading,steps:[{name:'SYNTHETIC_OLD_ROW'}]},
        {name:'Orientation',steps:[...retiredRows.map(name=>({name})),{name:'Sleep log'}]}]
    }}});
    await tick();
    const card = w.document.querySelector('#client-section-content');
    assert.match(card.textContent, /Orientation/);
    assert.doesNotMatch(card.textContent, /SYNTHETIC_OLD_ROW|regimen|gentle|paths/i);
    assert.equal(card.querySelector('.roadmap-report-message'), null);
    assert.match(card.textContent,/Sleep log/);
  });
}

test('a label-only list is removed while independent health topics and ordinary paths survive', async t => {
  const {w} = member(t, {allowed:{data:true}, report:{data:{
    report:{status:'sent',message:'Sleep and training notes. Walking paths.'},
    journeys:[{name:'Orientation',steps:['Prayer','Affirmations','Training','Healthy foods',
      'Supplements','Sleep','Finish enrollment'].map(name=>({name}))}]
  }}});
  await tick();
  const card = w.document.querySelector('#client-section-content');
  assert.match(card.textContent,/Sleep and training notes. Walking paths./);
  assert.deepEqual([...card.querySelectorAll('.roadmap-step-name')].map(n=>n.textContent),['Finish enrollment']);
});
