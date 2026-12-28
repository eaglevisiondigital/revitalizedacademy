'use strict';
// The caller supplies single-use sign-ins for the two synthetic TEST accounts.
// Only counts and control states leave this walk. Never log a response or an error
// object here. They can include a private report or a sign-in link.
const assert = require('node:assert/strict');
const backend = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const principles = ['Cellular Hydration','Cellular Detoxification','Cellular Nourishment','Cellular Regeneration'];
const focus = ['Energized','Refined','Athletic','Organized'];
const art = '/assets/images/longevity-matrix-mk11.svg';
const same = (actual, expected) => assert(JSON.stringify(actual) === JSON.stringify(expected));
const text = loc => loc.allTextContents();
const button = (p,name) => p.getByRole('button',{name,exact:true});

module.exports = async function walk({browser,origin,accounts,receipt,proof}) {
  const local = /^http:\/\/127\.0\.0\.1:\d+$/.test(origin);
  assert(local || /^https:\/\/(?:deploy-preview-461|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/.test(origin));
  const stage = value => { receipt.stage = value; };
  receipt.browser = browser.version();
  receipt.pages = [];
  receipt.actions = [];
  receipt.logins = {};
  receipt.logouts = {};
  receipt.drivers = [];
  for (const role of ['member','owner']) {
    const ctx = await browser.newContext({viewport:{width:1440,height:1180},reducedMotion:'reduce',
      locale:'en-US',timezoneId:'America/Chicago',serviceWorkers:'block'});
    const page = await ctx.newPage();
    page.setDefaultTimeout(17000);
    const home = role==='owner'?'/portal/':'/member/roadmap/';
    let signedIn=false;
    await ctx.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin===backend && url.pathname==='/rest/v1/rpc/roadmap_saved_case' && req.method()==='POST') {
        const action=req.postDataJSON().p_action;
        if (!['authorize','list','read','check'].includes(action)) return route.abort();
        receipt.actions.push(action);
      }
      if([backend,origin].includes(url.origin) || ['data:','blob:'].includes(url.protocol)) return route.continue();
      return route.abort();
    });
    async function visit(path) {
      const res=await page.goto(origin+path,{waitUntil:'domcontentloaded'});
      assert(res.ok() && new URL(page.url()).origin===origin);
      const valid=await page.evaluate(({origin,backend,local})=>{
        const env=window.RVA_ENV;
        return location.origin===origin && env?.allowedOrigins.includes(origin) && env.supabaseUrl===backend &&
          env.paymentMode==='synthetic' && env.environment===(local?'local':'staging');
      },{origin,backend,local});
      assert(valid);
      receipt.pages.push({path,status:res.status(),request:res.headers()['x-nf-request-id'],signedIn});
    }
    async function image(el) {
      await el.waitFor();
      assert(await el.evaluate(async (img,path)=>{await img.decode();return img.naturalWidth>0 &&
        new URL(img.src).origin===location.origin && new URL(img.src).pathname===path;},art));
    }
    try {
      stage(role+' gate');
      await visit(home);
      assert(!(await page.locator('[data-v4-radial], .roadmap-matrix').count()));
      stage(role+' TEST sign-in');
      const auth=page.waitForResponse(r=>r.url()===backend+'/auth/v1/verify' && r.request().method()==='POST');
      const credentials=typeof accounts==='function'?await accounts(role):accounts[role];
      const verified=await page.evaluate(async ({id,hash})=>{
        const cfg=window.RVA_ENV;
        const client=window.RA_PORTAL?.authClient || window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey,
          {auth:{autoRefreshToken:false,detectSessionInUrl:false}});
        const {data}=await client.auth.verifyOtp({token_hash:hash,type:'email'});
        return data?.user?.id===id && data.user.email.endsWith('@example.invalid');
      },credentials);
      const response=await auth;
      signedIn=response.ok();
      assert(signedIn && verified && (await response.json()).user.id===credentials.id);
      receipt.logins[role]={status:response.status(),identityMatched:true};
      await visit(home);
      if (role==='member') {
        stage('member Roadmap');
        const matrix=page.locator('#client-section-workspace .roadmap-matrix');
        await matrix.waitFor();
        await image(matrix.locator('img'));
        same(await text(matrix.locator('li')),principles);
        assert(!await page.locator('[data-v4-viewer],[data-v4-body],[data-v4-answers]').count());
        await proof('member',matrix);
        receipt.memberOrder=principles;
        for(const [path,section] of [['/','.matrix-approved-layout'],['/matrix-webinar.html','.wf-matrix-grid']]) {
          stage('Matrix '+path);
          await visit(path);
          await image(page.locator(section+' img[src$="mk11.svg"]'));
          const sectors=page.locator('[data-matrix-target]');
          assert(await sectors.count()===4);
          if(path==='/')await proof('website',page.locator(section));
          receipt[path]=[];
          for(let i=0;i<4;i++) {
            const target=sectors.nth(i);
            assert((await target.getAttribute('aria-label')).includes(principles[i]));
            assert(await target.getAttribute('transform')==='rotate('+i*90+')');
            await target.press('Enter');
            await page.locator('#matrix-modal[aria-hidden="false"]').waitFor();
            assert(await page.locator('#matrix-focus-title').textContent()===focus[i]);
            const drivers=await text(page.locator('.matrix-focus-row-title'));
            assert(drivers.length===3);
            receipt[path].push({principle:principles[i],focus:focus[i],drivers});
            await page.keyboard.press('Escape');
            await page.locator('#matrix-modal[aria-hidden="false"]').waitFor({state:'hidden'});
          }
        }
        stage('family');
        await visit('/families.html');
        same(await text(page.locator('#family-matrix strong')),principles);
        await visit(home);
        await matrix.waitFor();
        continue;
      }

      stage('Founder queue');
      await page.locator('#portal-view.ra-shell-ready').waitFor();
      await page.locator('button.ra-nav-item[data-workspace="people"]').filter({hasText:'People'}).click();
      await button(page,'Vitality Assessments').click();
      await page.waitForLoadState('networkidle');
      await button(page,'Founder Roadmap review').click();
      const reviews=page.locator('[data-founder-queue] article button');
      await reviews.first().waitFor();
      assert(await reviews.count()===1);
      const read=page.waitForResponse(r=>r.url()===backend+'/rest/v1/rpc/roadmap_saved_case' &&
        r.request().method()==='POST' && r.request().postDataJSON().p_action==='read');
      await reviews.first().click();
      const saved=await (await read).json();
      assert(saved.proof===true && saved.seat==='Test founder 1' && saved.member_release==='held');
      receipt.saved={seat:saved.seat,proof:saved.proof,version:saved.version,revision:saved.review_revision,release:saved.member_release};
      stage('saved scores');
      const chart=page.locator('[data-v4-radial]');
      await chart.waitFor();
      assert(!/Wise Budgeting is a separate planning score/i.test(await chart.locator('..').innerText()));
      assert(await page.locator('[data-v4-body]').textContent()===saved.document.body);
      same(await text(chart.locator('.v4-group h4 span')),principles);
      same(await text(chart.locator('[data-v4-quadrant] textPath')),focus);
      const ids=await text(chart.locator('[data-v4-segment] text'));
      same(ids,['01','02','03','07','08','09','04','05','06','10','11','12']);
      const colors=await chart.locator('[data-v4-quadrant] > path:first-child').evaluateAll(arr=>arr.map(p=>getComputedStyle(p).fill));
      assert(new Set(colors).size===4);
      receipt.chart={colors,ids,legend:await text(chart.locator('.v4-scale span')),removedPlanningLine:true};
      const planning=chart.locator('[data-v4-score="wise_budgeting"] strong');
      const value=Number(await planning.textContent());
      assert(value===saved.document.scores['Wise Budgeting']);
      const red=await planning.evaluate(el=>getComputedStyle(el).backgroundColor==='rgb(190, 25, 53)') &&
        await chart.locator('[data-v4-segment="wise_budgeting"] circle').evaluate(el=>getComputedStyle(el).fill==='rgb(190, 25, 53)');
      if(value<50)assert(red);
      Object.assign(receipt.chart,{planning:value,red});
      await proof('chart',chart);
      stage('source comparison');
      const groups=new Map(saved.document.body.split(/\r?\nSource answers \| /).slice(1).map(block=>{
        const [label,...lines]=block.split(/\r?\n/);
        return [label,lines.filter(l=>l.trim())];
      }));
      assert(groups.size===13);
      const cards=page.locator('[data-v4-driver]');
      const controls=page.locator('[data-v4-answers]');
      assert(await cards.count()===12 && await controls.count()===12 && !await page.locator('[data-v4-answers][open]').count());
      for(let i=0;i<12;i++){
        stage('Driver '+(i+1));
        const card=cards.nth(i),key=await card.getAttribute('data-v4-driver');
        const label=await card.locator(':scope > summary span').textContent();
        assert(groups.has(label));
        const target=chart.locator('[data-v4-score="'+key+'"]');
        assert(Number(await target.locator('strong').textContent())===saved.document.scores[label]);
        await target.click();
        const disclosure=card.locator('[data-v4-answers]'),toggle=disclosure.locator('summary'),rows=disclosure.locator('p');
        await toggle.waitFor();
        assert(!await rows.first().isVisible());
        const [notice,...answers]=await text(rows);
        assert(notice.startsWith('Founder review only'));
        same(answers,groups.get(label));
        same(answers,await text(page.locator('[data-v4-evidence="'+key+'"] > p')));
        if(i===0)await proof('closed',disclosure);
        await toggle.click();
        assert(await rows.first().isVisible() && await page.locator('[data-v4-answers][open]').count()===1);
        if(i===0)await proof('opened',disclosure,[rows]);
        await toggle.click();
        assert(!await rows.first().isVisible() && !await page.locator('[data-v4-answers][open]').count());
        if(i===0)await proof('closed-again',disclosure);
        receipt.drivers.push({label,rows:answers.filter(line=>line.includes(' · ')).length,
          matchedSavedText:true,matchedOverview:true,closedOpenClosed:true});
        await page.locator('[data-v4-tab="overview"]').click();
      }
      stage('independence');
      await page.locator('[data-v4-tab="drivers"]').click();
      const toggles=page.locator('[data-v4-answers] > summary');
      for(const n of [0,1])await toggles.nth(n).press('Enter');
      assert(await page.locator('[data-v4-answers][open]').count()===2);
      await toggles.first().press('Space');
      assert(await controls.nth(1).evaluate(el=>el.open));
      await toggles.nth(1).press('Space');
      assert(!await page.locator('[data-v4-answers][open]').count());
      assert(await page.locator('[data-v4-body]').textContent()===saved.document.body);
      receipt.independent=true;
      receipt.fullTextMatches=true;
    } finally {
      if(signedIn) {
        const res=await page.evaluate(async()=>{
          const cfg=window.RVA_ENV;
          const client=window.RA_PORTAL?.authClient || window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey);
          const {error}=await client.auth.signOut({scope:'local'});
          return !error;
        }).catch(()=>false);
        receipt.logouts[role]=res;
      }
      await ctx.close();
    }
  }
  assert(receipt.logouts.member && receipt.logouts.owner);
  stage('complete');
};
