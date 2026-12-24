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
async function portal(t,{role='owner',authorized=true,held=true,format}={}) {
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
      plan:Array.from({length:40},(_,i)=>'Day '+(i+1)+': walk').join('\n')}};
  if(format) {
    draft.version=draft.review_revision=2;
    draft.history=[{version:1,state:'original',seat:draft.seat,reason:'Sample original',created_at:'2026-01-01'}];
    const cards=Object.keys(scores).slice(1).reverse().map((label,i)=>[
      label+' | 99'+(i===0?' | separate planning score':''),
      ...(format==='earlier'?['Your answers: example '+label,'Our focus: sample action','How we review: follow-up']:
        ['What your answers suggest','Example '+label,'Why this matters','Sample reason',
         "Coach's recommendations",'1. Sample action','How we review','Sample follow-up'])
    ].join('\n'));
    draft.document.body=['YOUR ROADMAP','Sample introduction.','STRENGTHS','Sample strength.',
      'YOUR HEALTH SCORE','Overall Health Score: 99 / 100','HEALTH SPECTRUM STAGE','Sample stage.',
      'HOW YOUR DRIVERS WORK TOGETHER','Sample link.','THE TWELVE DRIVERS | personal coaching detail',
      ...cards,'FOUNDER-ONLY REVIEW NOTES | example','Sample notes.',
      ...(format==='current'?Object.keys(scores).slice(1).map(name=>'Source answers | '+name+'\nExample · <img>'):[])].join('\n\n');
    draft.document.plan=['END GOAL','Sample goal.','P.A.T.H.S | DAILY REGIMEN','Daily tracker: example.',
      ...Array.from({length:4},(_,i)=>['DAYS '+(i*10+1)+'–'+(i*10+10)+' | PHASE '+(i+1),'Phase description '+(i+1),
       ...Array.from({length:10},(_,j)=>'Day '+(i*10+j+1)+': '+(j===9?(i===3?'END GOAL ':'MILESTONE '):'')+'Read item '+(i*10+j+1))].join('\n')),
      'COACH REVIEW','Final notes.'].join('\n');
  }
  let active=0;
  w.RA_PORTAL={
    currentStaffRole:()=>role,captureStaffSession:()=>({userId:'test'}),hasPermission:()=>true,
    createAuthenticatedTaskGuard:()=>({current:i=>active===i,begin:()=>++active,cancel:()=>++active}),
    authClient:{rpc(name,args){
      assert.equal(name,'roadmap_saved_case');
      calls.push(args);
      const data={authorize:{authorized},list:[row],read:draft,version:{...draft,version:1,document:{...draft.document,scores:{...scores,'Overall Health Score':0}}}}[args.p_action];
      return {abortSignal:async()=>({data})};
    }}
  };
  w.eval(script);
  await settle();
  const doc=w.document,launch=doc.querySelector('[data-roadmap-founder]');
  return {w,doc,calls,launch,draft,async open(){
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
  assert(!p.doc.querySelector('[data-v4-viewer] textarea'));
  assert.match(p.doc.querySelector('[data-v4-driver]').textContent,/full Roadmap/);
  assert(p.doc.querySelector('[data-canonical-workflow] button').disabled);
  assert.deepEqual(p.calls.map(x=>x.p_action),['authorize','list','read']);
  p.doc.dispatchEvent(new p.w.Event('ra:staff-access-reset'));
  assert(p.launch.hidden);
  assert(!p.doc.querySelector('.roadmap-dialog,[data-founder-queue]'));
});


