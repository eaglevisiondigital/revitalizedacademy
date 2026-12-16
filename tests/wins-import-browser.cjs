'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {chromium} = require('playwright');

test('Wins import stays in this tab, requires permission and handles repeat imports',async t=>{
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const dir = process.env.RVA_WINS_IMPORT_PROOF;
  const root = 'https://rva-preview.test/previews/wins-import/';
  for (const width of [390,1280]) {
    const page = await browser.newPage({viewport:{width,height:width===390?844:1000}});
    const errors=[], requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5500);
    await page.route('**/*',route=>{
      const req=route.request(),name=req.url().slice(root.length)||'index.html';
      if(!req.url().startsWith(root)||!['index.html','preview.css','preview.mjs','import.mjs'].includes(name)||req.method()!=='GET'){
        requests.push(name);
        return route.abort();
      }
      return route.fulfill({path:join('previews/wins-import',name),contentType:name.endsWith('.mjs')?'application/javascript':undefined});
    });
    const shot=async label=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(dir)await page.screenshot({path:join(dir,label+'-'+width+'.png'),fullPage:true});
    };
    await page.goto(root);
    const q=sel=>page.locator(sel);
    await q('#sample').click();
    await page.getByText('2 eligible · 2 skipped').waitFor();
    const rows=q('#rows input');
    await rows.first().check();
    await q('#permission').check();
    await rows.last().check();
    assert.ok(await q('#import').isDisabled());
    await q('#permission').check();
    await shot('review');
    await q('#import').click();
    assert.equal(await q('#feed article').count(),2);
    await shot('wins');
    await q('#sample').click();
    await page.getByText('0 eligible · 4 skipped').waitFor();
    assert.ok(!await q('#import').isVisible());
    assert.equal(await q('#feed article').count(),2);
    const file=buffer=>q('#file').setInputFiles({name:'sample.csv',mimeType:'text/csv',buffer});
    await file(Buffer.from('post_id,body,permission\n200,One new post,yes\n201,<img src=/bad>,yes\n202,Permission denied,no'));
    await page.getByText('1 eligible · 2 skipped').waitFor();
    assert.equal(await page.locator('img').count(),0);
    assert.ok(!(await page.locator('body').innerText()).includes('Permission denied'));
    await rows.first().check();
    await q('#permission').check();
    await q('#import').click();
    assert.equal(await q('#feed article').count(),3);
    await file(Buffer.from([255,255,255]));
    await page.getByText(/Save it as UTF-8 CSV/).waitFor();
    await q('#clear').click();
    assert.equal(await q('#feed article').count(),0);
    await q('#sample').click();
    await rows.first().check();
    await q('#permission').check();
    await q('#import').click();
    await page.reload();
    assert.equal(await q('#feed article').count(),0);
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
