'use strict';

// Disposable TEST store and intercepted response. No endpoint, hosted
// identity, member data, provider request or real score proof.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash,randomUUID} = require('node:crypto');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {setup} = require('./fixtures/v4-private-store.cjs');
const {createFounderPresentation} = require('../scripts/backend/v4-founder-presentation.cjs');
const {directions} = require('../config/roadmap-v4-extended-evidence.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const origin = 'http://127.0.0.1:3911';
const url = origin + '/founder-review/v4';

test('Founder TEST in Chromium shows an actual calibration hold and a separate fictional storage fixture',async t => {
  const {db,actors,options,store,target,output,f} = await setup(t);
  const handle = createFounderPresentation({...options,origin});
  const post = (actor,body) => handle(new Request(url,{method:'POST',body:JSON.stringify(body),
    headers:{origin,authorization:'Bearer '+actor,'content-type':'application/json'}}));
  const expected = await store.request(target);
  const replace = bytes => db.query(`UPDATE rva_v4_test.requests
    SET calibration_bytes=$1,calibration_digest=$2 WHERE report_id=$3`,[bytes,sha(bytes),target.reportId]);
  await replace(readFileSync(require.resolve('../config/roadmap-v4-openai-adoption.json'),'utf8'));
  const blocked = await post('author',{action:'generate',reportId:target.reportId});
  assert.equal(blocked.status,409);
  assert.equal((await db.query('SELECT * FROM rva_v4_test.drafts')).rows.length,0);
  assert.equal(f.calls.length,1);
  const hold = await blocked.text();
  await replace(expected.calibrationBytes);
  const key = await store.save(target,expected,output);
  const body = {action:'read',...key};
  for (const [actor,change] of [['staff',{}],['member',{}],['reader',{documentHash:'0'.repeat(64)}],
    ['reader',{revision:2}],['reader',{reportId:randomUUID()}]]) {
    assert.equal((await post(actor,{...body,...change})).status,403);
  }
  const rendered = await post('reader',{action:'inbox'});
  assert.equal(rendered.status,200);
  const report = await rendered.text();
  assert.match(report,/Synthetic summary/);
  assert.doesNotMatch(report,/PRIVATE_INTAKE|PRIVATE_NARRATIVE|sourceDigest|<script|<form|<iframe|href=|src=/);
  for (const value of [...Object.values(actors),key.documentHash,key.reportId,expected.grantId]) {
    assert.ok(!report.includes(value));
  }
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  t.after(() => browser.close());
  const errors = [];
  for (const width of [390,1440]) {
    const page = await browser.newPage({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'});
    page.on('pageerror',e => errors.push(e.message));
    page.on('console',message => { if (message.text().includes('Content Security Policy')) errors.push(message.text()); });
    let content = hold;
    // Present the exact server response with its CSP. Browser networking is
    // fully intercepted, including the fixture navigation.
    await page.route('**/*',route => {
      if (route.request().url() !== url) { errors.push('unexpected resource'); return route.abort(); }
      return route.fulfill({status:content === hold ? 409 : 200,
        headers:Object.fromEntries(rendered.headers),body:content});
    });
    await page.goto(url);
    assert.equal(await page.getByRole('status').innerText(),'Roadmap on hold');
    assert.equal(await page.locator('[data-score]').count(),0);
    if (process.env.RVA_V4_SCREENSHOTS) await page.screenshot({path:join(process.env.RVA_V4_SCREENSHOTS,'blocked-'+width+'.png')});
    content = report;
    await page.goto(url);
    assert.equal(await page.getByRole('status').innerText(),'Held for Founder review');
    assert.equal(await page.locator('[data-score]').count(),13);
    assert.equal(await page.locator('details').count(),12);
    assert.equal(await page.locator('svg polygon').count(),1);
    assert.equal(await page.locator('h2').nth(1).innerText(),directions.priorityTitle);
    assert.equal(await page.locator('main > article > ol > li').count(),3);
    assert.deepEqual(await page.locator('.review h3').allInnerTexts(),directions.reviews.map((title,i) =>
      'Day ' + (i + 1) * 10 + ' · ' + title));
    assert.equal(await page.locator('script,form,button,a,iframe').count(),0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    if (process.env.RVA_V4_SCREENSHOTS) await page.screenshot({
      path:join(process.env.RVA_V4_SCREENSHOTS,'fixture-'+width+'.png'),fullPage:true});
    for (const [name,score] of Object.entries({...f.scores.drivers,overall:f.scores.overall})) {
      assert.equal(await page.locator('[data-score="'+name+'"]').innerText(),String(score.value));
    }
    for (const disclosure of await page.locator('details').all()) {
      const summary = disclosure.locator('summary');
      assert.equal(await summary.evaluate(el => getComputedStyle(el,'::after').content),'"+"');
      await summary.click();
      assert.equal(await summary.evaluate(el => getComputedStyle(el,'::after').content),'"−"');
      assert.match(await disclosure.innerText(),/Recommended next steps/);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.close();
    t.diagnostic(width + 'px · actual hold, 0 scores · separate synthetic read, 13 exact values and 12 Driver disclosures');
  }
  assert.deepEqual(errors,[]);
  await db.exec('UPDATE rva_v4_test.grants SET active=false');
  assert.equal((await post('reader',body)).status,403);
});
