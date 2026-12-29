'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {backend, origin465} = require('./detox-nutrition-test.cjs');

module.exports = async function scoreWalk({pages, folder, receipt, origin, loopback}) {
  const [paid, review] = pages;
  assert.equal(origin, loopback ? 'http://127.0.0.1:4197' : origin465);
  assert.notEqual(paid.context(), review.context());
  const report = receipt.health = {viewport:{width:390, height:844}, visits:[], screenshots:[]};
  for (const page of pages) await page.setViewportSize(report.viewport);

  async function visit(page, route, link) {
    const url = origin + route;
    const responses = [];
    const endpoint = backend + '/rest/v1/' + (page === paid ? 'wellness_score_snapshots' : 'rpc/justyn_test_member_dashboard');
    const record = r => {
      if (r.request().method() !== 'OPTIONS' && r.url().split('?')[0] === endpoint &&
          r.request().frame().url() === origin + '/member/health-score/') responses.push(r);
    };
    page.on('response', record);
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().isNavigationRequest() && r.url() === url.split('#')[0]),
      link ? link.click() : page.goto(url),
    ]);
    await page.waitForLoadState('domcontentloaded');
    assert.equal(page.url(), url);
    assert.equal(response.status(), 200);
    const request = response.headers()['x-nf-request-id'];
    if (!loopback) assert(request);
    report.visits.push({member:page === paid ? 'paid' : 'review', url, request, at:new Date().toISOString()});
    assert(await page.evaluate(project => window.RVA_ENV?.supabaseUrl === project &&
      window.RVA_ENV.paymentMode === 'synthetic', backend));
  }

  async function capture(page, name, target) {
    const file = 'health-' + name + '.png';
    assert(await page.evaluate(() => innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth));
    const bytes = await (target || page).screenshot({path:path.join(folder,file), animations:'disabled',
      ...(target ? {} : {fullPage:true})});
    report.screenshots.push({file, bytes:bytes.length});
  }

  // Read the plotted values back from the axis and the line itself. This
  // catches a chart that loads successfully but disagrees with the records.
  async function verifyHistory(page, rows, responses, detail) {
    const records = [];
    for (const r of responses) {
      assert(r.ok());
      const request = r.headers()['sb-request-id'];
      assert(request);
      const payload = await r.json();
      if (page === paid) {
        assert.equal(new URL(r.url()).searchParams.get('score_type'),'eq.revitalized_health_score');
        for (const {id,score,calculated_at} of payload) records.push({id,score,at:calculated_at,request});
      } else if (payload.health_score !== null) {
        assert.equal(payload.date,r.request().postDataJSON().p_date);
        records.push({at:payload.date,score:payload.health_score,request});
      }
    }
    records.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    // The TEST migration dashboard carries the last reading forward each day.
    const source = page === paid ? records : records.filter((r,i)=>r.score!==records[i+1]?.score);
    assert.deepEqual(source.map(r=>r.score),detail.scores);
    const values = await rows.evaluateAll(nodes=>nodes.map(n=>Array.from(n.cells,cell=>cell.innerText)));
    const chart = await page.locator('#score-chart svg').evaluate(svg=>{
      const marks = Array.from(svg.querySelectorAll('line'), line=>line.y1.baseVal.value);
      const labels = Array.from(svg.querySelectorAll('text'), el=>el.textContent);
      const points = Array.from(svg.querySelector('polyline').points, p=>[p.x,p.y]);
      return {marks,labels,points};
    });
    const [top,,bottom] = chart.marks;
    assert(bottom>top && +chart.labels[0]>+chart.labels[2]);
    const times=source.map(r=>Date.parse(r.at));
    assert.equal(chart.points.length,source.length);
    const format=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'});
    const plotted=chart.points.map(([x,y],i)=>{
      const score=Number(chart.labels[0]) + (y-top)/(bottom-top)*(chart.labels[2]-chart.labels[0]);
      const day=(x-chart.points.at(-1)[0])/(chart.points[0][0]-chart.points.at(-1)[0]);
      assert(Math.abs(day-(times[i]-times.at(-1))/(times[0]-times.at(-1)))<0.0001);
      const diff=source[i].score-source[i+1]?.score;
      assert.deepEqual(values[i],[format.format(times[i]),String(source[i].score),
        i===source.length-1?'First':(diff>0?'+':'')+diff]);
      return Math.round(score*100)/100;
    });
    assert.deepEqual(plotted,detail.scores);
    Object.assign(detail,{records:source,plotted,chart});
  }

  async function detail(page, link, name, expected) {
    receipt.stage = 'Health Score via ' + name;
    const responses = [];
    const endpoint = backend + '/rest/v1/' + (page === paid ? 'wellness_score_snapshots' : 'rpc/justyn_test_member_dashboard');
    const record = r => {
      if (r.request().method() !== 'OPTIONS' && r.url().split('?')[0] === endpoint &&
          r.request().frame().url() === origin + '/member/health-score/') responses.push(r);
    };
    page.on('response', record);
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' &&
        r.url().split('?')[0] === backend + '/rest/v1/rpc/get_my_wave2_score_movement'),
      visit(page, '/member/health-score/', link),
    ]);
    assert(response.ok());
    const data = await response.json();
    assert.equal(data.status, page === paid ? 'awaiting_assessment' : 'ready');
    const panel = page.locator('#score-breakdown[data-movement="' + data.status + '"]');
    await panel.waitFor();
    await page.locator('#score-chart svg, svg#score-chart').first().waitFor();
    const latest = Number(await page.locator('#score-latest').innerText());
    const rows = page.locator('#score-rows [data-score]');
    await rows.first().waitFor();
    const scores = await rows.evaluateAll(nodes => nodes.map(n => Number(n.dataset.score)));
    assert.deepEqual(scores, expected);
    assert.equal(latest, expected[0]);
    const detail = report[name] = {latest, scores, rows:await rows.allInnerTexts(),
      status:data.status, request:response.headers()['sb-request-id']};
    assert(detail.request);
    page.off('response',record);
    await verifyHistory(page,rows,responses,detail);
    const cards = panel.locator('[data-factor]');
    if (data.status === 'ready') {
      assert.equal(data.placeholder, true);
      assert.notEqual(data.score, latest);
      const included = data.factors.filter(row => row.status === 'included');
      assert(included.some(row => row.key === 'nutrition_logging'));
      assert(included.some(row => row.points !== 0));
      for (const [attr, value] of [['baseline',data.baseline_score], ['estimate',data.score], ['moved',data.moved]]) {
        assert.equal(await panel.locator('[data-' + attr + ']').getAttribute('data-' + attr), String(value));
      }
      detail.estimate = {score:data.score, previous:data.previous_score, baseline:data.baseline_score,
        date:data.as_of, moved:data.moved, adjustment:data.adjustment, version:data.config_version,
        placeholder:data.placeholder, included, omitted:data.factors.filter(r => r.status !== 'included')
          .map(({key,status}) => ({key,status}))};
      assert.equal(await cards.count(), included.length);
      for (const row of included) {
        const card = panel.locator('[data-factor="' + row.key + '"]');
        assert(await card.isVisible());
        assert((await card.innerText()).includes(row.label));
        const points = card.locator('[data-points]');
        assert.equal(await points.getAttribute('data-points'), String(row.points));
        assert.equal(await points.innerText(), (row.points>0?'+':'')+row.points+(Math.abs(row.points)===1?' pt':' pts'));
        assert.equal(await card.locator('[data-change]').getAttribute('data-change'), String(row.change_points));
      }
      assert.equal(await panel.locator('[data-factor*="detox"]').count(),0);
      const weeks = page.locator('#score-context details');
      await weeks.locator('summary').click();
      const logs = await weeks.locator('a').allInnerTexts();
      assert.equal(logs.length,4);
      assert.match(logs[0],/1\/14/);
      detail.detoxHistory = logs;
      await capture(page,'effects',panel);
    } else {
      assert.equal(await cards.count(), 0);
    }
    await capture(page,name + '-history');
  }

  receipt.stage = 'Health Score on Home';
  await visit(paid,'/member/app/');
  const home = paid.locator('#dashboard-score').filter({hasText:/(?:^|\D)90(?:\D|$)/});
  await home.waitFor();
  await paid.locator('.rva-dashboard-splash').waitFor({state:'hidden'});
  await capture(paid,'home',paid.locator('#dashboard-overview'));
  const recorded = [90,87,91,86,92];
  await detail(paid,home,'home',recorded);

  receipt.stage = 'Expanded Health Score in Progress';
  await visit(paid,'/member/app/');
  await paid.locator('.rva-dashboard-splash').waitFor({state:'hidden'});
  await visit(paid,'/member/progress/', paid.locator('.shell-dock a[href="/member/progress/"]'));
  await paid.getByRole('tab',{name:'Overview', exact:true, selected:true}).waitFor();
  const brief = paid.locator('.health-brief').filter({hasText:/(?:^|\D)90(?:\D|$)/});
  await brief.locator('summary').click();
  const expanded = brief.locator('[data-score-open]');
  await expanded.waitFor();
  await capture(paid,'expanded',brief);
  await capture(paid,'overview',paid.locator('.rva-progress-header'));
  await paid.evaluate(()=>window.scrollTo(0,0));
  await paid.screenshot({path:path.join(folder,'health-paid-tab.png'),animations:'disabled'});
  report.screenshots.push({file:'health-paid-tab.png'});
  await detail(paid,expanded,'expanded',recorded);

  receipt.stage = 'Health Score in TEST Progress';
  await visit(review,'/member/detox/?date=2026-12-28#frequency');
  const detox = review.locator('[data-marker="points"]');
  await detox.filter({hasText:/1\s*\/\s*14/}).waitFor();
  const tab = review.locator('.shell-dock a[href="/member/progress/?section=program"]');
  assert(await tab.isVisible());
  await capture(review,'detox-tab',review.locator('.shell-dock'));
  await visit(review,'/member/progress/?section=program',tab);
  const summary = review.locator('.health-brief').filter({hasText:/(?:^|\D)82(?:\D|$)/});
  const direct = summary.locator('[data-score-link]');
  await direct.waitFor();
  assert(await review.locator('#progress-workspace').isHidden());
  await capture(review,'progress');
  await detail(review,direct,'progress',[82,79,84,81]);
  return report;
};
