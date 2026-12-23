'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const html = readFileSync('portal/index.html','utf8');
const source = readFileSync('portal/portal-coaching.js','utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t) {
  const {window:w} = new JSDOM(html,{runScripts:'outside-only'});
  t.after(()=>w.close());
  const el=id=>w.document.getElementById(id);
  const writes=[];
  const deadlines = new Map();
  const reads=[];
  const schedule=w.setTimeout.bind(w);
  w.setTimeout=(fn,ms,...args)=>[12000, 3000].includes(ms) ? (deadlines.set(ms,fn), -1) : schedule(fn,ms,...args);
  w.RA_PORTAL={
    authClient:{
      from(table) {
        const filters={};
        let insert,signal;
        return {
          select(){return this;}, maybeSingle(){return this;}, single(){return this;},
          limit(){return this;}, order(){return this;},
          eq(key,value){filters[key]=value;return this;},
          insert(row){insert=row;return this;}, abortSignal(value){signal=value;return this;},
          then(resolve,reject) {
            if (insert) {
              assert.equal(table,'coaching_sessions');
              writes.push({insert,signal,resolve,reject});
              return;
            }
            if (table==='client_access') return resolve({data:{membership_id:'membership'}});
            if (table==='client_memberships') return resolve({data:{id:'membership',assigned_coach_id:'coach'}});
            if (['coaching_sessions','staff_coaching_sessions'].includes(table) && filters.id) {
              reads.push({table,filters,signal,resolve,reject});
              return;
            }
            resolve({data:[]});
          }
        };
      },
      rpc(name,args){
        if(name!=='save_contact_appointment')return Promise.resolve({data:[]});
        return {abortSignal(signal){return new Promise((resolve,reject)=>writes.push({name,args,signal,resolve,reject}));}};
      }
    },
    hasPermission:()=>true,currentUserId:()=>'coach',titleCase:s=>s,formatDate:s=>s,
    staffDirectory:()=>[{user_id:'coach',role:'coach',display_name:'Coach'}],
    scheduling:{location:()=>'https://zoom.us/j/00000000000',secondaryEmail:()=>el('coaching-secondary-email').value||null,prepare(){}},
    loadDashboard:async()=>{throw Error('independent dashboard failure');}
  };
  w.eval(source);
  const open=async id=>{
    w.document.dispatchEvent(new w.CustomEvent('ra:contact-opened',{detail:{contactId:id,contact:{id}}}));
    await settle();
    el('client-manage-coaching').click();
  };
  await open('client');
  const form=el('coaching-session-form');
  const button=form.querySelector('button[type=submit]');
  const status=el('coaching-session-status');
  const list=el('coaching-session-list');
  const agenda=el('coaching-session-agenda');
  agenda.value='Review walking plan';
  el('coaching-session-start').value='2026-12-15T14:00';
  el('coaching-session-end').value='2026-12-15T14:30';
  const submit=async()=>{
    form.dispatchEvent(new w.Event('submit',{cancelable:true}));
    await settle();
  };
  return {el,button,status,list,agenda,writes,submit,open,reads,expire(ms=12000){deadlines.get(ms)();}};
}

test('No capacity row allows a single Zoom booking and renders the confirmed row before dashboard reload',async t=>{
  const f=await fixture(t);
  assert.match(f.el('coaching-session-coach').textContent,/capacity not configured/);
  await f.submit();await f.submit();
  assert.equal(f.writes.length,1);
  const request=f.writes[0];
  assert.equal(request.insert.client_agenda,f.agenda.value);
  assert.equal(request.insert.location_url,'https://zoom.us/j/00000000000');
  assert.equal(Date.parse(request.insert.scheduled_end)-Date.parse(request.insert.scheduled_start),1800000);
  request.resolve({data:request.insert});await settle();
  assert.match(f.status.textContent,/scheduled/);
  assert.match(f.list.textContent,/Review walking plan/);
  assert.equal(f.agenda.value,'');
  assert.equal(f.button.disabled,false);
});

test('A coaching session saves the second address atomically and verifies it on recovery',async t=>{
  const f=await fixture(t);
  const partner='partner@example.invalid';
  f.el('coaching-secondary-email').value=partner;
  await f.submit();
  const {name,args}=f.writes[0];
  assert.equal(name,'save_contact_appointment');
  assert.equal(args.p_item_type,'coaching_session');
  assert.equal(args.p_secondary_email,partner);
  assert.equal(args.p_booking.client_agenda,'Review walking plan');
  f.expire();await settle();
  assert.equal(f.reads[0].table,'staff_coaching_sessions');
  assert.equal(f.reads[0].filters.id,args.p_booking.id);
  f.reads[0].resolve({data:{...args.p_booking,secondary_email:'different@example.invalid'}});
  await settle();
  assert.match(f.status.textContent,/Could not confirm/);
  await f.submit();
  assert.equal(f.writes[1].args.p_booking.id,args.p_booking.id);
  f.writes[1].resolve({error:{code:'23505'}});await settle();
  f.reads[1].resolve({data:{...args.p_booking,secondary_email:partner}});await settle();
  assert.match(f.list.textContent,/partner@example.invalid/);
  assert.equal(f.el('coaching-secondary-email').value,'');
  await f.open('other');
  assert.doesNotMatch(f.list.textContent,/partner@example.invalid/);
});

