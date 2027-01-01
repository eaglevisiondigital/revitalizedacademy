// Local-only Chromium proof. Intercept every request, including clicks, redirects
// and starts. The optional directory contains a pinned runtime-config.js,
// vitality-resume.js and consult.html snapshot for release comparisons.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {createHash} = require('node:crypto');
const {chromium} = require(process.env.RVA_PLAYWRIGHT_MODULE || 'playwright');
const directory = process.env.RVA_VITALITY_SNAPSHOT;
const read = name => readFileSync(join(__dirname, '..', name), 'utf8');
function pinned(name) {
  const value = readFileSync(join(directory,name.split('/').pop()),'utf8');
  const entry = require('../config/release-338-inventory.json').find(([file])=>file===name);
  assert.equal(createHash('sha1').update(value).digest('hex'),entry[2]);
  return value;
}

async function walk(t,baseline) {
  const {fixture,referral,production,site,context,proxy,identity,touchCookie} = await import('./helpers/vitality-referral.mjs');
  const script = baseline ? pinned('js/vitality-resume.js') : read('js/vitality-resume.js');
  const files = {
    '/consult.html':directory ? readFileSync(join(directory,'consult.html'),'utf8') : read('consult.html')
      .replace('<head>', '<head><script src="/runtime-config.js"></script><script src="/js/environment.js"></script>'),
    '/runtime-config.js':directory ? pinned('runtime-config.js')
      : 'window.RVA_PUBLIC_CONFIG='+JSON.stringify({...production,affiliateReferralsEnabled:true})+';',
    '/js/environment.js':read('js/environment.js'),
    '/js/vitality-child.js':read('js/vitality-child.js'),
    '/js/vitality55.js':read('js/vitality55.js'),
    '/js/vitality-resume.js':script
  };
  const browser = await chromium.launch({
    executablePath:process.env.RVA_CHROMIUM_EXECUTABLE || undefined,
    args:['--host-resolver-rules=MAP * ~NOTFOUND']
  });
  t.after(()=>browser.close());
  const session = await browser.newContext({serviceWorkers:'block'});
  const {state}=fixture(t);
  const page = await session.newPage();
  page.setDefaultTimeout(6000);
  const posts=[], errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await session.route('**/*',async route=>{
    const req = route.request();
    const {origin,pathname} = new URL(req.url());
    if(req.method()==='POST') posts.push(req.url());
    if(origin!==site) return route.abort();
    if(pathname==='/r/'+context.params.code || pathname===proxy) {
      const request=new Request(req.url(),{
        method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()
      });
      const response=await referral(request,context);
      const headers=Object.fromEntries(response.headers);
      // Playwright intercepts only the first request in an HTTP redirect
      // chain. Follow the verified Location in-page to keep the test offline.
      if(response.status===303) {
        assert.equal(headers.location,'/consult.html');
        return route.fulfill({headers,contentType:'text/html',body:'<a href="'+headers.location+'">Continue</a>'});
      }
      return route.fulfill({status:response.status,headers,body:await response.text()});
    }
    if(!Object.hasOwn(files,pathname)) return route.fulfill({status:204});
    return route.fulfill({contentType:pathname.endsWith('.html')?'text/html':'text/javascript',body:files[pathname]});
  });
  await page.goto(site+'/r/'+context.params.code+'?to=vitality-roadmap');
  await page.locator('a').click();
  assert.equal(page.url(),site+'/consult.html');
  const cookie=(await session.cookies()).find(entry=>entry.name===touchCookie);
  assert.ok(cookie?.httpOnly && cookie.secure && cookie.sameSite==='Lax');
  assert.equal(await page.evaluate(()=>document.cookie),'');
  await page.locator('[data-start-new]').click();
  const form=page.locator('[data-vitality-lead-form]');
  for(const [key,value] of Object.entries(identity)){
    const field=form.locator('[name="'+key+'"]');
    if(key==='referral_source') await field.selectOption(value);
    else await field.fill(value);
  }
  await form.locator('button[type="submit"]').click();
  await page.locator('[data-start-confirmation]').waitFor({state:'visible'});
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[site+proxy]);
  assert.equal(state.touches.length,1);
  assert.equal(state.commands[0].name,'affiliate_vitality_command');
  assert.equal(state.commands[0].args.p_touch_hash,state.touches[0].next_hash);
  assert.equal(state.mail.length,1);
  assert.equal(state.leads.length,1);
}

if(directory) test('pinned browser assets send one same-origin start with the issued touch',t=>walk(t,true));
test('candidate browser assets send one same-origin start with the issued touch',t=>walk(t,false));
