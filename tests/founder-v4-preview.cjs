'use strict';

// Run from the repository root with Playwright and @electric-sql/pglite@0.6.3
// on NODE_PATH. Only a disposable database and a random loopback port are used.
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {randomUUID} = require('node:crypto');
const {once} = require('node:events');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {previewDatabase} = require('./fixtures/v4-review-db.cjs');
const {page} = require('./fixtures/v4-review-page.cjs');

async function preview({review,target,identities,gate}) {
  const views = new Map();
  const route = '/founder-review';
  const server = createServer(async (req,res) => {
    const deny = () => { res.writeHead(403); res.end('Review unavailable'); };
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Type','text/html; charset=utf-8');
    try {
      if (req.url!==route || req.headers.host!==host) return deny();
      const name = Object.keys(identities).find(key => req.headers.cookie==='sid='+identities[key].session);
      if (!name) return deny();
      const session = identities[name].session;
      const request = {...target, session};
      if (req.method==='GET') {
        const view = await review.view(request);
        const token = randomUUID();
        views.set(token, {session,sequence:view.sequence,documentHash:view.draft.documentHash});
        const {ready} = await gate({sequence:view.sequence});
        return res.end(page({...view,approvalSatisfied:ready},name,token));
      }
      if (req.method!=='POST' || req.headers.origin!==origin ||
          req.headers['content-type']!=='application/x-www-form-urlencoded') return deny();
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length>150) return deny();
      }
      const form = new URLSearchParams(body);
      const token = form.get('view'), view = views.get(token);
      if (form.size!==2 || !view || view.session!==session || view.documentHash!==target.documentHash) return deny();
      views.delete(token);
      await review.decide(request, {decision:form.get('decision'), sequence:view.sequence});
      res.writeHead(303, {Location:route});
      res.end();
    } catch { deny(); }
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const host = '127.0.0.1:'+server.address().port;
  const origin = 'http://'+host;
  return {server,origin,url:origin+route};
}

