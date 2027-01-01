'use strict';
// Local browser and database only. No requests leave this test.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {PGlite} = require('@electric-sql/pglite');
const fs = require('node:fs');
const path = require('node:path');
const site = 'http://127.0.0.1:4172';
const read = f => fs.readFileSync(f, 'utf8');
const migration = 'supabase/environment-migrations/member-app/20270101001800_guest_intake.sql';
const sdk = path.join(path.dirname(require.resolve('@supabase/supabase-js')),'../umd/supabase.js');

test('signed-out MK4 intake, consent, retry and protected member routes',async t=>{
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
  t.after(()=>browser.close());
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec('create role anon; create role authenticated; create role service_role; create schema private; grant usage on schema private to anon;');
  await db.exec(read(migration));
  await db.exec('set role anon');
  const errors=[], calls=[];
  const open = async (suffix='',width=390) => {
    const context=await browser.newContext({viewport:{width,height:864},serviceWorkers:'block'});
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',async route=>{
      const r=route.request(), u=new URL(r.url());
      try {
        if(u.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js') return route.fulfill({path:sdk});
        assert.equal(u.origin,site);
        if (u.pathname==='/runtime-config.js') return route.fulfill({contentType:'application/javascript',body:'window.RVA_PUBLIC_CONFIG='+JSON.stringify({environment:'local',appOrigin:site,supabaseUrl:site,supabaseKey:'sb_publishable_fixture',paymentMode:'synthetic'})});
        if (r.method()==='POST') {
          assert.equal(u.pathname,'/rest/v1/rpc/submit_guest_intake');
          const body=r.postDataJSON();
          calls.push(body);
          const result=await db.query('select public.submit_guest_intake($1,$2,$3,$4::jsonb,$5) as accepted',
            [body.p_submission_id,body.p_name,body.p_email,JSON.stringify(body.p_answers),body.p_consent]);
          assert.equal(result.rows[0].accepted,true);
          if (calls.length===1) return route.fulfill({status:502,json:{message:'Simulated response loss after insert'}});
          return route.fulfill({json:true});
        }
        assert.equal(r.method(),'GET');
        assert(!u.pathname.startsWith('/rest/')&&!u.pathname.startsWith('/auth/'));
        const asset=u.pathname==='/member/intake/' ? 'member/intake/index.html' : u.pathname.slice(1);
        assert.match(asset,/^(member|assets|js|portal|css)\//);
        return route.fulfill({path:asset});
      } catch(error) {
        errors.push(error.message);
        return route.fulfill({status:400,json:{message:'Unexpected request'}});
      }
    });
    await page.goto(site+'/member/intake/'+suffix);
    return page;
  };
  const page=await open();
  const action=name=>page.getByRole('button',{name,exact:true});
  await page.locator('[name=full_name]').waitFor();
  assert.equal(await page.locator('form textarea').count(),4);
  const count=await page.locator('select[aria-label] option').count();
  assert.equal(count,37);
  if(process.env.INTAKE_PROOF) await page.screenshot({path:path.join(process.env.INTAKE_PROOF,'guest-intake-start.png'),fullPage:true});
  await page.fill('[name=full_name]','Sample Visitor');
  await page.fill('[name=email]','visitor@example.invalid');
  const seen=new Set();
  for(let i=0;i<count;i++){
    assert.equal(await page.locator('select[aria-label]').inputValue(),String(i));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const inputs=page.locator('form textarea,form select[name]');
    const keys=await inputs.evaluateAll(fields=>fields.map(f=>f.name));
    for(const key of keys) {
      assert(!seen.has(key));
      seen.add(key);
    }
    await inputs.evaluateAll(fields=>{
      for(const field of fields) {
        field.value=field.tagName==='SELECT'?'7':'Synthetic response';
        field.dispatchEvent(new Event('input',{bubbles:true}));
      }
    });
    if (i<count-1) await action('Continue').click();
  }
  assert.equal(seen.size,213);
  await action('Submit intake').click();
  assert.equal(calls.length,0);
  assert(!JSON.stringify(await page.context().storageState()).includes('Synthetic response'));
  await page.check('[name=consent]');
  await action('Submit intake').click();
  await page.getByText(/could not confirm/).waitFor();
  assert.equal(calls.length,1);
  await action('Submit intake').click();
  await page.getByRole('heading',{name:'Intake received'}).waitFor();
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0],calls[1]);
  assert.equal(Object.keys(calls[1].p_answers).length,213);
  assert.equal(await page.locator('textarea').count(),0);
  if(process.env.INTAKE_PROOF) await page.screenshot({path:path.join(process.env.INTAKE_PROOF,'guest-intake-receipt.png')});
  const second=await open('',1280);
  await second.locator('[name=full_name]').waitFor();
  assert.equal(await second.locator('[name=full_name]').inputValue(),'');
  assert.equal(await second.locator('[name=basic1]').inputValue(),'');
  for(const suffix of ['?coach','?health-score']){
    const protectedPage=await open(suffix);
    await protectedPage.getByText('Return to your account to sign in again.').waitFor();
    assert.equal(await protectedPage.locator('form').count(),0);
  }
  assert.deepEqual(errors,[]);
  assert.equal(calls.length,2);
  await db.exec('reset role');
  const n=await db.query('select count(*)::int as n from private.guest_intake_submissions');
  assert.equal(n.rows[0].n,1);
  t.diagnostic('37 pages, 213 keys, no draft posted, consent required, identical retry, one stored submission. Fresh desktop blank. Coach and Health Score still private.');
});
