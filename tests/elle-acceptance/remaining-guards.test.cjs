'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {guard:{advertised,stale,monthly,prepaid,exerciseResult},synthetic}=require('./remaining-checks.cjs');
test('staff editor must disclose the current offer and no retired monthly offer',()=>{
  const expected='$99 a month with a 3-month minimum. Or pay $267 for the first three months up front.';
  assert(advertised(expected));
  assert(!advertised(expected.replace('3-month minimum','one-month minimum')));
  assert(!advertised(expected+' CAD 89.00/month'));
  assert(!advertised(expected+' $89 per month'));
  assert(!stale('$890'));
});
test('two integer prices represent different periods',()=>{
  assert(monthly('USD 99.00/month · 3-month minimum'));
  assert(!monthly('USD 99.00 / week'));
  assert(prepaid('CAD 267.00 for 3 months paid up front'));
  assert(!prepaid('CAD 267.00 per month'));
  assert(synthetic('test@example.invalid'));
  assert(!synthetic('test@example.invalid.org'));
});
test('the workout card must agree with the assigned sets and reps and keep the cue separate',()=>{
  const exercise={sets:5,reps:'15',notes:'RPE 6-7'};
  const good=exerciseResult(exercise,['5 sets of 15 reps','30 sec rest'],['RPE 6–7']);
  assert(good.stored&&good.rendered&&good.separateNote&&!good.mismatch);
  assert(exerciseResult(exercise,['5 sets of 15 reps','5 sets of 15 reps'],['RPE 6-7']).mismatch);
  assert(exerciseResult(exercise,['5 sets of 15 reps','RPE 6-7'],[]).mismatch);
  const previous=exerciseResult({sets:2,reps:'8'},['2 sets of 8 reps'],[]);
  assert(!previous.stored&&!previous.rendered&&!previous.mismatch);
  assert(exerciseResult({sets:2,reps:'8'},['5 sets of 15 reps'],[]).mismatch);
});
