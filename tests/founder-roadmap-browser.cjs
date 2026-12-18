'use strict';
// Run at the repository root with PGlite 0.6.3 and Playwright on NODE_PATH.
// All navigation is intercepted. No hosted credentials, services or data.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { strict: assert } = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const memberProfileFixture = require('./member-profile-score-db.cjs');
const {enrolledMember} = require('./fixtures/v4-enrolled.cjs');

const origin = 'http://127.0.0.1:4171';
const baseline = '48d0a0d3059b3a5a099b7fbee091875a9bbc12aa';
const output = process.env.RVA_B1_SCREENSHOTS;
const baseFiles = require('../config/release-338-public-files.json');
const assets = [...baseFiles.review_338, ...baseFiles.review_342].filter(file =>
  /^(member\/(app|roadmap|intake|profile-photo|navigation)|assets\/fonts\/noto-sans|css)\//.test(file));
assets.push('js/environment.js','portal/vitality-question-catalog.js','member/profile-preferences.js',
  ...['revitalized-logo-dark-approved-v69','revitalized-logo-light-approved','revitalized-icon-approved'].map(name=>'assets/images/'+name+'.png'));

function build(mode) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(),'rva-b1-dist-'));
  for (const file of assets) {
    if (mode === 'before' && file === 'member/profile-preferences.js') continue;
    const bytes = mode==='before' ? execFileSync('git',['show',baseline+':'+file]) : fs.readFileSync(file);
    fs.mkdirSync(path.dirname(path.join(dist,file)),{recursive:true});
    fs.writeFileSync(path.join(dist,file),bytes);
  }
  fs.writeFileSync(path.join(dist,'runtime-config.js'),'window.RVA_PUBLIC_CONFIG='+JSON.stringify({
    environment:'local', appOrigin:origin, supabaseUrl:origin, supabaseKey:'sb_publishable_fixture', paymentMode:'synthetic'
  }));
  return dist;
}

