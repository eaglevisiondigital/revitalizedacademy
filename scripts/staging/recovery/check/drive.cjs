'use strict';

// Netlify TEST verification. Only byte-checked HTML and JS from this immutable
// review enter the DOM. No subresources are loaded. All requests go through
// the build's passwordless, fixture-only transport. No payment fields run.
const {JSDOM,VirtualConsole} = require('jsdom');
const {setTimeout: delay} = require('node:timers/promises');

const resources = ['paid','programs','workouts','habits','nutrition','progress'];
const check = (ok,step) => { if (!ok) throw Error('TEST billing UI: ' + step); };
const version = data => data.card?.version ?? 0;
const letters1 = ['failure','resend','failure'];
const letters2 = [...letters1,'failure','past_due','success'];
function nextMonth(instant) {
  const d = new Date(instant), day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth()+2,0);
  d.setUTCDate(Math.min(day,d.getUTCDate()));
  return d.getTime();
}

function portal({origin,post,html,script},role) {
  const path = role==='staff' ? '/portal/membership-billing/' : '/member/billing/';
  let failed=false, token, current, queue=[], active=0;
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError',()=>{failed=true;});
  const dom = new JSDOM(html[role],{url:origin+path,runScripts:'outside-only',virtualConsole});
  const w=dom.window, q=selector=>w.document.querySelector(selector);
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.WebSocket=w.XMLHttpRequest=w.EventSource=undefined;
  w.fetch=async (url,opts)=>{
    active++;
    try {
      const [op,status=200]=queue.shift()||[];
      check(op && url==='/api/recovery/'+op && opts.method==='POST' && opts.credentials==='omit' &&
        opts.redirect==='error' && opts.cache==='no-store','unexpected request');
      const body=JSON.parse(opts.body);
      if(op==='login'){
        check(!token && !opts.headers.Authorization && body.email==='' && body.password==='' &&
          Object.keys(body).length===2,'empty synthetic sign-in');
      }else check(token && opts.headers.Authorization==='Bearer '+token,'session');
      if(op==='replace')check(body.version===version(current) && body.consent===true &&
        body.token==='fictional-v'+(body.version+1),'synthetic card selection');
      const data=await post(role,op,op==='login'?{}:body,token||null,status);
      if(op==='login'){
        check(typeof data.token==='string' && data.token.length>0,'session start');
        token=data.token;
      }
      if(op==='status'){
        check(data.role===role && data.currency==='CAD' && data.amount_cents===9900 &&
          Array.isArray(data.history),'status');
        current=data;
      }
      if(op==='logout')token=undefined;
      return Response.json(data??{},{status});
    }catch{
      failed=true;
      throw Error('TEST portal transport failed');
    }finally{active--;}
  };
  // Only the consent and submit interactions are real here. This deliberately
  // substitutes a fictional reference for the external hosted card widget.
  w.RVANmiCard={mount:async (container,config,{buttonLabel,onToken})=>{
    check(config.gateway==='nmi' && config.mode==='sandbox' && config.fixture===true &&
      Object.keys(config).length===3 && buttonLabel==='Save card','fixture-only form');
    const button=w.document.createElement('button');
    button.type='button';
    button.id='fixture-save';
    button.textContent=buttonLabel;
    const ref='fictional-v'+(version(current)+1);
    button.addEventListener('click',()=>onToken(ref),{once:true});
    container.append(button);
    return ()=>button.remove();
  }};
  w.eval(script);
  function click(selector) {
    const el=q(selector);
    check(el && !el.disabled && !el.closest('[hidden]'),selector);
    el.click();
  }
  async function perform(label,expected,action) {
    check(!queue.length && !active && !failed,'idle');
    queue=expected.map(item=>typeof item==='string'?[item]:item);
    const until=Date.now()+30000;
    action();
    do {
      await delay(12);
      check(!failed && Date.now()<until,label);
    }while(active || queue.length || q('#refresh').disabled);
    check(!q('#workspace').hidden || label==='logout',label);
  }
  async function refresh(){
    await perform('refresh',['status'],()=>click('#refresh'));
    return current;
  }
  return {
    get data(){return current;}, q, refresh,
    async login(){
      await perform('login',['login','status'],()=>q('#credentials').dispatchEvent(
        new w.Event('submit',{bubbles:true,cancelable:true})));
      check(q('#amount')?.textContent==='CA$99.00' && !w.localStorage.length && !w.sessionStorage.length,'summary');
    },
    async replace(n){
      check(role==='member' && version(current)===n-1,'old version');
      const prior=current.card?.last4;
      click('#replace');
      check(q('#consent')?.checked===false && !q('#fixture-save'),'storage consent');
      await perform('consent',['fields'],()=>click('#consent'));
      check(q('#consent').checked,'checked');
      await perform('save',['replace','status'],()=>click('#fixture-save'));
      check(version(current)===n && current.card.last4!==prior &&
        q('#card').textContent==='•••• '+current.card.last4 && /Card saved/.test(q('#message').textContent),'new version');
    },
    async confirm(op){
      click('#'+op);
      check(q('#dialog').open && (op==='resend' || /CA\$99\.00/.test(q('#confirm').textContent)),'explicit confirmation');
      await perform(op,[op,'status'],()=>click('#confirm'));
    },
    async staleAccess(){
      check(current.paid_access && q('#member-resource h3'),'existing lesson');
      await perform('fresh decision',[['paid',403]],()=>click('#paid'));
      check(!q('#member-resource').childElementCount && q('#access').textContent==='Restricted','clear stale content');
    },
    async access(allowed){
      check(current.paid_access===allowed,'access flag');
      for(const op of resources){
        await perform(op,[[op,allowed?200:403]],()=>click('#'+op));
        check(q('#access').textContent===(allowed?'Available':'Restricted') &&
          (allowed ? !!q('#member-resource h3') : !q('#member-resource').childElementCount),'access '+op);
      }
    },
    read:(op,body={},code=200)=>post(role,op,body,token,code),
    receipt(id){
      check(w.document.querySelectorAll('#history button').length===1,'one receipt');
      click('#history button');
      const text=q('dialog.receipt')?.textContent;
      check(id && text?.includes(id) && text.includes('CA$99.00'),'receipt detail');
      click('#close');
    },
    async logout(){
      const retired=token;
      await perform('logout',['logout'],()=>click('#sign-out'));
      check(!token && q('#workspace').hidden && !q('#details').childElementCount,'logout clears data');
      await post(role,'status',{},retired,403);
    },
    async close(){
      try{if(token)await post(role,'logout',{},token,200);}
      finally{dom.window.close();}
    }
  };
}

