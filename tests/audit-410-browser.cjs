'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const origin='https://deploy-preview-410--revitalizedacademy.netlify.app';
const sha=process.env.EXPECTED_COMMIT;
const project='ferlxtisjxdvkjkgkqiy';
async function receipt(){
  for(let n=0;n<45;n++){
    const data=await fetch(origin+'/justyn-preview-build.json?head='+sha,{redirect:'error',signal:AbortSignal.timeout(8000)})
      .then(r=>r.json()).catch(()=>null);
    if(data?.commit===sha && data.projectRef===project)return;
    await new Promise(resolve=>setTimeout(resolve,4000));
  }
  throw Error('Preview did not serve expected TEST receipt');
}
function fixture(){
  const user={id:'synthetic',email:'member@example.invalid',email_confirmed_at:'2026-12-01'};
  const issued={client_agreement_id:'one',name:'TEST Foundations',template_version:'1',status:'sent',
    signer_role:'primary_client',accepted_signatures:0,required_client_signatures:1,content_text:'Synthetic terms',content_hash:'fixture'};
  window.supabase={createClient:()=>({
    auth:{getUser:async()=>({data:{user}}),onAuthStateChange(){}},
    rpc:async name=>{
      if(name==='member_paid_access_allowed')return {data:localStorage.admitted==='yes'};
      if(localStorage.admitted && name!=='my_onboarding_context')return {error:'Optional TEST data unavailable'};
      if(name!=='my_onboarding_context')throw Error('Unexpected action '+name);
      const agreements=localStorage.empty?[]:[{...issued,name:'Prior',status:'signed',client_agreement_id:'two'},issued];
      return {data:{access_state:localStorage.empty?'invitation_required':'onboarding',agreements,enrollments:[]}};
    }
  })};
}
function directory(){
  const rows=[{id:'1',email:'test+12@example.invalid',first_name:'Demo',last_name:'Client'},
    {id:'2',email:'contest@school.edu',first_name:'Tess',last_name:'Testerman'},
    {id:'3',email:'junk@school.edu',first_name:'Pat',last_name:'Lee'}];
  window.RA_PORTAL={captureStaffSession:()=>true,hasPermission:k=>k==='crm.view',staffDirectory:()=>[],
    currentStaffRole:()=>window.coach?'coach':'owner',titleCase:x=>x,personName:r=>r.first_name+' '+r.last_name,
    createAuthenticatedTaskGuard:()=>({begin:()=>true,current:()=>true,cancel(){}}),
    authClient:{from(table){
      const q={select(columns){this.columns=columns;return this},then(resolve){
        const data=table==='admin_people_directory'&&this.columns==='*'?rows:[];
        resolve({data,count:data.length});
      }};
      for(const key of ['order','range','not','limit','eq','is','in'])q[key]=()=>q;
      return q;
    }}};
}
(async()=>{
  if(sha)await receipt();
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE||'/usr/bin/chromium'});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
    page.setDefaultTimeout(9000);
    const errors=[];
    page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin||req.method()!=='GET')return route.abort();
      if(url.pathname==='/js/supabase.min.js')return route.fulfill({contentType:'text/javascript',body:'('+fixture+')()'});
      if(req.resourceType()==='script' && req.frame().url().endsWith('/portal/') &&
         !/\/(portal-dashboard-switcher|portal-people-directory)\.js$/.test(url.pathname))return route.abort();
      if(sha)return route.continue();
      const file='acceptance-review-dist'+url.pathname.replace(/\/$/,'/index.html');
      return fs.existsSync(file)?route.fulfill({path:file}):route.abort();
    });
    for(const route of ['/enrollment-thank-you.html','/member/roadmap/','/member/app/']){
      await page.goto(origin+route,{waitUntil:'commit'});
      await page.waitForURL(origin+'/member/onboarding/');
      await page.locator('#agreements form').waitFor();
      assert.deepEqual(await page.locator('#agreements h3').allTextContents(),['TEST Foundations · 1','Prior · 1']);
      assert.equal(await page.locator('#agreements details[open]').count(),1);
      console.log(route,'→ Required Agreements:',await page.locator('#status').innerText(),'TEST Foundations · 1 before Prior · 1');
    }
    const styles=await page.evaluate(()=>[getComputedStyle(document.body).backgroundImage,
      getComputedStyle(document.querySelector('header')).backgroundColor,getComputedStyle(document.querySelector('#account-panel')).backgroundColor,
      getComputedStyle(document.body).fontFamily,document.documentElement.scrollWidth]);
    assert.deepEqual(styles,['linear-gradient(145deg, rgb(7, 61, 39), rgb(11, 81, 54))','rgb(247, 243, 233)','rgb(252, 251, 245)','"Noto Sans", sans-serif',390]);
    console.log('Enrollment Center',styles);
    await page.evaluate(()=>localStorage.empty='yes');
    await page.goto(origin+'/member/');
    await page.getByText('Enrollment invitation required.',{exact:true}).waitFor();
    assert.equal(await page.locator('#agreements form').count(),0);
    await page.addInitScript(directory);
    await page.goto(origin+'/portal/');
    const flags=page.locator('[data-review-id]');
    await flags.first().waitFor({state:'attached'});
    assert.deepEqual(await flags.allTextContents(),['Review only · v1 · R1 reserved email domain · R2 placeholder mailbox · R3 placeholder full name','Review only · v1 · R2 placeholder mailbox']);
    assert.equal(await page.locator('.people-row-select:checked').count(),0);
    assert.equal(await page.locator('.people-row-select').count(),3);
    console.log('3 rows, 0 selected',await flags.allTextContents());
    await page.evaluate(()=>{window.coach=true;document.dispatchEvent(new Event('ra:dashboard-loaded'))});
    await flags.first().waitFor({state:'detached'});
    await page.evaluate(()=>{
      const host=document.createElement('aside');document.body.prepend(host);
      window.RVA_DASHBOARD_SWITCHER.mount(host,{current:'account',staffRole:'owner',healthHope:true,advocate:true});
      host.querySelector('details').open=true;
    });
    console.log(await page.locator('aside a[data-dashboard]').allTextContents());
    await page.locator('aside a[data-dashboard=member]').click();
    await page.waitForURL(origin+'/member/app/');
    await page.getByText('Your account will show the remaining steps for member access.').waitFor();
    assert.equal(await page.locator('#client-workspace').isVisible(),false);
    await page.evaluate(()=>localStorage.admitted='yes');
    await page.reload();
    await page.locator('#client-workspace').waitFor();
    // Use keyboard navigation because the Netlify preview drawer overlays the dock.
    await page.locator('button[data-panel=more]').press('Enter');
    await page.locator('#more-links a[href="/portal/"]').press('Enter');
    await page.waitForURL(origin+'/portal/');
    console.log('Member gate denied unentitled session. Member Home → More → Staff portal for admitted session.');
    assert.deepEqual(errors,[]);
    if(sha)await receipt();
    console.log('PASS',sha||'local build','synthetic browser fixture, no backend calls');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