test('Thrown write, capacity refusal and conflicting reservations all preserve a retryable form',async t=>{
  const f=await fixture(t);
  await f.submit();f.writes[0].reject(Error('offline'));await settle();
  f.reads[0].reject(Error('offline'));await settle();
  assert.match(f.status.textContent,/Could not confirm/);
  await f.submit();
  f.writes[1].resolve({error:{code:'P0001',message:'Over capacity. Weekly session limit reached.'}});await settle();
  assert.match(f.status.textContent,/Weekly session limit/);
  await f.submit();f.writes[2].resolve({error:{code:'23P01'}});await settle();
  assert.match(f.status.textContent,/already has a booking/);
  assert.equal(f.agenda.value,'Review walking plan');
  assert.equal(f.button.disabled,false);
});

test('Timeout cancels fetch, ignores late completion and reconciles an identical retry by its original ID',async t=>{
  const f=await fixture(t);
  await f.submit();f.expire();await settle();
  assert.equal(f.writes[0].signal.aborted,true);
  f.reads[0].resolve({data:null});await settle();
  assert.match(f.status.textContent,/Could not confirm/);
  assert.equal(f.button.disabled,false);
  f.writes[0].resolve({data:f.writes[0].insert});await settle();
  assert.doesNotMatch(f.list.textContent,/walking plan/);
  await f.submit();assert.equal(f.writes[1].insert.id,f.writes[0].insert.id);
  f.writes[1].resolve({error:{code:'23505'}});await settle();
  assert.deepEqual(f.reads[1].filters,{id:f.writes[0].insert.id,contact_id:'client',created_by:'coach'});
  f.reads[1].resolve({data:f.writes[0].insert});await settle();
  assert.match(f.status.textContent,/scheduled/);
  assert.equal(f.list.childElementCount,1);
});

test('Late confirmation cannot render in a different client record',async t=>{
  const f=await fixture(t);
  await f.submit();
  await f.open('other');
  f.writes[0].resolve({data:f.writes[0].insert});await settle();
  assert.equal(f.status.textContent,'');
  assert.doesNotMatch(f.list.textContent,/walking plan/);
  assert.equal(f.button.disabled,false);
});

test('Lost confirmation is recovered by one scoped read without resubmitting',async t=>{
  const f=await fixture(t);
  await f.submit();f.expire();await settle();
  const {insert,signal}=f.writes[0];
  assert.equal(signal.aborted,true);
  assert.equal(f.button.disabled,true);
  assert.deepEqual(f.reads[0].filters,{id:insert.id,contact_id:'client',created_by:'coach'});
  assert.match(f.status.textContent,/Checking/);
  await f.submit();
  f.reads[0].resolve({data:insert});await settle();
  assert.equal(f.writes.length,1);
  assert.match(f.list.textContent,/Review walking plan/);
  assert.match(f.status.textContent,/scheduled/);
  assert.equal(f.button.disabled,false);
});

test('The fallback read cannot hang the form beyond the original 15 second budget',async t=>{
  const f=await fixture(t);
  await f.submit();f.expire();await settle();
  f.expire(3000);await settle();
  assert.equal(f.reads[0].signal.aborted,true);
  assert.equal(f.button.disabled,false);
  assert.equal(f.agenda.value,'Review walking plan');
  assert.match(f.status.textContent,/Could not confirm/);
  f.reads[0].resolve({data:f.writes[0].insert});await settle();
  assert.doesNotMatch(f.list.textContent,/walking plan/);
});

test('Another contact, a cancelled session or missing read access cannot confirm a booking',async t=>{
  const f=await fixture(t);
  for(const mismatch of [{contact_id:'other'},{status:'cancelled'},{created_by:'other'}]){
    await f.submit();
    f.writes.at(-1).resolve({error:{code:'',message:'Failed to fetch'}});await settle();
    f.reads.at(-1).resolve({data:{...f.writes.at(-1).insert,...mismatch}});await settle();
    assert.match(f.status.textContent,/Could not confirm/);
    assert.doesNotMatch(f.list.textContent,/walking plan/);
  }
  await f.submit();f.expire();await settle();
  f.reads.at(-1).resolve({error:{code:'42501'}});await settle();
  assert.match(f.status.textContent,/Could not confirm/);
  assert.equal(f.agenda.value,'Review walking plan');
});

test('Do not issue a recovery read once the client changed',async t=>{
  const f=await fixture(t);
  await f.submit();
  await f.open('other');
  f.expire();await settle();
  assert.equal(f.reads.length,0);
  assert.equal(f.status.textContent,'');
});
