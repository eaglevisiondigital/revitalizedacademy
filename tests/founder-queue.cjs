'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { compose } = require('../scripts/founder-queue.cjs');
const read = file => fs.readFileSync(path.join(__dirname, '..', file),'utf8');
const source = read('scripts/staging/founder-queue/founder.source');
const script = compose(source,{preview:true});

test('the pinned TEST queue excludes external transports and fails on drift',()=>{
  assert.throws(()=>compose(source+' ',{preview:true}));
  assert.throws(()=>compose(source));
  assert.doesNotMatch(script,/https:\/\/|@revitalizedacademy|\/founder-review\/v4|\.netlify\/functions|service_role/);
  assert.equal(script.split("launch=button('Founder Roadmap review'").length,2);
});

const settle = () => new Promise(resolve=>setImmediate(resolve));
async function portal(t,{role='owner',authorized=true,held=true,planIntro=''}={}) {
  const {window:w}=new JSDOM('<section id="vitality-assessments-panel"></section>',{runScripts:'outside-only',url:'http://localhost:4455/'});
  t.after(()=>w.close());
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.AbortSignal=AbortSignal;
  w.AbortController=AbortController;
  w.RVA_ENV={environment:'local',projectRef:'ferlxtisjxdvkjkgkqiy',allowedOrigins:[w.location.origin]};
  for (const name of ['vitality-roadmap-view','v3-numeric-review'])w.eval(read('portal/v3-founder-review/'+name+'.js'));
  const calls=[];
  const scores=Object.fromEntries(['Overall Health Score','Cellular Hydration','Systemic Detoxification','Electrobiology Regulation',
    'The Living Diet','Functional Training','Holistic Recovery','G.I. Renovation','Hormonal Balancing','Neural Repatterning',
    'Momentum Regimens','Mentality Realignment','Wise Budgeting'].map((label,i)=>[label,15+i]));
  const row={label:'Sample V4.0',report_id:'sample',allow_drafts:true,canonical_binding:{backend_family:'saved-v4',base_document_hash:'base'}};
  const draft={...row,member_release:held?'held':'sent',document_hash:'base',version:1,review_revision:1,
    expires_at:new Date(Date.now()+60000).toISOString(),title:row.label,seat:'Test founder 1',proof:true,approvals:[],history:[],
    document:{scores,stage:'',q92:'',q123:'',body:'<textarea>Private text</textarea>'.repeat(4),
      plan:planIntro+Array.from({length:40},(_,i)=>'Day '+(i+1)+': walk').join('\n')}};
  let active=0;
  w.RA_PORTAL={
    currentStaffRole:()=>role,captureStaffSession:()=>({userId:'test'}),hasPermission:()=>true,
    createAuthenticatedTaskGuard:()=>({current:i=>active===i,begin:()=>++active,cancel:()=>++active}),
    authClient:{rpc(name,args){
      assert.equal(name,'roadmap_saved_case');
      calls.push(args);
      const data={authorize:{authorized},list:[row],read:draft}[args.p_action];
      return {abortSignal:async()=>({data})};
    }}
  };
  w.eval(script);
  await settle();
  const doc=w.document,launch=doc.querySelector('[data-roadmap-founder]');
  return {w,doc,calls,launch,async open(){
    launch.click();
    await settle();
    doc.querySelector('[data-founder-queue] button').click();
    await settle();
  }};
}
test('owner and report grant are both required',async t=>{
  const staff=await portal(t,{role:'coach'});
  assert(staff.launch.hidden);
  assert.equal(staff.calls.length,0);
  assert((await portal(t,{authorized:false})).launch.hidden);
  const denied=await portal(t,{held:false});
  await denied.open();
  assert(!denied.doc.querySelector('.roadmap-dialog'));
});
test('existing queue controls render held data and clear on staff reset',async t=>{
  const p=await portal(t);
  await p.open();
  assert.equal(p.doc.querySelectorAll('[data-founder-queue]').length,1);
  assert.equal(p.doc.querySelectorAll('[data-numeric-editor] input[type=number]').length,13);
  assert.equal(p.doc.querySelector('[data-v4-plan]').textContent.split('\n').length,40);
  assert.equal(p.doc.querySelector('[data-v4-body]').children.length,0);
  assert.match(p.doc.querySelector('[data-v4-body]').textContent,/Private text/);
  assert(p.doc.querySelector('[data-canonical-workflow] button').disabled);
  assert.deepEqual(p.calls.map(x=>x.p_action),['authorize','list','read']);
  p.doc.dispatchEvent(new p.w.Event('ra:staff-access-reset'));
  assert(p.launch.hidden);
  assert(!p.doc.querySelector('.roadmap-dialog,[data-founder-queue]'));
});

test('old saved plan loses the regimen in the viewer and plain text without changing the private version',async t=>{
  const planIntro = ['END GOAL','Original goal','P.A.T.H.S | DAILY REGIMEN',
    'P | Prayer: TEST OLD ROW','A | Affirmations: TEST OLD ROW','T | Training: TEST OLD ROW',
    'H | Healthy foods: TEST OLD ROW','S | Supplements: TEST OLD ROW','S | Sleep: TEST OLD ROW',
    'Daily tracker: Original tracker',''].join('\n\n');
  const p=await portal(t,{planIntro});
  await p.open();
  for(const selector of ['[data-v4-panel="plan"]','[data-v4-plan]']) {
    const text=p.doc.querySelector(selector).textContent;
    assert.doesNotMatch(text,/P.A.T.H.S|REGIMEN|TEST OLD ROW/);
    assert.match(text,/Original goal/);
    assert.match(text,/Original tracker/);
    assert.match(text,/Day 40/);
  }
  assert.equal(p.doc.querySelectorAll('[data-v4-day]').length,40);
  assert([...p.doc.querySelectorAll('textarea')].some(field=>field.value.startsWith(planIntro)));
  assert.deepEqual(p.calls.map(x=>x.p_action),['authorize','list','read']);
});
