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
  assert.equal(doc.querySelector('#score-guidance'),null);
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

test('Member Home asks for the next measurement and keeps the score card hidden until a score exists', async () => {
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
  assert.equal(doc.querySelector('#score-guidance'),null);
  const input = doc.querySelector('[name=height]');
  assert.ok(input);
  input.value='172';
  doc.querySelector('#member-intake button[type=submit]').click();
  await tick();
  assert.equal(doc.querySelector('[name=height]'),null);
  assert(doc.querySelector('[name=weight]'));
  assert.equal(doc.querySelector('#member-intake-details').hidden,true);
  assert.equal(doc.querySelector('#dashboard-score').hidden,true);
  state.items.weight='completed';
  state.profile_complete=true;
  state.next_section=null;
  await intake.load('member');
  assert.equal(doc.querySelector('#profile-editor').textContent,'Update answers');
  assert.equal(doc.querySelector('#score-guidance'),null);
  assert.equal(doc.querySelector('#member-intake form'),null);
  intake.reset();
  assert.equal(doc.querySelector('#member-intake').hidden,true);
  w.close();
});

test('Legacy score guidance distinguishes unfinished steps, a true zero, coach source, released Roadmap and current score.', () => {
  const w = dom('member/app/index.html');
  run(w,'member/app/dashboard-view.js');
  const doc=w.document;
  const state = {items:{age:'pending'},roadmap_state:'in_progress',roadmap_missing:true};
  const paint = data=>w.RVAClientDashboardView.renderScore(doc,data,false,{summary:()=>state});
  // Keep coverage of the older shell separately from the current home.
  const card = doc.querySelector('#dashboard-score');
  card.removeAttribute('id');
  card.hidden = false;
  card.insertAdjacentHTML('beforeend', '<div id="score-guidance" aria-live="polite"></div>');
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

const dismissalKey = 'rva_profile_prompt_dismissed_v1';
const removedKey = 'rva_profile_box_removed_v1';

async function profileHome(t, user, writes, fail = false, read) {
  const w = dom('member/app/index.html');
  t.after(() => w.close());
  run(w, 'member/profile-preferences.js');
  run(w, 'member/app/member-intake.js');
  run(w, 'member/app/dashboard-view.js');
  const doc = w.document;
  doc.getElementById('client-workspace').hidden = false;
  const calls = [];
  const client = {
    auth: {
      async getSession() { return {data:{session:{user:structuredClone(user)}}}; },
      async updateUser(change) {
        writes.push(structuredClone(change));
        if (fail) return {error:{message:'Unavailable'}};
        for (const [key, value] of Object.entries(change.data)) {
          if (value === null) delete user.user_metadata[key];
          else user.user_metadata[key] = value;
        }
        return {data:{user:structuredClone(user)}};
      }
    },
    async rpc(name, args) {
      calls.push([name, args?.op]);
      if (read) return read();
      return {data:{standalone:true, items:{height:'pending',weight:'pending'},
        score_source:'coach', starting_score:72, roadmap_state:'in_progress'}};
    }
  };
  const intake = w.RVAMemberIntake.connect(client, {
    onSummary: () => w.RVAClientDashboardView.renderScore(doc, {}, false, intake)
  });
  await intake.load(user.id, structuredClone(user.user_metadata));
  t.after(() => {
    for (const call of calls) assert.deepEqual(call, ['member_health_questions','summary']);
  });
  const visible = selector => Boolean(doc.querySelector(selector) && !doc.querySelector(selector).closest('[hidden]'));
  const click = async selector => {
    assert.ok(visible(selector), selector + ' must be visible');
    doc.querySelector(selector).click();
    await tick();
  };
  return {doc, intake, visible, click};
}

test('Dismissing the entire prompt survives a fresh Member Home and can be reversed without saving answers or changing the score', async t => {
  const user = {id:'member', user_metadata:{full_name:'TEST Member'}};
  const writes = [];
  const home = await profileHome(t, user, writes);
  home.doc.querySelector('[name=height]').value = '172';
  assert.equal(home.intake.summary().starting_score,72);
  assert.equal(home.doc.querySelector('#health-score').textContent,'72');
  await home.click('#profile-dismiss');
  assert.deepEqual(writes, [{data:{[dismissalKey]:true}}]);
  assert.equal(home.visible('#member-intake'), false);
  assert.equal(home.intake.summary().starting_score,72);
  assert.equal(home.doc.querySelector('#health-score').textContent,'72');
  assert.equal(home.intake.summary().items.height, 'pending');
  const fresh = await profileHome(t, user, writes);
  assert.equal(fresh.visible('#member-intake'), false);
  assert.equal(fresh.intake.summary().starting_score,72);
  assert.equal(fresh.doc.querySelector('#health-score').textContent,'72');
  await fresh.intake.load('another-member', {});
  assert.ok(fresh.visible('[name=height]'));
  assert.equal(fresh.visible('#profile-resume'), false);
  await fresh.intake.load(user.id, structuredClone(user.user_metadata));
  await fresh.click('#profile-resume');
  assert.deepEqual(writes, [{data:{[dismissalKey]:true}}, {data:{[dismissalKey]:null}}]);
  assert.deepEqual(user.user_metadata, {full_name:'TEST Member'});
  assert.ok(fresh.visible('[name=height]'));
  assert.equal(fresh.doc.querySelector('[name=height]').value, '');
  assert.equal(fresh.intake.summary().items.weight, 'pending');
  assert.equal(fresh.intake.summary().starting_score,72);
  assert.equal(fresh.doc.querySelector('#health-score').textContent,'72');
});

test('An account change before dismissal prevents the preference write', async t => {
  const user = {id:'member', user_metadata:{}};
  const writes = [];
  const home = await profileHome(t, user, writes);
  user.id = 'another-member';
  await home.click('#profile-dismiss');
  assert.deepEqual(writes, []);
  assert.ok(home.visible('[name=height]'));
  assert.match(home.doc.querySelector('#member-intake-status').textContent, /try again/i);
});

test('Remove from dashboard hides both profile cards across visits for this member alone and keeps the score', async t => {
  const user = {id:'member', user_metadata:{full_name:'TEST Member'}};
  const writes = [];
  const home = await profileHome(t, user, writes);
  await home.click('#profile-dismiss');
  assert.ok(home.visible('#profile-paused a[href="/member/intake/#coaching-plan"]'));
  await home.click('#profile-remove');
  assert.deepEqual(writes, [{data:{[dismissalKey]:true}}, {data:{[removedKey]:true}}]);
  assert.equal(user.user_metadata.full_name,'TEST Member');
  assert.equal(home.doc.activeElement.id,'dashboard-greeting');
  const checkHidden = page => {
    assert.equal(page.visible('#profile-paused'), false);
    assert.equal(page.visible('#member-intake'), false);
    assert.ok(page.visible('#health-score'));
    assert.equal(page.doc.querySelector('#health-score').textContent, '72');
    assert.equal(page.intake.summary().items.height,'pending');
  };
  checkHidden(home);
  const fresh = await profileHome(t, user, writes);
  checkHidden(fresh);
  fresh.intake.reset();
  await fresh.intake.load('another-member', {[dismissalKey]:true});
  assert.ok(fresh.visible('#profile-resume'));
  assert.ok(fresh.visible('#profile-remove'));
  await fresh.intake.load(user.id, structuredClone(user.user_metadata));
  checkHidden(fresh);
  assert.equal(writes.length,2);
});

test('A failed removal leaves Resume profile and Remove from dashboard available for retry', async t => {
  const user = {id:'member', user_metadata:{[dismissalKey]:true}};
  const writes = [];
  const home = await profileHome(t, user, writes, true);
  await home.click('#profile-remove');
  assert.deepEqual(writes, [{data:{[removedKey]:true}}]);
  assert.match(home.doc.querySelector('#profile-resume-status').textContent, /try again/i);
  for (const button of ['#profile-remove', '#profile-resume']) {
    assert.ok(home.visible(button));
    assert.equal(home.doc.querySelector(button).disabled, false);
  }
});

test('Profile reminders can be dismissed, resumed and removed when the profile read is denied', async t => {
  const user = {id:'member', user_metadata:{}};
  const writes = [];
  const denied = () => ({error:{code:'42501'}, status:403});
  const home = await profileHome(t, user, writes, false, denied);
  assert.equal(home.intake.summary(), null);
  await home.click('#profile-dismiss');
  assert.equal(home.visible('#member-intake'), false);
  const fresh = await profileHome(t, user, writes, false, denied);
  assert.equal(fresh.visible('#member-intake'), false);
  await fresh.click('#profile-resume');
  assert.match(fresh.doc.querySelector('#member-intake-status').textContent, /couldn’t be loaded/);
  assert.equal(fresh.doc.querySelector('#member-intake form'), null);
  await fresh.click('#member-intake-step button');
  assert.equal(fresh.intake.summary(), null);
  await fresh.click('#profile-dismiss');
  await fresh.click('#profile-remove');
  assert.equal(fresh.doc.activeElement.id, 'dashboard-greeting');
  const reopened = await profileHome(t, user, writes, false, denied);
  for (const page of [fresh, reopened]) {
    assert.equal(page.visible('#profile-paused'), false);
    assert.equal(page.visible('#member-intake'), false);
    assert.equal(page.intake.summary(), null);
  }
  assert.deepEqual(writes, [{data:{[dismissalKey]:true}}, {data:{[dismissalKey]:null}},
    {data:{[dismissalKey]:true}}, {data:{[removedKey]:true}}]);
  await reopened.intake.load('another-member', {});
  assert.ok(reopened.visible('#profile-dismiss'));
  assert.equal(reopened.visible('#profile-paused'), false);
});

test('A denied profile read leaves failed display changes retryable and still allows a later profile read', async t => {
  for (const action of ['dismiss','resume','remove']) {
    const dismissed = action !== 'dismiss';
    const user = {id:'member', user_metadata:dismissed ? {[dismissalKey]:true} : {}};
    const writes = [];
    let result = {error:{code:'42501'}, status:403};
    const home = await profileHome(t, user, writes, true, () => result);
    const button = '#profile-' + action;
    await home.click(button);
    assert.equal(writes.length, 1);
    assert.ok(home.visible(button));
    assert.equal(home.doc.querySelector(button).disabled, false);
    assert.match(home.doc.querySelector(dismissed ? '#profile-resume-status' : '#member-intake-status').textContent, /try again/i);
    assert.equal(home.intake.summary(), null);
    if (!dismissed) {
      result = {data:{items:{height:'pending'}}};
      await home.click('#member-intake-step button');
      assert.ok(home.visible('[name=height]'));
    } else {
      user.id = 'another-member';
      await home.click(button);
      assert.equal(writes.length, 1);
    }
  }
});

test('A removed box stays gone if the profile is later complete or unavailable', async t => {
  const w = dom('member/app/index.html');
  t.after(() => w.close());
  run(w,'member/app/member-intake.js');
  let response = { error: {code:'42501'} };
  const intake = w.RVAMemberIntake.connect({rpc:async()=>response});
  const metadata = {[dismissalKey]:true, [removedKey]:true};
  for (const result of [response, {data:{profile_complete:true, items:{}}}]) {
    response = result;
    await intake.load('member', metadata);
    assert.equal(w.document.getElementById('member-intake').hidden,true);
    assert.equal(w.document.getElementById('profile-paused').hidden,true);
  }
});

test('A failed preference write leaves the member able to retry dismissal or restore', async t => {
  for (const dismissed of [false, true]) {
    const user = {id:'member', user_metadata:dismissed ? {[dismissalKey]:true} : {}};
    const writes = [];
    const home = await profileHome(t, user, writes, true);
    const button = dismissed ? '#profile-resume' : '#profile-dismiss';
    await home.click(button);
    assert.deepEqual(writes, [{data:{[dismissalKey]:dismissed ? null : true}}]);
    assert.equal(home.visible('[name=height]'), !dismissed);
    assert.ok(home.visible(button));
    assert.equal(home.doc.querySelector(button).disabled, false);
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
    const skip = () => [...doc.querySelectorAll('#member-intake-step button')].find(b => b.textContent === 'Skip this question').click();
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

test('A photo skip persists independently and a whole-profile dismissal suppresses automatic photo requests', async t => {
  const member = {id:'member',user_metadata:{}};
  const updates = [];
  async function openHome() {
    const w = dom('member/app/index.html');
    t.after(() => w.close());
    const doc = w.document;
    const dialog = doc.querySelector('#profile-photo-dialog');
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
    w.RVAProfilePhoto = {getOwn: async () => null};
    run(w, 'member/profile-preferences.js');
    run(w, 'member/app/home-profile-photo.js');
    const view = w.RVAHomeProfilePhoto.connect({
      auth:{
        async getSession() { return {data:{session:{user:member}}}; },
        async updateUser({data}) {
          updates.push(structuredClone(data));
          Object.assign(member.user_metadata,data);
          return {data:{user:member}};
        }
      },
      async rpc(name) {
        assert.equal(name,'get_my_member_intake_age');
        return {data:null};
      }
    });
    await view.load(member.id,member.user_metadata);
    return {doc,dialog};
  }
  const first = await openHome();
  assert.ok(first.dialog.open);
  first.doc.querySelector('#profile-photo-skip').click();
  await tick();
  assert.equal(first.dialog.open,false);
  assert.deepEqual(updates,[{rva_photo_prompt_dismissed_v1:true}]);
  for (const metadata of [member.user_metadata,{[dismissalKey]:true}]) {
    member.user_metadata = metadata;
    const {doc,dialog} = await openHome();
    assert.equal(dialog.open,false);
    doc.querySelector('#profile-photo-add').click();
    assert.ok(dialog.open);
    assert.equal(doc.querySelector('#profile-photo-skip').textContent,'Close');
  }
  assert.equal(updates.length,1);
});

test('Skipping incomplete profile requests saves only the display preference and returns home after confirmation', async t => {
  for (const mode of ['full','edit','roadmap','guided','remaining','complete','coach']) {
    const w = dom('member/intake/index.html');
    t.after(() => w.close());
    const doc = w.document;
    const guided = ['roadmap','guided','remaining'].includes(mode);
    const completed = ['remaining','complete'].includes(mode);
    const answers = {basic1:'Saved answer'};
    if (completed) {
      for (const [prefix,count] of Object.entries({basic:4,health:133,discovery:63,rating:12})) {
        for (let i = 1; i <= count; i++) answers[prefix+i] = 'Saved';
      }
      Object.assign(answers,{height:'172 cm',weight:'72 kg'});
    }
    const record = {answers, carried:{}, items:{age:'pending'}, completed, roadmap:{}, roadmap_missing:mode==='roadmap'};
    const calls = [], writes = [], destinations = [];
    const user = {id:'self'};
    const files = {select:()=>files,eq:()=>files,order:()=>files,limit:()=>({data:[]})};
    w.RVA_ENV = {};
    w.supabase = {createClient:()=>({
      auth:{
        onAuthStateChange(){},
        getUser:async()=>({data:{user}}),
        getSession:async()=>({data:{session:{user}}}),
        async updateUser(change) {
          writes.push(structuredClone(change));
          if (writes.length===1) return {error:{message:'Unavailable'}};
          return {data:{user:{...user,user_metadata:change.data}}};
        }
      },
      from:()=>files,
      async rpc(name,{op}) {
        calls.push(op);
        return {data:op==='clients'?[]:op==='summary'?{roadmap_state:'in_progress'}:structuredClone(record)};
      }
    })};
    run(w,'member/profile-preferences.js');
    for (const name of ['questions','health-questions','health-guide']) run(w,'member/intake/'+name+'.js');
    // Capture navigation without leaving the test document.
    w.Function('location',fs.readFileSync('member/intake/intake.js','utf8'))({
      search:guided?'?health-score':mode==='coach'?'?coach':'', replace:url=>destinations.push(url)
    });
    await tick();
    if (mode==='edit' || mode==='complete') {
      const label = completed ? 'Update your profile' : 'Edit saved answers';
      [...doc.querySelectorAll('button')].find(b=>b.textContent===label).click();
      await tick();
    }
    const skip = doc.querySelector('#profile-skip');
    if (mode==='complete' || mode==='coach') {
      assert.equal(skip,null);
      continue;
    }
    assert.equal(doc.querySelectorAll('#profile-skip').length,1,mode);
    assert.equal(skip.type,'button');
    if (mode==='remaining') assert(skip.closest('#health-answers-next'));
    const field = doc.querySelector('form textarea');
    if (field) {
      field.value = 'Unsaved entry';
      field.dispatchEvent(new w.Event('input'));
    }
    skip.click();
    await tick();
    assert.deepEqual(destinations,[]);
    assert.match(doc.querySelector('[role=status]').textContent,/Could not dismiss/);
    assert.equal(skip.disabled,false);
    if (field) {
      assert.equal(field.value,'Unsaved entry');
      assert.equal(field.disabled,false);
    }
    skip.click();
    await tick();
    assert.deepEqual(destinations,['/member/app/']);
    assert.deepEqual(calls,guided?['summary','read']:['read']);
    assert.deepEqual(writes,Array(2).fill({data:{[dismissalKey]:true}}));
  }
});

test('Today shows the current Health Score with streak and level, without Roadmap prompts or driver scores', t=>{
  const w=dom('member/app/index.html');
  t.after(()=>w.close());
  run(w,'member/navigation/member-dock.js');
  run(w,'member/app/dashboard-view.js');
  const d=w.document;
  w.RVAClientDashboardView.render(d,{streak:5,dashboard_level:'Level 2',health_score:78},false,
    {summary:()=>({starting_score:72,score_source:'coach'})});
  assert.equal(d.querySelector('#streak-value').textContent,'5');
  assert.equal(d.querySelector('#level-value').textContent,'Level 2');
  assert.equal(d.querySelector('#dashboard-overview #dashboard-score').hidden,false);
  assert.equal(d.querySelector('#health-score').textContent,'78');
  assert.equal(d.querySelector('#health-caption').textContent,'Recorded score');
  assert.equal(d.querySelector('#score-guidance,a[href="/member/roadmap/"]'),null);
  assert.doesNotMatch(d.querySelector('#client-workspace').textContent,/starting score|Roadmap|driver score|meal plan|nutrition target/i);
});

test('Today accepts a released starting score and a true zero, then clears the card on sign-out', t => {
  const w = dom('member/app/index.html');
  t.after(() => w.close());
  run(w,'member/app/dashboard-view.js');
  const d = w.document;
  const card = d.querySelector('#dashboard-score');
  const score = card.querySelector('#health-score');
  const starting = {summary:()=>({starting_score:78, score_source:'roadmap', roadmap_state:'completed'})};
  assert.equal(card.hidden,true);
  w.RVAClientDashboardView.renderScore(d, {health_score:101}, false, starting);
  assert.equal(card.hidden,false);
  assert.equal(score.textContent,'78');
  assert.equal(card.querySelector('#health-caption').textContent,'Starting score');
  w.RVAClientDashboardView.renderScore(d, {health_score:0}, false, starting);
  assert.equal(score.textContent,'0');
  assert.equal(card.hidden,false);
  w.RVAClientDashboardView.render(d,null);
  assert.equal(score.textContent,'');
  assert.equal(card.hidden,true);
  for (const health_score of [null, '', false, -1, 101, 'unknown']) {
    w.RVAClientDashboardView.renderScore(d, {health_score}, false, {summary:()=>({starting_score:101})});
    assert.equal(card.hidden,true);
    assert.equal(score.textContent,'');
  }
});

test('Today shows three shortcuts and only the current member’s notification titles', async t => {
  const w = dom('member/app/index.html');
  t.after(() => w.close());
  const doc = w.document;
  const titles = doc.getElementById('today-notifications');
  assert.deepEqual(Array.from(doc.querySelectorAll('.today-shortcuts a'), a => [a.textContent, a.pathname]), [
    ['Habits', '/member/habits/'], ['Nutrition', '/member/nutrition/'], ['Workouts', '/member/workouts/'],
  ]);
  const reads = [];
  let paid = false, authEvent, response;
  w.RVA_ENV = {};
  w.supabase = { createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'member' } } }),
      onAuthStateChange(fn) { authEvent = fn; },
    },
    rpc: async name => ({ data: name === 'member_paid_access_allowed' ? paid : null }),
    from(table) {
      const query = [table];
      reads.push(query);
      return {
        select(fields) { query.push(fields); return this; },
        order(field, options) { query.push(field, options.ascending); return this; },
        limit(count) { query.push(count); return response; },
      };
    },
  }) };
  run(w, 'member/app/dashboard-view.js');
  run(w, 'member/app/client-shell.js');
  await tick();
  assert.equal(doc.getElementById('client-workspace').hidden, true);
  assert.equal(reads.length, 0);

  const refresh = async result => {
    response = result;
    w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true }));
    await tick();
  };
  paid = true;
  await refresh({ data: [{ title: '<b>Meeting</b>', link_url: 'https://example.org' }, { title: '  ' }, { title: 'Class' }] });
  assert.deepEqual(reads, [
    ['my_notifications', 'title,created_at', 'created_at', false, 3],
    ['my_coach_ping', 'id,coach_name,message'],
  ]);
  assert.deepEqual(Array.from(titles.children, item => item.textContent), ['<b>Meeting</b>', 'Class']);
  assert.equal(titles.querySelector('b, a'), null);
  assert.equal(titles.closest('a').getAttribute('href'), '/member/account/#notifications');
  await refresh({ error: { code: '42501' } });
  assert.equal(titles.textContent, '');
  await refresh({ data: [] });
  assert.equal(titles.textContent, 'No notifications yet.');
  await refresh({ data: [{ title: 'Private' }] });
  let finish;
  await refresh(new Promise(resolve => { finish = resolve; }));
  authEvent('SIGNED_OUT', null);
  assert.equal(titles.textContent, '');
  finish({ data: [{ title: 'Delayed' }] });
  await tick();
  assert.equal(titles.textContent, '');
});

