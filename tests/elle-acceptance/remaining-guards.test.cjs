'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {guard:{advertised,stale,monthly,prepaid,exerciseResult,reviewCadOffers},synthetic}=require('./remaining-checks.cjs');
test('staff editor must disclose the current offer and no retired monthly offer',()=>{
  const expected='$99 a month with a 3-month minimum. Or pay $267 for the first three months up front.';
  assert(advertised(expected));
  assert(!advertised(expected.replace('3-month minimum','one-month minimum')));
  assert(!advertised(expected+' CAD 89.00/month'));
  assert(!advertised(expected+' $89 per month'));
  assert(!stale('$890'));
  assert(!stale('CAD 89.95'));
  for(const text of ['CAD 89.00.','89.00 CAD','89/mo','eighty-nine dollars'])assert(stale(text));
});
const cad=()=>[
  ['monthly_99','CAD 99.00/month · 3-month minimum'],
  ['3_month_prepaid','CAD 267.00 for 3 months paid up front'],
  ['6_month','CAD 474.00 for 6 months'],
  ['annual','CAD 828.00 for 12 months']
].map(([code,text])=>({code:'holistic_foundations_'+code,text,disabled:false}));
const inspect=({code,text},name)=>({code,text,detail:text,body:'Program description '+text,
  images:['enrollment-'+name+'.png','enrollment-'+name+'-detail.png']});
test('CAD options require matching selected values, exact labels and a separate price detail',async()=>{
  const d={};
  await reviewCadOffers(d,cad().reverse(),inspect);
  assert.equal(d.detailsScanned,4);
  for(const key of ['monthly','prepaid','sixMonth','annual']){
    assert.equal(d[key].outcome,'PASS');
    assert(d[key].option&&d[key].selected&&d[key].detail);
    assert.equal(d[key].images.length,2);
  }
  const wrong={};
  await assert.rejects(reviewCadOffers(wrong,cad(),(option,name)=>{
    const actual=inspect(option,name);
    if(name==='monthly')actual.code='other';
    if(name==='prepaid')actual.text=cad()[0].text;
    if(name==='six-month')actual.detail=cad()[3].text;
    return actual;
  }),{reason:'ENROLLMENT_OFFER_MISMATCH',mismatch:true});
  assert(!wrong.monthly.selected&&!wrong.prepaid.selected&&!wrong.sixMonth.detail);
  assert.equal(wrong.annual.outcome,'PASS');
});
test('a missing CAD offer, disabled option or wrong term cannot pass on other choices',async()=>{
  for(const change of [rows=>rows.shift(),rows=>rows[0].disabled=true,
    rows=>rows[0].text=rows[0].text.replace('CAD','USD'),
    rows=>rows[0].text+=' advertised. The saved minimum is 1 month.',
    rows=>rows.push({...rows[0]})]){
    const options=cad(),d={};
    change(options);
    await assert.rejects(reviewCadOffers(d,options,inspect),{reason:'APPROVED_PLAN_NOT_OFFERED',mismatch:true});
    assert.equal(d.monthly.outcome,'FAIL');
    assert.equal(d.prepaid.outcome,'PASS');
    assert.equal(d.sixMonth.outcome,'PASS');
    assert.equal(d.annual.outcome,'PASS');
  }
});
test('scan retired pricing in disabled options and in details outside the four approved prices',async()=>{
  for(const disabled of [true,false]){
    const options=cad(),d={};
    options.push({code:'untrusted-code',text:disabled?'CAD 89.00/month':'Other plan',disabled});
    await assert.rejects(reviewCadOffers(d,options,(opt,name)=>name?inspect(opt,name):
      {...inspect(opt,name),body:'private copy 89 per month'}),{reason:'RETIRED_PICKER_PRICE',mismatch:true});
    assert.equal(d.retiredLabel,disabled);
    assert.equal(d.retiredDetail,!disabled);
    assert.equal(d.detailsScanned,disabled?4:5);
    assert.doesNotMatch(JSON.stringify(d),/private copy|untrusted-code/);
  }
});
test('one blocked inspection leaves independent results for all remaining choices',async()=>{
  const d={};
  await assert.rejects(reviewCadOffers(d,cad(),(opt,name)=>{
    if(name==='monthly')throw Object.assign(Error('private'),{name:'TimeoutError'});
    return inspect(opt,name);
  }),{reason:'INCOMPLETE_PICKER_SCAN',mismatch:false});
  assert.equal(d.monthly.outcome,'BLOCKED');
  assert.equal(d.monthly.reason,'CONTROL_TIMEOUT');
  assert.equal(d.annual.outcome,'PASS');
  assert.doesNotMatch(JSON.stringify(d),/private/);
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
