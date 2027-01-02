import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const shell = readFileSync('portal/index.html','utf8').match(/<section id="enrollment-adjustments"[\s\S]*?<\/section>/)[0];
const script = readFileSync('portal/portal-enrollment-adjustments.js','utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function enrollment() {
  return {activation_id:randomUUID(), program_code:'original', program_name:'Original offer', currency:'USD',
    total_cents:12000, credited_cents:3000, balance_cents:9000, agreement_status:'signed', access_status:'suspended',
    agreements:[{agreement_id:randomUUID(),name:'Program agreement',status:'sent'}],schedule:[],history:[]};
}

function panel(t, entries=[enrollment()], enrollmentAdjustmentExtensions) {
  const {window} = new JSDOM(shell,{runScripts:'outside-only'});
  t.after(()=>window.close());
  const {document} = window;
  const user = {id:randomUUID(),role:'owner',manage:true};
  const contactId = randomUUID();
  const reads = [], writes = [], events = [];
  const state = {enrollments:entries, programs:[{program_code:'original',name:'Original offer'},{program_code:'new',name:'New program'}]};
  function saved(args) {
    const e = entries.find(row=>row.activation_id===args.p_activation_id);
    const p = args.p_payload;
    if (p.enrollment_currency) e.currency=p.enrollment_currency;
    if (p.schedule) e.schedule=structuredClone(p.schedule);
    if (p.total_cents) e.total_cents=p.total_cents;
    if (p.program_code) e.program_code=p.program_code;
    const delta = p.amount_cents ? Math.round(p.amount_cents/(p.fx_rate||1)) : 0;
    e.credited_cents+=delta;
    e.balance_cents=e.total_cents-e.credited_cents;
    e.history.unshift({action:args.p_action,actor:user.id,actor_name:'Test officer',created_at:new Date().toISOString(),
      reason:args.p_reason,amount_cents:delta,details:p});
    return {data:structuredClone(state)};
  }
  const rpc = {read:()=>({data:structuredClone(state)}),write:saved};
  window.RA_PORTAL = {enrollmentAdjustmentExtensions,currentStaffRole:()=>user.role,currentUserId:()=>user.id,
    hasPermission:cap=>user.manage && cap==='finance.manage',
    authClient:{rpc:async(name,input)=>{
      const args=structuredClone(input);
      if(name==='enrollment_finance_context') {reads.push(args); return rpc.read(args);}
      assert.equal(name,'record_enrollment_finance_action');
      writes.push(args);
      return rpc.write(args);
    }}};
  for (const type of ['ra:lifecycle-enrollment-saved','ra:lifecycle-agreement-updated']) {
    document.addEventListener(type,event=>events.push({type,...event.detail}));
  }
  window.eval(script);
  const emit = (name,detail)=>document.dispatchEvent(new window.CustomEvent('ra:'+name,{detail}));
  const openContact = (id=contactId)=>emit('contact-opened',{contactId:id,contact:{id,first_name:'Sample',last_name:'Contact'}});
  const get = sel=>document.querySelector(sel);
  const getField = (name,i=0)=>document.querySelectorAll('[name="'+name+'"]')[i];
  const fill = (name,value,i)=>{
    const el=getField(name,i);
    assert.ok(el,'Missing field '+name);
    el.value=value;
    for (const type of ['input','change']) el.dispatchEvent(new window.Event(type,{bubbles:true}));
  };
  function click(label) {
    const el=[...document.querySelectorAll('button')].find(b=>b.textContent===label && !b.closest('[hidden]'));
    assert.ok(el,'Missing visible button '+label);
    assert.equal(el.disabled,false);
    el.click();
  }
  const text = (sel='#adjustment-body')=>get(sel).textContent.replace(/\s+/g,' ');
  const open = async()=>{openContact();get('#adjustment-open').click();await tick();};
  const action = (type, reason='  Approved by staff  ')=>{fill('action',type);fill('reason',reason);};
  const save = async()=>{click('Review adjustment');click('Confirm and save');await tick();};
  return {entries,user,contactId,reads,writes,events,emit,openContact,get,getField,fill,click,text,open,action,save,rpc,saved};
}

