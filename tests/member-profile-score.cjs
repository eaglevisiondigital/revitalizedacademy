// DOM coverage for the authenticated profile, guidance and score projections.
// Run with node --test tests/member-profile-score.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

function dom(file) {
  const window = new JSDOM(fs.readFileSync(file, 'utf8'), {
    url: 'https://example.invalid/', runScripts: 'outside-only'
  }).window;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  return window;
}
const run = (w, file) => w.eval(fs.readFileSync(file, 'utf8'));
const tick = () => new Promise(resolve => setImmediate(resolve));

test('A missing profile RPC keeps the member intake form and verified saves without guessing Roadmap status', async t => {
  const w = dom('member/app/index.html');
  t.after(() => w.close());
  run(w, 'member/app/member-intake.js');
  run(w, 'member/app/dashboard-view.js');
  const doc = w.document;
  const calls = [];
  let height = 'pending';
  const intake = w.RVAMemberIntake.connect({ async rpc(name, args) {
    calls.push(name);
    if (['member_health_questions', 'review_member_profile'].includes(name)) return { error: { code: 'PGRST202' } };
    if (name === 'member_intake_state') return { data: { height, weight: 'pending' } };
    assert.equal(name, 'save_my_intake_body_measurements');
    assert.equal(args.p_height_cm, 172);
    height = 'completed';
    return { data: true };
  } }, { onSummary: () => w.RVAClientDashboardView.renderScore(doc, {}, false, intake) });
  await intake.load('member');
  assert.equal(doc.querySelector('#member-intake-status').textContent, '');
  assert.equal(doc.querySelector('#score-guidance a').pathname, '/member/roadmap/');
  doc.querySelector('[name=height]').value = '172';
  doc.querySelector('#member-intake button[type=submit]').click();
  await tick();
  assert.deepEqual(calls, ['member_health_questions', 'review_member_profile', 'member_intake_state',
    'save_my_intake_body_measurements', 'member_health_questions', 'review_member_profile', 'member_intake_state']);
  assert.equal(doc.querySelector('#member-intake-status').textContent, 'Height saved.');
  assert.ok(doc.querySelector('[name=weight]'));
});

test('Profile access denials never use the legacy intake fallback', async t => {
  const w = dom('member/app/index.html');
  t.after(() => w.close());
  run(w, 'member/app/member-intake.js');
  const calls = [];
  const intake = w.RVAMemberIntake.connect({ async rpc(name) {
    calls.push(name);
    return { error: { code: '42501' } };
  } });
  await intake.load('member');
  assert.deepEqual(calls, ['member_health_questions']);
  assert.equal(w.document.querySelector('#member-intake form'), null);
  assert.equal(w.document.querySelector('#member-intake-step button').textContent, 'Try again');
});

test('The shared review stylesheet leaves the member home background transparent over the gold rings', t => {
  const w = dom('member/app/index.html');
  t.after(() => w.close());
  const doc = w.document;
  const style = doc.createElement('style');
  style.textContent = fs.readFileSync('css/review-standard.css', 'utf8');
  doc.head.append(style);
  const home = doc.getElementById('client-workspace');
  for (const rule of style.sheet.cssRules) {
    if (rule.selectorText && home.matches(rule.selectorText)) {
      assert.ok(!rule.style.background && !rule.style.backgroundImage && !rule.style.backgroundColor);
    }
  }
  assert.equal(home.querySelector('.masthead img').getAttribute('src'), '/assets/images/revitalized-logo-dark-approved-v69.png');
});

