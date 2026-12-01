import {createOffice,escapeHtml} from './app.mjs';
// Optional local composition over the existing approved office shell. It is not a new Auth,
// registration or contact system. No default network transport or production activation exists.
export function createConnectedOffice(doc,win,{gateway,createProjection,renderHhlPage,prepareQr,model,now=Date.now}={}){
  let current=null,currentStamp=null,epoch=0,closed=false,loading=null,message='No authenticated fictional backend has been connected.';
  const hhlPages=new Set(['share-center','health-hope-live']);
  const root=doc.getElementById('affiliate-office');
  function render(pageId,state,original){
    if(!hhlPages.has(pageId))return original(pageId,state);
    // The existing shell writes its range control after this callback returns.
    // Relabel the opt-in aggregate page after that render; other pages retain their real period.
    Promise.resolve().then(()=>{if(!closed)caption();});
    if(current){try{if(currentStamp!==JSON.stringify(gateway.checkpoint()))throw Error('changed');}catch{current=null;currentStamp=null;message='The previous integration view was cleared; refresh with current authorization.';}}
    if(current&&typeof renderHhlPage==='function')return renderHhlPage(current,pageId);
    return `<section class="card" role="status"><h2>Health &amp; Hope Live integration</h2><p>${escapeHtml(message)}</p><p>Fictional isolated workflow only. No registration, invitation or production permission has been created here.</p><button class="button" data-hhl-action="refresh" ${gateway?'':'disabled'}>Refresh fictional session</button></section>`;
  }
  const office=createOffice(doc,win,{...(model?{model}:{}),renderPage:render});
  function caption(){if(!hhlPages.has(office.state.page))return;const label='All retained authorized sessions',select=doc.getElementById('office-range');if(select){const option=doc.createElement('option');option.value='all-retained-sessions';option.textContent=label;select.replaceChildren(option);select.disabled=true;select.setAttribute('aria-label','All retained authorized session totals');}const caption=root.querySelector('.range-caption');if(caption)caption.textContent=label;}
  const repaint=()=>{office.refresh();caption();};
  const checkpoint=()=>JSON.stringify(gateway.checkpoint());
  async function load(){
    if(loading)return loading;
    loading=(async()=>{const ticket=++epoch;current=null;message='Loading the current fictional session and own aggregate counts…';repaint();
      try{
        if(!gateway||typeof createProjection!=='function')throw Error('FICTIONAL_BACKEND_NOT_CONFIGURED');
        const stamp=checkpoint(),snapshot=gateway.checkpoint();
        const [sessions,counts,invite]=await Promise.all(['sessions','counts','invite'].map(action=>gateway.hhl(action)));
        if(closed||ticket!==epoch)return null;
        if(stamp!==checkpoint()||[sessions,counts,invite].some(r=>r.status!=='ready'))throw Error('CURRENT_AUTHORIZATION_OR_SOURCE_REQUIRED');
        const identity=snapshot.identity;
        const projection=createProjection({authority:{mode:'fictional',tenantId:identity.tenantId,affiliateId:identity.affiliateId,userId:identity.actorId,sessionId:identity.sessionId,active:identity.active,role:identity.role,expiresAt:identity.expiresAt},session:sessions.data.sessions[0]||null,ownCounts:counts.data,verifiedLink:invite.data,now:new Date(now()).toISOString()});
        if(stamp!==checkpoint())throw Error('CURRENT_AUTHORIZATION_OR_SOURCE_REQUIRED');
        current=projection;currentStamp=stamp;message='';repaint();return projection;
      }catch{if(!closed&&ticket===epoch){current=null;message='The current authorized fictional session is unavailable. No stale invitation or guest data is displayed.';repaint();}return null;}
    })();
    try{return await loading;}finally{loading=null;}
  }
  async function action(event){
    const target=event.target.closest?.('[data-hhl-action]');if(!target||!root.contains(target)||target.disabled)return;
    event.preventDefault();const operation=target.dataset.hhlAction;
    if(!['refresh','copy-link','qr'].includes(operation))return;
    // Every action reloads through fresh identity/source checks; no prior displayed link is a lease.
    const projection=await load();if(!projection||closed)return;
    if(operation==='refresh')return;
    const link=projection.invitation?.url;
    if(typeof link!=='string')return;
    if(operation==='copy-link'){
      try{const stamp=checkpoint();await win.navigator.clipboard.writeText(link);if(stamp!==checkpoint())throw Error('stale');message='Fictional invitation copied. No guest was contacted.';}
      catch{current=null;message='Copy unavailable or authorization changed. No invitation was sent.';}
      // A clipboard API can complete after revocation; it cannot be recalled. No contact, send,
      // registration or delivery claim follows a copy. The displayed resource is cleared on revoke.
    }else{
      // A reviewed injected encoder must bind its returned image to this exact fresh destination.
      // No ambient QR URL, external image service or external navigation is permitted.
      if(typeof prepareQr!=='function'){message='QR preparation is held until the reviewed fictional encoder is connected.';}
      else try{const stamp=checkpoint(),qr=await prepareQr({url:link,synthetic:true});
        if(stamp!==checkpoint()||qr?.synthetic!==true||qr.url!==link||qr.quietZoneModules!==4||typeof qr.image!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/=]{1,400000}$/.test(qr.image))throw Error('QR_NOT_VERIFIED');
        const dialog=doc.getElementById('office-dialog');dialog.innerHTML=`<div class="dialog-inner"><h2 id="dialog-title">Fictional invitation QR</h2><p>This is an isolated test invitation. No guest was contacted or registered.</p><p>${escapeHtml(link)}</p><img class="qr-preview" src="${escapeHtml(qr.image)}" alt="QR for the exact current fictional invitation"><button class="button" data-action="close-dialog">Close</button></div>`;if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');dialog.querySelector('button')?.focus();message='Fictional QR prepared. A scan is not registration or attendance.';
      }catch{current=null;currentStamp=null;message='QR unavailable or authorization changed. No stale code is displayed.';repaint();}
    }
    const status=doc.getElementById('office-status');if(status)status.textContent=message;
  }
  const clear=()=>{epoch++;current=null;currentStamp=null;gateway?.invalidate();message='The previous integration view was cleared; refresh with current authorization.';if(!closed)repaint();};
  const visibility=()=>{if(current&&!doc.hidden){try{if(currentStamp!==checkpoint())throw Error('changed');}catch{clear();}}};
  const hash=()=>caption();
  root.addEventListener('click',action);doc.addEventListener('visibilitychange',visibility);win.addEventListener('hashchange',hash);const checkTimer=win.setInterval(visibility,1000);caption();
  return Object.freeze({office,load,readPage:pageId=>gateway?gateway.read(pageId):Promise.resolve({status:'held',reason:'FICTIONAL_BACKEND_NOT_CONFIGURED',data:null}),invalidate:clear,get projection(){return current;},destroy(){closed=true;epoch++;current=null;currentStamp=null;win.clearInterval(checkTimer);gateway?.close();root.removeEventListener('click',action);doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('hashchange',hash);office.destroy();}});
}
if(typeof document!=='undefined'&&document.documentElement.dataset.affiliateOfficeAutostart==='off'){
  const connected=createConnectedOffice(document,window);
  Object.defineProperty(window,'rvaAffiliateConnectedPreview',{value:connected,writable:false,configurable:true});
}

export { connectLiveAffiliateOffice } from './live-office.mjs';