async function check(browser, {url,origin}, {db,review,identities,target,gate,candidate,eligible,doc,plan}) {
  const errors = [];
  const actor = name => ({...target,session:identities[name].session});
  async function open(name,width) {
    const context = await browser.newContext({viewport:{width,height:width===390?844:1024},serviceWorkers:'block'});
    if (name) await context.addCookies([{name:'sid',value:identities[name].session,url:origin,httpOnly:true,sameSite:'Strict'}]);
    const tab = await context.newPage();
    tab.on('pageerror', err=>errors.push(err.message));
    await tab.route('**/*', route => {
      if (new URL(route.request().url()).origin===origin) return route.continue();
      errors.push('External request');
      return route.abort();
    });
    const response = await tab.goto(url);
    assert.equal(response.headers()['cache-control'],'private, no-store');
    if (name!=='Justyn' && name!=='Elle') {
      assert.equal(response.status(),403);
      assert.equal(await tab.locator('body').innerText(),'Review unavailable');
      await context.close();
      return;
    }
    assert.equal(response.status(),200);
    assert.equal(await tab.locator('[data-score]').count(),13);
    assert.equal(await tab.locator('.scores a').count(),12);
    const body = await tab.locator('main').innerText();
    for (const text of [doc.roadmap.summary,doc.healthStage.stage,...doc.presentation.strengths.map(x=>x.text),
      ...doc.presentation.priorities.map(x=>x.reason),...plan.phases.map(x=>x.guidance),...plan.reviews.map(x=>x.guidance)]) {
      assert.ok(body.includes(text));
    }
    assert.equal(await tab.locator('#plan h3').count(),6);
    for (const [key,score] of Object.entries({...doc.scores.drivers,overall:doc.scores.overall})) {
      const card = key==='overall' ? tab.locator('.top section').first() : tab.locator('#'+key);
      if (key!=='overall') {
        const section = doc.roadmap.drivers[key].sections;
        const content = await card.innerText();
        for (const text of [section.whatYourAnswersSuggest,section.whyThisMatters,...section.recommendedNextSteps]) {
          assert.ok(text.trim() && content.includes(text));
        }
      }
      assert.equal(await card.locator(key==='overall'?'[data-score] b':'[data-score]').textContent(),String(score.value));
      await card.locator('summary').click();
      assert.deepEqual(await card.locator('code').allInnerTexts(),score.calibrationRefs);
      await card.locator('summary').click();
    }
    await tab.evaluate(()=>window.scrollTo(0,0));
    return tab;
  }

  async function verify(tab,state,shot) {
    assert.equal(await tab.getByRole('status').innerText(),state);
    assert.deepEqual(await gate(),{ready:state.startsWith('Approved'),held:true,issued:null});
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if (process.env.RVA_V4_SCREENSHOTS) {
      await tab.screenshot({path:join(process.env.RVA_V4_SCREENSHOTS,shot+'.png'), fullPage:shot==='report'});
    }
    console.log(shot,state,'· issued results empty');
  }

  for (const name of [null,'member','staff']) await open(name,390);
  for (const name of ['member','staff']) {
    await assert.rejects(review.decide(actor(name),{decision:'approve',sequence:0}), /V4_FOUNDER_DENIED/);
  }
  for (const wrong of [{reportId:randomUUID()}, {revision:2}, {documentHash:'a'.repeat(64)}]) {
    await assert.rejects(review.view({...actor('Elle'),...wrong}), /V4_FOUNDER_DENIED/);
  }
  const justyn = await open('Justyn',1360);
  const elle = await open('Elle',390);
  await verify(justyn,'Awaiting review · Member release locked','report');
  const view = await justyn.locator('input[name=view]').inputValue();
  for (const [tab,originHeader,extra] of [[elle,origin,{}],[justyn,'https://example.invalid',{}],[justyn,origin,{actor:'Elle'}]]) {
    const reply = await tab.request.post(url,{headers:{Origin:originHeader},form:{view,decision:'approve',...extra}});
    assert.equal(reply.status(),403);
  }
  await assert.rejects(review.decide(actor('Elle'),{decision:'release',sequence:0}), /V4_REVIEW_DENIED/);
  assert.equal((await justyn.request.get(origin+'/member/roadmap/')).status(),403);
  const click = async (tab,decision,expected=303) => {
    const [response] = await Promise.all([
      tab.waitForResponse(r=>r.request().method()==='POST'),
      tab.locator('button[value='+decision+']').click()
    ]);
    assert.equal(response.status(),expected);
    await tab.waitForLoadState();
  };
  await click(elle,'hold');
  await verify(elle,'On hold · Member release locked','elle-hold');
  await click(justyn,'approve',403); // stale view cannot undo another review
  assert.equal(await justyn.locator('body').innerText(),'Review unavailable');
  await justyn.goto(url);
  await click(justyn,'approve');
  await justyn.reload();
  await verify(justyn,'Approved · Member release eligible','justyn-approve');
  // No browser input, member write or release path. Change only synthetic
  // setup rows under a savepoint, then independently recheck the exact approval.
  const approved = {...candidate,sequence:2};
  for (const mismatch of [{reportId:randomUUID()},{contactId:randomUUID()},{workflowId:randomUUID()},
    {revision:2},{sequence:1},{documentHash:'0'.repeat(64)},{sourceDigest:'0'.repeat(64)},{calibrationDigest:'0'.repeat(64)}]) {
    assert.deepEqual(await gate(mismatch),{ready:false,held:true,issued:null});
  }
  await db.transaction(async tx => {
    assert.equal(await eligible(tx,approved),true);
    for (const change of [
      'UPDATE private.preview_grants SET active=false',
      'UPDATE private.preview_grants SET can_decide=false',
      'UPDATE private.preview_grants SET expires=now()',
      "UPDATE private.vitality_roadmap_versions SET approved_at=approved_at-interval '1 minute'",
      'DELETE FROM private.preview_events WHERE sequence=2',
      `INSERT INTO private.vitality_roadmap_versions(report_id,contact_id,source_workflow_id,version)
        SELECT report_id,contact_id,source_workflow_id,version+1 FROM private.vitality_roadmap_versions`
    ]) {
      await tx.exec('SAVEPOINT changed');
      await tx.exec(change);
      assert.equal(await eligible(tx,approved),false,change);
      await tx.exec('ROLLBACK TO changed');
      await tx.exec('RELEASE SAVEPOINT changed');
    }
    assert.equal(await eligible(tx,approved),true);
  });
  console.log('Independent locked recheck denied 8 wrong targets, revoked, expired and read-only grants, changed time, missing approval and newer revision.');
  await click(justyn,'hold');
  await verify(justyn,'On hold · Member release locked','justyn-hold');
  await elle.reload();
  await click(elle,'approve');
  await verify(elle,'Approved · Member release eligible','elle-approve');
  assert.deepEqual(await gate(approved),{ready:false,held:true,issued:null}); // stale earlier approval
  assert.equal((await elle.request.get(origin+'/member/roadmap/')).status(),403);
  await click(elle,'hold');
  await verify(elle,'On hold · Member release locked','final-hold');
  const {rows} = await db.query('SELECT entry FROM private.preview_events ORDER BY sequence');
  assert.deepEqual(rows.map(({entry})=>[entry.actor,entry.decision]),[
    ['Elle','hold'],['Justyn','approve'],['Justyn','hold'],['Elle','approve'],['Elle','hold']
  ].map(([name,decision])=>[identities[name].actor,decision]));
  assert.ok(rows.every(({entry},index)=>entry.documentHash===target.documentHash && entry.sequence===index+1));
  await db.query('UPDATE private.preview_grants SET can_decide=false WHERE actor=$1',[identities.Justyn.actor]);
  assert.equal((await review.view(actor('Justyn'))).canDecide,false);
  await assert.rejects(review.decide(actor('Justyn'),{decision:'approve',sequence:5}), /V4_REVIEW_DENIED/);
  await db.query('UPDATE private.preview_grants SET active=false WHERE actor=$1',[identities.Elle.actor]);
  await click(elle,'approve',403);
  await db.query("UPDATE private.preview_grants SET expires=now()-interval '1 second' WHERE actor=$1",[identities.Justyn.actor]);
  assert.equal((await justyn.reload()).status(),403);
  assert.deepEqual(await gate(),{ready:false,held:true,issued:null});
  for (const column of ['document_bytes','plan_bytes','calibration_bytes']) {
    await assert.rejects(db.exec("UPDATE private.preview_snapshots SET "+column+"='{}'"),{code:'23514'});
  }
  await db.exec('SET ROLE authenticated');
  await assert.rejects(db.query('SELECT * FROM private.preview_grants'),{code:'42501'});
  await assert.rejects(db.query('SELECT * FROM private.preview_snapshots'),{code:'42501'});
  await assert.rejects(db.query('SELECT * FROM private.vitality_roadmap_versions'),{code:'42501'});
  await assert.rejects(db.query('SELECT * FROM private.preview_events'),{code:'42501'});
  assert.deepEqual(errors,[]);
  console.log('Rejected changes to all three stored snapshots and direct authenticated reads of all four private tables.');
  console.log('Verified 13 scores and citations, 12 Driver sections, both phases and all 4 reviews on both devices.');
  console.log('Denied anonymous, member, staff, wrong report or head, stale view, cross-site, spoofed actor, release, read-only, revoked and expired grants.');
}

(async () => {
  const fixture = await previewDatabase();
  const local = await preview(fixture);
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    await check(browser,local,fixture);
  } finally {
    await browser?.close();
    local.server.close();
    await fixture.db.close();
  }
})().catch(error => { console.error(error); process.exitCode=1; });
