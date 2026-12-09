/* Account-bound TOTP. Uses the existing Portal Auth client; never stores OTP/QR/secret. */
(function(root,factory){
  'use strict';
  const commonjs=typeof module==='object'&&module.exports;
  const origin=root.location?.origin;
  const configuredEnvironment=root.RVA_ENV;
  const environment=configuredEnvironment?.allowedOrigins?.includes(origin)?configuredEnvironment:null;
  const productionOrigins=['https://revitalizedacademy.com','https://www.revitalizedacademy.com','https://revitalizedacademy.netlify.app'];
  if(!commonjs&&!environment&&(configuredEnvironment||root.RVA_PUBLIC_CONFIG||!productionOrigins.includes(origin)))return;
  const projectUrl=environment?environment.supabaseUrl:'https://voalfpxiyznnqfcqcymd.supabase.co';
  const api=factory(root,projectUrl);
  if(commonjs)module.exports=api;
  else { root.RA_MFA=api; if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',()=>api.mount(root),{once:true});else api.mount(root); }
})(typeof window==='object'?window:globalThis,function(root,projectUrl){
  'use strict';
  const ISSUER=projectUrl+'/auth/v1';
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const fail=code=>{throw new Error(code);};
  function data(result){if(!result||result.error||!result.data)fail('MFA_AUTH_UNAVAILABLE');return result.data;}
  function claimsOK(c,uid,now){return c&&c.iss===ISSUER&&c.aud==='authenticated'&&c.sub===uid&&UUID.test(c.session_id)&&Number.isSafeInteger(c.exp)&&c.exp>Math.floor(now/1000)+15&&['aal1','aal2'].includes(c.aal);}
  function factors(user){
    if(!user)fail('MFA_FACTORS_UNAVAILABLE');
    // Auth getUser may omit factors when none exist; pinned SDK listFactors uses
    // this same documented optional-field interpretation after its server read.
    if(user.factors===undefined)return [];
    if(!Array.isArray(user.factors))fail('MFA_FACTORS_UNAVAILABLE');
    if(user.factors.some(f=>!f||!UUID.test(f.id)||!['verified','unverified'].includes(f.status)||typeof f.factor_type!=='string'))fail('MFA_FACTORS_INVALID');
    if(new Set(user.factors.map(f=>f.id)).size!==user.factors.length)fail('MFA_FACTORS_INVALID');
    return user.factors.filter(f=>f.factor_type==='totp');
  }
  // Auth verification can remove OTHER unfinished factors. Preserve them by
  // refusing a verification while any other pending factor is visible, of any
  // type. This check is repeated after challenge, immediately before verify.
  function pendingSafe(user,id){factors(user);return (user.factors||[]).every(f=>f.status!=='unverified'||f.id===id);}
  function createFetchFence(fetch){
    let permit=null;
    return Object.freeze({
      async fetch(input,init){
        const request=new Request(input,init),url=new URL(request.url);
        if(url.origin===new URL(ISSUER).origin&&url.pathname.startsWith('/auth/v1/factors')&&request.method==='POST'){
          const p=permit;permit=null;
          if(!p||url.search||url.pathname!==p.path||request.headers.get('authorization')!=='Bearer '+p.token||!p.valid())fail('MFA_DISPATCH_DENIED');
        }
        return fetch(request);
      },
      async perform(path,token,valid,fn){
        if(permit)fail('MFA_ACTION_PENDING');
        const p={path,token,valid};permit=p;
        try{const value=await fn();if(permit===p)fail('MFA_DISPATCH_UNCONFIRMED');return value;}
        finally{if(permit===p)permit=null;}
      },
      cancel(){permit=null;}
    });
  }
  const transport=typeof root.fetch==='function'?createFetchFence(root.fetch.bind(root)):null;
  function controller({portal,now=Date.now,onClear=()=>{},fence=transport}){
    const auth=portal?.authClient?.auth,guard=portal?.createAuthenticatedTaskGuard?.();
    if(!auth?.getUser||!auth?.getClaims||!auth?.mfa?.enroll||!guard||!fence||portal.mfaTransportBound!==true)fail('MFA_CLIENT_UNAVAILABLE');
    let task=null,binding=null,started=0,busy=false,phase='idle',known=[],newFactor=null;
    function current(){if(!task||!guard.current(task)||now()-started>10*60*1000)fail('MFA_SESSION_CHANGED');}
    // Invalidate this controller's permit through its guard. A pending permit
    // stays fenced until its SDK call settles, even if another view is opened.
    function clear(){guard.cancel();task=null;binding=null;known=[];newFactor=null;started=0;phase='idle';onClear();}
    function cancel(){clear();}
    async function identity(){
      current();
      const session=data(await auth.getSession()).session;current();
      if(!session?.access_token||session.user?.id!==task.session.userId)fail('MFA_SESSION_CHANGED');
      const user=data(await auth.getUser(session.access_token)).user;current();
      if(user?.id!==task.session.userId)fail('MFA_IDENTITY_MISMATCH');
      const claims=data(await auth.getClaims(session.access_token)).claims;current();
      if(!claimsOK(claims,user.id,now()))fail('MFA_CLAIMS_INVALID');
      if(binding&&(binding.userId!==user.id||binding.sessionId!==claims.session_id))fail('MFA_SESSION_CHANGED');
      // Same snapshot must remain current during this read. Normal refresh is
      // allowed between actions after independently proving the same lineage.
      const after=data(await auth.getSession()).session;current();
      if(after?.access_token!==session.access_token||after.user?.id!==user.id)fail('MFA_SESSION_CHANGED');
      if(!binding)binding={userId:user.id,sessionId:claims.session_id};
      return {user,claims,token:session.access_token};
    }
    async function run(fn){if(busy)fail('MFA_ACTION_PENDING');busy=true;try{return await fn();}catch(_){clear();throw new Error('MFA_STOP');}finally{busy=false;}}
    function eligible(list,id,status){return list.some(f=>f.id===id&&f.status===status);}
    function verify(index,code,stepUp=false){return run(async()=>{
      current();
      if(!(stepUp?phase==='existing':['new','pending','existing'].includes(phase))||typeof code!=='string'||!/^\d{6}$/.test(code))fail('MFA_CODE_INVALID');
      const before=await identity(),list=factors(before.user);
      const verified=known.filter(f=>f.status==='verified');
      const pending=known.filter(f=>f.status==='unverified');
      const expectedStatus=phase==='existing'?'verified':'unverified';
      const id=phase==='new'?newFactor:phase==='pending'?(index===0?pending[0]?.id:null):Number.isSafeInteger(index)?verified[index]?.id:null;
      if(!id||!eligible(list,id,expectedStatus)||!pendingSafe(before.user,id))fail('MFA_FACTOR_CHANGED');
      phase='verifying';
      const allowed=()=>{try{current();return true;}catch(_){return false;}};
      const challenge=data(await fence.perform('/auth/v1/factors/'+id+'/challenge',before.token,allowed,()=>auth.mfa.challenge({factorId:id})));current();
      if(!UUID.test(challenge.id))fail('MFA_CHALLENGE_INVALID');
      // Recheck identity after challenge, before the single verification write.
      const ready=await identity();
      if(!eligible(factors(ready.user),id,expectedStatus)||!pendingSafe(ready.user,id))fail('MFA_FACTOR_CHANGED');
      const result=await fence.perform('/auth/v1/factors/'+id+'/verify',ready.token,allowed,()=>auth.mfa.verify({factorId:id,challengeId:challenge.id,code}));
      code='';current();
      if(stepUp&&['mfa_verification_failed','mfa_challenge_expired'].includes(result?.error?.code)){
        phase='existing';return {verified:false};
      }
      data(result);
      const after=await identity();
      if(after.claims.aal!=='aal2'||!eligible(factors(after.user),id,'verified'))fail('MFA_VERIFICATION_UNCONFIRMED');
      clear();phase='verified';return {verified:true,assurance:'aal2'};
    });}
    return Object.freeze({cancel,
      inspect:()=>run(async()=>{
        clear();task=guard.begin();started=now();current();
        const {user,claims}=await identity();known=factors(user);
        const verified=known.filter(f=>f.status==='verified');
        const pending=known.filter(f=>f.status==='unverified');
        phase=verified.length?(pendingSafe(user,null)?'existing':'blocked'):pending.length===1&&pendingSafe(user,pending[0].id)?'pending':known.length||!pendingSafe(user,null)?'blocked':'can-enroll';
        const requiresStepUp=claims.aal==='aal1'&&(user.factors||[]).some(f=>f.status==='verified');
        return {phase,verified:verified.map((_,index)=>({index,label:'Authenticator '+(index+1)})),assurance:claims.aal,requiresStepUp};
      }),
      enroll:()=>run(async()=>{
        current();if(phase!=='can-enroll')fail('MFA_ENROLL_DENIED');
        const before=await identity();if(factors(before.user).length||!pendingSafe(before.user,null))fail('MFA_FACTOR_CHANGED');
        phase='enrolling';
        const result=data(await fence.perform('/auth/v1/factors',before.token,()=>{try{current();return true;}catch(_){return false;}},()=>auth.mfa.enroll({factorType:'totp',friendlyName:'RVA authenticator',issuer:'ReVitalized Academy'})));current();
        if(!UUID.test(result.id)||result.type!=='totp'||typeof result.totp?.qr_code!=='string'||!/^[A-Z2-7]{16,128}$/.test(result.totp?.secret||''))fail('MFA_ENROLL_INVALID');
        const after=await identity();if(!eligible(factors(after.user),result.id,'unverified')||!pendingSafe(after.user,result.id))fail('MFA_ENROLL_UNCONFIRMED');
        newFactor=result.id;phase='new';
        return {qr:result.totp.qr_code,secret:result.totp.secret};
      }),
      verify:(index,code)=>verify(index,code),
      verifyStepUp:(index,code)=>verify(index,code,true)
    });
  }
  function safeQR(document,value){
    if(typeof value!=='string'||value.length>1000000||!value.startsWith('data:image/svg+xml;utf-8,'))fail('MFA_QR_INVALID');
    const source=value.slice('data:image/svg+xml;utf-8,'.length);
    // Supabase's SVGo generator emits an XML declaration, generator comment,
    // unused xlink namespace and exact black/white rect styles. Parse those as
    // data and rebuild only validated SVG; never insert raw markup in the DOM.
    if(/<!DOCTYPE|<!ENTITY/i.test(source))fail('MFA_QR_INVALID');
    const xml=new document.defaultView.DOMParser().parseFromString(source,'image/svg+xml');
    const allowed=new Set(['svg','path','rect','g']),attrs=new Set(['xmlns','width','height','viewBox','fill','d','shape-rendering','x','y','rx','ry','stroke','stroke-width','transform']);
    const ns='http://www.w3.org/2000/svg';
    if(xml.querySelector('parsererror')||xml.documentElement.localName!=='svg'||xml.documentElement.namespaceURI!==ns||xml.querySelectorAll('*').length>12000)fail('MFA_QR_INVALID');
    const walk=xml.createTreeWalker(xml,0xFFFFFFFF);let node;
    while((node=walk.nextNode()))if(![1,3,8].includes(node.nodeType)||(node.nodeType===3&&node.textContent.trim()))fail('MFA_QR_INVALID');
    for(const el of xml.querySelectorAll('*')){
      if(!allowed.has(el.localName)||el.namespaceURI!==ns||el.prefix)fail('MFA_QR_INVALID');
      for(const attr of [...el.attributes]){
        if(attr.name==='xmlns:xlink'&&el===xml.documentElement&&attr.value==='http://www.w3.org/1999/xlink'){el.removeAttributeNode(attr);continue;}
        if(attr.name==='xmlns'){if(attr.value!==ns)fail('MFA_QR_INVALID');continue;}
        if(attr.name==='style'&&el.localName==='rect'&&/^fill:(black|white);stroke:none$/.test(attr.value)){
          if(el.hasAttribute('fill')||el.hasAttribute('stroke'))fail('MFA_QR_INVALID');
          el.setAttribute('fill',attr.value.includes('black')?'black':'white');el.setAttribute('stroke','none');el.removeAttributeNode(attr);continue;
        }
        if(attr.namespaceURI||!attrs.has(attr.name)||/[<>]|url\s*\(|[a-z]+:/i.test(attr.value))fail('MFA_QR_INVALID');
      }
    }
    for(const comment of [...xml.documentElement.childNodes])if(comment.nodeType===8)comment.remove();
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new document.defaultView.XMLSerializer().serializeToString(xml.documentElement));
  }
  function mount(win){
    const doc=win.document,overview=doc.getElementById('account-overview'),modal=doc.getElementById('account-modal');
    if(!overview||!modal||doc.getElementById('account-mfa'))return null;
    const section=doc.createElement('section');section.id='account-mfa';section.className='account-detail-row';
    section.innerHTML='<h3>Two-step verification</h3><p>Use your own authenticator app to protect this account. Each Founder completes their own setup.</p><button type="button" class="secondary-button" data-mfa="inspect">Check or set up my authenticator</button><div data-mfa="setup" hidden><p>Scan this code in your authenticator app. Keep it private.</p><img data-mfa="qr" alt="Private authenticator setup code" width="200" height="200"><details><summary>Use a setup key instead</summary><code data-mfa="secret"></code></details></div><button type="button" class="secondary-button" data-mfa="enroll" hidden>Create my authenticator</button><form data-mfa="form" hidden><label>Authenticator <select data-mfa="factor"></select></label><label>Six-digit code <input data-mfa="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label><button class="primary-button" type="submit">Verify my code</button></form><button type="button" class="secondary-button" data-mfa="cancel" hidden>Cancel setup</button><p class="form-status" role="status" aria-live="polite" data-mfa="status"></p>';
    overview.append(section);
    const el=k=>section.querySelector('[data-mfa="'+k+'"]');
    function wipe(){el('qr').removeAttribute('src');el('secret').textContent='';el('code').value='';el('factor').replaceChildren();for(const k of ['setup','enroll','form','cancel'])el(k).hidden=true;el('setup').querySelector('details').open=false;}
    let c=null,timer=null;
    function reset(){if(timer)win.clearTimeout(timer);timer=null;c?.cancel();wipe();}
    function status(message){el('status').textContent=message;}
    function available(){return !modal.classList.contains('hidden')&&modal.getAttribute('aria-hidden')==='false'&&!overview.classList.contains('hidden');}
    async function action(fn){if(!available())return;for(const b of section.querySelectorAll('button'))b.disabled=true;try{await fn();}catch(_){reset();status('Verification could not be confirmed. Stop and contact the RVA administrator. Do not repeat enrollment or remove factors.');}finally{for(const b of section.querySelectorAll('button'))b.disabled=false;}}
    el('inspect').addEventListener('click',()=>action(async()=>{
      reset();c=controller({portal:win.RA_PORTAL,onClear:wipe});const view=await c.inspect();if(!available()){reset();return;}
      timer=win.setTimeout(()=>{reset();status('Setup closed after ten minutes. Start again only if you have not created a factor.');},600000);
      el('cancel').hidden=false;
      if(view.phase==='blocked'){status('Multiple or conflicting unfinished authenticators require administrator review. No factor was removed or replaced.');return;}
      if(view.phase==='can-enroll'){el('enroll').hidden=false;status('No TOTP authenticator is enrolled. Create one only for your own account.');return;}
      if(view.phase==='pending'){
        const option=doc.createElement('option');option.value='0';option.textContent='Your unfinished authenticator';el('factor').append(option);el('form').hidden=false;
        status('An unfinished setup exists. If you already added it to your authenticator app, enter its code to complete it. If you never received or saved its setup, stop and contact the RVA administrator. The existing setup key cannot be retrieved here; no factor will be removed, replaced or recreated.');return;
      }
      for(const f of view.verified){const option=doc.createElement('option');option.value=String(f.index);option.textContent=f.label;el('factor').append(option);}
      el('form').hidden=false;status('Enter a code from your existing authenticator to verify this session.');
    }));
    el('enroll').addEventListener('click',()=>action(async()=>{
      const view=await c.enroll();if(!available()){reset();return;}
      el('qr').src=safeQR(doc,view.qr);el('secret').textContent=view.secret;
      el('enroll').hidden=true;el('setup').hidden=false;el('form').hidden=false;
      const option=doc.createElement('option');option.value='0';option.textContent='New authenticator';el('factor').append(option);
      status('Scan the code or enter the setup key, then enter its six-digit code. Closing setup clears the key here; it does not delete the pending factor.');
    }));
    el('form').addEventListener('submit',event=>{event.preventDefault();const code=el('code').value;el('code').value='';action(async()=>{
      await c.verify(Number(el('factor').value),code);reset();status('Authenticator verified. This account’s current session is server-verified at AAL2. Other Founders must verify their own accounts.');
    });});
    el('cancel').addEventListener('click',()=>{reset();status('Setup closed. Any pending authenticator remains on your account; no factor was removed.');});
    new win.MutationObserver(()=>{if(!available()){reset();status('');}}).observe(modal,{attributes:true,attributeFilter:['class','aria-hidden'],subtree:true});
    for(const event of ['ra:staff-access-reset','ra:staff-access-refreshing','ra:staff-access-unavailable'])doc.addEventListener(event,()=>{reset();status('');});win.addEventListener('pagehide',reset);
    return {reset,section};
  }
  return Object.freeze({controller,claimsOK,safeQR,mount,createFetchFence,requestFetch:transport?.fetch});
});