test('restricts every read and save to an owner or admin with finance.manage for the current contact',async t=>{
  const p=panel(t);
  p.user.role='coach';
  await p.open();
  assert.equal(p.get('section').hidden,true);
  p.user.role='admin';p.user.manage=false;
  p.emit('permissions-loaded');
  p.emit('enrollment-adjustments-requested',{contactId:p.contactId,activationId:p.entries[0].activation_id});
  assert.equal(p.reads.length,0);
  p.user.manage=true;p.emit('permissions-loaded');
  assert.equal(p.get('section').hidden,false);
  p.emit('enrollment-adjustments-requested',{contactId:randomUUID(),activationId:p.entries[0].activation_id});
  assert.equal(p.reads.length,0);
  p.emit('enrollment-adjustments-requested',{contactId:p.contactId,activationId:p.entries[0].activation_id});
  await tick();
  assert.deepEqual(p.reads,[{p_contact_id:p.contactId,p_activation_id:null}]);
  p.action('credit');p.fill('direction','apply');p.fill('amount','10');
  p.click('Review adjustment');p.user.manage=false;p.click('Confirm and save');
  assert.equal(p.writes.length,0);
  p.emit('permissions-loaded');
  assert.equal(p.text(),'');
  p.user.manage=true;p.user.id=randomUUID();p.emit('permissions-loaded');
  assert.equal(p.get('section').hidden,true);
});

test('receipt requires a reason, explicit exchange rate, exact minor units and a separate review',async t=>{
  const p=panel(t);await p.open();
  p.action('receipt','  ');
  p.fill('method','terminal');p.fill('reference',' Test-42 ');p.fill('provider',' Test Terminal ');
  p.fill('collected_on','2025-01-01');p.fill('amount','91.01');p.fill('currency','CAD');
  assert.equal(p.getField('fx_rate').disabled,false);
  assert.match(p.getField('fx_rate').parentElement.textContent,/CAD collected per 1 USD/);
  for(const rate of ['','0','2001','1.1234567']) {
    p.fill('fx_rate',rate);p.click('Review adjustment');assert.equal(p.get('fieldset').hidden,false);
  }
  p.fill('fx_rate','1.30');p.click('Review adjustment');
  assert.match(p.text('#adjustment-status'),/reason/);
  p.fill('reason','  Matched receipt  ');p.fill('amount','91.011');p.click('Review adjustment');
  assert.match(p.text('#adjustment-status'),/two decimal/);
  p.fill('amount','91.01');p.click('Review adjustment');
  assert.match(p.text(),/Credit USD 70\.01/);
  assert.match(p.text(),/Balance due USD 19\.99/);
  p.click('Back to edit');p.click('Review adjustment');
  assert.equal(p.writes.length,0);
  p.click('Confirm and save');await tick();
  const [args]=p.writes;
  assert.deepEqual(args.p_payload,{method:'terminal',reference:'Test-42',provider:'Test Terminal',collected_on:'2025-01-01',
    currency:'CAD',amount_cents:9101,fx_rate:1.3,expected_revision:0});
  assert.equal(args.p_reason,'Matched receipt');
  assert.equal(args.p_action,'receipt');
  assert.equal(args.p_activation_id,p.entries[0].activation_id);
  assert.equal(args.p_contact_id,p.contactId);
  assert.match(args.p_nonce,/^[0-9a-f-]{36}$/);
  assert.match(p.text(),/Test officer/);
  assert.ok(p.text().includes(p.user.id));
  assert.match(p.text(),/2025-01-01 · terminal · Test Terminal · Test-42 · CAD 91\.01/);
  assert.match(p.text('#adjustment-status'),/saved/);
});

test('unknown enrollment currency is chosen once and same-currency receipts have a unit rate',async t=>{
  const p=panel(t,[{...enrollment(),currency:null}]);await p.open();
  assert.equal(p.getField('enrollment_currency').value,'');
  assert.equal(p.getField('action'),undefined);
  p.fill('enrollment_currency','GBP');
  for(const [i,method] of ['cash','check','square','other'].entries()) {
    p.action('receipt');p.fill('method',method);p.fill('provider','Test');
    p.fill('reference','ID'+i);p.fill('collected_on','2025-01-02');p.fill('amount','10');
    assert.equal(p.getField('fx_rate').disabled,true);
    await p.save();
    const payload=p.writes[i].p_payload;
    assert.equal(payload.enrollment_currency,i===0?'GBP':undefined);
    assert.equal(payload.method,method);assert.equal(payload.fx_rate,1);
    assert.equal(payload.currency,'GBP');assert.equal(payload.expected_revision,i);
    assert.equal(p.getField('enrollment_currency'),undefined);
  }
});