async function check(browser, {db,actor,call,health,id}, mode) {
  const before = mode==='before';
  const enrolled = mode==='enrolled';
  // The external Roadmap overview RPC is represented by a read of the same
  // synthetic workflow and sent report. Score, history and profile calls use
  // the actual PostgreSQL functions and authenticated member role.
  await db.exec('reset role');
  const member={id:id(enrolled ? 3 : 4)};
  const {rows:[row]} = await db.query(`select w.status, w.completed_at, r.sent_at, c.first_name
    from public.workflow_records w join public.vitality_reports r on r.workflow_id=w.id and r.contact_id=w.contact_id
    join public.contacts c on c.id=w.contact_id where w.user_id=$1 and r.status='sent'`,[member.id]);
  await db.exec('set role authenticated');
  await actor(enrolled ? 3 : 4);
  const summary = await health('summary');
  if (enrolled) {
    assert.equal(row,undefined);
    assert.equal(summary.roadmap_state,'not_started');
    assert.equal(summary.roadmap_missing,false);
    assert.equal(summary.profile_complete,true);
  } else {
    assert.equal(row.status,'completed');
    assert.equal(summary.roadmap_state,row.status);
    assert.equal(summary.starting_score,78);
    assert.equal(summary.score_source,'roadmap');
    assert.equal(summary.roadmap_missing,true);
    assert.equal(summary.next_section,'Basic Info');
  }
  const dist = build(mode);
  try {
    for (const width of [390,1440]) {
      const page = await browser.newPage({viewport:{width,height:width===390?844:960},reducedMotion:'reduce'});
      const errors = [], calls = [];
      page.on('pageerror',error=>errors.push(error.message));
      await page.addInitScript(user=>{
        localStorage.setItem('sb-127-auth-token',JSON.stringify({
          user, access_token:'synthetic', refresh_token:'synthetic', expires_at:Math.floor(Date.now()/1000)+3600
        }));
        localStorage.setItem('rva:profile-photo:skipped:'+user.id,'1');
      },member);
      await page.route('**/*',async route=>{
        try {
          const request=route.request(), url=new URL(request.url());
          if (url.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js') {
            return route.fulfill({path:'node_modules/@supabase/supabase-js/dist/umd/supabase.js'});
          }
          assert.equal(url.origin,origin);
          if (url.pathname==='/auth/v1/user') return route.fulfill({json:member});
          if (url.pathname.startsWith('/rest/v1/rpc/')) {
            assert.equal(request.headers().authorization,'Bearer synthetic');
            const name=url.pathname.split('/').pop(), args=request.postDataJSON() || {};
            calls.push([name,args.op]);
            const rpc={
              member_paid_access_allowed:()=>true,
              get_my_client_dashboard:()=>({first_name:row.first_name}),
              get_my_habit_progress:()=>({date:args.p_date,streak:2,dashboard_level:'3',habits:[]}),
              get_my_member_profile_photo:()=>null, get_my_health_mission:()=>null, my_app_dashboard_summary:()=>({}),
              get_my_client_roadmap:()=>enrolled ? {assessment:null,report:null} : ({
                assessment:{status:row.status,completed_at:row.completed_at,completion_percent:100},
                report:{status:'sent',sent_at:row.sent_at}
              }),
              review_member_profile:()=>call(args.op),
              member_health_questions:()=>health(args.op)
            };
            if (args.op) assert.ok(['read','summary'].includes(args.op));
            return route.fulfill({json:await rpc[name]()});
          }
          const file=url.pathname.slice(1).replace(/\/$/,'/index.html');
          assert.ok(assets.includes(file) || file==='runtime-config.js',file);
          return route.fulfill({path:path.join(dist,file)});
        } catch(error) {
          errors.push(error.message);
          return route.abort();
        }
      });
      const shot=async surface=>{
        await page.evaluate(()=>document.fonts.ready);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if (output) await page.screenshot({path:path.join(output,surface+'-'+mode+'-'+width+'.png')});
      };
      if (enrolled) {
        await page.goto(origin+'/member/roadmap/');
        await page.locator('.roadmap-status-complete').waitFor();
        assert.equal(await page.locator('.roadmap-status-complete').textContent(),'Completed');
        assert.equal(await page.locator('.roadmap-score, .roadmap-report-message').count(),0);
        assert.deepEqual(calls, [['member_paid_access_allowed',undefined],
          ['get_my_client_roadmap',undefined],['member_health_questions','summary']]);
        await shot('roadmap');
        assert.deepEqual(errors,[]);
        console.log('RVA V4 local',width,'enrolled revision 36 found, summary only, no report or score');
        await page.close();
        continue;
      }
      await page.goto(origin+'/member/app/');
      await page.locator('.rva-dashboard-splash').waitFor({state:'hidden'});
      await page.locator('#score-guidance a').waitFor();
      assert.equal(await page.locator('#health-score').textContent(),'78');
      assert.equal(await page.locator('[data-health-questions]').count(),before?1:0);
      await page.locator('#dashboard-overview').evaluate(el=>el.scrollIntoView({block:'center'}));
      await shot('home');
      if (before) await page.goto(origin+'/member/roadmap/');
      else await page.locator('#score-guidance a').click();
      await page.locator('.roadmap-status-complete').first().waitFor();
      if (!before) await page.locator('.roadmap-score').waitFor();
      assert.equal(await page.locator('.roadmap-score strong').allTextContents().then(x=>x.join('')),before?'':'78');
      await shot('roadmap');
      await page.goto(origin+'/member/intake/?health-score');
      if (before) await page.locator('form[data-roadmap]').waitFor();
      else {
        await page.waitForURL(origin+'/member/roadmap/');
        await page.locator('.roadmap-score').waitFor();
        assert.ok(!calls.some(([,op])=>op==='read'));
        await page.goto(origin+'/member/app/?health-score#member-intake');
        await page.locator('#health-score').waitFor();
        assert.equal(await page.locator('#member-intake-title').textContent(),'Complete your profile');
        await page.reload();
        await page.locator('#health-score').waitFor();
        assert.equal(await page.locator('#health-score').textContent(),'78');
        assert.equal(await page.locator('[data-health-questions]').count(),0);
      }
      assert.deepEqual(errors,[]);
      console.log('RVA B1 local',mode,width,'completed, released score 78, partial history, guided link checked');
      await page.close();
    }
  } finally { fs.rmSync(dist,{recursive:true,force:true}); }
}

(async()=>{
  const fixture=await memberProfileFixture();
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  try {
    if (output) await check(browser,fixture,'before');
    await check(browser,fixture,'after');
    await enrolledMember(fixture);
    await check(browser,fixture,'enrolled');
  } finally { await browser.close(); await fixture.db.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
