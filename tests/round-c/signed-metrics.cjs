'use strict';

const assert = require('node:assert/strict');
const {visit, observe} = require('./signed-checks.cjs');
const test = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';

async function memberDay(page, user) {
  return page.evaluate(async ({id, contactId}) => {
    const {data, error} = await window.__qa.from('my_member_dashboard')
      .select('contact_id').eq('user_id', id).single();
    if (error || !contactId || data?.contact_id !== contactId) throw Error('Unexpected member');
    const date = new Date();
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, '0')).join('-');
  }, {id: user.id, contactId: user.contactId});
}

async function C1(ctx) {
  const {a, users, shot, note} = ctx;
  const open = () => visit(ctx, 'a', a, '/member/progress/?section=program');
  await open();
  const today = await memberDay(a, users.a);
  const ago = days => new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
  const read = () => a.evaluate(async ({id, contactId, start, today}) => {
    const {data, error, count} = await window.__qa.from('bowel_entries')
      .select('id,log_date,bristol_type', {count: 'exact'})
      .eq('contact_id', contactId).eq('created_by', id).gte('log_date', start).lte('log_date', today)
      .order('log_date', {ascending: false}).order('log_time').order('id');
    if (error || data?.length !== count) throw Error('Incomplete diary read');
    const fmt = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
    return data.map(row => ({...row, shortDate: fmt.format(Date.parse(row.log_date))}));
  }, {id: users.a.id, contactId: users.a.contactId, start: ago(6), today});
  const rpc = (name, args) => a.evaluate(async ({name, args}) => {
    const {data, error} = await window.__qa.rpc(name, args);
    if (error) throw Error('Diary operation failed');
    return data;
  }, {name, args});

  // Use the member's own diary API. Never update or delete an existing entry.
  const prior = await read();
  const past = new Set(prior.map(row => row.log_date).filter(day => day < today));
  const made = [];
  try {
    for (const [offset, type] of [[1, 3], [3, 4]]) {
      if (past.size >= 2 || past.has(ago(offset))) continue;
      const id = await rpc('save_my_bowel_entry', {
        p_id: null, p_date: ago(offset), p_time: '09:00', p_bristol_type: type, p_note: null
      });
      assert.match(id, /^[a-f0-9-]{36}$/i);
      assert(!prior.some(row => row.id === id));
      made.push(id);
      past.add(ago(offset));
    }
    const actual = await read();
    assert.equal(actual.length, prior.length + made.length);
    assert(made.every(id => actual.some(row => row.id === id)));
    const response = await observe(a, 'GET', 'bowel_entries', open);
    assert.equal(await memberDay(a, users.a), today);
    const week = a.locator('#progress-workspace .rva-program-week');
    const pair = week.locator('.rva-progress-diary');
    const card = pair.locator('.rva-progress-nutrition + .rva-progress-detox');
    await card.locator('.rva-progress-stat').waitFor();
    assert.match(await week.locator('h2').innerText(), /^Last 7 days/);
    assert.equal(await pair.locator('.rva-progress-nutrition h3').innerText(), 'Nutrition adherence');
    assert.equal(await card.locator('h3').innerText(), 'Detox history');
    assert.equal(await card.locator('.rva-progress-stat').innerText(), String(actual.length));
    const days = [...new Set(actual.map(row => row.log_date))];
    assert(days.filter(day => day < today).length >= 2);
    if (days.length > 3) await card.locator('summary').click();
    const lines = await card.locator('dl > div').evaluateAll(rows => rows.map(row => [
      row.querySelector('dt').textContent, row.querySelector('dd').firstChild.textContent,
      row.querySelector('dd span')?.textContent || ''
    ]));
    assert.deepEqual(lines, days.map(day => {
      const rows = actual.filter(row => row.log_date === day);
      const types = rows.map(row => row.bristol_type).filter(type => type !== null);
      return [rows[0].shortDate, rows.length === 1 ? '1 entry' : rows.length + ' entries',
        types.length ? 'Bristol ' + (types.length === 1 ? 'type ' : 'types ') + types.join(', ') : ''];
    }));
    await shot(pair, 'c1-member-history');
    await shot(week, 'c1-member-week');
    note('C1', 'A loaded Last 7 days (bowel_entries HTTP ' + response.status() +
      '). Detox history beside Nutrition adherence matched ' + actual.length + ' saved entries on ' +
      days.join(', ') + ', including counts and Bristol types.');
  } finally {
    if (made.length) {
      const deleted = await Promise.allSettled(made.map(id => rpc('delete_my_bowel_entry', {p_id: id})));
      const remaining = await read();
      assert(deleted.every(result => result.status === 'fulfilled' && result.value === true));
      assert.deepEqual(remaining, prior);
      note('C1', 'A removed the ' + made.length + ' temporary diary entries. The original history was restored.');
    }
  }
}

