'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');

const root=process.env.RVA_REVIEW_ASSET_ROOT||path.resolve(__dirname,'..');
const read=name=>readFileSync(path.join(root,'portal',name),'utf8');
const section=new JSDOM(read('index.html')).window.document.getElementById('client-nutrition-review-section').outerHTML;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const day='2026-12-21';
const saved={log_date:day,log_time:'07:05:00',bristol_type:4,note:'TEST <img src=x onerror="alert(1)">'};

async function fixture(t,meals=false){
  const w=new JSDOM(section+'<div id="meals"></div>',{runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  const d=w.document,controller=new w.AbortController();
  const calls=[];
  function send(name,detail){d.dispatchEvent(new w.CustomEvent('ra:'+name,{detail}));}
  function select(value){
    const input=d.querySelector(meals?'#coach-meal-day':'#client-nutrition-date');
    input.value=value;
    input.dispatchEvent(new w.Event('change'));
  }
  w.RA_PORTAL={
    hasPermission:key=>key==='health.private.view',
    showStatus:(node,message)=>{node.textContent=message;},
    authClient:{rpc(name,args){
      switch(name){
        case 'admin_get_client_nutrition_day':return {data:{items:[],totals:{}}};
        case 'coach_get_client_meals':return {data:{day:{date:args.p_day,items:[],totals:{}}}};
        case 'admin_get_client_nutrition_targets':return {data:[]};
        case 'admin_get_client_nutrition_trends':return {data:{series:[]}};
        case 'coach_get_bowel_day':return new Promise(resolve=>calls.push({args:{...args},resolve}));
        default:throw Error('Unexpected RPC '+name);
      }
    }}
  };
  w.eval(read('portal-nutrition-review.js'));
  const contactId='TEST-member';
  if(meals){
    w.eval(read('portal-coach-meals.js'));
    send('coach-programming-open',{action:'meals',contactId,panel:d.querySelector('#meals'),signal:controller.signal});
  }else{
    send('contact-opened',{contactId});
    d.querySelector('#client-nutrition-review-toggle').click();
  }
  select(day);
  await tick();
  const panel=()=>d.querySelector('[data-bowel-review]');
  async function toggle(){
    const node=panel();
    const toggled=new Promise(resolve=>node.addEventListener('toggle',resolve,{once:true}));
    node.querySelector('summary').click();
    await toggled;
  }
  return {d,send,calls,select,panel,toggle,controller};
}

for(const meals of [false,true]){
  test((meals?'Meals':'Nutrition Review')+' blocks late replies and reopening while staff access is unavailable',async t=>{
    const h=await fixture(t,meals);
    await h.toggle();
    h.send('staff-access-refreshing');
    h.calls[0].resolve({data:{items:[saved]}});
    h.send('staff-access-unavailable');
    h.select(day);
    h.d.querySelector('#client-nutrition-review-toggle').click();
    await tick();
    assert.equal(h.panel(),null);
    assert.doesNotMatch(h.d.body.textContent,/TEST/);
    h.send('permissions-loaded');
    if(!meals)h.d.querySelector('#client-nutrition-review-toggle').click();
    await tick();
    assert.ok(h.panel());
    assert.equal(h.calls.length,1);
  });

  test((meals?'Meals':'Nutrition Review')+' requests only the expanded client day and renders read-only text without food entries',async t=>{
    const h=await fixture(t,meals);
    assert.equal(h.calls.length,0);
    await h.toggle();
    assert.deepEqual(h.calls[0].args,{p_contact_id:'TEST-member',p_date:day});
    h.calls[0].resolve({data:{items:[saved,{log_date:day,log_time:'23:59:00',bristol_type:null,note:null}]}});
    await tick();
    const rows=h.panel().querySelectorAll('.client-nutrition-review-row');
    assert.equal(rows.length,2);
    assert.match(rows[0].textContent,/07:05 · Bristol type 4/);
    assert.equal(rows[0].querySelector('div').textContent,saved.note);
    assert.equal(rows[1].textContent,'23:59');
    assert.equal(h.panel().querySelector('img,button,input,select,textarea,a'),null);
    if(meals)h.controller.abort();
    else h.send('contact-closed');
    assert.equal(h.panel(),null);
  });
}

test('Close clears the note and reopening rechecks assignment. A denial leaves diary access intact',async t=>{
  const h=await fixture(t);
  await h.toggle();
  h.calls[0].resolve({data:{items:[saved]}});
  await tick();
  await h.toggle();
  assert.doesNotMatch(h.panel().textContent,/TEST/);
  await h.toggle();
  h.calls[1].resolve({error:{code:'42501'},data:{items:[saved]}});
  await tick();
  assert.equal(h.panel(),null);
  assert.match(h.d.querySelector('#client-nutrition-review-items').textContent,/No nutrition items/);
});

test('A stale success cannot restore private entries after a date change or permission refresh',async t=>{
  const h=await fixture(t);
  await h.toggle();
  h.select('2026-12-20');
  await tick();
  await h.toggle();
  assert.equal(h.calls[1].args.p_date,'2026-12-20');
  h.calls[1].resolve({data:{items:[]}});
  h.calls[0].resolve({data:{items:[saved]}});
  await tick();
  assert.match(h.panel().textContent,/No bowel movements logged/);
  assert.doesNotMatch(h.panel().textContent,/TEST/);
  h.select(day);
  await tick();
  await h.toggle();
  h.send('permissions-refresh');
  h.calls[2].resolve({data:{items:[saved]}});
  await tick();
  assert.equal(h.panel(),null);
});

test('A mismatched entry date or failed read never appears as a successful empty day',async t=>{
  const h=await fixture(t);
  for(const result of [{data:{items:[{...saved,log_date:'2026-12-20'}]}},{error:{message:'TEST error'}}]){
    await h.toggle();
    h.calls.at(-1).resolve(result);
    await tick();
    assert.match(h.panel().textContent,/Could not load entries/);
    assert.doesNotMatch(h.panel().textContent,/TEST|No bowel movements/);
    await h.toggle();
  }
});
