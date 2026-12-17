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

test('Advisor shows requested diary and plan facts behind the knowledge gate and never enables generation',async t=>{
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
          if(name==='search_my_advisor_knowledge')return {error:{code:'PGRST202'}};
          if(name!=='get_my_advisor_nutrition' && args)throw Error('unexpected selector');
          if(name==='get_my_advisor_nutrition')window.lastZone=args?.p_time_zone;
          if(name==='get_my_ai_coach_chat')return {data:{
            available:false, status:knowledge?'generation_unavailable':'knowledge_unavailable',
            history:[{question:'Example question'}],
          }};
          if(name==='get_my_advisor_plans'){
            if(window.denied)return {error:{code:'42501',message:'Private detail'}};
            if(window.malformed)return {data:{workouts:[{title:'Strength',completed:1}],nutrition:null}};
            if(window.empty)return {data:{workouts:[],nutrition:null}};
            if(window.hold)await new Promise(resolve=>{window.releasePlans=resolve;});
            return {data:{
              workouts:[{title:'Strength',starts_on:'2026-12-16',completed:1,total:4}],
              nutrition:{title:'Daily meals',notes:'<b>Breakfast</b> at 8',targets:{
                energy_kcal:2100,protein_g:90,carbohydrate_g:220,fat_g:70,water_g:12345,
              }},
            }};
          }
          if(name!=='get_my_advisor_nutrition')throw Error('unexpected call');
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
    const details=workspace.locator('details').filter({hasText:'My last seven days'});
    const plans=workspace.locator('details').filter({hasText:'My workout and nutrition plans'});
    assert.equal(await details.isVisible(),false);
    assert.equal(await plans.isVisible(),false);
    assert.deepEqual(await page.evaluate(()=>calls),['get_my_ai_coach_chat']);
    await page.evaluate(()=>{window.knowledge=true;refresh();});
    await details.waitFor();
    assert.deepEqual(await page.evaluate(()=>calls),['get_my_ai_coach_chat','get_my_ai_coach_chat','search_my_advisor_knowledge']);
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
    const planHeading=plans.locator('summary');
    await planHeading.click();
    await plans.getByText(/1 of 4 sessions completed/).waitFor();
    assert.match(await plans.innerText(),/Energy 2100 kcal · Protein 90 g · Carbohydrates 220 g · Fat 70 g/);
    assert.match(await plans.innerText(),/<b>Breakfast<\/b> at 8/);
    assert.equal(await plans.locator('b').count(),0);
    assert.doesNotMatch(await plans.innerText(),/12345/);
    assert.deepEqual(await plans.locator('a').evaluateAll(links=>links.map(a=>a.pathname)),
      ['/member/workouts/','/member/nutrition/']);
    assert.equal(await page.locator('#ai-coach-send').isDisabled(),true);
    assert.equal(await page.locator('#ai-coach-question').isDisabled(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    if(proof)await plans.screenshot({path:path.join(proof,width+'-advisor-plans.png')});
    await planHeading.click();
    await page.waitForFunction(()=>!document.body.textContent.includes('Strength'));
    await page.evaluate(()=>{window.empty=true;});
    await planHeading.click();
    await plans.getByText('No personalized plans to show here.').waitFor();
    assert.equal(await plans.locator('a').count(),0);
    await planHeading.click();
    await page.evaluate(()=>{window.empty=false;window.denied=true;});
    await planHeading.click();
    await plans.getByText(/Plan summary unavailable/).waitFor();
    assert.doesNotMatch(await plans.innerText(),/Strength|Breakfast|Private detail/);
    await planHeading.click();
    await page.evaluate(()=>{window.denied=false;window.malformed=true;});
    await planHeading.click();
    await plans.getByText(/Plan summary unavailable/).waitFor();
    assert.doesNotMatch(await plans.innerText(),/Strength|undefined/);
    await planHeading.click();
    await page.evaluate(()=>{window.malformed=false;window.hold=true;});
    await planHeading.click();
    await heading.click();
    await page.waitForFunction(()=>Boolean(window.release && window.releasePlans));
    await page.evaluate(()=>{logout();release();releasePlans();});
    await workspace.waitFor({state:'hidden'});
    assert.doesNotMatch(await workspace.textContent(),/Below on|Example question|Strength|Breakfast/);
    assert.deepEqual(await page.evaluate(()=>calls),['get_my_ai_coach_chat','get_my_ai_coach_chat','search_my_advisor_knowledge',
      'get_my_advisor_nutrition','get_my_advisor_nutrition',...Array(5).fill('get_my_advisor_plans'),'get_my_advisor_nutrition']);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});

test('Advisor retries use a single key, quote text safely and clear pending answers on logout',async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE || '/usr/bin/chromium'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  await page.addInitScript(()=>{
    const user={id:'preview-member'};
    window.requests=[];
    window.RVA_ENV={supabaseUrl:location.origin,supabaseKey:'fixture'};
    window.supabase={createClient:()=>({
      auth:{
        getUser:async()=>({data:{user}}),
        onAuthStateChange:callback=>{
          window.logout=()=>callback('SIGNED_OUT',null);
          callback('INITIAL_SESSION',{user});
        },
      },
      async rpc(name,args){
        if(name==='get_my_ai_coach_chat')return {data:{available:false,status:'generation_unavailable',history:[]}};
        if(name!=='search_my_advisor_knowledge')throw Error('Unexpected RPC');
        if(args.p_question===null)return {data:{first_name:'Reader',choices:[
          {topic:'Movement',question:'What is mobility?'},{topic:'Mindset',question:'What is self-talk?'},
        ]}};
        requests.push(args);
        if(requests.length===1)throw Error('Connection lost');
        if(requests.length===3)await new Promise(resolve=>{window.release=resolve;});
        return {data:{status:'quoted',answer:'<b>Test excerpt</b>',title:'Sample title',author:'Elle Oliver',version:'2026-12-08'}};
      },
    })};
  });
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    const file=path.join(assets,url.pathname.replace(/\/$/,'/index.html'));
    if(url.origin!==origin||!fs.existsSync(file))return route.abort();
    if(file.endsWith('.js')&&!file.endsWith('/ai-coach.js'))return route.fulfill({contentType:'application/javascript',body:''});
    return route.fulfill({path:file});
  });
  await page.goto(origin+'/member/ai-coach/');
  await page.getByText('Hi, Reader. Ask the Academy.').waitFor();
  await page.locator('#ai-coach-topic').selectOption('Mindset');
  await page.getByRole('button',{name:'What is self-talk?'}).click();
  const send=page.locator('#ai-coach-send');
  await send.click();
  await page.getByText(/Try sending/).waitFor();
  await send.click();
  const answer=page.locator('#ai-coach-answer');
  await answer.getByText('<b>Test excerpt</b>').waitFor();
  assert.equal(await answer.locator('b').count(),0);
  const requests=await page.evaluate(()=>window.requests);
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0],requests[1]);
  assert.ok(requests[0].p_request);
  assert.deepEqual(Object.keys(requests[0]).sort(),['p_question','p_request']);
  await page.locator('#ai-coach-question').fill('What is mobility?');
  await send.click();
  await page.waitForFunction(()=>Boolean(window.release));
  assert.equal(await send.isDisabled(),true);
  await page.evaluate(()=>{logout();release();});
  await page.locator('#ai-coach-workspace').waitFor({state:'hidden'});
  assert.doesNotMatch(await page.locator('body').textContent(),/Reader|excerpt|self-talk|mobility|Sample title/);
  assert.equal(await page.locator('#ai-coach-question').inputValue(),'');
});
