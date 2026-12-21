'use strict';
// Run against the local locked build via RVA_COACH_ASSET_ROOT. Exercise the
// current review code and styling in the actual two host layouts, offline.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {chromium}=require(process.env.RVA_PLAYWRIGHT_PATH||'playwright');
const repo=path.join(__dirname,'..');
const assets=process.env.RVA_COACH_ASSET_ROOT||path.join(repo,'production-dist');
const proof=process.env.RVA_COACH_PROOF;
const read=(file,root=repo)=>readFileSync(path.join(root,file),'utf8');

function fixture(){
  const {document}=new JSDOM(read('portal/index.html',assets)).window;
  const get=id=>document.getElementById(id);
  const font='assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2';
  const styles=['portal/portal.css','portal/portal-coaching.css','portal/portal-wellness.css',
    'portal/portal-shell.css','portal/portal-polish.css','portal/portal-coach-workspace.css','css/review-standard.css']
    .map(file=>read(file,file==='portal/portal-wellness.css'?repo:assets)).join('\n')
    .replace('/'+font,'data:font/woff2;base64,'+readFileSync(path.join(assets,font),'base64'));
  get('contact-content').replaceChildren(get('client-nutrition-review-section'));
  get('contact-content').className='coach-record-active';
  get('contact-title').textContent='Rowan Testgarden';
  get('contact-loading').remove();
  get('coach-other-tools').remove();
  get('portal-view').replaceChildren(get('contact-drawer'),get('coaching-modal'));
  get('portal-view').classList.remove('hidden');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><style>${styles}</style>
    <body><main class="portal-page">${get('portal-view').outerHTML}</main></body></html>`;
}

// Reuse the actual catalog of names and units. All client data is synthetic.
const catalogSql=read('supabase/migrations/20261006164158_production_durable_content.sql')+
  read('supabase/environment-migrations/client-nutrition/20261216002220_member_nutrition_taurine.sql');
const catalog=[...catalogSql
  .matchAll(/\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*'([^']+)',\s*(true|false),\s*\d+[,)]/g)]
  .map(([,nutrient_key,name,category,unit,visible])=>({nutrient_key,name,category,unit,default_visible:visible==='true'}));

function mockPortal(targets){
  const food={label:'Test lunch',meal_slot:'lunch',source:'member',quantity:1,
    nutrients:{energy_kcal:560,protein_g:60,zinc_mg:0}};
  const water={label:'Water',meal_slot:'water',quantity:1,nutrients:{water_g:500}};
  const totals={...food.nutrients,...water.nutrients};
  const previous={date:'2035-03-12',totals:{protein_g:90}};
  const day=date=>date===previous.date
    ?{...previous,items:[{label:'Earlier meal',meal_slot:'dinner',nutrients:previous.totals}]}
    :{date,items:[food,water],totals};
  const plan={title:'Test meal plan',items:[{title:'Planned oats',meal_slot:'breakfast'}]};
  const setTarget=(key,target,source)=>Object.assign(targets.find(row=>row.nutrient_key===key),{target,source});
  setTarget('protein_g',100,'program');
  setTarget('water_g',2000,'program');
  setTarget('energy_kcal',2000,'program_reference');
  window.calls=[];
  window.contactId='00000000-0000-4000-8000-000000000001';
  window.RA_PORTAL={
    hasPermission:key=>['health.private.view','coaching.manage','plan.override'].includes(key),
    showStatus:(element,text)=>{element.textContent=text;},
    authClient:{
      from(table){
        if(table!=='recipes')throw Error('Unexpected table '+table);
        return {select(){return this;},eq(){return this;},order(){return this;},limit(){return {data:[]};}};
      },
      async rpc(name,args){
        window.calls.push({name,args});
        if(args.p_contact_id!==window.contactId)throw Error('Unexpected contact');
        switch(name){
          case 'coach_get_client_meals':return {data:{day:day(args.p_day),plan,can_program:true}};
          case 'admin_get_client_nutrition_day':return {data:day(args.p_log_date)};
          case 'admin_get_client_nutrition_targets':return {data:structuredClone(targets)};
          case 'admin_get_client_nutrition_trends':
            if(args.p_end_date===previous.date)return {data:{days:args.p_days,logged_days:1,
              series:[previous],averages:previous.totals}};
            return {data:{days:args.p_days,logged_days:2,
              series:[previous,{date:args.p_end_date,totals}],averages:{...totals,protein_g:75}}};
          case 'admin_set_client_nutrient_target':
            setTarget(args.p_nutrient_key,args.p_target,'coach');
            return {data:true};
          case 'admin_clear_client_nutrient_target':
            setTarget(args.p_nutrient_key,100,'program');
            return {data:true};
          default:throw Error('Unexpected RPC '+name);
        }
      }
    }
  };
}

async function checkReview(page,which,width){
  const panel=page.locator('#'+which+'-nutrition-review-panel');
  const protein=panel.locator('.client-nutrition-target-row').filter({hasText:'Protein'});
  const goal=protein.locator('input[data-target-key="target"]');
  const meals=which==='meal';
  await protein.waitFor();
  assert.equal(await goal.inputValue(),meals?'100':'120');
  assert.match(await protein.innerText(),meals?/60% of target/:/50% of target/);
  assert.match(await protein.innerText(),meals?/75% of current target/:/62\.5% of current target/);
  const calories=panel.locator('.client-nutrition-target-row').filter({hasText:'Calories'});
  assert.match(await calories.innerText(),/No assigned target/);
  assert.doesNotMatch(await calories.innerText(),/%/);
  assert.equal(await calories.locator('input[data-target-key="target"]').inputValue(),'');
  assert.match(await panel.locator('.client-nutrition-review-items').innerText(),/Test lunch[\s\S]*Water/);
  assert.match(await panel.locator('.client-nutrition-trends-summary').innerText(),/Logged Days\s*2[\s\S]*75 g/i);
  const series=panel.locator('.client-nutrition-trend-row');
  assert.equal(await series.count(),2);
  assert.match(await series.last().innerText(),meals?/60%/:/50%/);
  const details=panel.locator('.client-nutrition-review-items > .client-nutrition-panel')
    .filter({has:page.locator('summary', {hasText:'All nutrients'})});
  await details.locator('summary').click();
  await details.getByRole('searchbox').waitFor();
  assert.equal(await details.locator('.client-nutrition-review-row').count(),102);
  assert.match(await details.innerText(),/Taurine\s*No data/i);
  assert.match(await details.innerText(),/Zinc\s*0 mg/i);
  assert.match(await details.innerText(),/Iron\s*No data/i);
  const item=panel.locator('.client-nutrition-review-group .client-nutrition-panel').first();
  await item.locator('summary').click();
  await item.getByRole('searchbox').fill('zinc');
  assert.match(await item.innerText(),/Zinc\s*0 mg/i);
  assert.doesNotMatch(await item.innerText(),/Iron/i);
  const overflow=await page.evaluate(()=>[...document.querySelectorAll(
    'html,.coaching-dialog,.contact-drawer-panel,#coach-programming-panel,.client-nutrition-review-panel,.client-nutrition-target-row,.client-nutrition-panel'
  )].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth,el.clientWidth]));
  assert.deepEqual(overflow,[]);
  if(proof){
    await protein.evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.screenshot({path:path.join(proof,width+'-'+which+'.png')});
  }
  if(meals){
    await goal.fill('120');
    await protein.getByRole('button',{name:'Save Override'}).click();
  }else{
    await protein.getByRole('button',{name:'Clear override'}).click();
  }
  await protein.filter({hasText:meals?/50%/:/60%/}).waitFor();
  assert.equal(await goal.inputValue(),meals?'120':'100');
  await series.first().getByRole('button').click();
  await panel.getByText('Earlier meal').waitFor();
  assert.equal(await page.locator(meals?'#coach-meal-day':'#client-nutrition-date').inputValue(),'2035-03-12');
  assert.match(await protein.innerText(),meals?/75% of target/:/90% of target/);
  assert.equal(await series.count(),1);
}

test('Meals and Review Nutrition share diary details, logged-day trends and editable target comparisons',async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const html=fixture();
  for(const width of [390,1440]){
    await t.test(width+' px',async t=>{
      const page=await browser.newPage({viewport:{width,height:width===390?844:960},timezoneId:'America/Chicago'});
      t.after(()=>page.close());
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.route('**/*',route=>route.abort());
      await page.clock.setFixedTime(new Date('2035-03-13T18:00:00Z'));
      await page.setContent(html);
      await page.evaluate(mockPortal,catalog);
      for(const file of ['portal/portal-nutrition-review.js','portal/portal-coach-meals.js']){
        await page.addScriptTag({content:read(file)});
      }
      await page.evaluate(()=>{
        const contactId=window.contactId;
        document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contactId,contact:{id:contactId}}}));
        const modal=document.getElementById('coaching-modal');
        modal.classList.remove('hidden');
        modal.setAttribute('aria-hidden','false');
        window.controller=new AbortController();
        document.dispatchEvent(new CustomEvent('ra:coach-programming-open',{detail:{
          contactId,action:'meals',signal:window.controller.signal,panel:document.getElementById('coach-programming-panel')
        }}));
      });
      await page.getByText('Planned oats').waitFor();
      await checkReview(page,'meal',width);
      await page.evaluate(()=>{
        document.dispatchEvent(new Event('ra:permissions-refresh'));
        window.RA_PORTAL.hasPermission=key=>key==='health.private.view'||key==='coaching.manage';
        document.dispatchEvent(new Event('ra:permissions-loaded'));
      });
      const readOnly=page.locator('#meal-nutrition-review-panel');
      await readOnly.getByText('Earlier meal').waitFor();
      assert.equal(await readOnly.locator('.client-nutrition-target-row button:enabled').count(),0);
      await page.evaluate(()=>{
        window.controller.abort();
        window.RA_PORTAL.hasPermission=key=>['health.private.view','coaching.manage','plan.override'].includes(key);
        document.getElementById('coaching-modal').classList.add('hidden');
        const drawer=document.getElementById('contact-drawer');
        drawer.classList.remove('hidden');
        drawer.setAttribute('aria-hidden','false');
      });
      assert.equal(await page.locator('[data-coach-meals="diary"]').textContent(),'');
      await page.getByRole('button',{name:'Review Nutrition'}).click();
      await checkReview(page,'client',width);
      await page.evaluate(()=>document.dispatchEvent(new Event('ra:contact-closed')));
      assert.equal(await page.locator('#client-nutrition-review-items').textContent(),'');
      const writes=await page.evaluate(()=>window.calls.filter(call=>/^admin_(set|clear)_/.test(call.name)));
      assert.equal(writes.length,2);
      assert.equal(writes[0].args.p_target,120);
      assert.ok(writes.every(write=>write.args.p_nutrient_key==='protein_g'));
      assert.deepEqual(errors,[]);
    });
  }
});