async function C3(ctx) {
  const {a, users, shot, note} = ctx;
  const reads = [];
  const capture = response => {
    const url = new URL(response.url());
    if (url.origin !== test || response.request().method() !== 'POST') return;
    const name = url.pathname.match(/^\/rest\/v1\/rpc\/(get_my_client_dashboard|member_health_questions|review_member_profile)$/)?.[1];
    if (!name) return;
    const args = response.request().postDataJSON();
    if (name !== 'get_my_client_dashboard' && args?.op !== 'summary') return;
    reads.push(response.json().then(data => ({
      name, date: args?.p_date, status: response.status(), error: data?.code,
      overall: data?.health_score, drivers: data?.calibrated_driver_scores
    })).catch(() => ({name, status: response.status()})));
  };
  a.on('response', capture);
  try {
    await visit(ctx, 'a', a, '/member/progress/');
    const today = await memberDay(a, users.a);
    const card = a.locator('#progress-workspace .rva-progress-panel-overview > .rva-progress-drivers:first-child');
    await card.waitFor();
    assert.equal(await a.locator('.progress-page-header h1').innerText(), 'Biometrics');
    assert.equal(await card.locator('h2').innerText(), '12 drivers of health');
    const results = await Promise.all(reads);
    const dashboard = results.find(r => r.name === 'get_my_client_dashboard' && r.date === today);
    const profile = results.find(r => r.name === 'member_health_questions');
    assert.equal(dashboard?.status, 200);
    assert(profile);
    note('C3', 'get_my_client_dashboard returned HTTP 200 for ' + today +
      '. member_health_questions (summary) returned HTTP ' + profile.status +
      (profile.error === '42501' ? ' (42501).' : '.'));
    // This synthetic member is outside the TEST profile allowlist. A permission
    // denial must leave the segments blank without retrying the legacy reader.
    assert(!results.some(r => r.name === 'review_member_profile'));
    if (profile.status === 403) assert.equal(profile.error, '42501');
    else assert.equal(profile.status, 200);
    const ring = card.locator('.rva-driver-ring');
    assert.equal(Number(dashboard.overall), 92);
    assert.equal(await ring.locator('strong').innerText(), String(dashboard.overall));
    assert.equal(await ring.locator('small').count(), 0);
    const keys = await ring.locator('circle[data-driver]').evaluateAll(nodes => nodes.map(n => n.dataset.driver));
    assert.equal(keys.length, 12);
    assert.equal(new Set(keys).size, 12);
    const calibrated = new Map();
    for (const item of profile.drivers || []) {
      const key = item.label.trim().toLowerCase().replaceAll(' ', '_')
        .replace(/^g\.i\._renovation$/, 'gastrointestinal_renovation')
        .replace(/^electrobiology_regulation$/, 'electrobiology_rhythms')
        .replace(/^hormonal_balancing$/, 'hormone_balancing');
      assert(keys.includes(key) && !calibrated.has(key));
      assert(Number.isFinite(item.score) && item.score >= 0 && item.score <= 100);
      calibrated.set(key, String(item.score));
    }
    if (profile.status === 403) assert.equal(calibrated.size, 0);
    const scored = keys.filter(key => calibrated.has(key));
    const values = scored.map(key => calibrated.get(key));
    assert.deepEqual(await ring.locator('.rva-driver-scored').evaluateAll(nodes => nodes.map(n => n.dataset.driver)), scored);
    assert.deepEqual(await ring.locator('svg text').allTextContents(), values);
    assert.deepEqual(await card.locator('dd').allTextContents(), values);
    await shot(a, 'c3-member-biometrics');
    await shot(card, 'c3-member-drivers');
    note('C3', 'The first Biometrics chart centered Health Score 92 from the dashboard. ' +
      (12 - scored.length) + ' of 12 segments were blank. No legacy profile request was made.');
  } finally {
    a.off('response', capture);
  }
}

module.exports = {C1, C3};
