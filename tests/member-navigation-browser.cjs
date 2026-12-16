'use strict';
// Synthetic member, no network, all requests fulfilled from the checkout.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.RVA_PLAYWRIGHT_PATH || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://member.test';
const capture = process.env.RVA_MENU_CAPTURE;
const scripts = new Set([
  '/member/app/client-shell.js', '/member/app/dashboard-view.js',
  '/member/navigation/member-dock.js', '/member/program-library/route.js',
  '/member/courses/catalog.js',
]);

function fixture() {
  const app = {
    auth: {
      getUser: async () => ({data:{user:{id:'synthetic'}}}),
      onAuthStateChange() {},
    },
    async rpc(name, args) {
      const data = {
        member_paid_access_allowed:true,
        get_my_client_dashboard:{first_name:'Morgan',health_score:80},
        get_my_habit_progress:{date:args?.p_date,streak:1,dashboard_level:'1',habits:[]},
        get_my_client_workouts:{available:true,plans:[{id:'walking',title:'Daily walks'}]},
        get_my_migration_courses:[{title:'Build a daily routine',status:'active',enrollment_id:'test',progress_percent:0}],
        get_my_migration_course_thumbnails:[],
      }[name];
      return {data};
    },
  };
  window.RVA_ENV = {};
  window.supabase = {createClient:()=>app};
}

async function routeFixture(route) {
  const url = new URL(route.request().url());
  if (url.origin !== origin) return route.abort();
  if (url.pathname === '/runtime-config.js') {
    return route.fulfill({contentType:'text/javascript',body:'('+fixture.toString()+')()'});
  }
  const local = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
  const file = path.join(root,local);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.abort();
  if (local.endsWith('.html')) {
    const html = fs.readFileSync(file,'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>{
      const src = tag.match(/src="([^"]+)"/)?.[1]?.split('?')[0];
      return scripts.has(src) || src==='/runtime-config.js' ? tag : '';
    });
    return route.fulfill({contentType:'text/html',body:html});
  }
  return route.fulfill({path:file});
}

async function checkDock(page, width, current) {
  const nav = page.getByRole('navigation',{name:'Member navigation'});
  await nav.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  const links = nav.locator(':scope > a');
  assert.deepEqual(await links.allTextContents(), ['Home','Community','Events','My Program','AI Advisor']);
  const text = await links.locator('span').evaluateAll(rows=>rows.map(row=>{
    const {x,right}=row.getBoundingClientRect();
    return [Math.round(x),Math.round(right)];
  }));
  for (let i=1;i<text.length;i++) {
    assert.ok(text[i][0]-text[i-1][1]>=4, 'Dock labels need at least 4px separation at '+width+'px '+current);
  }
  assert.deepEqual(await nav.locator('a[aria-current="page"]').allTextContents(),[current]);
  const more = nav.locator('button[data-panel="more"],summary');
  assert.equal(await more.getAttribute('aria-label'),'More');
  const style = await more.locator('svg').evaluate(node=>{
    const css = getComputedStyle(node);
    return [css.backgroundColor, css.stroke, css.strokeWidth];
  });
  assert.deepEqual(style,['rgb(247, 243, 233)','rgb(7, 61, 39)','3.25px']);
  if (capture && width===390) {
    await page.locator('.rva-dashboard-splash:visible').waitFor({state:'hidden'});
    if (current==='Home') await nav.screenshot({path:path.join(capture,'dock.png')});
    await page.screenshot({path:path.join(capture,current.replaceAll(' ','-').toLowerCase()+'.png')});
  }
}

async function walk(page,width) {
  const more=page.locator('.rva-dock-more summary');
  await page.goto(origin+'/member/app/');
  await checkDock(page,width,'Home');
  await page.getByRole('button',{name:'More',exact:true}).click();
  await page.locator('#more-links a[href="/member/courses/"]').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('link',{name:'My Program',exact:true}).click();
  await page.locator('#library-title').waitFor();
  assert.equal(await page.locator('#library-title').innerText(),'My Program');
  await checkDock(page,width,'My Program');
  await more.click();
  const learn = page.locator('.rva-more-list a[href="/member/courses/"]');
  await learn.waitFor();
  if (capture && width===390) await page.screenshot({path:path.join(capture,'more.png')});
  await learn.click();
  await page.getByRole('heading',{name:'Learn',exact:true}).waitFor();
  await checkDock(page,width,'Learn');
  await page.locator('.rva-course-switcher').getByText('My Courses',{exact:true}).click();
  await more.click();
  await page.locator('.rva-more-list [aria-current=page]').filter({hasText:'My Courses'}).waitFor();
  assert.equal(await page.locator('nav [aria-current=page]').count(),1);
  await page.keyboard.press('Escape');
  assert.ok(await more.evaluate(el=>document.activeElement===el));
}

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  try {
    for(const width of [320,390,440,768,1440]) {
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<=440,hasTouch:width<=440,reducedMotion:'reduce'});
      await context.route('**/*',routeFixture);
      const page=await context.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(5000);
      await walk(page,width);
      assert.deepEqual(errors,[]);
      await context.close();
      console.log(width+'px Home → My Program → More → Learn → My Courses passed');
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
