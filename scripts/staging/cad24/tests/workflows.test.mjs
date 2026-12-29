import test from 'node:test';
import assert from 'node:assert/strict';
import {demonstrate, transition, workflowFixture} from '../preview/workflows.mjs';

const reject = (record, action) => assert.throws(() => transition(record, action), /unavailable/);
const pause = {type: 'pause', role: 'finance'};
const resume = {type: 'resume', role: 'finance'};
const propose = {type: 'propose', role: 'finance', target: 'quarterly'};
const approve = {type: 'approve', role: 'assigned-payer', cents: 26700, months: 3, effectiveDay: 14, reviewDay: 1};
const review = {type: 'review'};

for (const id of ['R12','R13','R16','R22','R23']) {
  test(id + ' produces a deterministic immutable preview', () => {
    const sample = demonstrate(id);
    assert.deepEqual(Object.keys(sample), ['id','before','after','detail']);
    assert.equal(sample.id, id);
    assert.ok(Object.isFrozen(sample));
    assert.deepEqual(demonstrate(id), sample);
    for (const text of [sample.before,sample.after,sample.detail]) {
      assert.equal(typeof text, 'string');
      assert.ok(text.length > 0);
      assert.doesNotMatch(text, /https?:|@|<|undefined/);
    }
  });
}

test('Unlisted and ambiguous scenario names are refused', () => {
  for (const id of [undefined,12,'R14','R15','R17','r23','constructor','__proto__',['R12']])
    assert.throws(() => demonstrate(id), /unavailable/);
});

for (const [id, from, target] of [['R12','monthly','quarterly'],['R13','quarterly','monthly']]) {
  const source = workflowFixture(id);
  const change = {type:'replace', role:'finance', target, revision:1};
  test(id + ' replaces the existing pending terms and retires the prior setup version', () => {
    const updated = transition(source,change);
    assert.ok(Object.isFrozen(updated));
    assert.equal(source.plan,from);
    assert.deepEqual(updated,{...source, plan:target, revision:2});
    assert.equal(updated.started,false);
    assert.equal(updated.state,'pending');
    assert.equal(updated.nextDue,null);
    reject(updated,change);
    reject(updated,{...change, revision:2});
  });
  test(id + ' refuses stale, mismatched or unqualified assignments', () => {
    for (const delta of [{role:'assigned-payer'},{revision:0},{revision:'1'},{target:from},{target:'annual'},
      {type:'start'},{type:'approve'},{extra:true}]) reject(source,{...change,...delta});
    for (const delta of [{state:'active'},{anchored:true},{started:true},{mandate:true},{attemptOpen:true},
      {nextDue:1},{financeScope:false},{marketEligible:false},{membershipActive:false},{enrollmentAutopay:true},
      {activePlans:false},{currency:'USD'}]) reject({...source,...delta},change);
  });
}

test('R16 staff and assigned payer perform separate steps with no active conversion', () => {
  const initial = workflowFixture('R16');
  const offered = transition(initial,propose);
  assert.ok(Object.isFrozen(offered));
  assert.deepEqual(offered,{...initial,quote:'proposed'});
  const result = transition(offered,approve);
  assert.deepEqual(result,{...initial,quote:'scheduled'});
  assert.equal(result.plan,'monthly');
  assert.equal(result.nextDue,14);
  assert.equal(result.attemptOpen,false);
  reject(result,approve);
  reject(result,propose);
});

test('R16 requires an eligible active mandate, staff scope and a separate payer', () => {
  const initial = workflowFixture('R16');
  reject(initial,approve);
  reject(initial,{...propose,role:'assigned-payer'});
  for (const delta of [{financeScope:false},{commitmentMet:false},{state:'pending'},{cancelPending:true},
    {attemptOpen:true},{mandate:false},{anchored:false},{verifiedPayer:false},{enrollmentAutopay:true},
    {activePlans:false},{currency:'USD'},{marketEligible:false}]) reject({...initial,...delta},propose);
  const offered = transition(initial,propose);
  for (const role of ['finance','staff','other-payer',undefined]) reject(offered,{...approve,role});
  reject({...offered,verifiedPayer:false},approve);
});

test('R16 stale offers and altered terms do not count as approval', () => {
  const proposed = transition(workflowFixture('R16'),propose);
  for (const delta of [{type:'convert'},{effectiveDay:15},{months:1},{cents:9900},{reviewDay:14},
    {reviewDay:-1},{reviewDay:NaN},{reviewDay:1.5},{reviewDay:'1'},{extra:true}]) reject(proposed,{...approve,...delta});
  reject({...proposed,quote:'cancelled'},approve);
  reject({...proposed,nextDue:12},approve);
});

test('R22 staff pause excludes the active state, then resume preserves the same cycle and due day', () => {
  const start = workflowFixture('R22');
  const paused = transition(start,pause);
  assert.deepEqual(paused,{...start,state:'paused'});
  assert.deepEqual(transition(paused,resume),start);
  reject(start,resume);
  reject(paused,pause);
  reject(start,{...pause,role:'assigned-payer'});
  reject({...paused,financeScope:false},resume);
  reject({...start,attemptOpen:true},pause);
  reject({...paused,state:'processing'},resume);
});

test('R22 loss of CAD verification permits pause but blocks resume', () => {
  const paused = transition({...workflowFixture('R22'),cadVerified:false},pause);
  assert.equal(paused.state,'paused');
  reject(paused,resume);
  reject({...paused,cadVerified:'true'},resume);
});

for(const condition of ['membershipActive','accessActive','termsMatch','enrollmentReady']) {
  test('R23 failed '+condition+' clears next due and exits without an attempt', () => {
    const start = {...workflowFixture('R23'),accessActive:true,[condition]:false};
    const held = transition(start,review);
    assert.deepEqual(held,{...start,state:'hold',recurring:'attention',nextDue:null});
    assert.ok(Object.isFrozen(held));
    reject(held,review);
    reject({...start,[condition]:undefined},review);
  });
}

test('R23 cannot process eligible, already claimed, wrong-value or not-yet-due enrollments', () => {
  const original = workflowFixture('R23');
  for(const delta of [{accessActive:true},{attemptOpen:true},{nextDue:1},{currency:'USD'},{cents:10000},
    {plan:'quarterly'},{state:'cancelled'},{recurring:'attention'}]) reject({...original,...delta},review);
  reject(original,{type:'collect'});
});

test('Incomplete or non-data inputs are rejected before transition', () => {
  const source = workflowFixture('R12');
  const action = {type:'replace',role:'finance',target:'quarterly',revision:1};
  for(const key of Object.keys(source)) {
    const copy={...source};
    delete copy[key];
    reject(copy,action);
  }
  let observed=false;
  reject({...source,get currency(){ observed=true; return 'CAD'; }},action);
  reject(source,{...action,get role(){ observed=true; return 'finance'; }});
  assert.equal(observed,false);
  reject(source,null);
  reject(null,action);
});
