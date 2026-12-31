import test from 'node:test';
import assert from 'node:assert/strict';
import {actor,catalog,manualTerms,options,terms} from './staff-catalog.mjs';

const states=['signed','unsigned','pending','catalog-only'];
const modes=['once','plan'];
const reason='TEST manual review';
const credit=(p,appliesTo,patch={})=>({
  provider:'terminal',reference:'TEST-External_123.4',date:'2028-02-29',
  amount:'0.01',currency:p.currency,appliesTo,...patch
});
const decimal=cents=>Math.floor(cents/100)+'.'+String(cents%100).padStart(2,'0');
function held(t){
  assert.equal(t.status,'held');
  assert.equal(t.collectionConsent,false);
  assert.equal(t.agreementAmended,false);
  assert.equal(t.hold.enrollmentHeld,true);
  assert.equal(t.hold.synthetic,true);
  for(const name of ['payment_enabled','canadian_currency_verified','collectionEnabled',
    'ledgerWrites','charged','providerConnected','mailSent','accessGranted','renewalEnabled','autoDebit']){
    assert.equal(t.hold[name],false,name);
  }
}
for(const p of catalog)for(const state of states){
  test('held manual requests and matching external credits '+p.key+' '+state,()=>{
    for(const mode of modes){
      for(const option of options(p,mode)){
        const t=manualTerms(actor,p.key,mode,option.id,state,'  '+reason+'  ');
        held(t);
        const signed=terms(actor,p.key,mode,option.id);
        assert.deepEqual(Object.keys(t).sort(),[...Object.keys(signed),'state','reason'].sort());
        assert.equal(t.state,state);
        assert.equal(t.reason,reason);
        assert.equal(t.key,p.key);
        assert.equal(t.price,p.revision);
        assert.equal(t.total,p.total);
        assert.equal(t.currency,p.currency);
        assert.deepEqual(t.installments,signed.installments);
        if(state==='signed'){
          assert.deepEqual(t,{...signed,state,reason});
        }else{
          assert.equal(t.agreement,null);
          assert.notEqual(t.enrollment,signed.enrollment);
          assert.notEqual(t.customer,signed.customer);
          assert.notEqual(t.enrollmentRevision,signed.enrollmentRevision);
        }
        const external=credit(p,mode,{amount:decimal(p.total)});
        const c=manualTerms(actor,p.key,'credit','external',state,reason,external);
        held(c);
        for(const k of ['key','staff','role','program','currency','plan','total','price','customer',
          'state','reason','enrollment','enrollmentRevision','agreement'])assert.equal(c[k],t[k],k);
        assert.deepEqual(c.installments,[]);
        assert.equal(c.mode,'credit');
        assert.equal(c.option,'external');
        assert.equal(c.cadence,null);
        assert.deepEqual(c.external,{provider:external.provider,reference:external.reference,
          date:external.date,currency:p.currency,appliesTo:mode,cents:p.total});
        assert.throws(()=>manualTerms(actor,p.key,'credit','external',state,reason,
          credit(p,mode,{amount:decimal(p.total+1)})));
        assert.throws(()=>manualTerms(actor,p.key,'credit','external',state,reason,
          credit(p,mode,{currency:p.currency==='CAD'?'USD':'CAD'})));
      }
    }
  });
}
test('Each offer, currency, mode and agreement state has a distinct held fixture',()=>{
  const requests=catalog.flatMap(p=>states.flatMap(state=>modes.map(mode=>
    manualTerms(actor,p.key,mode,options(p,mode)[0].id,state,reason))));
  assert.equal(requests.length,160);
  for(const field of ['enrollment','customer','enrollmentRevision']){
    assert.equal(new Set(requests.map(t=>t[field])).size,160);
  }
});
const p=catalog[0];
const once=(state='unsigned',why=reason)=>manualTerms(actor,p.key,'once','full',state,why);
const apply=patch=>manualTerms(actor,p.key,'credit','external','unsigned',reason,credit(p,'once',patch));
test('Manual review reason is required on requests and credits',()=>{
  for(const bad of ['',null,0,true,{},'  aB  ',' '.repeat(3),'A'.repeat(161),'reason\nchange']){
    assert.throws(()=>once('signed',bad));
    assert.throws(()=>manualTerms(actor,p.key,'credit','external','pending',bad,credit(p,'plan')));
  }
  for(const why of ['abc','A'.repeat(160)])assert.equal(once('unsigned',' '+why+' ').reason,why);
});
test('Manual state and record type cannot be supplied by an ineligible staff fixture',()=>{
  for(const state of ['','SIGNED','approved','waived',null,1])assert.throws(()=>once(state));
  for(const bad of [{}, {...actor,active:false},{...actor,permissions:[]},{...actor,testOnly:false}]){
    assert.throws(()=>manualTerms(bad,p.key,'once','full','unsigned',reason));
    assert.throws(()=>manualTerms(bad,p.key,'credit','external','signed',reason,credit(p,'once')));
  }
  for(const state of states){
    assert.throws(()=>manualTerms(actor,'unknown','once','full',state,reason));
    for(const [mode,option] of [['once','standard'],['plan','full'],['credit','external'],['other','full']]){
      assert.throws(()=>manualTerms(actor,p.key,mode,option,state,reason));
    }
    assert.throws(()=>manualTerms(actor,p.key,'once','full',state,reason,credit(p,'once')));
    assert.throws(()=>manualTerms(actor,p.key,'credit','full',state,reason,credit(p,'once')));
  }
});
test('External credits accept exactly four TEST provider names and a synthetic reference',()=>{
  for(const provider of ['cash','check','terminal','Square'])assert.equal(apply({provider}).external.provider,provider);
  for(const provider of ['square','Terminal','cheque','card','',null])assert.throws(()=>apply({provider}));
  for(const reference of ['',null,22,'TEST-','test-123','123','TEST- 123','TEST-@',' TEST-12','TEST-A/B','TEST-'+'x'.repeat(60)])assert.throws(()=>apply({reference}));
  for(const appliesTo of ['credit','',null,'installments','full'])assert.throws(()=>apply({appliesTo}));
  for(const patch of [{extra:1},{cents:1},{currency:'cad'},{currency:null}])assert.throws(()=>apply(patch));
});
test('External amounts use exact major-unit decimals without rounding',()=>{
  for(const [amount,cents] of [['0.01',1],['1',100],['3.1',310],['0.29',29],['10.99',1099]]){
    const c=apply({amount});
    assert.equal(c.external.cents,cents);
    assert.equal(c.total,p.total);
  }
  for(const amount of [0,1,0.01,null,'','-1','+2','00','0','0.00','0.001','1.001','1e2','.50','3.','4,25','1 2',' 1','1 ','1\n','Infinity','NaN','12345678912345679']){
    assert.throws(()=>apply({amount}));
  }
});
test('External credit date must be a real date in YYYY-MM-DD',()=>{
  for(const date of ['2028-02-29','2027-02-28','2026-12-31'])assert.equal(apply({date}).external.date,date);
  for(const date of [0,null,'','0000-01-01','2027-02-29','2028-02-30','2027-03-00','2028-4-21','2028-04-31','2028-13-01','2027-01-01T00:00:00Z'])assert.throws(()=>apply({date}));
});
