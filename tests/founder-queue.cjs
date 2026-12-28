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
const labels=['Cellular Hydration','Systemic Detoxification','Electrobiology Regulation',
  'The Living Diet','Functional Training','Holistic Recovery','G.I. Renovation','Hormonal Balancing','Neural Repatterning',
  'Momentum Regimens','Mentality Realignment','Wise Budgeting'];
async function portal(t,{role='owner',authorized=true,held=true,values=[],body='<textarea>Private text</textarea>'.repeat(4)}={}) {
  const {window:w}=new JSDOM('<section id="vitality-assessments-panel"></section>',{runScripts:'outside-only',url:'http://localhost:4455/'});
  t.after(()=>w.close());
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.AbortSignal=AbortSignal;
  w.AbortController=AbortController;
  w.RVA_ENV={environment:'local',projectRef:'ferlxtisjxdvkjkgkqiy',allowedOrigins:[w.location.origin]};
  for (const name of ['vitality-roadmap-view','v3-numeric-review'])w.eval(read('portal/v3-founder-review/'+name+'.js'));
  const calls=[];
  const scores=Object.fromEntries(['Overall Health Score',...labels].map((label,i)=>[label,values[i]??15+i]));
  const row={label:'Sample V4.0',report_id:'sample',allow_drafts:true,canonical_binding:{backend_family:'saved-v4',base_document_hash:'base'}};
  const draft={...row,member_release:held?'held':'sent',document_hash:'base',version:1,review_revision:1,
    expires_at:new Date(Date.now()+60000).toISOString(),title:row.label,seat:'Test founder 1',proof:true,approvals:[],history:[],
    document:{scores,stage:'',q92:'',q123:'',body,
      plan:Array.from({length:40},(_,i)=>'Day '+(i+1)+': walk').join('\n')}};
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
test('the 12 independent disclosures keep all 144 source rows in place and leave the saved version alone',async t=>{
  const notice='Founder review only · Submitted questionnaire';
  const rows=labels.map(label=>Array.from({length:12},(_,i)=>label+' question '+i+' · <b>Value '+i+'</b>'));
  rows[3].splice(11,0,'Related answers used in this review');
  const body=[
    ...labels.map((label,i)=>[label+' | '+(16+i),'How we review','Review the week.','Your answers',notice,...rows[i]].join('\n')),
    'FOUNDER-ONLY REVIEW NOTES',
    ...labels.map((label,i)=>['Source answers | '+label,...rows[i]].join('\n'))
  ].join('\n\n');
  const p=await portal(t,{body});
  await p.open();
  const doc=p.doc;
  doc.querySelector('[data-v4-tab="drivers"]').click();
  const groups=[...doc.querySelectorAll('details[data-v4-answers]')];
  assert.equal(groups.length,12);
  const opened=()=>groups.filter(group=>group.open);
  assert.equal(opened().length,0);
  for(const [i,label] of labels.entries()){
    const group=groups[i],card=group.parentElement,key=card.dataset.v4Driver;
    card.querySelector('summary').click();
    assert.equal(card.querySelector('summary span').textContent,label);
    assert.equal(group.dataset.v4Answers,key);
    assert.equal(group.open,false);
    assert.match(card.querySelector('h4 + p').textContent,/Review the week/);
    assert(![...card.querySelectorAll(':scope > p')].some(row=>row.textContent.includes('question ')));
    const toggle=group.querySelector('summary');
    assert.equal(toggle.getAttribute('aria-label'),'Source answers · '+label);
    toggle.click();
    assert.deepEqual(opened(),[group]);
    assert.equal(group.querySelectorAll('p > *').length,0);
    const texts=node=>[...node.querySelectorAll('p')].map(row=>row.textContent);
    assert.deepEqual(texts(group),[notice,...rows[i]]);
    const overview=doc.querySelector('[data-v4-evidence="'+key+'"]');
    assert.equal(overview.open,false);
    assert.deepEqual(texts(overview),rows[i]);
    toggle.click();
    assert.equal(opened().length,0);
    assert.equal(card.open,true);
    assert.deepEqual(texts(group),[notice,...rows[i]]);
  }
  const [first,second]=groups.map(group=>group.querySelector('summary'));
  first.click();
  second.click();
  assert.deepEqual(opened(),groups.slice(0,2));
  first.click();
  assert.deepEqual(opened(),[groups[1]]);
  second.click();
  assert.equal(doc.querySelector('[data-v4-body]').textContent,body);
  assert.deepEqual(p.calls.map(call=>call.p_action),['authorize','list','read']);
});
test('older versions use available Founder notes without creating empty answer controls',async t=>{
  const p=await portal(t,{body:[
    'Cellular Hydration | 16','What your answers suggest','Original text.',
    'Systemic Detoxification | 17','Our focus','Keep this visible.',
    'FOUNDER-ONLY REVIEW NOTES','Source answers | Cellular Hydration','Days · 0'
  ].join('\r\n')});
  await p.open();
  const {doc}=p;
  assert.equal(doc.querySelectorAll('[data-v4-answers]').length,1);
  const group=doc.querySelector('[data-v4-answers="cellular_hydration"]');
  assert.equal(group.open,false);
  group.querySelector('summary').click();
  assert.equal(group.querySelector('p').textContent,'Days · 0');
  assert.equal(doc.querySelector('[data-v4-driver="systemic_detoxification"] p').textContent,'Keep this visible.');
});

require('./v4-driver-chart.cjs')(portal,labels);