test('Today renders one coach ping as text, dismisses its ID and ignores a late read after sign-out', async t => {
  const w = dom('member/app/index.html');
  t.after(() => w.close());
  const get = id => w.document.getElementById(id);
  let authEvent, dismissed, finish;
  let ping = {data:{id:'current', coach_name:'Coach Kelly', message:'<b>Walk</b> for 10 minutes.'}};
  w.RVA_ENV = {};
  w.supabase = {createClient: () => ({
    auth: {
      getUser: async () => ({data:{user:{id:'member'}}}),
      onAuthStateChange(fn) { authEvent = fn; },
    },
    async rpc(name,args) {
      if (name === 'dismiss_coach_ping') {
        dismissed = args.p_id;
        ping = {data:null};
      }
      return {data:name === 'member_paid_access_allowed'};
    },
    from(table) {
      return {
        select() { return this; }, order() { return this; }, limit() { return {data:[]}; },
        maybeSingle() { assert.equal(table,'my_coach_ping'); return ping; },
      };
    },
  })};
  run(w,'member/app/dashboard-view.js');
  run(w,'member/app/client-shell.js');
  await tick();
  assert.equal(get('coach-ping').hidden,false);
  assert.equal(get('coach-ping-title').textContent,'From Coach Kelly');
  assert.equal(get('coach-ping-body').textContent,ping.data.message);
  assert.equal(get('coach-ping-body').querySelector('b'), null);
  get('coach-ping-dismiss').click();
  await tick();
  assert.equal(dismissed,'current');
  assert.equal(get('coach-ping').hidden,true);
  ping = new Promise(resolve => {finish = resolve;});
  w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));
  await tick();
  authEvent('SIGNED_OUT');
  finish({data:{id:'late',message:'Private'}});
  await tick();
  assert.equal(get('coach-ping-body').textContent,'');
});
