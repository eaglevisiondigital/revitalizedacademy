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
async function portal(t,{role='owner',authorized=true,held=true,planIntro='',prepare,respond}={}) {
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
  prepare?.(draft);
  let active=0;
  w.RA_PORTAL={
    currentStaffRole:()=>role,captureStaffSession:()=>({userId:'test'}),hasPermission:()=>true,
    createAuthenticatedTaskGuard:()=>({current:i=>active===i,begin:()=>++active,cancel:()=>++active}),
    authClient:{rpc(name,args){
      assert.equal(name,'roadmap_saved_case');
      calls.push(args);
      const data={authorize:{authorized},list:[row],read:draft}[args.p_action];
      return {abortSignal:async()=>respond?.(args,draft)??{data:structuredClone(data)}};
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
  const p=await portal(t,{planIntro,prepare:sectionDraft});
  await p.open();
  for(const selector of ['[data-v4-panel="plan"]','[data-v4-plan]']) {
    const text=p.doc.querySelector(selector).textContent;
    assert.doesNotMatch(text,/P.A.T.H.S|REGIMEN|TEST OLD ROW/);
    assert.match(text,/Original goal/);
    assert.match(text,/Original tracker/);
    assert.match(text,/Day 40/);
  }
  assert.equal(p.doc.querySelectorAll('[data-v4-day]').length,40);
  assert.equal(section(p.doc,'recommendations').value,p.draft.document.plan);
  assert(p.draft.document.plan.startsWith(planIntro));
  assert.deepEqual(p.calls.map(x=>x.p_action),['authorize','list','read']);
});

const driverKeys=['cellular_hydration','systemic_detoxification','electrobiology_rhythms',
  'the_living_diet','functional_training','holistic_recovery','gastrointestinal_renovation',
  'hormone_balancing','neural_repatterning','momentum_regimens','mentality_realignment','wise_budgeting'];
function sectionDraft(draft) {
  const {document:doc}=draft;
  const sections={overview:'  YOUR ROADMAP\r\n\r\nRésumé  <tag> 🥑\r\n\r\n'};
  const names=Object.keys(doc.scores).slice(1);
  driverKeys.forEach((key,i)=>{
    sections[key]=names[i]+' | '+doc.scores[names[i]]+'\r\n  First line '+i+'\r\n\tSecond line.  \r\n\r\n';
  });
  doc.body=Object.values(sections).join('')+'FOUNDER-ONLY REVIEW NOTES\r\nPrivate note.';
  sections.recommendations=doc.plan;
  draft.sections=sections;
  draft.history=[{version:1,seat:'Test founder 1',state:'original',reason:'Original',created_at:'2026-12-01'}];
}
const section=(doc,key)=>doc.querySelector('[data-v4-edit-panel="'+key+'"] textarea');
const tab=(doc,key)=>doc.querySelector('[data-v4-edit-tab="'+key+'"]');
const editor=doc=>doc.querySelector('[data-v4-editor]');
function edit(p,input,value) {
  input.value=value;
  input.dispatchEvent(new p.w.Event('input',{bubbles:true}));
}
test('all 14 tabs preserve the stored wording and whitespace, including literal markup',async t=>{
  const p=await portal(t,{prepare:sectionDraft});
  await p.open();
  const {doc,w,draft}=p;
  const tabs=editor(doc).querySelectorAll('[role=tab]');
  assert.equal(tabs.length,14);
  assert.equal(editor(doc).querySelectorAll('textarea').length,14);
  assert.equal(doc.querySelectorAll('[data-v4-flags] textarea').length,3);
  assert(!editor(doc).querySelector('tag'));
  assert.deepEqual([...tabs].map(el=>el.textContent),
    ['Overview',...Object.keys(draft.document.scores).slice(1),'Recommendations']);
  for(const [key,value] of Object.entries(draft.sections)) {
    tab(doc,key).click();
    assert.equal(tab(doc,key).getAttribute('aria-selected'),'true');
    const heading=doc.querySelector('[data-v4-driver-heading="'+key+'"]');
    assert.equal(!!heading,driverKeys.includes(key));
    const stored=(heading?.textContent||'').replaceAll('\r\n','\n')+section(doc,key).value;
    assert.equal(stored,value.replaceAll('\r\n','\n'));
    assert.equal(doc.getElementById(tab(doc,key).getAttribute('aria-controls')).hidden,false);
    assert.equal(editor(doc).querySelectorAll('[role=tabpanel]:not([hidden])').length,1);
  }
  tabs[13].dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight'}));
  assert.equal(doc.activeElement,tabs[0]);
  assert.equal(tabs[0].getAttribute('aria-selected'),'true');
  assert(editor(doc).querySelector('[type=submit]').disabled);
  assert.deepEqual(p.calls.map(call=>call.p_action),['authorize','list','read']);
});
test('only one Driver is submitted and confirmed by a fresh read with no version or approval action',async t=>{
  const key=driverKeys[6];
  const p=await portal(t,{prepare:sectionDraft,respond(args,draft){
    if(args.p_action!=='save_section')return;
    const {section,text}=args.p_payload;
    draft.document.body=draft.document.body.replace(draft.sections[section],text);
    draft.sections[section]=text;
    draft.review_revision++;
    return {data:{saved:true,member_release:'held'}};
  }});
  await p.open();
  const {doc,draft}=p;
  const before=structuredClone(draft);
  tab(doc,key).click();
  const edited=draft.sections[key].replace('Second line.','<textarea>Revised 📌</textarea>');
  edit(p,section(doc,key),section(doc,key).value.replace('Second line.','<textarea>Revised 📌</textarea>'));
  tab(doc,'overview').click();
  assert(section(doc,'overview').readOnly);
  tab(doc,key).click();
  assert.equal(section(doc,key).value,edited.slice(edited.indexOf('\n')+1).replaceAll('\r\n','\n'));
  editor(doc).querySelector('[type=submit]').click();
  await settle();
  assert.deepEqual(p.calls.map(call=>call.p_action),['authorize','list','read','save_section','read']);
  assert.deepEqual(structuredClone(p.calls[3].p_payload),{
    backend_family:'saved-v4',base_document_hash:'base',expected_version:1,expected_review_revision:1,
    section:key,text:edited});
  assert.match(editor(doc).querySelector('[data-v4-section-status]').textContent,/saved.*HELD/);
  assert.equal(tab(doc,key).getAttribute('aria-selected'),'true');
  assert.equal(doc.querySelector('[data-v4-body]').textContent,before.document.body.replace(before.sections[key],edited));
  assert.deepEqual(draft.sections,{...before.sections,[key]:edited});
  assert.deepEqual(draft.history,before.history);
  assert.deepEqual(draft.approvals,before.approvals);
  assert.equal(draft.review_revision,before.review_revision+1);
  assert.equal(draft.member_release,'held');
});
test('a section edit cannot be saved as a score, review decision or version',async t=>{
  const p=await portal(t,{prepare:sectionDraft});
  await p.open();
  const {doc}=p;
  edit(p,section(doc,'overview'),'Edited');
  const flags=doc.querySelector('[data-v4-flags]');
  edit(p,flags.querySelector('textarea'),'Review flags');
  flags.querySelector('input').value='Test reason';
  flags.querySelector('[type=submit]').click();
  editor(doc).querySelector('[type=submit]').click();
  assert.match(editor(doc).textContent,/Undo your score or review/);
  const numbers=doc.querySelector('[data-numeric-editor]');
  edit(p,numbers.querySelector('input'),'88');
  numbers.querySelector('textarea').value='Test reason';
  numbers.querySelector('[type=submit]').click();
  assert.deepEqual(p.calls.map(call=>call.p_action),['authorize','list','read']);
  editor(doc).querySelector('[data-v4-undo]').click();
  assert.equal(section(doc,'overview').value,p.draft.sections.overview.replaceAll('\r\n','\n'));
  assert(!section(doc,driverKeys[1]).readOnly);
});
test('stale section save clears private content and never retries',async t=>{
  const p=await portal(t,{prepare:sectionDraft,respond(args){
    if(args.p_action==='save_section')return {error:{code:'40001'}};
  }});
  await p.open();
  edit(p,section(p.doc,'overview'),'Edited');
  editor(p.doc).querySelector('[type=submit]').click();
  await settle();
  assert(!p.doc.querySelector('.roadmap-dialog'));
  assert.deepEqual(p.calls.map(call=>call.p_action),['authorize','list','read','save_section']);
});
test('incomplete sections fail closed without falling back to a whole-document editor',async t=>{
  const p=await portal(t,{prepare(draft){
    sectionDraft(draft);
    delete draft.sections[driverKeys[9]];
  }});
  await p.open();
  assert.match(editor(p.doc).textContent,/couldn’t verify the sections/);
  assert.equal(editor(p.doc).querySelectorAll('textarea').length,0);
  assert.equal(p.doc.querySelector('[data-v4-body]').textContent,p.draft.document.body);
  assert.equal(p.doc.querySelectorAll('[data-v4-flags] textarea').length,3);
});
test('a save receipt alone cannot confirm a change or a retained hold',async t=>{
  for(const scenario of ['unchanged','different driver','approval','history','release','stale revision','skipped revision','version']) {
    const p=await portal(t,{prepare:sectionDraft,respond(args,draft){
      if(args.p_action!=='save_section')return;
      if(scenario!=='unchanged')draft.sections.overview=args.p_payload.text;
      if(scenario!=='stale revision')draft.review_revision+=scenario==='skipped revision'?2:1;
      if(scenario==='version')draft.version++;
      if(scenario==='different driver')draft.sections[driverKeys[1]]+='Changed';
      if(scenario==='approval')draft.approvals.push('Test founder 1');
      if(scenario==='history')draft.history[0].reason='Changed';
      if(scenario==='release')draft.member_release='released';
      return {data:{saved:true,member_release:'held'}};
    }});
    await p.open();
    edit(p,section(p.doc,'overview'),'Updated');
    editor(p.doc).querySelector('[type=submit]').click();
    await settle();
    assert(!p.doc.querySelector('.roadmap-dialog'),scenario);
    assert.deepEqual(p.calls.map(call=>call.p_action),['authorize','list','read','save_section','read']);
  }
});

function modernSections(draft,eol) {
  sectionDraft(draft);
  for(const [i,key] of driverKeys.entries()) {
    const heading=draft.sections[key].split('\r\n')[0];
    draft.sections[key]=[heading,'','What your answers suggest','  First line '+i+'  ','',
      'Why this matters','Keep the tabs\there.','','Coach’s recommendations','1. Try a walk '+i+'.',
      '2. Keep a note.','','How we review','  Review '+i+' each week.  ','',
      'Your answers','Founder review only · Submitted questionnaire',
      'Source '+i+' · <textarea>Private</textarea>','Question · Keep all spacing.  '].join(eol);
  }
  draft.document.body=[draft.sections.overview,...driverKeys.map(key=>draft.sections[key]),
    'FOUNDER-ONLY REVIEW NOTES','Do not release.'].join(eol+eol);
}

for(const eol of ['\n','\r\n']) {
  test('modern Drivers preserve headings and sources when editing each fragment with '+JSON.stringify(eol),async t=>{
    const p=await portal(t,{prepare:draft=>modernSections(draft,eol),respond(args,draft){
      if(args.p_action!=='save_section')return;
      const {section,text}=args.p_payload;
      draft.document.body=draft.document.body.replace(draft.sections[section],text);
      draft.sections[section]=text;
      draft.review_revision++;
      return {data:{saved:true,member_release:'held'}};
    }});
    await p.open();
    const {doc,draft}=p;
    const key=driverKeys[3];
    const panel=id=>doc.querySelector('[data-v4-edit-panel="'+id+'"]');
    const advice=id=>panel('recommendations').querySelector('[data-v4-driver-recommendation="'+id+'"]');
    assert.equal(panel('recommendations').querySelectorAll('textarea').length,13);
    assert.equal(panel('recommendations').querySelector('[data-v4-part=recommendations]').value,draft.document.plan);
    for(const [i,id] of driverKeys.entries()) {
      const inputs=panel(id).querySelectorAll('textarea');
      assert.equal(inputs.length,2);
      assert.equal(inputs[0].value,'What your answers suggest\n  First line '+i+'  \n\nWhy this matters\nKeep the tabs\there.');
      assert.equal(inputs[1].value,'  Review '+i+' each week.  ');
      assert.equal(advice(id).value,'1. Try a walk '+i+'.\n2. Keep a note.');
      assert.equal(panel(id).querySelector('[data-v4-driver-answers] p').textContent,
        draft.sections[id].slice(draft.sections[id].indexOf('Your answers')));
      assert.equal(panel(id).querySelectorAll('[data-v4-driver-answers] textarea').length,0);
      assert.equal(panel(id).querySelector('[data-v4-driver-heading]').textContent,
        draft.sections[id].split(eol)[0]+eol+eol);
    }
    const steps=[
      [key,()=>section(doc,key),'First line 3','Changed narrative'],
      ['recommendations',()=>advice(key),'Try a walk 3.','Plan a walk.\nAdd a note.'],
      [key,()=>panel(key).querySelector('[data-v4-part=review]'),'each week','on Fridays']
    ];
    for(const [tabId,locate,old,next] of steps) {
      const before=structuredClone(draft);
      const edited=before.sections[key].replace(old,next.replaceAll('\n',eol));
      tab(doc,tabId).click();
      const input=locate();
      edit(p,input,input.value.replace(old,next));
      assert.equal(editor(doc).querySelectorAll('textarea:not([readonly])').length,1);
      editor(doc).querySelector('[type=submit]').click();
      await settle();
      assert.equal(tab(doc,tabId).getAttribute('aria-selected'),'true');
      assert.equal(p.calls.at(-2).p_action,'save_section');
      assert.deepEqual(structuredClone(p.calls.at(-2).p_payload),{
        backend_family:'saved-v4',base_document_hash:'base',expected_version:1,
        expected_review_revision:before.review_revision,section:key,text:edited
      });
      assert.deepEqual(draft.sections,{...before.sections,[key]:edited});
      assert.equal(draft.document.body,before.document.body.replace(before.sections[key],edited));
      assert.deepEqual(draft.history,before.history);
      assert.deepEqual(draft.approvals,before.approvals);
      assert.equal(draft.member_release,'held');
      assert.equal(draft.document.plan,before.document.plan);
      assert.equal(draft.review_revision,before.review_revision+1);
    }
  });
}

test('one existing approval makes every section read-only and blocks submit even if a field changes',async t=>{
  const p=await portal(t,{prepare(draft){
    modernSections(draft,'\n');
    draft.approvals=['Test founder 2'];
  }});
  await p.open();
  const form=editor(p.doc);
  assert.match(form.textContent,/read-only/);
  assert.equal(form.querySelectorAll('textarea:not([readonly])').length,0);
  edit(p,section(p.doc,'overview'),'Updated');
  assert.equal(form.querySelector('[type=submit]').disabled,true);
  form.requestSubmit();
  await settle();
  assert.deepEqual(p.calls.map(call=>call.p_action),['authorize','list','read']);
});

test('an incomplete coaching block cannot become an editable narrative',async t=>{
  const p=await portal(t,{prepare(draft){
    modernSections(draft,'\n');
    draft.sections.cellular_hydration=draft.sections.cellular_hydration.replace('How we review','');
  }});
  await p.open();
  assert.match(editor(p.doc).textContent,/couldn’t verify the sections/);
  assert.equal(editor(p.doc).querySelectorAll('textarea').length,0);
});

test('Recommendations saves the plan or standalone text without changing the Driver steps',async t=>{
  for(const standalone of [false,true]) {
    const p=await portal(t,{prepare(draft){
      modernSections(draft,'\r\n');
      if(standalone) {
        draft.sections.recommendations='RECOMMENDATIONS\r\n\r\nTake a walk.';
        draft.document.body=draft.document.body.replace('FOUNDER-ONLY REVIEW NOTES',
          draft.sections.recommendations+'\r\n\r\nFOUNDER-ONLY REVIEW NOTES');
      }
    },respond(args,draft){
      if(args.p_action!=='save_section')return;
      const {text}=args.p_payload;
      if(standalone)draft.document.body=draft.document.body.replace(draft.sections.recommendations,text);
      else draft.document.plan=text;
      draft.sections.recommendations=text;
      draft.review_revision++;
      return {data:{saved:true,member_release:'held'}};
    }});
    await p.open();
    const {draft,doc}=p;
    const original=structuredClone(draft);
    tab(doc,'recommendations').click();
    const input=editor(doc).querySelector('[data-v4-part=recommendations]');
    assert.equal(input.value,standalone?'Take a walk.':draft.document.plan);
    edit(p,input,input.value.replace('walk','walk after lunch'));
    editor(doc).querySelector('[type=submit]').click();
    await settle();
    const expected=original.sections.recommendations.replace('walk','walk after lunch');
    assert.equal(p.calls.at(-2).p_payload.section,'recommendations');
    assert.equal(p.calls.at(-2).p_payload.text,expected);
    assert.deepEqual(draft.sections,{...original.sections,recommendations:expected});
    assert.equal(draft.document.plan,standalone?original.document.plan:expected);
    assert.equal(draft.document.body,standalone?original.document.body.replace(original.sections.recommendations,expected):original.document.body);
    assert.match(editor(doc).querySelector('[data-v4-section-status]').textContent,/saved.*HELD/);
  }
});

test('the editor rejects a second edited field and an ambiguous Driver split before any write',async t=>{
  const p=await portal(t,{prepare:draft=>modernSections(draft,'\n')});
  await p.open();
  const form=editor(p.doc);
  const input=section(p.doc,'cellular_hydration');
  edit(p,input,input.value+'\nCoach’s recommendations\nExtra');
  form.requestSubmit();
  assert.match(form.querySelector('[data-v4-section-status]').textContent,/headings/);
  edit(p,form.querySelector('[data-v4-driver-recommendation]'),'Another edit');
  form.requestSubmit();
  await settle();
  assert.deepEqual(p.calls.map(call=>call.p_action),['authorize','list','read']);
});
