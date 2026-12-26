'use strict';

const assert = require('node:assert/strict');
const {visit} = require('./signed-checks.cjs');
const test = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';

// Match by identity, never by order in the released chart. The third column
// allows the Founder display name where it differs from the member label.
const drivers = [
  ['cellular_hydration', 'Cellular Hydration'],
  ['systemic_detoxification', 'Systemic Detoxification'],
  ['electrobiology_rhythms', 'Electrobiology Rhythms', 'Electrobiology Regulation'],
  ['the_living_diet', 'The Living Diet'],
  ['functional_training', 'Functional Training'],
  ['holistic_recovery', 'Holistic Recovery'],
  ['gastrointestinal_renovation', 'G.I. Renovation', 'Gastrointestinal Renovation'],
  ['hormone_balancing', 'Hormone Balancing', 'Hormonal Balancing'],
  ['neural_repatterning', 'Neural Repatterning'],
  ['momentum_regimens', 'Momentum Regimens'],
  ['mentality_realignment', 'Mentality Realignment'],
  ['wise_budgeting', 'Wise Budgeting']
];

function indexed(rows, released) {
  assert(Array.isArray(rows) && rows.length === drivers.length);
  const scores = new Map();
  const name = label => label.trim().toLowerCase().replaceAll('_', ' ');
  for (const row of rows) {
    const definition = drivers.find(names => names.some(label => name(label) === name(row.label)));
    assert(definition && !scores.has(definition[0]), 'Unknown or duplicate driver');
    const key = definition[0];
    if (released) assert.equal(row.key, key);
    assert(Number.isFinite(row.score) && row.score >= 0 && row.score <= 100);
    scores.set(key, row);
  }
  return scores;
}

