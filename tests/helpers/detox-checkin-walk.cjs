'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const {backend, origin465} = require('./detox-nutrition-test.cjs');
const read = 'get_my_detox_markers';
const save = 'save_my_detox_checkin';
const field = (page, key) => page.locator('[data-marker="' + key + '"]');

// Only the two disposable TEST sessions from the tracking walk may run this.
// The fixture owner removes the synthetic users and their check-ins together.
module.exports = async function checkins(a, b, folder, receipt, date) {
  const {origin, members} = receipt;
  assert(origin === origin465 || origin === 'http://127.0.0.1:4197');
  const fixture = members[0].match(/^rva-tracking-([a-f0-9-]{36})-0@example\.invalid$/);
  assert(fixture && members[1] === 'rva-tracking-' + fixture[1] + '-1@example.invalid');
  assert(a.context() !== b.context());
  assert.match(date, /^\d{4}-\d\d-\d\d$/);
  const firstDay = new Date(Date.parse(date) - 7 * 86400000).toISOString().slice(0,10);
  const report = receipt.checkins = {firstDay, repeatDay:date, visits:[], submissions:[], requests:[]};

  async function rpc(page, name, day) {
    const response = await page.waitForResponse(r => r.request().method() === 'POST' &&
      r.url().split('?')[0] === backend + '/rest/v1/rpc/' + name &&
      r.request().postDataJSON()?.p_date === day);
    report.requests.push({member:page === a ? 'A' : 'B', day, name, status:response.status(),
      at:new Date().toISOString(), request:response.headers()['sb-request-id']});
    assert(response.ok());
    return response;
  }

  async function visit(page, day, expected) {
    const url = origin + '/member/detox/?date=' + day;
    const [response, entry] = await Promise.all([rpc(page, read, day), page.goto(url)]);
    assert(entry.ok() && page.url() === url);
    const request = entry.headers()['x-nf-request-id'];
    if (origin === origin465) assert(request);
    const data = await response.json();
    assert.equal(data.date, day);
    assert.deepEqual(data.checkin, expected);
    await field(page,'start').waitFor();
    const result = field(page,'result');
    assert.equal(await result.locator('dd [data-grade]').count(), expected ? 7 : 0);
    if (expected) assert((await result.innerText()).includes(expected.date));
    report.visits.push({member:page === a ? 'A' : 'B', day, request, savedDay:expected?.date || null});
  }

  async function capture(locator, name) {
    await locator.screenshot({path:path.join(folder, name + '.png'), animations:'disabled',
      style:'.rvan-masthead, #nutrition-dock { visibility:hidden !important }'});
  }

  async function submit(day, answers, prior, expected, grades) {
    const form = field(a,'checkin');
    const result = field(a,'result');
    const next = form.locator('button[type="submit"]');
    const sections = [];
    await field(a,'start').click();
    for (const [key, values] of Object.entries(answers)) {
      if (key === 'women' || key === 'men') {
        const select = form.locator('select[name="path"]');
        if (prior) assert.equal(await select.inputValue(), key);
        else await select.selectOption(key);
      }
      const rows = form.locator('fieldset');
      assert.equal(await rows.count(), values.length);
      assert.equal(await rows.locator('input[type=radio]').count(), values.length * 3);
      const before = await rows.locator('input:checked').evaluateAll(nodes => nodes.map(n=>n.value).join(''));
      assert.equal(before, prior?.answers[key] || '');
      for (const [index, value] of Array.from(values).entries()) {
        if (before[index] !== value) await rows.nth(index).locator('input[value="' + value + '"]').check();
      }
      const grade = grades[sections.length];
      await form.locator('[role=status] [data-grade="' + grade + '"]').waitFor();
      sections.push({key, questions:values.length, restored:before.length, grade});
      if (key !== 'lungs') await next.click();
    }
    const [write, refresh] = await Promise.all([rpc(a,save,day), rpc(a,read,day), next.click()]);
    assert.deepEqual(write.request().postDataJSON(), {p_date:day, p_answers:answers});
    assert.equal(await write.json(), true);
    const saved = {date:day, answers};
    assert.deepEqual((await refresh.json()).checkin, saved);
    await form.waitFor({state:'hidden'});
    await field(a,'start').waitFor();
    await visit(a,day,saved);
    assert.equal(await result.locator('h2 [data-grade]').getAttribute('data-grade'), expected);
    assert.deepEqual(await result.locator('dd [data-grade]').evaluateAll(nodes => nodes.map(n=>n.dataset.grade)), grades);
    const questions = sections.reduce((sum,section)=>sum+section.questions,0);
    assert.equal(questions,43);
    report.submissions.push({day, edited:!!prior, questions, sections, overall:expected, reloaded:true});
    if (expected === 'Green') await capture(result.locator('h2'),'checkin-green');
    if (expected === 'Red') await capture(result,'checkin-red');
    if (expected === 'Yellow') await capture(result,'checkin-repeat');
    return saved;
  }

  const women = {colon:'AAAAAAAA',kidneys:'AAAAAA',liver:'AAAAAAA',lymph:'AAAAAAA',
    brain:'AAAAAAA',women:'AAAA',lungs:'AAAA'};
  const men = {colon:'BBBBBBBB',kidneys:'BBBBBB',liver:'BBBBBBB',lymph:'BBBBBBB',
    brain:'BBBBBBB',men:'BBBB',lungs:'BBBB'};
  await visit(a,date,null);
  await visit(a,firstDay,null);
  const key = field(a,'result').locator('.checkin-key [data-grade]');
  report.key = await key.evaluateAll(nodes => nodes.map(n=>n.dataset.grade));
  assert.deepEqual(report.key,['Green','Yellow','Red']);
  await capture(field(a,'result'),'checkin-intro');
  const green = await submit(firstDay,women,null,'Green',Array(7).fill('Green'));
  // A single worsening symptom overrides the other six green sections.
  const red = await submit(firstDay,{...women,women:'AAAC'},green,'Red',Array(7).fill('Green').with(5,'Red'));
  await visit(a,date,red);
  await submit(date,men,null,'Yellow',Array(7).fill('Yellow'));
  await visit(a,firstDay,red);
  await visit(b,firstDay,null);
  await visit(b,date,null);
  report.previousPreserved = report.isolated = true;
};
