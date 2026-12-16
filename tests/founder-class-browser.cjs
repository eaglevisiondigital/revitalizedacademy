'use strict';
// Local preview. Only allowlisted public assets, no outbound requests. Use
// synthetic sessions and route database calls through the disposable fixture.
const { chromium } = require("playwright");
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname,'..');
const {execFileSync}=require('node:child_process');
const preview = 'http://127.0.0.1:4916';
async function open(browser,width,actor,rpc,baseline) {
 const page = await browser.newPage({ viewport:{width,height:width===390?844:990}, timezoneId:'America/New_York',serviceWorkers:'block' });
 page.setDefaultTimeout(90000);
 const errors=[];
 page.on('pageerror',e=>{errors.push(e);console.error(e.message)});
 await page.exposeFunction('eventRPC',rpc);
 await page.addInitScript(actor => {
   const user={id:actor};
   window.RVA_ENV=window.RVA_PUBLIC_CONFIG={supabaseUrl:location.origin,supabaseKey:'fixture'};
   window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user,access_token:'local'}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>{}},
      rpc:(name,params)=>{const reply=(async()=>({data:name==='get_my_staff_access'?{role:'owner',status:'active'}:name==='member_paid_access_allowed'?true:await window.eventRPC(name,params)}))();reply.abortSignal=()=>reply;return reply;}})};
 },actor);
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='cdn.jsdelivr.net'||['/runtime-config.js','/js/environment.js'].includes(url.pathname))return route.fulfill({contentType:'application/javascript',body:''});
  if(url.origin!==preview)return route.abort();
  if(url.pathname==='/api/health-hope-live/staff'){
    const {action,data}=route.request().postDataJSON();
    try {
      const value=await rpc(action,data);
      return route.fulfill({json:action==='overview'?{...value,settings:{},review_count:0,sessions:[],can_manage:true}:value});
    }catch(error){console.error(error);return route.fulfill({status:400,json:{error:'failed'}})}
  }
  const asset=url.pathname.replace(/\/$/,'/index.html').replace(/^\/portal\/health-hope-live$/,'/portal/health-hope-live.html');
  if(!/^\/(portal|css|member|assets)\/[a-zA-Z0-9_./-]+\.(js|mjs|css|html|webp|png|woff2|svg|jpg)$/.test(asset))return route.abort();
  const file=path.join(root,asset);
  if(!fs.existsSync(file))return route.abort();
  if (baseline && ['.html','.js','.css'].includes(path.extname(file))) {
    const body=execFileSync('git',['show',baseline+':'+asset.slice(1)],{cwd:root,maxBuffer:4_000_000});
    const types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
    return route.fulfill({body,contentType:types[path.extname(file)]});
  }
  return route.fulfill({path:file});
 });
 await page.goto(preview+(actor==='staff'?'/portal/health-hope-live#scheduling':'/member/events/'));
 const selector=actor==='staff'?'#hhl-class-form':'#schedule';
 await page.waitForSelector(selector);
 await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 assert.equal(errors.length,0);
 return page;
}
async function shot(page,selector,filename,dy=-35){
 await page.locator(selector).first().evaluate((el,dy)=>window.scrollTo({top:window.scrollY+el.getBoundingClientRect().top+dy,behavior:'instant'}),dy);
 await page.screenshot({path:filename,animations:'disabled'});
}
async function main() {
 const {install,db,role,staff,events,plan,register,zoom} = require('./founder-recurrence-db.cjs');
 const out=path.join(root,'docs/engineering/founder-f1');
 fs.mkdirSync(out,{recursive:true});
 await install();
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const memberRPC=async(name,args)=>{
   if(name==='my_member_events')return events();
   const row={id:args.p_class_id,starts_at:args.p_starts_at};
   if(name==='register_my_group_class')return register(row);
   if(name==='my_class_zoom')return zoom(row);
   throw Error(name);
 };
 try {
  for (const width of [390,1440]){
   const capture=(page,selector,name,top)=>shot(page,selector,path.join(out,name+'-'+width+'.png'),top);
   await db.exec("reset role;delete from private.hhl_group_classes;set role authenticated");
   await role(1);
   const title = 'Team check-in';
   for (const before of [true,false]) {
    const page=await open(browser,width,'staff',staff,before?'dc2b893ab507a7c3ef5b3cfffc63ad0d6d29442d':null);
    const form=page.locator('#hhl-class-form');
    const input=name=>form.locator('[name="'+name+'"]');
    await input('title').fill(title);
    await input('eastern_start').fill(plan.eastern_start);
    await input('status').selectOption('published');
    await input('repeat').selectOption('weekly');
    if(before) {
      assert.equal(await input('zoom_url').count(),0);
      await capture(page,'#hhl-classes-title','setup-before',-80);
    } else {
      await input('repeat').selectOption('monthly_weekday');
      assert.match(await form.innerText(),/first Monday/);
      await capture(page,'#hhl-classes-title','monthly-after',-80);
      await input('repeat').selectOption('custom');
      for(const n of [3,6])await form.locator('[name=weekdays][value="'+n+'"]').check();
      await input('zoom_url').fill('https://zoom.us.example.invalid/j/12345678901');
      assert.equal(await form.evaluate(f=>f.checkValidity()),false);
      await input('zoom_url').fill(plan.zoom_url);
      await input('zoom_url').blur();
      await capture(page,width===390?'#hhl-class-form label:has([name=repeat])':'#hhl-classes-title','setup-after',-84);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await form.locator('button[type=submit]').click();
      await page.getByRole('button',{name:'Edit class'}).waitFor();
      await page.reload();
      await page.getByRole('button',{name:'Edit class'}).click();
      assert.deepEqual(await form.locator('[name=weekdays]:checked').evaluateAll(boxes=>boxes.map(b=>+b.value)),[1,3,6]);
      assert.equal(await input('zoom_url').inputValue(),plan.zoom_url);
      await form.locator('button[type=reset]').click();
      assert.equal(await input('zoom_url').inputValue(),'');
      assert.equal(await form.locator('#hhl-days').isVisible(),false);
    }
    await page.close();
   }
   await role(2);
   for (const before of [true,false]){
     const page=await open(browser,width,'member',memberRPC,before?'dc2b893ab507a7c3ef5b3cfffc63ad0d6d29442d':null);
     const card=page.locator('article').filter({hasText:title}).nth(1);
     await card.locator('summary').click();
     const registration=card.getByRole('button',{name:'Register for this class'});
     if(before)await registration.click();
     await card.getByText('You’re registered for this class.').waitFor();
     assert.equal(await card.getByText('Join on Zoom').count(),before?0:1);
     await capture(page,'article:has-text("Team check-in")','class-'+(before?'before':'after'),-90);
     if(!before) {
       const meeting=page.waitForRequest(plan.zoom_url);
       await card.getByText('Join on Zoom').click({noWaitAfter:true});
       await meeting; // Aborted by the origin allowlist. Never contacts Zoom.
     }
     await page.close();
   }
   console.log('Founder F1',width,'staff save, reopen and member Zoom handoff passed');
  }
 } finally {await browser.close()}
}
module.exports={open,shot};
if(require.main===module)main().catch(e=>{console.error(e.message,e.stack);process.exitCode=1})
  .finally(()=>require('./founder-recurrence-db.cjs').db.close());
