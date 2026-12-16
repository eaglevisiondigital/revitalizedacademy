'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');
const html = readFileSync('portal/index.html','utf8');
const source = readFileSync('portal/portal-coaching.js','utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, sessions=[]) {
  const {window:w} = new JSDOM(html,{runScripts:'outside-only'});
  t.after(()=>w.close());
  const el=id=>w.document.getElementById(id);
  const writes=[];
  const updates=[];
  const deadlines = new Map();
  const reads=[];
  const schedule=w.setTimeout.bind(w);
  w.setTimeout=(fn,ms,...args)=>[12000, 3000].includes(ms) ? (deadlines.set(ms,fn), -1) : schedule(fn,ms,...args);
  w.RA_PORTAL={
    authClient:{
      from(table) {
        const filters={};
        let insert,update,signal;
        return {
          select(){return this;}, maybeSingle(){return this;}, single(){return this;},
          limit(){return this;}, order(){return this;},
          eq(key,value){filters[key]=value;return this;},
          is(key,value){assert.equal(value,null);filters[key]=null;return this;},
          update(row){update=row;return this;},
          insert(row){insert=row;return this;}, abortSignal(value){signal=value;return this;},
          then(resolve,reject) {
            if(update) {
              assert.equal(table,'coaching_sessions');
              updates.push({update,filters,signal,resolve,reject});
              return;
            }
            if (insert) {
              assert.equal(table,'coaching_sessions');
              writes.push({insert,signal,resolve,reject});
              return;
            }
            if (table==='client_access') return resolve({data:{membership_id:'membership'}});
            if (table==='client_memberships') return resolve({data:{id:'membership',assigned_coach_id:'coach'}});
            if (table==='coaching_sessions' && filters.id) {
              reads.push({filters,signal,resolve,reject});
              return;
            }
            if (table==='coaching_sessions') return resolve({data:sessions.filter(s=>s.contact_id===filters.contact_id)});
            resolve({data:[]});
          }
        };
      },
      rpc:async()=>({data:[]})
    },
    hasPermission:()=>true,currentUserId:()=>'coach',titleCase:s=>s,formatDate:s=>s,
    staffDirectory:()=>[{user_id:'coach',role:'coach',display_name:'Coach'}],
    scheduling:{location:()=>'https://zoom.us/j/00000000000',prepare(){}},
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
  return {w,el,button,status,list,agenda,writes,updates,submit,open,reads,expire(ms=12000){deadlines.get(ms)();}};
}

const booked={
  id:'one',contact_id:'client',coach_user_id:'coach',status:'scheduled',client_agenda:'Morning call',
  scheduled_start:'2035-03-12T14:00:00Z',scheduled_end:'2035-03-12T14:30:00Z',updated_at:'2035-01-01T12:00:00Z'
};
function edit(f){
  const buttons=Array.from(f.list.querySelectorAll('button')).filter(b=>b.textContent==='Reschedule');
  assert.equal(buttons.length,1);
  buttons[0].click();
  const form=f.list.querySelector('form');
  const {start,end}=form.elements;
  const change=time=>{
    start.value=time;
    start.dispatchEvent(new f.w.Event('change'));
  };
  const save=async()=>{
    form.dispatchEvent(new f.w.Event('submit',{cancelable:true}));
    await settle();
  };
  return {form,start,end,change,save};
}

test('Reschedule updates one scheduled instance and preserves the note selection and separate booking draft',async t=>{
  const f=await fixture(t,[booked,{...booked,id:'two',status:'completed'}]);
  f.el('coaching-note-session').value='two';
  const e=edit(f);
  e.change('2035-03-15T16:00');
  assert.equal(e.end.value,'2035-03-15T16:30');
  await e.save();await e.save();
  assert.equal(f.updates.length,1);
  const {filters,update,resolve}=f.updates[0];
  const {client_agenda,...expected}=booked;
  assert.deepEqual(filters,expected);
  assert.deepEqual(Object.keys(update).sort(),['scheduled_end','scheduled_start','updated_at']);
  resolve({data:{...booked,...update}});await settle();
  assert.match(f.list.textContent,/Session rescheduled/);
  assert.equal(f.list.childElementCount,2);
  assert.equal(f.el('coaching-note-session').value,'two');
  assert.equal(f.agenda.value,'Review walking plan');
  assert.equal(f.writes.length,0);
});

test('Unchanged and backwards times, dismissing the editor and losing coaching access never submit a booking',async t=>{
  const f=await fixture(t,[booked]);
  const e=edit(f);
  await e.save();
  assert.match(e.form.textContent,/different time/);
  e.change('2035-03-15T16:00');
  e.end.value='2035-03-15T15:00';
  await e.save();
  assert.match(e.form.textContent,/after the start/);
  e.form.querySelector('[type=button]').click();
  assert.equal(f.list.querySelector('form'),null);
  const next=edit(f);
  next.change('2035-03-15T16:00');
  f.w.RA_PORTAL.hasPermission=key=>key!=='coaching.manage';
  await next.save();
  f.w.document.dispatchEvent(new f.w.Event('ra:permissions-loaded'));
  assert.doesNotMatch(f.list.textContent,/Reschedule|Save new time/);
  assert.equal(f.updates.length+f.writes.length,0);
});

test('Capacity, stale sessions and denied edits have no insert fallback or false success',async t=>{
  const f=await fixture(t,[{...booked,scheduled_end:null}]);
  const e=edit(f);
  e.change('2035-03-15T16:00');
  for(const [result,message] of [
    [{error:{code:'P0001',message:'Over capacity. Weekly session limit reached.'}},/Weekly session limit/],
    [{error:{code:'42501'}},/permission/],
    [{data:null},/Reload/]
  ]){
    await e.save();
    assert.equal(f.updates.at(-1).filters.scheduled_end,null);
    assert.equal(f.updates.at(-1).update.scheduled_end,null);
    f.updates.at(-1).resolve(result); await settle();
    assert.match(e.form.textContent,message);
    assert.doesNotMatch(f.list.textContent,/Session rescheduled/);
  }
  assert.equal(f.reads.length+f.writes.length,0);
});

test('A lost time change confirms only by exact session read, with no second write',async t=>{
  const f=await fixture(t,[booked]);
  const e=edit(f);
  e.change('2035-03-15T16:00');
  await e.save(); f.expire(); await settle();
  assert(f.updates[0].signal.aborted);
  assert.deepEqual(f.reads[0].filters,{id:'one',contact_id:'client'});
  f.reads[0].resolve({data:{...booked,...f.updates[0].update}});await settle();
  assert.match(f.list.textContent,/Session rescheduled/);
  assert.equal(f.updates.length,1);
  assert.equal(f.writes.length,0);
});

test('A late time change cannot display after the staff member opens a different client',async t=>{
  const f=await fixture(t,[booked]);
  const e=edit(f);
  e.change('2035-03-15T16:00');
  await e.save();await f.open('other');
  f.updates[0].resolve({data:{...booked,...f.updates[0].update}});await settle();
  assert.doesNotMatch(f.list.textContent,/Session rescheduled|Morning call/);
});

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
