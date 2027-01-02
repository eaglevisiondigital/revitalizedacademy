const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');

const activeBanner = 'Enrollment is complete and member access is active.';
const tick = () => new Promise(setImmediate);

function drawer(t) {
  const { window } = new JSDOM(readFileSync('portal/index.html', 'utf8'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  const { document } = window;
  const views = new Map();
  const client = {
    auth: { onAuthStateChange() {} },
    async rpc(name, { p_contact_id: id }) {
      if (name !== 'production_client_enrollment_state') return { data: { plans: [] } };
      const record = views.get(id);
      if (record.failed) return { error: Error('TEST read failed') };
      return { data: {
        enrollment_created: true, activation_id: id, activation_status: 'active',
        agreement_publication_status: 'released', agreement_mapping_ready: true,
        member_access: 'active', membership_status: 'active', account_claimed: true, ready_for_access: true,
        ...record.enrollment
      } };
    },
    from(table) {
      const filters = {};
      return {
        select() { return this; }, order() { return this; }, in() { return this; }, limit() { return this; },
        maybeSingle() { return this; },
        eq(column, value) { filters[column] = value; return this; },
        async then(resolve) {
          const id = filters.contact_id || filters.membership_id || filters.id || filters.journey_id;
          const record = views.get(id);
          if (table === 'membership_entitlements' || table === 'contact_journey_steps') await record.delay;
          const data = {
            admin_contact_journey_summary: { journey_id: id, journey_name: id, journey_status: 'active' },
            client_access: { membership_id: id, status: 'active' },
            client_memberships: { activation_id: record.activation || id, status: 'active' },
            membership_entitlements: record.empty ? [] : [{ label: id, status: 'active' }]
          };
          resolve({ data: data[table] || [] });
        }
      };
    }
  };
  window.RA_PORTAL = {
    authClient: client, currentUserId: () => 'TEST Owner', currentStaffRole: () => 'owner',
    hasPermission: () => true, titleCase: text => text
  };
  for (const file of ['journey', 'client-foundation', 'client-lifecycle']) {
    window.eval(readFileSync('portal/portal-' + file + '.js', 'utf8'));
  }
  const open = async (id, enrollmentStatus, record = {}) => {
    views.set(id, record);
    document.dispatchEvent(new window.CustomEvent('ra:contact-opened', {
      detail: { contactId: id, contact: { id }, enrollmentStatus }
    }));
    await tick();
  };
  return { open, text: (id = 'lifecycle-next') => document.getElementById(id).textContent };
}

test('Active banner depends on the same enrollment workflow and linked entitlements shown in the drawer', async t => {
  const { open, text } = drawer(t);
  await open('TEST active', 'completed');
  assert.equal(text(), activeBanner);
  await open('TEST mismatch', 'not_started', { empty: true });
  assert.match(text(), /Enrollment not started/);
  assert.equal(text('client-entitlement-count'), '0 included features');
  await open('TEST incomplete', 'in_progress');
  assert.notEqual(text(), activeBanner);
  for (const record of [
    { empty: true }, { activation: 'another activation' }, { enrollment: { ready_for_access: false } },
    { enrollment: { member_access: 'suspended' } }, { enrollment: { account_claimed: false } }
  ]) {
    await open('TEST refresh', 'completed', record);
    assert.notEqual(text(), activeBanner);
  }
});

test('Late journey and benefit responses and failed reads cannot restore the previous contact banner', async t => {
  const { open, text } = drawer(t);
  let finish;
  await open('TEST late', 'completed', { delay: new Promise(resolve => { finish = resolve; }) });
  assert.notEqual(text(), activeBanner);
  await open('TEST current', 'completed');
  assert.equal(text(), activeBanner);
  finish();
  await tick();
  assert.equal(text('journey-route'), 'TEST current');
  assert.equal(text('client-entitlements-preview'), 'TEST current');
  await open('TEST unavailable', 'not_started', { failed: true });
  assert.notEqual(text(), activeBanner);
  assert.match(text('lifecycle-status'), /TEST read failed/);
});

function paymentDrawer(t) {
  const {window}=new JSDOM(readFileSync('portal/index.html','utf8'),{runScripts:'outside-only'});
  t.after(()=>window.close());
  const doc=window.document;
  const state={enrollment_created:true,activation_id:'example enrollment',program_code:'total-wellness-12',
    agreement_status:'signed',agreement_mapping_ready:true,payment_status:'pending',payment_satisfied:false};
  const matched={status:'payment_received',sent_at:'2026-07-15',provider_status:'paid',currency:'CAD',
    total_cents:12500,ledger_paid_cents:12500,description:'Synthetic invoice'};
  const fixture={rows:[matched],state,matched,viewer:'owner',view:true,manage:true,requests:[]};
  window.RA_PORTAL={
    currentUserId:()=>fixture.viewer,currentStaffRole:()=>'owner',
    hasPermission:key=>key==='finance.view'?fixture.view:fixture.manage,
    authClient:{
      auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{}}})},
      rpc:async name=>{
        fixture.requests.push(name);
        if(name==='production_client_plan_options')return {data:{plans:[]}};
        if(name==='production_client_enrollment_state'){
          await fixture.waitForEnrollment;
          return {data:{...state}};
        }
        throw Error('Unexpected RPC');
      }
    }
  };
  window.fetch=async(path,opts)=>{
    fixture.requests.push(path);
    const rows=await fixture.rows;
    return {ok:true,json:async()=>rows};
  };
  for(const file of ['portal-client-lifecycle','portal-invoices'])window.eval(readFileSync('portal/'+file+'.js','utf8'));
  const emit=(name,detail)=>doc.dispatchEvent(new window.CustomEvent('ra:'+name,{detail}));
  return Object.assign(fixture,{
    open:async(id='example contact')=>{emit('contact-opened',{contactId:id,contact:{id}});await tick();},
    refresh:async()=>{doc.getElementById('invoice-refresh').click();await tick();},
    emit,text:()=>doc.getElementById('lifecycle-next').textContent,
    summary:()=>doc.getElementById('lifecycle-state').textContent,
    actions:()=>[...doc.querySelectorAll('#invoices-list button')].map(b=>b.textContent)
  });
}