function healthScore(value) {
  if (typeof value === 'string' && value.trim()) value = Number(value);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

async function C3(ctx) {
  const {migrated:a, users, source, shot, note} = ctx;
  await paidControl(ctx);
  const released = indexed(source.drivers, true);
  const reads = [];
  const membership = [];
  // Observe only the app's actual TEST reads. No private profile data, request
  // headers, contact IDs or signed URLs go into the public evidence.
  const capture = response => {
    const url = new URL(response.url());
    const request = response.request();
    if (url.origin !== test || request.method() !== 'POST') return;
    if (['/rest/v1/rpc/member_paid_access_allowed','/rest/v1/rpc/justyn_test_member_access'].includes(url.pathname)) {
      membership.push(response.json().then(value=>[url.pathname.split('/').pop(),response.status(),value]));
    }
    const name = url.pathname.match(/^\/rest\/v1\/rpc\/(get_my_client_dashboard|member_health_questions|review_member_profile)$/)?.[1];
    if (!name) return;
    const args = request.postDataJSON();
    if (name !== 'get_my_client_dashboard' && args?.op !== 'summary') return;
    reads.push(response.json().then(data => ({
      name, date: args?.p_date, status: response.status(), overall: data?.health_score,
      starting: data?.starting_score, from: data?.score_source, drivers: data?.calibrated_driver_scores
    })).catch(() => ({name, status: response.status(), unreadable: true})));
  };
  a.on('response', capture);
  try {
    await visit(ctx, 'migrated', a, '/member/progress/');
    const today = await a.evaluate(async ({id, contactId}) => {
      const {data, error} = await window.__qa.from('profiles')
        .select('contact_id').eq('user_id', id).single();
      if (error || !contactId || data?.contact_id !== contactId) throw Error('Unexpected member');
      const date = new Date();
      return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map(part => String(part).padStart(2, '0')).join('-');
    }, {id: users.migrated.id, contactId: users.migrated.contactId});
    const card = a.locator('#progress-workspace .rva-progress-panel-overview > .rva-progress-drivers:first-child');
    await card.waitFor();
    assert.equal(await a.locator('.progress-page-header h1').innerText(), 'Biometrics');
    assert.equal(await card.locator('h2').innerText(), '12 drivers of health');
    const results = await Promise.all(reads);
    const profile = results.find(r => r.name === 'member_health_questions');
    const dashboard = results.find(r => r.name === 'get_my_client_dashboard' && r.date === today);
    note('C3', 'member_health_questions (summary) HTTP ' + profile?.status +
      ', get_my_client_dashboard (' + today + ') HTTP ' + dashboard?.status + '.');
    assert(!results.some(r => r.name === 'review_member_profile'));
    assert.equal(profile?.status, 200);
    const checks = await Promise.all(membership);
    assert(checks.some(([rpc,code,value])=>rpc==='member_paid_access_allowed' && code===200 && value===false));
    assert(checks.some(([rpc,code,value])=>rpc==='justyn_test_member_access' && code===200 && value===true));
    note('C3','The migrated TEST membership was confirmed by justyn_test_member_access. This member has no paid activation.');
    assert.equal(dashboard?.status, 403);
    assert(!dashboard.unreadable && !profile.unreadable);
    assert.equal(profile.from, 'roadmap');
    const api = indexed(profile.drivers, false);

    const current = healthScore(dashboard.overall);
    const starting = healthScore(profile.starting);
    assert.notEqual(starting, null);
    if (source.starting !== undefined) assert.equal(starting, source.starting);
    assert.equal(current, null);
    const raw = current ?? starting;
    const endpoint = current === null ? 'member_health_questions.starting_score' : 'get_my_client_dashboard.health_score';
    const ring = card.locator('.rva-driver-ring');
    assert.equal(raw, source.overall);
    assert.equal(await ring.locator('span').innerText(), 'Health Score');
    const center = await ring.locator('strong:visible').innerText();
    assert.equal(center, String(Math.round(raw)));
    assert.deepEqual(await ring.locator('small').allTextContents(), current === null ? ['Starting score'] : []);
    note('C3', 'Health Score ' + center + ' matched ' + endpoint + ' (' + raw + ') and its stored source (' +
      source.overall + '). The released Roadmap starting score was ' + starting + '.');

    const circles = ring.locator('svg circle[data-driver].rva-driver-scored');
    assert.equal(await ring.locator('svg circle').count(), drivers.length);
    assert.equal(await ring.locator('svg text:visible').count(), drivers.length);
    const segments = await circles.evaluateAll(nodes => nodes.map(circle => {
      const number = circle.nextElementSibling;
      return [circle.dataset.driver, number?.localName === 'text' ? number.textContent.trim() : null];
    }));
    assert.deepEqual(segments.map(([key]) => key), drivers.map(([key]) => key));
    const pairs = await card.locator('dl > div').evaluateAll(nodes => nodes.map(row => [
      row.querySelector('dt')?.innerText, row.querySelector('dd')?.innerText
    ]));
    assert.equal(await card.locator('dl dt:visible').count(), drivers.length);
    assert.equal(await card.locator('dl dd:visible').count(), drivers.length);
    const list = new Map(pairs);
    assert.equal(list.size, drivers.length);
    const svg = new Map(segments);
    const comparisons = drivers.map(([key, label]) => {
      const original = released.get(key);
      const summary = api.get(key);
      const value = String(original.score);
      const pass = original.score === summary.score && svg.get(key) === value && list.get(label) === value;
      return {key, label, sourceLabel: original.label, source: original.score,
        summary: summary.score, svg: svg.get(key), list: list.get(label), pass};
    });
    for (const row of comparisons) ctx.audit(row);
    await shot(a, 'c3-member-biometrics');
    await shot(card, 'c3-member-drivers');
    await a.setViewportSize({width:390,height:844});
    await shot(card, 'c3-mobile-drivers');
    assert(comparisons.every(row => row.pass), 'Released score, summary, ring or list mismatch');
    note('C3', 'All 12 visible chart scores and all 12 labeled values matched the member summary and the released chart by driver.');
  } finally {
    a.off('response', capture);
  }
}

async function paidControl(ctx) {
  const {a, note, shot}=ctx;
  const calls=[];
  const track=response=>{
    const url=new URL(response.url());
    if (url.origin!==test || response.request().method()!=='POST') return;
    const rpc=url.pathname.split('/').pop();
    if (['member_paid_access_allowed','justyn_test_member_access','get_my_client_dashboard','member_health_questions'].includes(rpc))
      calls.push(response.json().then(data=>({rpc,status:response.status(),paid:data===true,score:data?.health_score})));
  };
  a.on('response',track);
  try {
    await visit(ctx,'a',a,'/member/progress/');
    const ring=a.locator('.rva-progress-drivers .rva-driver-ring');
    await ring.waitFor();
    const results=await Promise.all(calls);
    assert(results.some(r=>r.rpc==='member_paid_access_allowed' && r.paid));
    assert(!results.some(r=>r.rpc==='justyn_test_member_access'));
    assert(results.some(r=>r.rpc==='get_my_client_dashboard' && r.status===200 && Number(r.score)===92));
    assert(results.some(r=>r.rpc==='member_health_questions' && r.status===403));
    assert.equal(await ring.locator('strong').innerText(),'92');
    assert.equal(await ring.locator('svg text').count(),0);
    await shot(a.locator('.rva-progress-drivers'),'c3-paid-control');
    note('C3','Paid member A used the original paid route. Dashboard returned 92 (HTTP 200). Profile returned 403. All 12 segments stayed blank.');
  } finally { a.off('response',track); }
}

module.exports = {C3};
