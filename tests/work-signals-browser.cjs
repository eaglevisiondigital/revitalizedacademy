'use strict';
// Offline browser proof with the locked Work Desk and a synthetic staff session.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {chromium}=require(process.env.RVA_PLAYWRIGHT_PATH||'playwright');
const repo=path.join(__dirname,'..');
const assets=process.env.RVA_COACH_ASSET_ROOT||path.join(repo,'production-dist');
const proof=process.env.RVA_WORK_SIGNALS_PROOF;
const read=file=>readFileSync(path.join(assets,file),'utf8');

function workDesk(){
  const {document}=new JSDOM(read('portal/index.html')).window;
  const view=document.getElementById('portal-view');
  const desk=document.querySelector('.work-desk-panel');
  const content=desk.parentElement;
  content.replaceChildren(desk);
  view.replaceChildren(content);
  view.classList.replace('hidden','ra-shell-ready');
  document.getElementById('work-desk-list').replaceChildren();
  const font='assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2';
  const styles=['portal/portal.css','portal/portal-work-desk.css','portal/portal-shell.css',
    'portal/portal-polish.css','css/review-standard.css'].map(read).join('\n')
    .replace('/'+font,'data:font/woff2;base64,'+readFileSync(path.join(assets,font),'base64'));
  return `<!doctype html><html lang="en"><meta charset="utf-8"><style>${styles}</style>
    <body data-ra-workspace="coaching"><main class="portal-page">${view.outerHTML}</main></body></html>`;
}

function mockStaff(){
  const protein={nutrient_key:'protein_g',source:'coach',goal:90,goal_type:'target'};
  const water={nutrient_key:'water_g',source:'program',goal:2000,goal_type:'minimum'};
  const measured=(target,amounts)=>({...target,measured_days:amounts.length,
    below_days:amounts.filter(amount=>amount<target.goal).length,
    days:amounts.map((amount,i)=>({date:'2035-03-'+(11+i),amount}))});
  const person=(id,first_name,nutrients)=>({
    contact_id:'00000000-0000-4000-8000-00000000000'+id,first_name,last_name:'Testgarden',
    signals:{start_date:'2035-03-07',end_date:'2035-03-13',logged_days:3,nutrients}
  });
  const data=[
    person(1,'Rowan',[measured(protein,[70,65,100]),measured(water,[2200,2000])]),
    person(2,'Parker',[measured(protein,[90,95]),measured(water,[900,2300])])
  ];
  window.calls=[];
  window.opened=[];
  window.canReview=false;
  window.RA_PORTAL={
    hasPermission:key=>key==='health.private.view'?window.canReview:['crm.view','coaching.view'].includes(key),
    createAuthenticatedTaskGuard(){
      let epoch=0;
      return {begin:()=>({taskEpoch:++epoch,session:{userId:'coach'}}),
        current:task=>task?.taskEpoch===epoch,cancel:()=>epoch++};
    },
    openContact:id=>window.opened.push(id),
    authClient:{
      async rpc(name){
        window.calls.push(name);
        if(name!=='coach_work_nutrition_signals')throw Error('Unexpected RPC '+name);
        if(window.delay)await new Promise(resolve=>{window.release=resolve;});
        return {data:structuredClone(data)};
      }
    }
  };
  window.emit=type=>document.dispatchEvent(new Event('ra:'+type));
}

test('Work Desk shows scoped nutrition signals on demand and discards revoked reads',async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const html=workDesk();
  for(const width of [390,1440]){
    await t.test(width+' px',async t=>{
      const page=await browser.newPage({viewport:{width,height:width===390?844:960},locale:'en-US'});
      t.after(()=>page.close());
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.route('**/*',route=>route.abort());
      await page.setContent(html);
      await page.evaluate(mockStaff);
      await page.addScriptTag({path:path.join(repo,'portal/portal-coach-meals.js')});
      const signals=page.locator('#work-nutrition-signals');
      const summary=signals.locator(':scope > summary');
      await page.evaluate(()=>window.emit('permissions-loaded'));
      assert.equal(await signals.isVisible(),false);
      await page.evaluate(()=>{window.canReview=true;window.emit('permissions-loaded');});
      await summary.waitFor();
      assert.match(await summary.innerText(),/Nutrition signals/i);
      assert.deepEqual(await page.evaluate(()=>window.calls),[]);
      await summary.click();
      const rows=signals.locator('.work-item');
      const protein=rows.filter({hasText:'Rowan Testgarden'});
      const water=rows.filter({hasText:'Parker Testgarden'});
      await protein.waitFor();
      await water.waitFor();
      assert.equal(await rows.count(),2);
      assert.match(await protein.innerText(),/Protein\s*Logged below the current target on 2 of 3 measured days/);
      assert.match(await protein.innerText(),/Current coach target · 90 g/);
      assert.doesNotMatch(await protein.innerText(),/water|hydration/i);
      assert.match(await water.innerText(),/Water\s*Logged below the current minimum on 1 of 2 measured days/);
      assert.match(await water.innerText(),/Current program minimum · 2,000 g/);
      assert.doesNotMatch(await water.innerText(),/protein/i);
      await protein.getByText('Daily totals').click();
      await water.getByText('Daily totals').click();
      assert.match(await protein.innerText(),/2035-03-12 · 65 g/);
      assert.match(await water.innerText(),/2035-03-11 · 900 g/);
      assert.doesNotMatch(await water.locator('.work-due').innerText(),/2035-03-13/);
      assert.equal(await page.locator('#work-desk-list').textContent(),'');
      assert.deepEqual(await page.evaluate(()=>window.calls),['coach_work_nutrition_signals']);
      assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll(
        'html,.work-desk-panel,#work-nutrition-signals,.work-item,.work-actions'
      )].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth,el.clientWidth])),[]);
      if(proof)await page.screenshot({path:path.join(proof,width+'-signals.png'),fullPage:true});
      await water.getByRole('button',{name:'Open Contact'}).click();
      assert.deepEqual(await page.evaluate(()=>window.opened),['00000000-0000-4000-8000-000000000002']);
      assert.equal(await rows.count(),0);

      // Refreshing permissions must also discard a currently visible result.
      await summary.press('Enter');
      await protein.waitFor();
      await page.evaluate(()=>window.emit('permissions-refresh'));
      assert.equal(await signals.isVisible(),false);
      assert.equal(await rows.count(),0);
      await page.locator('#work-tab-team').click();
      assert.equal(await signals.isVisible(),false);

      // An earlier scoped request can resolve after the coach loses access.
      await page.evaluate(()=>{window.delay=true;window.emit('permissions-loaded');});
      await summary.click();
      await page.waitForFunction(()=>Boolean(window.release));
      await page.evaluate(()=>{
        window.emit('permissions-refresh');
        window.canReview=false;
        window.emit('permissions-loaded');
        window.release();
      });
      assert.equal(await signals.isVisible(),false);
      assert.doesNotMatch(await page.locator('body').textContent(),/Testgarden/);
      assert.deepEqual(errors,[]);
    });
  }
});