test('signed, suspended enrollment supports surplus and reversal, bounded by credited amount',async t=>{
  const p=panel(t);await p.open();
  p.action('credit');p.fill('direction','apply');p.fill('amount','100.01');p.click('Review adjustment');
  assert.match(p.text(),/Surplus credit USD 10\.01/);
  p.click('Confirm and save');await tick();
  assert.match(p.text('dl'),/Surplus creditUSD 10\.01/);
  p.action('credit');p.fill('direction','reverse');p.fill('amount','130.02');p.click('Review adjustment');
  assert.match(p.text('#adjustment-status'),/exceeds/);
  p.fill('amount','40.01');await p.save();
  assert.deepEqual(p.writes.map(w=>w.p_payload.amount_cents),[10001,-4001]);
  assert.match(p.text('dl'),/Balance dueUSD 30\.00/);
});

test('existing credits and the reviewed installment schedule survive a fresh contact load',async t=>{
  const p=panel(t);await p.open();p.action('plan');
  assert.equal(p.getField('installment').value,'90.00');
  p.fill('due_on','2027-02-01');p.fill('installment','45');p.click('Add payment');
  p.fill('due_on','2027-01-01',1);p.fill('installment','44',1);p.click('Review adjustment');
  assert.match(p.text('#adjustment-status'),/date order/);
  p.fill('due_on','2027-03-01',1);p.click('Review adjustment');
  assert.match(p.text('#adjustment-status'),/outstanding balance/);
  p.fill('installment','45',1);await p.save();
  assert.deepEqual(p.writes[0].p_payload.schedule,[{due_on:'2027-02-01',amount_cents:4500},{due_on:'2027-03-01',amount_cents:4500}]);
  p.emit('contact-closed');assert.equal(p.text(),'');
  await p.open();assert.equal(p.reads.length,2);
  assert.match(p.text('dl'),/CreditedUSD 30\.00Balance dueUSD 90\.00/);
  assert.match(p.text('details'),/Scheduled payments \(2\)2027-02-01 · USD 45\.002027-03-01 · USD 45\.00/);
  assert.match(p.text(),/Adjustment history \(1\)/);
  p.action('plan');p.click('Use one payment');
  assert.equal(p.getField('installment',1),undefined);
  p.fill('due_on','2027-04-01');await p.save();
  assert.deepEqual(p.writes[1].p_payload,{schedule:[{amount_cents:9000,due_on:'2027-04-01'}],expected_revision:1});
});

test('changes signed terms for only the selected enrollment, including a fully credited schedule',async t=>{
  const p=panel(t,[enrollment(),enrollment()]);await p.open();
  assert.equal(p.getField('action'),undefined);
  p.fill('activation_id',p.entries[1].activation_id);p.action('terms');p.fill('program_code','new');
  p.fill('total','20');p.click('Use one payment');await p.save();
  assert.equal(p.writes[0].p_activation_id,p.entries[1].activation_id);
  assert.deepEqual(p.writes[0].p_payload,{program_code:'new',total_cents:2000,schedule:[],expected_revision:0});
  assert.equal(p.entries[0].total_cents,12000);
  assert.ok(p.events.some(e=>e.type==='ra:lifecycle-agreement-updated'));
  assert.match(p.text('dl'),/Surplus creditUSD 10\.00/);
});

test('signature requires signer, date, method, evidence reference and explicit agreement or paper record',async t=>{
  const p=panel(t);await p.open();
  const id=p.entries[0].agreements[0].agreement_id;
  for(const [i,method] of ['poa','paper','other'].entries()) {
    p.action('signature','Witnessed <img src=x>');p.fill('agreement_id',i===0?id:'paper-only');
    p.fill('method',method);p.fill('signer_name',' Test signer ');p.fill('signed_at','2025-01-01T11:30');
    p.click('Review adjustment');assert.equal(p.get('fieldset').hidden,false);
    p.fill('reference',' Evidence-1 ');
    if(method==='other') p.fill('other_method','Witness copy');
    await p.save();
    assert.deepEqual(p.writes[i].p_payload,{agreement_id:i===0?id:null,signer_name:'Test signer',
      signed_at:new Date('2025-01-01T11:30').toISOString(),method:i===2?'Witness copy':method,reference:'Evidence-1',expected_revision:i});
    assert.equal(p.get('img'),null);
    assert.match(p.text(),/Witnessed <img src=x>/);
  }
});

