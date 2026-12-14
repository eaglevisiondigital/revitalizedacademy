// Run only in the build plugin's private working directory. Each URL signs one
// insert for one file in private TEST storage. The browser receives no admin key.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright-core');
const spec = require('./input.json');
fs.unlinkSync('./input.json');
const base = 'https://deploy-preview-342--revitalizedacademy.netlify.app';
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const roles = {owner:'68141214-0000-4000-8000-000000000001',member:'68141214-0000-4000-8000-000000000003'};
const now = ()=>new Date().toISOString();
const safe = v=>String(v).replace(/https?:\/\/[^\s'"]+/g,'[URL]').replace(/[\w.+-]+@[\w.-]+/g,'[email]')
  .replace(/[\w.-]{32,}/g,'[private]').slice(0,480);
async function receipt() {
  const response=await fetch(base+'/justyn-preview-build.json',{redirect:'error',cache:'no-store'});
  const build=await response.json();
  assert(response.ok && build.commit===spec.sha && project==='https://'+build.projectRef+'.supabase.co');
}
async function main(){
  const runtime=(await (await fetch(base+'/runtime-config.js',{redirect:'error'})).text()).trim();
  const c=JSON.parse(runtime.match(/^window\.RVA_PUBLIC_CONFIG=(\{.*\});$/)[1]);
  assert(c.appOrigin===base && c.environment==='staging' && c.supabaseUrl===project && c.paymentMode==='synthetic');
  const executablePath=await (await import('@sparticuz/chromium')).default.executablePath();
  const browser=await chromium.launch({headless:true,executablePath,args:['--disable-dev-shm-usage']});
  console.log('browser ready');
  const pages=new Map(), identities=new Map(), diagnostics=[];
  let result;
  async function login(role) {
    assert(Object.hasOwn(roles,role));
    if (pages.has(role)) return pages.get(role);
    const owner=role==='owner';
    const ctx=await browser.newContext({viewport:owner?{width:1480,height:1060}:{width:430,height:1000},
      reducedMotion:'reduce',timezoneId:'UTC',locale:'en-US'});
    ctx.setDefaultTimeout(20000);
    await ctx.route('**/*',route=>{
      const url=new URL(route.request().url());
      if ((url.origin===base && !url.pathname.startsWith('/.netlify/'))||url.origin===project||['data:','blob:'].includes(url.protocol)) return route.continue();
      return route.abort();
    });
    const page=await ctx.newPage();
    page.on('pageerror',e=>diagnostics.push(safe(e.message)));
    page.on('response',r=>{
      const u=new URL(r.url());
      if (r.status()>=400) diagnostics.push([role,u.pathname.replace(/[\w-]{32,}/g,'[id]'),r.status()]);
    });
    const entry=owner?'/portal/':'/member/';
    await page.goto(base+entry,{waitUntil:'domcontentloaded'});
    assert(new URL(page.url()).origin===base);
    const auth=page.waitForResponse(r=>r.url()===project+'/auth/v1/verify' && r.request().method()==='POST');
    const id=await page.evaluate(async ({base,project,hash})=>{
      const env=window.RVA_ENV;
      if (location.origin!==base || env?.appOrigin!==base || env?.supabaseUrl!==project ||
          env.paymentMode!=='synthetic'||env.environment!=='staging') throw Error('TEST required');
      const client=window.supabase.createClient(project,env.supabaseKey,{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
      const {data}=await client.auth.verifyOtp({token_hash:hash,type:'email'});
      return data?.user?.id;
    },{base,project,hash:spec[role]});
    const verified=await auth;
    assert(verified.ok() && id===roles[role] && (await verified.json()).user.id===id,'TEST sign-in required');
    const home=owner?entry:'/member/app/';
    await page.goto(base+home,{waitUntil:'domcontentloaded'});
    if(owner) {
      const badge=page.locator('#portal-view:not(.hidden) #staff-role');
      await badge.waitFor();
      assert.equal((await badge.innerText()).trim().toLowerCase(),'owner');
    } else await page.locator('#client-workspace:visible').waitFor();
    await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden',timeout:6000});
    pages.set(role,page);
    identities.set(page,{role,entry,home,time:now(),authStatus:verified.status(),identityMatched:true});
    return page;
  }
  async function shot(page,name,description,options={}) {
    const user=identities.get(page);
    const url=new URL(page.url());
    assert(user && url.origin===base && /^0[1-4]-[a-z0-9-]+$/.test(name));
    await page.bringToFront();
    await page.locator('.rva-dashboard-splash:visible').first().waitFor({state:'hidden',timeout:5500});
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#login-form:visible,input[type=password]:visible').count(),0);
    const mask=[page.getByText(/test-justyn-[a-z0-9]+-[a-f0-9]{18}@example\.invalid/i),
      page.locator('.people-directory-name > span:visible,#staff-email:visible,#contact-email:visible,#contact-phone:visible,input[type=email]:visible'),
    ];
    // A directory row behind the modal can overlap a field in a masked
    // viewport capture. Capture only the complete Mission panel instead.
    const bytes=options.mission
      ? await page.locator('#client-health-mission').screenshot({type:'png',timeout:15000})
      : await page.screenshot({type:'png',mask,maskColor:'#365749',timeout:15000});
    assert(bytes.length<1600000);
    result.shots.push({name,role:user.role,time:now(),route:url.pathname+url.search+url.hash,
      description,viewport:page.viewportSize(),sha256:createHash('sha256').update(bytes).digest('hex'),png:bytes.toString('base64')});
  }
  try {
    for(const name of spec.cases) {
      result={base,project,commit:spec.sha,name,start:now(),shots:[],state:'fail'};
      diagnostics.length=0;
      try {
        await receipt();
        const run=require('./'+name+'.cjs');
        result.checks=await (name==='health'?run(await login('member'),shot):run({login,shot,base}));
        assert(result.shots.length);
        await receipt();
        result.state='pass';
      } catch(e) {
        result.error=safe(e.message)+' '+safe(String(e.stack).split('\n').find(s=>s.includes('.cjs:')));
        result.diagnostics=diagnostics.slice(-12);
        for(const [role,page] of pages) {
          const info=await page.locator('h1:visible, [role=status]:visible, [role=alert]:visible').allTextContents().catch(()=>[]);
          result.diagnostics.push([role, new URL(page.url()).pathname,safe(info.filter(s=>s.trim()).join(' '))]);
        }
        process.exitCode=1;
      }
      result.end=now();
      result.logins=[...identities.values()];
      console.log(name,result.state);
      const url=project+'/storage/v1/object/upload/sign/basecamp-1214-private/'+spec.sha+'/'+name+'.json?token='+spec.links[name];
      const body=JSON.stringify(result);
      const uploaded=await fetch(url,{method:'PUT',headers:{apikey:c.supabaseKey,'Content-Type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(45000)}).catch(()=>null);
      console.log(name,uploaded?.ok?'uploaded':'upload-error');
      if(!uploaded?.ok)process.exitCode=1;
    }
  } finally {
    await browser.close();
  }
}
main().catch(()=>{console.log('browser fail');process.exitCode=1;});