test('Member Home has one profile block. The score guide focuses the next missing measurement and updates after save.', async () => {
  const w = dom('member/app/index.html');
  const doc = w.document;
  run(w, 'member/app/member-intake.js');
  run(w, 'member/app/dashboard-view.js');
  const state = { items:{age:'completed',height:'pending',weight:'pending',goals:'completed'},
    linked:true, roadmap_missing:false, roadmap_state:'in_progress', next_section:'Basic Info', standalone:true };
  const client = {
    async rpc(name,args) {
      if (args.op === 'summary') {
        assert.equal(name, 'member_health_questions');
        return {data:structuredClone(state)};
      }
      assert.equal(name, 'review_member_profile');
      assert.equal(args.op,'measurement');
      assert.equal(args.payload.metric,'height');
      assert.equal(args.payload.value,172);
      state.items.height='completed';
      return {data:true};
    }
  };
  const intake = w.RVAMemberIntake.connect(client, {
    onSummary: () => w.RVAClientDashboardView.renderScore(doc, {}, false, intake)
  });
  await intake.load('member');
  assert.equal(doc.querySelectorAll('a[href="/member/intake/"]').length,1);
  assert.equal(doc.querySelectorAll('.member-intake').length,1);
  assert.doesNotMatch(doc.querySelector('#member-intake').textContent, /All profile details|Age|Goals/);
  assert.match(doc.querySelector('#member-intake').textContent, /Continue to Basic Info/);
  doc.querySelector('#score-guidance button').click();
  const input = doc.querySelector('[name=height]');
  assert.equal(doc.activeElement,input);
  input.value='172';
  doc.querySelector('#member-intake button[type=submit]').click();
  await tick();
  assert.equal(doc.querySelector('[name=height]'),null);
  assert(doc.querySelector('[name=weight]'));
  assert.equal(doc.querySelector('#member-intake-details').hidden,true);
  assert.equal(doc.querySelector('#score-guidance button').textContent,'Add weight');
  state.items.weight='completed';
  state.profile_complete=true;
  state.next_section=null;
  await intake.load('member');
  assert.equal(doc.querySelector('#profile-editor').textContent,'Update answers');
  assert.equal(doc.querySelector('#score-guidance a').pathname,'/member/messages/');
  assert.equal(doc.querySelector('#member-intake form'),null);
  intake.reset();
  assert.equal(doc.querySelector('#member-intake').hidden,true);
  w.close();
});

test('Score guidance distinguishes unfinished steps, a true zero, coach source, released Roadmap and current score.', () => {
  const w = dom('member/app/index.html');
  run(w,'member/app/dashboard-view.js');
  const doc=w.document;
  const state = {items:{age:'pending'},roadmap_state:'in_progress',roadmap_missing:true};
  const paint = data=>w.RVAClientDashboardView.renderScore(doc,data,false,{summary:()=>state});
  const guide=doc.querySelector('#score-guidance');
  paint({});
  assert.match(guide.textContent,/Answer the questions needed for your Health Score/);
  assert.equal(guide.querySelector('a').pathname,'/member/intake/');
  assert.equal(guide.querySelector('a').search,'?health-score');
  state.roadmap_state='not_started';
  paint({});
  assert.ok(guide.querySelector('[data-health-questions]'));
  state.score_source='coach'; state.starting_score=0;
  paint({});
  assert.equal(doc.querySelector('#health-score').textContent,'0');
  assert.match(guide.textContent,/Coach-assigned/);
  assert.ok(guide.querySelector('[data-health-questions]'));
  state.roadmap_state='completed'; state.score_source='roadmap'; state.starting_score=78;
  paint({});
  assert.equal(doc.querySelector('#health-score').textContent,'78');
  assert.doesNotMatch(guide.textContent,/Coach-assigned/);
  paint({health_score:82});
  assert.equal(doc.querySelector('#health-score').textContent,'82');
  assert.match(guide.textContent,/Vitality Roadmap.*78/);
  assert.equal(guide.querySelector('[data-health-questions]'), null);
  assert.equal(guide.querySelector('a').pathname,'/member/roadmap/');
  // Current catalog coverage, pending intake and optional skipped fields
  // are separate from a completed, released assessment.
  for (const changes of [
    {items:{},profile_complete:true,roadmap_missing:true},
    {roadmap_missing:false,next_section:'Health Diagnostic'},
    {next_section:null,items:{wearable:'skipped',progress_before:'pending'}}
  ]) {
    Object.assign(state,changes);
    paint({});
    assert.equal(doc.querySelector('#health-score').textContent,'78');
    assert.equal(guide.querySelector('[data-health-questions]'),null);
    assert.match(guide.textContent,/Vitality Roadmap.*78/);
  }
  state.starting_score=0;
  paint({});
  assert.equal(doc.querySelector('#health-score').textContent,'0');
  assert.equal(guide.querySelector('[data-health-questions]'),null);
  state.starting_score=null; state.score_source=null; state.roadmap_missing=true;
  paint({});
  assert.equal(doc.querySelector('#health-score').hidden,true);
  assert.match(guide.textContent,/Roadmap is complete/);
  assert.equal(guide.querySelector('a').pathname,'/member/messages/');
  assert.equal(guide.querySelector('[data-health-questions]'),null);
  w.close();
});