test('unconfirmed requests may retry only the same nonce and stale reviews require a fresh read',async t=>{
  const p=panel(t);await p.open();p.action('credit');p.fill('amount','1.00');p.fill('direction','apply');
  p.rpc.write=async()=>{throw Error('lost response');};
  await p.save();assert.equal(p.writes.length,1);
  p.rpc.write=p.saved;p.click('Retry same adjustment');await tick();
  assert.deepEqual(p.writes[0],p.writes[1]);
  p.action('credit');p.fill('amount','2.00');p.fill('direction','apply');
  p.rpc.write=()=>({error:{code:'40001'}});await p.save();
  assert.match(p.text('#adjustment-status'),/changed/);
  p.click('Reload enrollment');await tick();
  assert.equal(p.reads.length,2);assert.equal(p.writes.length,3);
  assert.equal(p.getField('action').value,'');
});

test('late contact reads, mismatched activations and save replies cannot affect another contact',async t=>{
  const p=panel(t);let resolve;
  const read=p.rpc.read;
  p.rpc.read=()=>new Promise(done=>{resolve=done;});
  await p.open();p.openContact(randomUUID());resolve(read());await tick();
  assert.equal(p.text(),'');p.rpc.read=read;
  p.openContact();p.emit('enrollment-adjustments-requested',{contactId:p.contactId,activationId:randomUUID()});await tick();
  assert.equal(p.getField('action'),undefined);
  await p.open();p.action('credit');p.fill('direction','apply');p.fill('amount','25');p.click('Review adjustment');
  p.rpc.write=()=>new Promise(done=>{resolve=done;});
  const confirm=p.get('form .lifecycle-actions .primary-button');
  confirm.click();confirm.click();assert.equal(p.writes.length,1);
  p.openContact(randomUUID());resolve(p.saved(p.writes[0]));await tick();
  assert.equal(p.text(),'');assert.equal(p.events.length,0);
});


test('optional actions use the same confirmation, reason and revision without replacing built-in actions', async t => {
  const entry = enrollment();
  const extension = {
    label: 'Fixture correction',
    available: (row,currencyChoice) => row.permitted === true && !currencyChoice,
    note: () => 'Review the fixture evidence.',
    fields: (grid,row,{select,required}) => {
      const field = select(grid,'Correction','fixture',[['confirmed','Confirmed']]);
      return () => ({payload:{decision:required(field)},lines:['Confirm fixture correction']});
    },
    history: (row,event,entry,node) => row.append(node('p','Recorded ' + event.details.decision)),
    updatesAgreement: true,
  };
  const p = panel(t,[entry],{fixture:extension,signature:extension});
  const requested = {contactId:p.contactId,activationId:entry.activation_id,action:'fixture'};
  p.openContact();
  p.emit('enrollment-adjustments-requested',requested);
  await tick();
  assert.ok(!p.get('[name="action"] option[value="fixture"]'));
  assert.equal(p.get('[name="action"] option[value="signature"]').textContent,'Record signature evidence');
  assert.match(p.text('#adjustment-status'),/permission/);
  entry.permitted = true;
  p.emit('enrollment-adjustments-requested',requested);
  await tick();
  assert.equal(p.getField('action').value,'fixture');
  assert.match(p.text(),/Review the fixture evidence/);
  p.fill('fixture','confirmed');
  p.fill('reason','Fixture evidence reviewed');
  p.click('Review adjustment');
  assert.equal(p.writes.length,0);
  p.click('Confirm and save');
  await tick();
  assert.equal(p.writes.length,1);
  assert.equal(p.writes[0].p_action,'fixture');
  assert.equal(p.writes[0].p_reason,'Fixture evidence reviewed');
  assert.deepEqual(p.writes[0].p_payload,{decision:'confirmed',expected_revision:0});
  assert.match(p.text(),/Recorded confirmed/);
  assert.deepEqual(p.events.map(e=>e.type),['ra:lifecycle-enrollment-saved','ra:lifecycle-agreement-updated']);
});