test('A matched contact invoice prompts review without crediting a pending enrollment or changing invoice actions',async t=>{
  const drawer=paymentDrawer(t);
  let release;
  drawer.waitForEnrollment=new Promise(resolve=>{release=resolve;});
  await drawer.open();
  release();
  await tick();
  const summary=drawer.summary();
  assert.match(summary,/Awaiting (?:signing )?payment/);
  for(const [status,expected] of [['payment_received',['Reconcile']],['reconciled',['Mark paid']],['paid',[]]]){
    drawer.rows=[{...drawer.matched,status,provider_status:'settled'}];
    await drawer.refresh();
    assert.match(drawer.text(),/invoice for this contact.*pending.*Finance.*existing credits/);
    assert.doesNotMatch(drawer.text(),/Create.*invoice|Create a private payment link/);
    assert.equal(drawer.summary(),summary);
    assert.deepEqual(drawer.actions(),expected);
  }
  drawer.emit('client-foundation-loaded',{contactId:'example contact'});
  assert.match(drawer.text(),/invoice for this contact/);
  assert.ok(drawer.requests.every(path=>['production_client_plan_options','production_client_enrollment_state',
    '/api/payments/staff-invoice-list'].includes(path)));
});

test('A delayed invoice list, refunds, unrelated enrollments and identity changes cannot carry forward a payment warning',async t=>{
  const d=paymentDrawer(t);
  let finish;
  d.rows=new Promise(resolve=>{finish=resolve;});
  await d.open();
  assert.doesNotMatch(d.text(),/invoice for this contact/);
  finish([d.matched]);
  await tick();
  assert.match(d.text(),/invoice for this contact/);
  for(const patch of [{activation_id:'another enrollment'},{status:'refunded'},{status:'voided'},
    {status:'payment_review'},{ledger_paid_cents:0},{ledger_paid_cents:1},{provider_status:'failed'},
    {reversal_status:'processing'},{reversal_status:'review'},{sent_at:null}]){
    d.rows=[{...d.matched,...patch}];
    await d.refresh();
    assert.doesNotMatch(d.text(),/invoice for this contact/);
  }
  d.rows=[d.matched];
  await d.refresh();
  assert.match(d.text(),/invoice for this contact/);
  d.view=false;
  await d.refresh();
  assert.doesNotMatch(d.text(),/invoice for this contact/);
  d.view=true;
  d.rows=new Promise(resolve=>{finish=resolve;});
  await d.refresh();
  d.rows=[];
  await d.open('second contact');
  finish([d.matched]);
  await tick();
  assert.doesNotMatch(d.text(),/invoice for this contact/);
  d.rows=[d.matched];
  await d.refresh();
  assert.match(d.text(),/invoice for this contact/);
  d.viewer='another owner';
  d.emit('client-foundation-loaded',{contactId:'second contact'});
  assert.doesNotMatch(d.text(),/invoice for this contact/);
  d.emit('contact-closed');
  assert.equal(d.text(),'');
});

test('The payment warning preserves existing signing, legal, credit and access instructions',async t=>{
  const d=paymentDrawer(t);
  const original={...d.state};
  for(const patch of [{payment_satisfied:true},{payment_status:'partially_paid'},
    {agreement_status:'not_sent'},{agreement_publication_status:'held'},{agreement_mapping_ready:false},
    {signing_blocker:'Review required'},{staff_finance_review:true},{activation_id:null},{member_access:'suspended'},
    {enrollment_created:false},{ready_for_access:true}]){
    Object.assign(d.state,original,{signing_blocker:null,agreement_publication_status:null,staff_finance_review:false,
      member_access:'onboarding',ready_for_access:false},patch);
    await d.open();
    assert.doesNotMatch(d.text(),/invoice for this contact/);
  }
});