test('Enrolled members skip prospect, answered, and matched questions. Their Roadmap answers remain readable.',async () => {
  const w = dom('member/intake/index.html');
  const doc=w.document;
  const data={answers:{basic1:'Known birthday'},carried:{lead1:'Member',health3:'Roadmap symptom',height:'172 cm',discovery10:'Energy, Sleep, Mobility'},source:'test',revision:2};
  const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>({data:[]})};
  w.RVA_ENV={};
  w.supabase={createClient:()=>({
    auth:{onAuthStateChange(){},getUser:async()=>({data:{user:{id:'member'}}})},
    rpc:async(name,args)=>{assert.equal(name,'review_member_profile');assert.equal(args.op,'read');return {data};},
    from:()=>q
  })};
  run(w,'member/intake/questions.js');
  run(w,'member/intake/intake.js');
  await tick();
  assert.match(doc.body.textContent,/Roadmap symptom/);
  assert.doesNotMatch(doc.body.textContent,/New Lead/);
  assert.equal(doc.querySelector('form [name]').name,'basic2');
  const picker=doc.querySelector('select[aria-label="Go to profile page"]');
  const names=[];
  for(let i=0;i<picker.length;i++) {
    const dropdown=doc.querySelector('form select');
    dropdown.value=String(i);
    dropdown.dispatchEvent(new w.Event('change'));
    names.push(...[...doc.querySelectorAll('form [name]')].map(n=>n.name));
  }
  for(const key of ['lead1','lead4','basic1','height','health3','discovery10']) assert(!names.includes(key));
  assert.equal(new Set(names).size,209);
  assert(names.includes('weight'));
  assert(names.includes('health133'));
  w.close();
});

test('Coach controls use the selected record and clear private results on close.',async () => {
  const w=dom('portal/index.html');
  const doc=w.document;
  let assigned;
  w.RA_PORTAL={hasPermission:()=>true,authClient:{
    rpc:async (name,{op,target,payload})=>{
      assert.equal(name,'review_member_profile');
      assert.equal(target,'contact');
      if(op==='assign') assigned=payload.score;
      return {data:{can_assign:true,score_source:assigned?'coach':null,starting_score:assigned}};
    }
  }};
  run(w,'portal/portal-starting-score.js');
  const section=doc.querySelector('#client-starting-score');
  doc.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contactId:'contact'}}));
  await tick();
  assert(!section.hidden);
  section.querySelector('input').value='76';
  section.querySelector('button').click();
  await tick();
  assert.equal(assigned,76);
  assert.match(section.querySelector('output').textContent,/76.*Coach-assigned/);
  doc.dispatchEvent(new w.CustomEvent('ra:contact-closed'));
  assert(section.hidden);
  assert.equal(section.querySelector('output').textContent,'');
  w.close();
});

test('Roadmap renders only a verified starting score, including zero, never completion percent', t => {
  const w = dom('member/roadmap/index.html');
  t.after(() => w.close());
  run(w,'member/roadmap/client-roadmap.js');
  const panel = w.document.querySelector('#client-section-content');
  const snapshot = {assessment:{status:'completed',completion_percent:100}};
  const profile = {roadmap_state:'completed',score_source:'coach',starting_score:0};
  const paint = () => w.RVAClientRoadmap.render(panel,snapshot,profile);
  paint();
  assert.equal(panel.querySelector('.roadmap-score strong').textContent,'0');
  assert.match(panel.querySelector('.roadmap-score').textContent,/Coach-assigned/);
  for (const invalid of [null, undefined, -1, 101, '78', false, Infinity]) {
    profile.starting_score = invalid;
    paint();
    assert.equal(panel.querySelector('.roadmap-score'),null);
    assert.match(panel.textContent,/isn’t available yet/);
  }
  profile.starting_score=78;
  profile.roadmap_state='in_progress';
  paint();
  assert.equal(panel.querySelector('.roadmap-score'),null);
  snapshot.assessment.status='in_progress';
  profile.roadmap_state='completed';
  paint();
  assert.equal(panel.querySelector('.roadmap-score'),null);
});

test('Roadmap keeps its overview on score read failure and ignores results after sign-out', async t => {
  for (const failure of [false,true]) {
    const w=dom('member/roadmap/index.html');
    t.after(() => w.close());
    const panel=w.document.querySelector('#client-section-content');
    let authEvent, finish;
    const calls=[];
    w.RVA_ENV={};
    w.supabase={createClient:()=>({
      auth:{onAuthStateChange(cb){authEvent=cb;},getUser:async()=>({data:{user:{id:'member'}}})},
      rpc:async(name,args)=>{
        calls.push([name,args]);
        if(name==='member_paid_access_allowed') return {data:true};
        if(name==='get_my_client_roadmap') return {data:{assessment:{status:'completed',completion_percent:100}}};
        return new Promise(resolve=>{finish=resolve;});
      }
    })};
    run(w,'member/roadmap/client-roadmap.js');
    run(w,'member/roadmap/route.js');
    await tick();
    assert.equal(calls[2][0],'review_member_profile');
    assert.equal(calls[2][1].op,'summary');
    assert.equal(calls[2][1].target,undefined);
    assert.match(panel.textContent,/Completed/);
    if(failure) finish({error:{code:'42501'}});
    else {
      authEvent('SIGNED_OUT');
      finish({data:{roadmap_state:'completed',starting_score:78,score_source:'roadmap'}});
    }
    await tick();
    assert.equal(panel.querySelector('.roadmap-score'),null);
    if(failure) assert.match(panel.textContent,/Completed/);
    else assert.equal(panel.textContent,'');
    assert.equal(calls.length,3);
  }
});

