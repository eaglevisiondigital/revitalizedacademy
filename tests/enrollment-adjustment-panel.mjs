import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const shell = readFileSync('portal/index.html','utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function enrollment() {
  return {activation_id:randomUUID(), program_code:'original', program_name:'Original offer', currency:'USD',
    total_cents:12000, credited_cents:3000, balance_cents:9000, agreement_status:'signed', access_status:'suspended',
    agreements:[{agreement_id:randomUUID(),name:'Program agreement',status:'sent'}],schedule:[],history:[]};
}

function panel(t, entries=[enrollment()]) {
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
  window.RA_PORTAL = {currentStaffRole:()=>user.role,currentUserId:()=>user.id,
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
  for(const module of ['portal-overrides','portal-enrollment-adjustments']){
    window.eval(readFileSync('portal/'+module+'.js','utf8'));
  }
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
  return {window,entries,user,contactId,reads,writes,events,emit,openContact,get,getField,fill,click,text,open,action,save,rpc,saved};
}

export {enrollment, panel, tick};
