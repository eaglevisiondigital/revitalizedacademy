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
async function portal(t,{fixture,role='owner',authorized=true,held=true,example=false}={}) {
  const url=example?'https://deploy-preview-459--revitalizedacademy.netlify.app/portal/?matrix=example':'http://localhost:4455/';
  const {window:w}=new JSDOM('<section id="vitality-assessments-panel"></section>',{runScripts:'outside-only',url});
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
    document:fixture || {scores,stage:'',q92:'',q123:'',body:'<textarea>Private text</textarea>'.repeat(4),
      plan:Array.from({length:40},(_,i)=>'Day '+(i+1)+': walk').join('\n')}};
  w.RA_PORTAL={
    currentStaffRole:()=>role,captureStaffSession:()=>({userId:'test'}),hasPermission:()=>true,
    createAuthenticatedTaskGuard:()=>{let active=0;return {current:i=>active===i,begin:()=>++active,cancel:()=>++active};},
    authClient:{rpc(name,args){
      assert.equal(name,'roadmap_saved_case');
      calls.push(args);
      if(args.p_action==='save') {
        draft.document={...draft.document,...args.p_payload.fields};
        draft.version++;
        draft.review_revision++;
      }
      const data={authorize:{authorized},list:[row],read:draft,save:{saved:true,member_release:'held'}}[args.p_action];
      return {abortSignal:async()=>({data})};
    }}
  };
  if(example){
    Object.assign(w.RVA_ENV,{environment:'staging',paymentMode:'synthetic'});
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    w.RA_PORTAL.currentUserId=()=> 'test';
    w.RA_PORTAL.isStaffSessionCurrent=s=>s.userId==='test';
    w.RA_PORTAL.authClient.auth={getUser:async()=>({data:{user:{id:'test',email:'fixture@example.invalid'}}})};
  }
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
test('a second permissions event cannot cancel the pending Founder list or case read',async t=>{
  const p=await portal(t);
  const refresh=()=>p.doc.dispatchEvent(new p.w.Event('ra:permissions-loaded'));
  p.launch.click();
  refresh();
  await settle();
  const choice=p.doc.querySelector('[data-founder-queue] button');
  assert.ok(choice,'Authorized queue must finish rendering');
  choice.click();
  refresh();
  await settle();
  assert.ok(p.doc.querySelector('[data-v4-body]'),'Authorized version must finish rendering');
  p.doc.dispatchEvent(new p.w.Event('ra:staff-access-reset'));
  assert.ok(p.launch.hidden);
  assert.equal(p.doc.querySelector('.roadmap-dialog,[data-founder-queue]'),null);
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

const {execFileSync}=require('node:child_process');
const fixture=JSON.parse(execFileSync('python3',['-B',path.join(__dirname,'founder_review_fixture.py')]));
function fill(input,text) {
  input.value=text;
  input.dispatchEvent(new input.ownerDocument.defaultView.Event('input',{bubbles:true}));
}
test('TEST tabs and inline preview share edits and submit one held version without changing answers',async t=>{
  const p=await portal(t,{fixture});
  await p.open();
  const doc=p.doc;
  const form=doc.querySelector('[data-v4-flags]');
  const root=form.querySelector('[data-v4-edit]');
  assert.equal(root.querySelectorAll('[role=tab]').length,14);
  assert.equal(root.querySelectorAll('[role=tabpanel]:not([hidden])').length,1);
  const tab=key=>root.querySelector('[data-v4-edit-tab="'+key+'"]');
  const field=key=>root.querySelector('[data-v4-edit-panel="'+key+'"] textarea');
  const events=key=>new p.w.KeyboardEvent('keydown',{key});
  tab('overview').dispatchEvent(events('ArrowRight'));
  assert.equal(doc.activeElement,tab('cellular_hydration'));
  tab('cellular_hydration').dispatchEvent(events('End'));
  assert.equal(doc.activeElement,tab('recommendations'));
  tab('recommendations').dispatchEvent(events('Home'));
  assert.equal(doc.activeElement,tab('overview'));
  assert.equal(root.querySelectorAll('[data-v4-edit-panel=recommendations] textarea').length,12);
  assert.equal(doc.querySelectorAll('[data-v4-answers] textarea,[data-v4-evidence] textarea').length,0);
  assert.equal(doc.querySelectorAll('[data-v4-inline=recommendations]').length,12);
  const inline=doc.querySelector('[data-v4-inline=overview]');
  assert(inline.parentNode.hidden);
  doc.querySelector('.v4-inline-tools button').click();
  assert(!inline.parentNode.hidden);
  const summary=inline.value+' Use the shady path.';
  const finding=field('cellular_hydration').value+' The bottle stays in the kitchen.';
  const recommendations=field('recommendations').value+' Take a break in the shade.';
  const expected=fixture.body.replace(inline.value,summary)
    .replace(field('cellular_hydration').value,finding)
    .replace(field('recommendations').value,recommendations);
  fill(inline,summary);
  assert.equal(field('overview').value,summary);
  tab('cellular_hydration').click();
  fill(field('cellular_hydration'),finding);
  assert.equal(doc.querySelector('[data-v4-inline=cellular_hydration]').value,finding);
  tab('recommendations').click();
  fill(field('recommendations'),recommendations);
  assert.equal(root.querySelectorAll('.v4-draft:not([hidden])').length,3);
  fill(form.querySelector('input[required]'),'Synthetic revision');
  form.requestSubmit();
  await settle();
  const writes=p.calls.filter(call=>call.p_action==='save');
  assert.equal(writes.length,1);
  const payload=writes[0].p_payload;
  assert.deepEqual(Object.keys(payload.fields),['body']);
  assert(payload.fields.body===expected);
  assert.equal(payload.expected_version,1);
  assert.equal(payload.expected_review_revision,1);
  assert.equal(payload.reason,'Synthetic revision');
  assert.deepEqual(p.calls.map(c=>c.p_action),['authorize','list','read','save','read']);
  assert(doc.querySelector('pre[data-v4-body]').textContent===expected);
  assert(doc.querySelector('pre[data-v4-plan]').textContent===fixture.plan);
  assert.equal(doc.querySelectorAll('[data-v4-answers]').length,12);
  p.doc.dispatchEvent(new p.w.Event('ra:staff-access-reset'));
  assert(!doc.querySelector('.roadmap-dialog, [data-v4-edit], [data-v4-inline]'));
});
test('invalid steps, new private headings and mixed score edits cannot save',async t=>{
  const p=await portal(t,{fixture});
  await p.open();
  const form=p.doc.querySelector('[data-v4-flags]');
  const steps=form.querySelector('[data-v4-edit-panel=recommendations] textarea');
  fill(form.querySelector('input[required]'),'Synthetic revision');
  for(const invalid of ['','1. A\n2. B\n3. C\n4. D','1. A\n3. B','1. A\n2. A','1. <img>']) {
    fill(steps,invalid);
    form.requestSubmit();
    assert.equal(steps.getAttribute('aria-invalid'),'true');
    assert.equal(p.doc.activeElement,steps);
  }
  fill(steps,'1. Check the garden.');
  const overview=form.querySelector('[data-v4-edit-panel=overview] textarea');
  fill(overview,'Source answers | Whole Person snapshot\nTest');
  form.requestSubmit();
  assert.equal(p.doc.activeElement,overview);
  fill(overview,'A short walk.');
  const score=p.doc.querySelector('[data-numeric-editor] input');
  fill(score,'41');
  form.requestSubmit();
  assert.match(form.textContent,/Save numerical corrections or revert/);
  assert.deepEqual(p.calls.map(c=>c.p_action),['authorize','list','read']);
});
test('MK11 chart uses saved values by name, and all Driver cards have optional source lists',async t=>{
  const p=await portal(t,{fixture});
  await p.open();
  const doc=p.doc;
  assert.deepEqual([...doc.querySelectorAll('[data-v4-principle]')].map(el=>el.dataset.v4Principle),
    ['Cellular Hydration','Cellular Detoxification','Cellular Nourishment','Cellular Regeneration']);
  assert.doesNotMatch(doc.querySelector('[data-v4-panel=overview]').textContent,/Wise Budgeting is a separate planning score/);
  const sections=[...doc.querySelectorAll('[data-v4-segment]')];
  assert.equal(sections.length,12);
  assert.equal(sections.at(-1).dataset.v4Segment,'wise_budgeting');
  assert.equal(sections.at(-1).querySelectorAll('path')[1].getAttribute('fill'),'rgb(206,55,45)');
  assert.equal(doc.querySelector('[data-v4-overall]').textContent,String(fixture.scores['Overall Health Score']));
  for(const button of doc.querySelectorAll('[data-v4-score]')) {
    const key=button.dataset.v4Score;
    button.click();
    const card=doc.querySelector('[data-v4-driver="'+key+'"]');
    assert(card.open);
    const title=card.querySelector('summary span').textContent;
    assert.equal(button.querySelector('strong').textContent,String(fixture.scores[title]));
    const answers=card.querySelector('[data-v4-answers]');
    assert(!answers.open);
    answers.querySelector('summary').click();
    assert(answers.open);
    assert.deepEqual([...answers.querySelectorAll('p')].slice(1).map(x=>x.textContent),
      [...doc.querySelectorAll('[data-v4-evidence="'+key+'"] p')].map(x=>x.textContent));
    answers.querySelector('summary').click();
    assert(!answers.open);
  }
});

test('preview attachment requires TEST, carries MK11 art and real website sections, and keeps outside scripts out',t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'rva-mk11-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const attach=require('../scripts/staging/founder-queue/attach.cjs');
  const runtime=path.join(dir,'runtime-config.js');
  fs.writeFileSync(runtime,'window.RVA_PUBLIC_CONFIG = {"environment":"production"};');
  assert.throws(()=>attach(dir),/isolated TEST/);
  fs.writeFileSync(runtime,'window.RVA_PUBLIC_CONFIG = {"environment":"staging","supabaseUrl":"https://ferlxtisjxdvkjkgkqiy.supabase.co","paymentMode":"synthetic"};');
  fs.mkdirSync(path.join(dir,'portal'));
  fs.writeFileSync(path.join(dir,'portal/index.html'),read('portal/index.html'));
  attach(dir);
  const generated=file=>fs.readFileSync(path.join(dir,file),'utf8');
  assert(generated('portal/v3-founder-review/founder.js')===script);
  assert.equal(generated('portal/index.html').split('/portal/v3-founder-review/founder.js').length,2);
  for(const route of ['plans','enroll']){
    const markup=generated('pricing/'+route+'/index.html');
    assert.doesNotMatch(markup,/<form|https?:|\/pay\/|<iframe|\$\s*89\b/i);
    const {window}=new JSDOM(markup,{runScripts:'outside-only',url:'http://localhost:4455/pricing/'+route+'/'});
    t.after(()=>window.close());
    const doc=window.document;
    for(const el of doc.querySelectorAll('script[src],link[href]')){
      const name=new URL(el.src||el.href).pathname.slice(1);
      if(name==='js/environment.js')continue; // present in the full TEST build
      assert(fs.existsSync(path.join(dir,name)),name);
      if(name.startsWith('js/enrollment')) window.eval(generated(name));
    }
    const fields=route==='plans'?['#holistic-foundations .ra85-left','#holistic-foundations .ra85-detail','#compare .ra85-compare-row']:
      ['.ra-program-choice','[data-ra93-plan="holistic-foundations"]'];
    for(const selector of fields){
      const text=doc.querySelector(selector).textContent;
      assert.match(text,/\$99 a month with a 3-month minimum.*\$267 for the first three months/);
    }
    if(route==='enroll'){
      assert.equal(doc.getElementById('holistic-billing-tier-field').hidden,false);
      assert.match(doc.getElementById('holistic-billing-tier').textContent,/\$99 a month\s*\$267 for the first 3 months/);
      doc.querySelector('.ra-program-help a').click();
      assert.equal(doc.getElementById('ra93-program-comparison').getAttribute('aria-hidden'),'false');
    }
  }
  const order=['energized','refined','athletic','organized'];
  const names=['Cellular Hydration','Cellular Detoxification','Cellular Nourishment','Cellular Regeneration'];
  for(const page of ['home','webinar','families']) {
    const html=generated('matrix/'+page+'/index.html');
    assert.doesNotMatch(html,/https?:|<iframe|<form/i);
    const {window:w}=new JSDOM(html,{runScripts:'outside-only',url:'http://localhost:4455/'});
    t.after(()=>w.close());
    const doc=w.document;
    const elements=selector=>[...doc.querySelectorAll(selector)];
    const keys=elements(page==='families'?'.mk11-principle':'.mk11-key button');
    assert.equal(keys.length,4);
    keys.forEach((key,i)=>assert(key.textContent.includes(names[i])));
    for(const image of elements('img')) assert(fs.existsSync(path.join(dir,image.getAttribute('src'))));
    if(page==='families') continue;
    w.eval(generated('js/app.js'));
    const arcs=elements('.mk11-zones path');
    assert.deepEqual(arcs.map(item=>item.dataset.matrixTarget),order);
    assert.deepEqual(keys.map(item=>item.dataset.matrixTarget),order);
    for(const [i,arc] of arcs.entries()) {
      assert.equal(arc.getAttribute('transform'),'rotate('+i*90+' 500 500)');
      arc.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter'}));
      assert.equal(doc.querySelector('#matrix-focus-title').textContent.toLowerCase(),order[i]);
      assert.equal(doc.querySelectorAll('.matrix-focus-accordion').length,3);
      doc.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));
      assert.equal(doc.querySelector('#matrix-modal').getAttribute('aria-hidden'),'true');
    }
  }
});

test('the owner chart example shows fictional scores without opening a case or enabling the queue',async t=>{
  const opts={example:true,authorized:false};
  const coach=await portal(t,{...opts,role:'coach'});
  assert(!coach.doc.querySelector('[data-example-chart]'));
  const p=await portal(t,opts);
  const chart=p.doc.querySelector('[data-example-chart]');
  assert(chart && p.launch.hidden);
  assert.equal(chart.querySelectorAll('[data-v4-segment]').length,12);
  assert.match(chart.textContent,/Fictional scores/);
  assert(!p.doc.querySelector('[data-v4-edit],[data-canonical-workflow],[data-founder-queue]'));
  chart.querySelector('[data-v4-score="wise_budgeting"]').click();
  assert.match(chart.querySelector('[role=status]').textContent,/Wise Budgeting · 12 out of 100/);
  assert.deepEqual(p.calls.map(x=>x.p_action),['authorize']);
  p.doc.dispatchEvent(new p.w.Event('ra:staff-access-reset'));
  assert(!p.doc.querySelector('[data-example-chart]'));
});