test('Skip unknown profile measurements without saving answers or granting score credit', async t => {
  for (const query of ['', '?health-score']) {
    const w = dom('member/app/index.html');
    t.after(() => w.close());
    w.history.replaceState({}, '', '/member/app/' + query);
    run(w, 'member/app/member-intake.js');
    const calls = [];
    const intake = w.RVAMemberIntake.connect({ async rpc(name) {
      calls.push(name);
      return {data:{standalone:true, items:{height:'pending',weight:'pending'}}};
    }});
    const doc = w.document;
    await intake.load('member');
    const skip = () => [...doc.querySelectorAll('#member-intake-step button')].find(b => b.textContent === 'Skip for now').click();
    skip();
    assert.ok(doc.querySelector('[name=weight]'));
    skip();
    assert.equal(doc.querySelector('#member-intake form'), null);
    assert.equal(intake.summary().items.height, 'pending');
    assert.doesNotMatch(doc.querySelector('#member-intake-title').textContent, /saved/);
    intake.reset();
    await intake.load('member');
    assert.equal(doc.querySelector('#member-intake form'), null);
    doc.querySelector('[aria-label="Add height"]').click();
    assert.ok(doc.querySelector('[name=height]'));
    await intake.load('other');
    assert.ok(doc.querySelector('[name=height]'));
    assert.deepEqual(calls, Array(3).fill('member_health_questions'));
  }
});

test('Client profile shows the nine dashboard items, reads protected photos on request and clears on permission refresh', async t => {
  const w = dom('portal/index.html');
  t.after(() => w.close());
  const doc = w.document;
  const section = doc.querySelector('#client-member-profile');
  const fire = (name,contactId) => doc.dispatchEvent(new w.CustomEvent('ra:'+name,{detail:{contactId}}));
  const photos = [], revoked = [];
  w.URL.createObjectURL = () => 'blob:photo';
  w.URL.revokeObjectURL = url => revoked.push(url);
  let allowed = true, pending;
  const calls = [];
  w.RA_PORTAL = {
    hasPermission: key => allowed || key !== 'health.private.view',
    authClient: {
      storage: {from: bucket => ({download: async path => {photos.push([bucket,path]); return {data:{}};}})},
      rpc: async (name,{target}) => {
        if (name === 'review_member_profile') return {error:{code:'42501'}};
        calls.push([name,target]);
        if (target === 'blocked') return {error:{code:'42501'}};
        if (target === 'previous') return new Promise(resolve => { pending = resolve; });
        return {data:{
          age:'39', height:'173 cm', weight:'70 kg', blood_pressure:{systolic:120,diastolic:80},
          resting_pulse:{value:62}, wearable:{ownership:'yes',type:'band',name:'<b>Tracker</b>'},
          photos:{progress_before:target+'/before.png',progress_after:'someone-else/after.png'},
          items:{progress_after:'skipped'},goals:[{title:'Walk',description:'Morning'}]
        }};
      }
    }
  };
  run(w,'portal/portal-starting-score.js');
  fire('contact-opened','previous');
  fire('contact-opened','current');
  await tick();
  pending({data:{age:'88'}});
  await tick();
  assert.equal(section.hidden,false);
  assert.deepEqual(calls[1],['coach_member_profile','current']);
  assert.deepEqual([...section.querySelectorAll('.contact-info-grid > div')].map(el=>el.textContent),[
    'Age39','Height173 cm','Weight70 kg','Blood pressure120/80 mmHg','Resting pulse62 bpm',
    'Wearable device<b>Tracker</b> · band','Before progress photoView photo','After progress photoSkipped','GoalsWalk · Morning'
  ]);
  assert.equal(section.querySelector('b'),null);
  assert.deepEqual(photos,[]);
  section.querySelector('.contact-info-grid button').click();
  await tick();
  assert.deepEqual(photos,[['progress-photos','current/before.png']]);
  assert.equal(section.querySelector('img').hidden,false);
  fire('permissions-refresh');
  assert.deepEqual(revoked,['blob:photo']);
  assert(section.hidden);
  assert.equal(section.querySelector('.contact-info-grid').textContent,'');
  allowed = false;
  fire('permissions-loaded');
  await tick();
  assert.equal(calls.length,2);
  allowed = true;
  fire('contact-opened','blocked');
  await tick();
  assert(section.hidden);
  assert.equal(calls.length,3);
});
