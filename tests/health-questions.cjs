'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {build} = require('../scripts/generate-health-questions.cjs');

const read = file => fs.readFileSync(file, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('Browser and database catalogs match the protected adult questionnaire', () => {
  const {js,sql} = build();
  assert.equal(read('member/intake/health-questions.js'),js);
  assert.ok(read('supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql').includes(sql));
});

function start(record, errors, failure) {
  const w = new JSDOM(read('member/intake/index.html'), {
    url:'https://example.invalid/member/intake/?health-score', runScripts:'outside-only'
  }).window;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.RVA_ENV = {};
  const api = {
    auth:{onAuthStateChange(fn){api.signOut = () => fn('SIGNED_OUT');},getUser:async()=>({data:{user:{id:'self'}}})},
    rpc: async (name,{op,payload,target}) => {
      try {
        if (name==='member_health_questions') {
          assert.equal(target,undefined);
          if (op==='roadmap') {
            if (failure) return {error:failure};
            assert.equal(payload.roadmap_revision,record.roadmap_revision);
            assert.equal(payload.source,record.source);
            assert.equal(payload.revision,record.revision);
            for (const [key,values] of Object.entries(payload.roadmap)) {
              assert.ok(!record.roadmap[key], 'No historical answer should be overwritten');
              record.roadmap[key] = values;
            }
            record.roadmap_revision++;
          } else assert.equal(op,'read');
        } else {
          assert.equal(name,'review_member_profile');
          if (op==='summary') return {data:{roadmap_state:'in_progress'}};
          assert.ok(['save','finish'].includes(op));
          assert.equal(target,null);
          assert.equal(payload.revision,record.revision);
          record.revision++;
          record.answers = payload.answers;
          record.completed = op==='finish';
        }
        record.roadmap_missing = Boolean(w.RVAHealthGuide.remaining(record.roadmap).length);
        return {data:structuredClone(record)};
      } catch (e) { errors.push(e); throw e; }
    }
  };
  w.supabase = {createClient:()=>api};
  for (const source of ['questions','health-questions','health-guide','intake']) w.eval(read('member/intake/'+source+'.js'));
  return {w, doc:w.document, api};
}

const empty = () => ({answers:{},carried:{},items:{},source:null,completed:null,revision:0,roadmap_revision:0,roadmap:{}});
const click = async (doc,label) => {
  const b = [...doc.querySelectorAll('button')].find(button=>button.textContent===label);
  assert.ok(b && !b.disabled, 'Expected '+label);
  b.click();
  await tick();
};
function fill(w,control,text) {
  if (control.type==='checkbox'||control.type==='radio') return control.click();
  control.value = text || (control.tagName==='SELECT'?control.options[1].value:'Test response');
  control.dispatchEvent(new w.Event('input',{bubbles:true}));
  control.dispatchEvent(new w.Event('change',{bubbles:true}));
}

test('Consent comes first, stale saves preserve entries, and sign-out clears the page',async () => {
  const record = empty(), errors = [];
  const {w,doc,api} = start(record,errors,{code:'40001'});
  await tick();
  assert.equal(doc.querySelector('[name=assessment_for]').value,'Myself');
  assert.equal(doc.querySelectorAll('[name=assessment_for]').length,1);
  assert.equal(doc.querySelector('[name=primary_goals]'),null);
  await click(doc,'Save and continue');
  assert.equal(record.roadmap_revision,0);
  doc.querySelectorAll('form input').forEach(input=>input.click());
  await click(doc,'Save and continue');
  assert.match(doc.querySelector('[role=status]').textContent,/changed elsewhere/);
  assert.equal(doc.querySelectorAll('input:checked').length,3);
  assert.equal(doc.querySelector('button').disabled,false);
  assert.deepEqual(errors,[]);
  api.signOut();
  assert.equal(doc.querySelector('form'),null);
  assert.equal(w.localStorage.length,0);
  assert.equal(w.sessionStorage.length,0);
  w.close();
});

test('A partial Roadmap reopens at the missing field, including nested detail and Yes/Other questions', async () => {
  const record = empty(), errors = [];
  record.roadmap = {
    assessment_for:['Myself'], assessment_consent:['Yes, continue'],disclaimer_acknowledgment:['Acknowledged'],
    primary_goals:['Other'], overall_quality_of_life:[0], diagnosed_conditions:['Yes'], regular_supplements:['No'],
    hormone_pathway:['Pregnant'],hormone_pregnancy_symptoms:['Nausea'],hormone_pregnancy_nausea_frequency:['Often']
  };
  const {w,doc} = start(record,errors);
  await tick();
  const remaining = w.RVAHealthGuide.remaining(record.roadmap).map(q=>q.id);
  assert.equal(remaining[0],'primary_goals_other');
  for (const id of ['diagnosed_conditions_details','hormone_pregnancy_nausea_duration','pregnancy_trimester']) assert.ok(remaining.includes(id));
  for (const id of ['regular_supplements_details','hormone_pregnancy_nausea_frequency','cycle_length','overall_quality_of_life']) assert.ok(!remaining.includes(id));
  assert.equal(doc.querySelector('select').value,'');
  fill(w,doc.querySelector('[name=primary_goals_other]'),'Movement');
  await click(doc,'Save progress');
  assert.deepEqual([...record.roadmap.primary_goals_other],['Movement']);
  assert.equal(record.roadmap_revision,1);
  w.close();
  const second = start(record,errors);
  await tick();
  assert.equal(second.doc.querySelector('[name=primary_goals_other]'),null);
  assert.equal(second.doc.querySelector('form [name]').name,'qol_energy');
  assert.deepEqual(errors,[]);
  second.w.close();
});

test('All applicable Roadmap and enrolled questions advance to completion without new scores', async () => {
  const record = empty(), errors = [];
  record.answers = {basic1:'Known date',height:'172 cm'};
  record.carried = {health93:'1/day'};
  const {w,doc} = start(record, errors);
  await tick();
  const seen = new Set();
  let count = 0;
  while (doc.querySelector('form[data-roadmap]')) {
    assert.ok(++count < 55,'Roadmap failed to advance');
    for (const field of doc.querySelectorAll('fieldset')) {
      const control = field.querySelector('[name]');
      const key = control.name;
      assert.ok(!seen.has(key),'Question repeated '+key);
      seen.add(key);
      if (key==='hydration_symptoms') {
        fill(w,field.querySelector('[value="Dry mouth"]'));
      } else if (key==='hydration_strengths') {
        fill(w,control);
        fill(w,field.querySelector('[value="Prefer not to answer"]'));
        assert.equal(control.checked,false);
      } else if (key==='self_harm_safety_flag') {
        fill(w,field.querySelector('[value=Yes]'));
        assert.ok(!field.querySelector('[role=alert]').hidden);
        fill(w,field.querySelector('[value=No]'));
        assert.ok(field.querySelector('[role=alert]').hidden);
      } else if (key==='primary_goals') {
        for(const option of ['Energy','Sleep','Mobility']) fill(w,field.querySelector('[value="'+option+'"]'));
      } else fill(w,field.querySelector('[value="None of these"]')||control);
    }
    await click(doc,'Save and continue');
    assert.deepEqual(errors,[]);
  }
  assert.ok(seen.has('hydration_dry_mouth_duration'));
  assert.ok(!seen.has('hydration_dark_concentrated_urine_duration'));
  assert.ok(seen.has('final_accuracy'));
  assert.ok(seen.has('reproductive_female_symptoms'));
  assert.ok(!seen.has('reproductive_male_symptoms'));
  const intake = new Set();
  let pages = 0;
  while (doc.querySelector('form')) {
    assert.ok(++pages < 45,'Intake failed to advance');
    for (const control of doc.querySelectorAll('form [name]')) {
      intake.add(control.name);
      fill(w,control);
    }
    await click(doc,doc.querySelector('nav button:last-child').textContent);
    assert.deepEqual(errors,[]);
  }
  assert.equal(intake.size,208);
  for(const key of ['lead1','height','basic1','health3','health93','discovery10']) assert.ok(!intake.has(key));
  assert.ok(intake.has('weight'));
  assert.ok(intake.has('health133'));
  assert.equal(record.answers.basic1,'Known date');
  assert.equal(record.answers.discovery10,'Energy, Sleep, Mobility');
  assert.equal(record.answers.health3,'Test response');
  assert.ok(record.completed);
  assert.ok(doc.querySelector('#health-answers-complete'));
  assert.doesNotMatch(doc.querySelector('#profile').textContent,/score.*\d+/i);
  w.close();
});

test('Unanswered and skipped dashboard questions finish using the existing guided profile saves', async () => {
  const w = new JSDOM(read('member/app/index.html'), {
    url:'https://example.invalid/member/app/?health-score#member-intake', runScripts:'outside-only'
  }).window;
  const doc = w.document;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.eval(read('member/app/member-intake.js'));
  w.eval(read('member/app/dashboard-view.js'));
  const state = {items:{age:'skipped',wearable:'pending',progress_before:'pending',progress_after:'skipped'},
    profile_complete:true,roadmap_missing:false,standalone:false};
  const calls = [];
  const intake = w.RVAMemberIntake.connect({
    async rpc(name,args) {
      if (name==='member_health_questions') return {data:structuredClone(state)};
      calls.push([name,args]);
      if (name==='save_my_member_intake_age') state.items.age='completed';
      if (name==='member_intake_save_wearable') state.items.wearable='completed';
      return {data:true};
    }
  },{ onSummary:()=>w.RVAClientDashboardView.renderScore(doc,{},false,intake) });
  await intake.load('self');
  fill(w,doc.querySelector('#member-intake [name=age]'),'44');
  await click(doc,'Save');
  fill(w,doc.querySelector('#member-intake [name=ownership]'),'no');
  await click(doc,'Save');
  assert.equal(calls[0][0],'save_my_member_intake_age');
  assert.equal(calls[0][1].p_age_years,44);
  assert.equal(calls[1][0],'member_intake_save_wearable');
  assert.equal(calls[1][1].p_ownership,'no');
  assert.equal(doc.querySelector('#member-intake-step form'),null);
  assert.equal(doc.querySelector('#score-guidance [data-health-questions]'),null);
  assert.equal(doc.querySelector('#health-score').textContent,'');
  assert.equal(doc.querySelector('#score-guidance a').pathname,'/member/messages/');
  w.close();
});
