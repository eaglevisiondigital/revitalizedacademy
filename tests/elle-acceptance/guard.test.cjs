'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {canBook,configCheck,receiptCheck,patterns,expected,chicago,fullSeries,checksComplete}=require('./hosted.cjs').guard;
const projectRef='ferlxtisjxdvkjkgkqiy';
const commit='45b53b6d18472f5a797c3c2c696163ad5f8a4601';
const config={environment:'staging',appOrigin:'https://deploy-preview-463--revitalizedacademy.netlify.app',
  supabaseUrl:'https://'+projectRef+'.supabase.co',projectRef,paymentMode:'synthetic',supabaseKey:'sb_publishable_fixture'};
const fixture={calendarReady:true,isolatedMail:true,contact:{id:crypto.randomUUID(),email:'rva@example.invalid'}};
test('pins 463, revision and TEST project',()=>{
  assert(receiptCheck({commit,projectRef}));assert(configCheck(config));
  for(const change of [{projectRef:'other'},{commit:commit.slice(0,7)},{commit:''}])assert(!receiptCheck({commit,projectRef,...change}));
  for(const change of [{environment:'production'},{paymentMode:'existing'},{supabaseUrl:'https://other.invalid'},
    {appOrigin:config.appOrigin.replace('463','428')},{projectRef:'other'},{supabaseKey:''}])assert(!configCheck({...config,...change}));
});
test('calendar writes fail closed without every operator-verified prerequisite',()=>{
  assert(canBook(fixture));
  const staffId=crypto.randomUUID();
  assert(canBook({...fixture,staffId},staffId));
  assert(!canBook({...fixture,staffId},crypto.randomUUID()));
  assert(!canBook({...fixture,contact:{...fixture.contact,email:'rva-460-partner@example.invalid'}}));
  for(const change of [{isolatedMail:false},{isolatedMail:'true'},{calendarReady:false},{contact:{}},{staffId:'x'},
    {contact:{...fixture.contact,email:'rva@example.com'}},{contact:{...fixture.contact,email:'rva@example.invalid.com'}}])assert(!canBook({...fixture,...change}));
  assert(!canBook());assert(!canBook({}));
});
test('cleanup requires the unique complete series of the returned appointment',()=>{
  const series_id=crypto.randomUUID();
  const rows=patterns.monthly.map((_,i)=>({item_id:crypto.randomUUID(),series_id,frequency:'monthly',
    occurrence_number:i+1,occurrence_count:4}));
  const first=rows[0].item_id;
  assert(fullSeries(rows,first,'monthly'));
  assert(!fullSeries(rows,crypto.randomUUID(),'monthly'));
  assert(!fullSeries(rows.slice(0,3),first,'monthly'));
  assert(!fullSeries(rows,first,'daily'));
  for(const bad of [{item_id:first},{series_id:crypto.randomUUID()},{occurrence_number:2},{occurrence_count:5}]){
    assert(!fullSeries([...rows.slice(0,3),{...rows[3],...bad}],first,'monthly'));
  }
});
test('an error, unverified reload or missing cancellation leaves D2 open',()=>{
  const verified={countLimits:true,siblingsUnchanged:true};
  for(const [k,days] of Object.entries(patterns))verified[k]={reloadVerified:true,cancelled:days.length};
  assert(checksComplete(verified));
  for(const problem of [{error:'FAILED'},{reloadVerified:false},{cancelled:2},{cleanupError:'UNCONFIRMED'}]){
    assert(!checksComplete({...verified,weekly:{...verified.weekly,...problem}}));
  }
  assert(!checksComplete({...verified,siblingsUnchanged:false}));
});
test('series include leap day and inclusive end dates. Moving one keeps all three siblings',()=>{
  const month=patterns.monthly.map((_,n)=>expected('monthly',n,true));
  assert.deepEqual(month,['2028-02-01T10:30','2028-02-29T09:00','2028-03-31T09:00','2028-04-30T09:00']);
  for(const [key,increment] of Object.entries({daily:1,weekly:7,biweekly:14})){
    assert.equal(patterns[key].length,3);
    for(const n of [1,2])assert.equal(Date.parse(patterns[key][n])-Date.parse(patterns[key][n-1]),increment*86400000);
  }
});
test('Chicago results preserve wall time across daylight savings',()=>{
  assert.equal(chicago('2028-01-31T15:00:00Z'),expected('monthly',0));
  assert.equal(chicago('2028-02-01T16:30:00Z'),expected('monthly',0,true));
  assert.equal(chicago('2028-03-31T14:00:00Z'),expected('monthly',2));
});

test('booking requires the assigned TEST coach, a synthetic contact and mail isolation',()=>{
  const {validSpec}=require('./booking.cjs').guard;
  const id=crypto.randomUUID();
  const spec={users:{coach:{id}},codes:{coach:'a'.repeat(64)},
    fixture:{isolatedMail:true,coach:{id},member:{email:'appointment@example.invalid'}}};
  assert(validSpec(spec));
  for(const patch of [{isolatedMail:false},{coach:{id:crypto.randomUUID()}},{member:{email:'appointment@example.org'}}]){
    assert(!validSpec({...spec,fixture:{...spec.fixture,...patch}}));
  }
});
