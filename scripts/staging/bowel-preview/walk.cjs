'use strict';

const assert = require('node:assert/strict');

module.exports = async function walk(page, receipt, stage) {
  const { origin, commit, ref, steps, requests, images } = receipt;
  const project = 'https://' + ref + '.supabase.co';
  const note = 'TEST 420 ' + commit.slice(0, 7);
  const b = key => page.locator('[data-bowel="' + key + '"]');
  let entry;
  const pending = [];
  receipt.intakeRequests = 0;
  receipt.httpErrors = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() >= 400) receipt.httpErrors.push({ path: url.pathname, status: response.status() });
    if (url.origin !== project || !url.pathname.startsWith('/rest/v1/rpc/')) return;
    const rpc = url.pathname.split('/').pop();
    if (rpc === 'get_my_intake_body_measurements') receipt.intakeRequests++;
    if (!['member_paid_access_allowed', 'get_my_bowel_day', 'save_my_bowel_entry', 'delete_my_bowel_entry'].includes(rpc)) return;
    const record = { at: new Date().toISOString(), rpc, status: response.status() };
    requests.push(record);
    pending.push((async () => {
      record.requestId = await response.headerValue('sb-request-id');
      if (!response.ok()) return;
      const result = await response.json();
      if (rpc === 'get_my_bowel_day') {
        record.day = response.request().postDataJSON().p_date;
        record.entries = result.items.length;
        record.count7 = result.count_7;
        record.count30 = result.count_30;
        if (record.entries) record.sameEntry = result.items[0].id === entry;
      } else if (rpc === 'save_my_bowel_entry') entry = result;
      else if (rpc === 'delete_my_bowel_entry') record.sameEntry = result === true && response.request().postDataJSON().p_id === entry;
      else record.allowed = result === true;
    })().catch(() => { record.unreadable = true; }));
  });
  async function capture(name, total, status = '') {
    stage(name);
    const expected = total ? '1 entry · 1 in 7 days · 1 in 30 days' : '0 entries · 0 in 7 days · 0 in 30 days';
    await b('counts').filter({ hasText: expected }).waitFor();
    const rows = b('list').locator('article');
    assert.equal(await rows.count(), total);
    if (total) {
      await rows.getByText(note, { exact: true }).waitFor();
      await rows.getByText('08:15 · Bristol type 4', { exact: true }).waitFor();
    }
    assert.equal(await b('status').innerText(), status);
    assert.equal(await page.getByRole('tab', { selected: true }).innerText(), 'Bowel log');
    assert.equal(new URL(page.url()).origin, origin);
    await page.evaluate(() => document.fonts.ready);
    steps.push({ name, at: new Date().toISOString(), status, history: await rows.allInnerTexts(),
      summary: await b('counts').innerText(), date: await b('day').inputValue() });
    images[name] = (await page.screenshot({ animations: 'disabled' })).toString('base64');
  }

  stage('My Program');
  const response = await page.goto(origin + '/member/progress/?section=program');
  assert(response.ok());
  receipt.url = page.url();
  receipt.documentStatus = response.status();
  receipt.netlifyRequest = await response.headerValue('x-nf-request-id');
  receipt.zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(receipt.zone, 'America/Chicago');
  assert(await page.evaluate(ref => window.RVA_ENV?.projectRef === ref && window.RVA_ENV.environment === 'staging', ref));
  await page.getByRole('link', { name: 'Bowel movement', exact: true }).click();
  await capture('empty', 0);
  stage('form');
  await b('details').click();
  await b('note').fill(note);
  await b('time').fill('08:15');
  await b('type').selectOption('4');
  await b('save').click();
  await capture('saved', 1, 'Entry saved.');
  await page.reload();
  await capture('history', 1);
  stage('confirmation');
  page.once('dialog', async d => {
    if (d.type() === 'confirm' && d.message().includes(steps[0].date)) await d.accept();
    else await d.dismiss();
  });
  await b('delete').click();
  await capture('deleted', 0, 'Entry deleted.');
  await page.reload();
  await capture('reloaded', 0);
  stage('matching TEST responses');
  await Promise.all(pending);
  assert(requests.every(r => !r.unreadable && r.status === 200));
  assert(requests.some(r => r.allowed));
  assert.equal(requests.filter(r => r.rpc === 'save_my_bowel_entry').length, 1);
  assert.deepEqual(requests.filter(r => r.rpc === 'delete_my_bowel_entry').map(r => r.sameEntry), [true]);
  const reads = requests.filter(r => r.rpc === 'get_my_bowel_day');
  assert.deepEqual(reads.map(r => r.entries), [0, 1, 1, 0, 0]);
  assert(reads.every(r => r.day === steps[0].date && r.entries === r.count7 && r.entries === r.count30 && (!r.entries || r.sameEntry)));
  assert.equal(receipt.intakeRequests, 0);
};
