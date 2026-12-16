'use strict';
// Run with the packaged member page and no external services.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const assets=process.env.RVA_COACH_ASSET_ROOT || path.join(__dirname,'../production-dist');
const origin='https://member.example.invalid';
const proof=process.env.RVA_WORK_SIGNALS_PROOF;

test('Advisor shows requested diary facts only behind the existing gate and never enables generation',async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium'});
  t.after(()=>browser.close());
  for(const width of [390,1440]){
    const page=await browser.newPage({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e));
    await page.addInitScript(()=>{
      const user={id:'test-member'};
      window.calls=[];
      window.knowledge=false;
      window.RVA_ENV={supabaseUrl:location.origin,supabaseKey:'fixture'};
      window.supabase={createClient:()=>({
        auth:{
          getUser:async()=>({data:{user}}),
          onAuthStateChange:callback=>{
            window.refresh=()=>callback('TOKEN_REFRESHED',{user});
            window.logout=()=>callback('SIGNED_OUT',null);
            callback('INITIAL_SESSION',{user});
          },
        },
        async rpc(name,args){
          calls.push(name);
          if(name==='get_my_ai_coach_chat')return {data:{
            available:false, status:knowledge?'generation_unavailable':'knowledge_unavailable',
            history:[{question:'Example question'}],
          }};
          if(name!=='get_my_advisor_nutrition')throw Error('unexpected call');
          window.lastZone=args?.p_time_zone;
          if(window.hold)await new Promise(resolve=>{window.release=resolve;});
          return {data:{start_date:'2026-12-08',end_date:'2026-12-14',logged_days:6,nutrients:[
            {nutrient_key:'protein_g',goal:50,goal_type:'minimum',measured_days:3,below_days:1},
            {nutrient_key:'water_g',goal:1800,goal_type:'target',measured_days:3,below_days:2},
          ]}};
        },
      })};
    });
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      const asset=url.pathname.replace(/\/$/,'/index.html');
      const file=path.join(assets,asset);
      if(asset.endsWith('.js') && !asset.endsWith('/ai-coach.js'))return route.fulfill({contentType:'application/javascript',body:''});
      return fs.existsSync(file)?route.fulfill({path:file}):route.abort();
    });
    await page.goto(origin+'/member/ai-coach/');
    const workspace=page.locator('#ai-coach-workspace');
    await workspace.waitFor();
    const details=workspace.locator('details');
    assert.equal(await details.isVisible(),false);
    assert.deepEqual(await page.evaluate(()=>calls),['get_my_ai_coach_chat']);
    await page.evaluate(()=>{window.knowledge=true;refresh();});
    await details.waitFor();
    assert.deepEqual(await page.evaluate(()=>calls),['get_my_ai_coach_chat','get_my_ai_coach_chat']);
    const heading=details.locator('summary');
    await heading.click();
    await details.getByText(/Below on 1 of 3/).waitFor();
    assert.match(await details.innerText(),/Below on 2 of 3/);
    assert.equal(await page.locator('#ai-coach-send').isDisabled(),true);
    assert.equal(await page.locator('#ai-coach-question').isDisabled(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.equal(await page.evaluate(()=>lastZone===Intl.DateTimeFormat().resolvedOptions().timeZone),true);
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('rva:local-day')));
    await details.getByText(/Below on 1 of 3/).waitFor();
    if(proof)await details.screenshot({path:path.join(proof,width+'-advisor.png')});
    await heading.click();
    await page.waitForFunction(()=>!document.querySelector('details').textContent.includes('Below on'));
    await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('rva:local-day'));window.hold=true;});
    await heading.click();
    await page.waitForFunction(()=>Boolean(window.release));
    await page.evaluate(()=>{logout();release();});
    await workspace.waitFor({state:'hidden'});
    assert.doesNotMatch(await workspace.textContent(),/Below on|Example question/);
    assert.deepEqual(await page.evaluate(()=>calls),['get_my_ai_coach_chat','get_my_ai_coach_chat','get_my_advisor_nutrition','get_my_advisor_nutrition','get_my_advisor_nutrition']);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