for(const format of ['earlier','current'])test(format+' headings, saved scores and exact source text',async t=>{
  const {doc,open,draft,calls}=await portal(t,{format});
  await open();
  const read=sel=>doc.querySelector(sel);
  assert.equal(read('pre[data-v4-body]').textContent,draft.document.body);
  assert.equal(read('pre[data-v4-plan]').textContent,draft.document.plan);
  assert.equal(read('[data-v4-overall]').textContent,'15');
  assert.equal(read('[data-v4-tab="overview"]').getAttribute('aria-selected'),'true');
  assert.match(read('[data-v4-panel="overview"]').textContent,/Sample introduction\..*Scores by Driver.*Sample strength\..*Sample notes/);
  assert.match(read('[data-v4-flags]').textContent,/Check the order of the three or four priorities\./);
  assert.match(read('[data-v4-flags]').textContent,/92\. Are your bowel movements consistent/);
  assert.match(read('[data-v4-flags]').textContent,/123\. How easy is it for you to mentally and physically relax/);
  assert.equal(doc.querySelectorAll('[data-v4-segment]').length,12);
  assert.equal(doc.querySelectorAll('[data-v4-driver]').length,12);
  const targets=doc.querySelectorAll('[data-v4-radial] button[data-v4-score]');
  assert.equal(targets.length,12);
  for(const target of targets) {
    target.click();
    const card=read('[data-v4-driver="'+target.dataset.v4Score+'"]');
    const label=card.querySelector('summary span').textContent;
    assert.equal(card.open,true);
    assert.equal(read('[data-v4-panel="drivers"]').hidden,false);
    assert.equal(doc.activeElement,card.querySelector('summary'));
    assert.equal(card.querySelector('[data-v4-driver-score]').textContent,String(draft.document.scores[label]));
    assert.equal(target.querySelector('strong').textContent,String(draft.document.scores[label]));
    assert(card.textContent.includes('xample '+label));
    assert.equal(card.querySelectorAll('h4').length,format==='current'?4:3);
    assert(!card.textContent.includes('Sample notes'));
    if(format==='current') {
      card.querySelector('button').click();
      const evidence=read('[data-v4-evidence="'+target.dataset.v4Score+'"]');
      assert(evidence.open);
      assert.equal(evidence.querySelector('p').textContent,'Example · <img>');
      assert.equal(evidence.querySelector('img'),null);
      assert.equal(doc.activeElement,evidence.querySelector('summary'));
      evidence.querySelector('button').click();
      assert.equal(doc.activeElement,card.querySelector('summary'));
    } else assert(!read('[data-v4-evidence]'));
    read('[data-v4-tab="overview"]').click();
  }
  assert.deepEqual(calls.map(x=>x.p_action),['authorize','list','read']);
});

test('keyboard tabs, four phases and forty local review marks never write',async t=>{
  const {w,doc,open,calls}=await portal(t,{format:'current'});
  await open();
  const read=sel=>doc.querySelector(sel);
  const overview=read('[data-v4-tab="overview"]');
  overview.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft'}));
  const plan=read('[data-v4-tab="plan"]');
  assert.equal(doc.activeElement,plan);
  assert.equal(plan.getAttribute('aria-selected'),'true');
  assert.equal(overview.tabIndex,-1);
  assert.equal(read('[data-v4-panel="plan"]').hidden,false);
  assert.match(read('[data-v4-panel="plan"]').textContent,/Final notes/);
  const phases=doc.querySelectorAll('[data-v4-phase]');
  assert.equal(phases.length,4);
  phases.forEach((phase,i)=>{
    assert.equal(phase.querySelectorAll('[data-v4-day]').length,10);
    assert(phase.textContent.includes('Phase description '+(i+1)));
  });
  for(let day=1;day<=40;day++) {
    const row=read('[data-v4-day="'+day+'"]');
    assert(row.textContent.includes('Read item '+day));
    read('[data-v4-track="'+day+'"]').click();
    assert.equal(read('[data-v4-progress]').textContent,day+' of 40 days reviewed');
  }
  plan.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Home'}));
  assert.equal(doc.activeElement,overview);
  assert.equal(w.localStorage.length+w.sessionStorage.length,0);
  assert.deepEqual(calls.map(x=>x.p_action),['authorize','list','read']);
  read('.roadmap-close').click();
  assert(!read('[data-v4-viewer]'));
  await open();
  assert.equal(read('[data-v4-progress]').textContent,'0 of 40 days reviewed');
});

test('history renders its own chart, preserves tabs and fences edits',async t=>{
  const {doc,open,calls}=await portal(t,{format:'current'});
  await open();
  const read=sel=>doc.querySelector(sel);
  const preview=Array.from(doc.querySelectorAll('button')).find(b=>b.textContent==='Preview saved version 1');
  preview.click();
  await settle();
  assert.equal(read('[data-v4-overall]').textContent,'0');
  assert(read('[data-numeric-editor] input').disabled);
  assert(read('[data-v4-flags] textarea').disabled);
  assert(read('[data-canonical-workflow] button').disabled);
  read('[data-v4-tab="plan"]').click();
  assert.equal(read('[data-v4-panel="plan"]').hidden,false);
  assert.deepEqual(calls.map(x=>x.p_action),['authorize','list','read','version']);
});
