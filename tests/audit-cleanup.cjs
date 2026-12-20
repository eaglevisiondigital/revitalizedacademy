'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const {syntheticDirectory,measure}=require('./audit-cleanup-hosted.cjs');
const read=name=>fs.readFileSync('portal/'+name,'utf8');
const settle=()=>new Promise(setImmediate);
const staging='bvooallokgfktssadsrv';
const isolated=projectRef=>({environment:'staging',projectRef,supabaseUrl:'https://'+projectRef+'.supabase.co'});
const expected=[['domain',['R1']],['mailbox',['R2']],['name',['R3']],['all',['R1','R2','R3']]];
async function setup(t) {
  const {window:w}=new JSDOM(read('index.html'),{runScripts:'outside-only',url:'https://preview.example.invalid/portal/'});
  t.after(()=>w.close());
  w.RVA_ENV={...isolated(staging),allowedOrigins:[w.location.origin]};
  w.eval('('+syntheticDirectory.toString()+')()');
  const fixture=w.RA_PORTAL;
  w.supabase={createClient:()=>({...fixture.authClient,auth:{onAuthStateChange(){},getSession:()=>new Promise(()=>{})}})};
  w.eval(read('portal.js'));
  Object.assign(w.RA_PORTAL,fixture);
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  for(const name of ['portal-people.js','portal-people-directory.js','portal-team-calendar.js'])w.eval(read(name));
  const data=selector=>JSON.parse(JSON.stringify(w.eval('('+measure.toString()+')("'+selector+'")')));
  const flags=selector=>data(selector).flags.map(f=>[f.id,f.reasons]);
  await settle();
  return {w,data,flags,el:id=>w.document.getElementById(id)};
}

test('owner review reasons are independent, preserve three clean rows and never select contacts',async t=>{
  const {w,data,flags,el}=await setup(t);
  const directory='#contacts-body';
  assert.deepEqual(flags(directory),expected);
  assert.equal(data(directory).rows,7);
  assert.equal(data(directory).selected,0);
  assert.equal(el('people-selected-count').textContent,'0 selected');
  const rows=await w.RA_PORTAL.authClient.from('contacts').select('*');
  w.RA_PORTAL.renderContacts(rows.data);
  assert.deepEqual(flags(directory),expected);
  await w.RA_PORTAL.loadDashboard();
  await settle();
  for(const selector of ['#followup-list','#task-list',directory,'#team-calendar-list']){
    assert.deepEqual(flags(selector),expected,selector);
  }
  w.document.querySelector('.team-calendar-person button').click();
  assert.deepEqual(flags('dialog[open]'),[expected[0]]);
});

test('both pickers preserve contact identifiers, current value and original text',async t=>{
  const {w,flags,el}=await setup(t);
  el('people-add-button').click();
  await settle();
  el('calendar-booking').open=true;
  el('calendar-person-mode').value='existing';
  el('calendar-search').value='alex';
  el('calendar-person-mode').dispatchEvent(new w.Event('change'));
  await settle();
  for(const id of ['people-referrer','calendar-contact']){
    const select=el(id);
    assert.deepEqual(flags('#'+id),expected);
    assert.equal(select.value,'');
    assert.equal(select.options[1].value,'domain');
    assert.match(select.options[1].label,/R1 reserved/);
    assert.doesNotMatch(select.options[1].textContent,/Review only/);
  }
  w.RA_PORTAL.currentStaffRole=()=>'coach';
  w.document.dispatchEvent(new w.Event('ra:permissions-loaded'));
  await settle();
  assert.equal(w.document.querySelectorAll('[data-review-id]').length,0);
  assert.doesNotMatch(el('people-referrer').options[1].label,/Review only/);
});

test('only the exact two isolated project bindings and owner role produce hints',async t=>{
  const {w}=await setup(t);
  const card=w.document.createElement('div');
  const row=Object.freeze({id:'one',email:'Demo+3@example.invalid',first_name:'Fake',last_name:'Person'});
  for(const env of [undefined,{}, {...isolated(staging),environment:'production'}, {...isolated(staging),environment:'local'},
    isolated('unknown'),{...isolated(staging),supabaseUrl:'https://other.example.invalid'},
    {...isolated(staging),supabaseUrl:isolated('ferlxtisjxdvkjkgkqiy').supabaseUrl}]){
    w.RVA_ENV=env;
    w.RA_PORTAL.appendReviewHint(card,row);
    assert.equal(card.children.length,0);
  }
  for(const ref of [staging,'ferlxtisjxdvkjkgkqiy']){
    w.RVA_ENV=isolated(ref);
    for(const role of [null,'coach','admin','support','owner']){
      w.RA_PORTAL.currentStaffRole=()=>role;
      w.RA_PORTAL.appendReviewHint(card,row);
      assert.equal(card.children.length,role==='owner'?1:0);
      card.replaceChildren();
    }
  }
});
