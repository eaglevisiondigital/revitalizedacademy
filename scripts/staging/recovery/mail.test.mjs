import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {alias,mailbox,sendApproved} from './mail.mjs';

const id=()=>crypto.randomUUID();
const recipient='designated@example.invalid';
const sender='Example TEST <billing@example.invalid>';
const denied={message:'Invalid TEST delivery'};

// Process-local synthetic pins for denial tests only. No address, secret,
// fetch fallback or configurable pin is supplied to the deployed function.
function syntheticPins(t) {
  const original=crypto.hash;
  t.mock.method(crypto,'hash',(algorithm,value,...args)=>{
    if(algorithm==='sha256' && value===recipient)
      return '369b727e15aa10e94fa4dc082f5b37b9f783b0e905b40074690d5189fd9f6b00';
    if(algorithm==='sha256' && value===sender)
      return '3010f4a741500abb47de035f0744579b970a43fc7c5d6e88aa16d31fa35f1154';
    return original(algorithm,value,...args);
  });
}

function fixture(kind='failure') {
  const grant={exercise_id:id(),invoice_id:id(),attempt_id:id(),job_id:id(),kind};
  const job={...grant,id:grant.job_id,status:'sending',recipient:'test_inbox',currency:'CAD',
    amount_cents:9900,due_at:'2026-12-21T15:00:00Z',receipt_id:kind==='success'?id():null};
  delete job.job_id;
  const values={CONTEXT:'deploy-preview',RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_PREVIEW_ORIGINS:alias,
    RVA_BILLING_PREVIEW_SUPABASE_URL:'https://nqijwrtgnivvkocwqkmh.supabase.co',
    RVA_BILLING_PREVIEW_RECIPIENTS:recipient,RVA_BILLING_PREVIEW_RESEND_FROM:sender,
    RVA_BILLING_PREVIEW_RESEND_API_KEY:'offline-fixture'};
  const env={get:k=>values[k]};
  const calls=[];
  const rpc=async(action,actor,scope)=>{
    calls.push(action);
    assert.equal(actor,null);
    assert.deepEqual(scope,grant);
    assert(Object.isFrozen(scope));
    return job;
  };
  const transport=async()=>{calls.push('transport');throw Error('offline');};
  return {env,values,grant,job,calls,
    run:authorize=>sendApproved(rpc,env,transport,grant,authorize)};
}

test('deny missing, expired and non-boolean mail permission before any claim or setting read',async()=>{
  for(const permit of [undefined,async()=>false,async()=>null,async()=>'true',async()=>({ok:true})]){
    const f=fixture();
    f.env.get=()=>assert.fail('read while denied');
    await assert.rejects(f.run(permit),denied);
    assert.deepEqual(f.calls,[]);
  }
});

test('deny incomplete scopes, wildcard claims, expiry releases and caller-supplied destinations',async()=>{
  for(const invalid of [{exercise_id:undefined},{attempt_id:null},{invoice_id:'*'},{job_id:''},
    {kind:'expiry'},{kind:'other'},{recipient},{bcc:recipient},{body:'extra'}]){
    const f=fixture();
    Object.assign(f.grant,invalid);
    await assert.rejects(f.run(()=>assert.fail('invalid scope')),denied);
    assert.deepEqual(f.calls,[]);
  }
});

test('deny wrong preview, sender or recipient including a list with one valid address before claim',async t=>{
  syntheticPins(t);
  for(const drift of [
    {CONTEXT:'production'},{RVA_PAYMENTS_MODE:'live'},{RVA_PAYMENTS_PREVIEW_ORIGINS:alias.replace('456','350')},
    {RVA_BILLING_PREVIEW_SUPABASE_URL:'https://elsewhere.invalid'},
    {RVA_BILLING_PREVIEW_RESEND_FROM:sender.replace('Example','Other')},
    {RVA_BILLING_PREVIEW_RESEND_FROM:sender+'\r\nCc: another@example.invalid'},
    {RVA_BILLING_PREVIEW_RECIPIENTS:'another@example.invalid'},
    {RVA_BILLING_PREVIEW_RECIPIENTS:recipient+',another@example.invalid'},
    {RVA_BILLING_PREVIEW_RECIPIENTS:recipient+','+recipient},
    {RVA_BILLING_PREVIEW_RESEND_API_KEY:''}
  ]){
    const f=fixture();
    Object.assign(f.values,drift);
    assert.throws(()=>mailbox(f.env),denied);
    await assert.rejects(f.run(async()=>true),denied);
    assert.deepEqual(f.calls,[]);
  }
});

test('deny stale, unbound or misclassified claimed notices and unlinked receipts',async t=>{
  syntheticPins(t);
  for(const drift of [{id:id()},{exercise_id:id()},{invoice_id:id()},{attempt_id:id()},{kind:'resend'},
    {status:'cancelled'},{status:'queued'},{status:'unknown'},{status:'sent'},{status:undefined},
    {currency:'USD'},{amount_cents:100},{recipient:'other'},{due_at:null},{receipt_id:id()}]){
    const f=fixture();
    Object.assign(f.job,drift);
    await assert.rejects(f.run(async action=>{assert.equal(action,'mail_claim');return true;}),denied);
    assert.deepEqual(f.calls,['mail_claim']);
  }
  const f=fixture('success');
  f.job.receipt_id=null;
  await assert.rejects(f.run(async()=>true),denied);
  assert.deepEqual(f.calls,['mail_claim']);
});

test('deny dispatch after an emergency stop, expiry or binding change while claiming any message kind',async t=>{
  syntheticPins(t);
  for(const kind of ['failure','resend','past_due','success']){
    for(const drift of [null,{RVA_BILLING_PREVIEW_RECIPIENTS:'other@example.invalid'},
      {RVA_BILLING_PREVIEW_RESEND_API_KEY:'changed-fixture'},{CONTEXT:'production'}]){
      const f=fixture(kind),checks=[];
      await assert.rejects(f.run(async(action,scope)=>{
        checks.push(action);
        assert.deepEqual(scope,f.grant);
        if(action==='mail_claim')return true;
        if(!drift)return false;
        Object.assign(f.values,drift);
        return true;
      }),denied);
      assert.deepEqual(checks,['mail_claim','mail_send']);
      assert.deepEqual(f.calls,['mail_claim']);
    }
  }
});