async function letters(staff,expected){
  const {kinds}=await staff.read('letters');
  check(Array.isArray(kinds) && kinds.length===expected.length &&
    [...kinds].sort().join(',')===[...expected].sort().join(','),'rendered notice counts');
}
function declines(data,count){
  const rows=[...data.history].reverse();
  check(rows.length===count && rows.every((row,i)=>row.kind===(i===1?'manual':'auto') &&
    row.status==='declined' && row.amount_cents===9900 && row.currency==='CAD' &&
    row.invoice_id===data.invoice_id && row.last4===data.card.last4 && !row.receipt_id) &&
    data.prior_decline===rows.at(-1).id,'decline sequence');
}

module.exports=async function drive(options){
  check(/^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/.test(options.origin),'immutable origin');
  const member=portal(options,'member'),staff=portal(options,'staff');
  try{
    await member.login();
    await staff.login();
    let phase='Read-only billing views';
    let initial=member.data;
    check(initial.invoice_id===staff.data.invoice_id,'assigned member');
    // Keep the existing member session alive through the final scheduled
    // retry. The driver can read status but can never cause a clock tick.
    if(initial.state==='grace' && version(initial)===2 && initial.history.length===3){
      declines(initial,3);
      const due=Date.parse(initial.next_retry_at);
      const wait=due-Date.now();
      check(initial.accelerated && due===Date.parse(initial.due_at)+420000 &&
        wait<=240000 && wait>=-30000 && !staff.data.can_retry && !staff.data.can_resend,'day 7 due');
      if(wait>20000){
        await member.access(true);
        await letters(staff,[...letters1,'failure']);
        await delay(Math.max(0,due-Date.now()));
        let latest;
        do {
          await delay(2500);
          latest=await member.read('status');
        }while(latest.state==='grace' && Date.now()<due+35000);
        check(latest.state==='past_due' && latest.invoice_id===initial.invoice_id,'automatic pause');
        await member.staleAccess();
      }else await delay(Math.max(0,due+14000-Date.now()));
      initial=await member.refresh();
      check(initial.state==='past_due' && initial.history.length===4,'past due after scheduled decline');
    }
    if(initial.state==='current' && version(initial)===0 && !initial.history.length){
      await member.replace(1);
      check(!member.data.history.length,'first save did not pay');
      await member.replace(2);
      const deadline=Date.now()+45000;
      while(member.data.state==='current' && !member.data.history.length && Date.now()<deadline){
        await delay(1500);
        await member.refresh();
      }
      check(member.data.state==='grace','initial clock');
      declines(member.data,1);
      const due=await staff.refresh();
      check(due.can_resend && due.can_retry && due.prior_decline===member.data.prior_decline,'assigned decline');
      await member.read('resend',{prior_decline:due.prior_decline},403);
      await staff.read('paid',{},403);
      await staff.confirm('resend');
      check(!staff.data.can_resend && staff.data.history.length===1,'resend only');
      await staff.confirm('retry');
      check(!staff.data.can_retry && staff.data.state==='grace','manual retry');
      declines(await member.refresh(),2);
      await member.access(true);
      await letters(staff,letters1);
      phase='TEST fixtures: card versions 1 and 2, grace, resend, staff retry, six resources available';
    }else if(initial.state==='past_due' && version(initial)===2 && initial.history.length===4){
      declines(initial,4);
      await member.access(false);
      await member.replace(3);
      check(member.data.state==='past_due' && member.data.can_recover && member.data.history.length===4,'balance remains due');
      await member.access(false);
      await member.confirm('recover');
      const data=member.data, paid=data.history[0];
      check(data.state==='current' && data.history.length===5 && paid.kind==='recover' &&
        paid.invoice_id===initial.invoice_id && paid.status==='success' && paid.last4===data.card.last4 &&
        data.invoice_id!==initial.invoice_id && Date.parse(data.due_at)===nextMonth(initial.due_at),'next calendar renewal');
      member.receipt(paid.receipt_id);
      await member.access(true);
      const seen=await staff.refresh();
      check(seen.state==='current' && seen.history[0]?.receipt_id===paid.receipt_id,'staff recovery');
      await letters(staff,letters2);
      phase='TEST fixtures: past due, six resources restricted before and after replacement, recovery, receipt and access restored';
    }
    await member.logout();
    await staff.logout();
    return phase;
  }finally{
    await Promise.all([member.close(),staff.close()]);
  }
};
