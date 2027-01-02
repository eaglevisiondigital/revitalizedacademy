const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {Client} = require('pg');
const {JSDOM} = require('jsdom');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw Error('Disposable loopback test database required');
}
const read = file => readFileSync(resolve(__dirname,'../..',file),'utf8');

test('portal reloads a saved two-payment schedule and preserves a previous signing credit',async t=>{
  const db = new Client();
  await db.connect();
  t.after(()=>db.end());
  await db.query('BEGIN');
  try {
    const {rows:[guard]} = await db.query('SELECT current_database() AS name,provider_mode FROM private.payment_configuration WHERE singleton');
    assert.equal(guard.name,process.env.RVA_TEST_DATABASE);
    assert.equal(guard.provider_mode,'sandbox');
    await db.query(read('tests/backend/intensive-provision.sql'));
    for (const file of ['legacy','fixtures','finance']) await db.query(read('supabase/tests/intensive/'+file+'.sql'));
    const {rows:[{f}]}=await db.query("SELECT pg_temp.signed_enrollment('total_wellness_12_annual','US') f");
    await db.query("SELECT pg_temp.finance_rpc($1,'credit','Verified prior signing credit',$2)",[f,{amount_cents:1000000}]);
    await db.query('SELECT pg_temp.as_test_user($1,$2)',[f.staff_id,'test-staff-'+f.staff_id+'@example.invalid']);
    await db.query('SET LOCAL ROLE authenticated');

    const html=read('portal/index.html').match(/<section id="enrollment-adjustments"[\s\S]*?<\/section>/)[0];
    const {window}=new JSDOM(html,{runScripts:'outside-only'});
    t.after(()=>window.close());
    const doc=window.document;
    const readRPC='enrollment_finance_context';
    const writeRPC='record_enrollment_finance_action';
    const calls=[];
    let pending;
    async function rendered() {
      // jsdom's window adopts the driver's Promise in a separate realm.
      await pending;
      await new Promise(resolve=>setImmediate(resolve));
      assert.ok(query('dl'),text('#adjustment-status')+' '+text('#adjustment-body'));
    }
    function rpc(name,args) {
      calls.push(name);
      const params=[args.p_contact_id,args.p_activation_id];
      assert.equal(params[0],f.contact_id);
      if (name===writeRPC) {
        assert.equal(params[1],f.activation_id);
        params.push(args.p_action,args.p_reason,args.p_payload,args.p_nonce);
      } else assert.equal(name,readRPC);
      const sql=name===readRPC?'SELECT public.enrollment_finance_context($1,$2) data':
        'SELECT public.record_enrollment_finance_action($1,$2,$3,$4,$5,$6) data';
      pending=db.query(sql,params).then(response=>response.rows[0]);
      return pending;
    }
    window.RA_PORTAL={currentStaffRole:()=> 'owner',currentUserId:()=>f.staff_id,
      hasPermission:cap=>cap==='finance.manage',authClient:{rpc}};
    window.eval(read('portal/portal-enrollment-adjustments.js'));
    const query=selector=>doc.querySelector(selector);
    const text=selector=>query(selector).textContent.replace(/\s+/g,' ');
    const click=label=>{
      const button=[...doc.querySelectorAll('button')].find(b=>b.textContent===label && !b.closest('[hidden]'));
      assert.ok(button,'Missing visible control '+label+' '+text('#adjustment-status'));
      button.click();
    };
    const enter=(name,value,index=0)=>{
      const input=doc.querySelectorAll('[name="'+name+'"]')[index];
      input.value=value;
      for (const type of ['input','change']) input.dispatchEvent(new window.Event(type,{bubbles:true}));
    };
    doc.dispatchEvent(new window.CustomEvent('ra:contact-opened',{detail:{contactId:f.contact_id,contact:{id:f.contact_id}}}));
    click('Open manual override');
    await rendered();
    assert.match(text('dl'),/CreditedUSD 10,000\.00Balance dueUSD 20,000\.00/);
    enter('action','plan');
    enter('due_on','2027-05-01');enter('installment','8000');
    click('Add payment');
    enter('due_on','2027-06-01',1);enter('installment','12000',1);
    enter('reason','Two approved installments');
    click('Review adjustment');
    assert.deepEqual(calls,[readRPC]);
    click('Confirm and save');
    await rendered();
    assert.match(text('#adjustment-status'),/Adjustment saved/);
    click('Close manual override');
    assert.equal(text('#adjustment-body'),'');
    click('Open manual override');
    await rendered();
    assert.deepEqual(calls,[readRPC,writeRPC,readRPC]);
    assert.match(text('dl'),/CreditedUSD 10,000\.00Balance dueUSD 20,000\.00/);
    assert.match(text('details'),/Scheduled payments \(2\)2027-05-01 · USD 8,000\.002027-06-01 · USD 12,000\.00/);
    assert.match(text('#adjustment-body'),/Verified prior signing credit/);
    assert.match(text('#adjustment-body'),/Two approved installments/);
    await db.query('RESET ROLE');
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  } finally {
    await db.query('ROLLBACK');
  }
});
