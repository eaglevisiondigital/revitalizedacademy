import { PAGE_DEFINITIONS, renderPage } from './pages.mjs';
import { createFixtureModel, authorizedView, deriveView, FIXTURE_LINKS } from './model.mjs';
import { icon } from './icons.mjs';

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const csvCell = value => '"'+String(value).replace(/^[\s\x00-\x1f\x7f]*([=+\-@])/,'\t$1').replaceAll('"','""')+'"';
const LOGO='/assets/images/revitalized-logo-dark-approved-v69.png';
const PORTRAIT='/assets/images/justyn-elle-professional-approved-102.png';
const bottomIds=['dashboard','share-center','referrals','health-hope-live','profile-settings'];
const iconNames={dashboard:'dashboard','share-center':'share',referrals:'referrals','health-hope-live':'calendar',campaigns:'campaign','qr-link-tools':'link','payouts-credits':'wallet','content-library':'library',reports:'reports','profile-settings':'settings'};
const bottomLabels={dashboard:'Dashboard','share-center':'Share',referrals:'Referrals','health-hope-live':'H&H Live','profile-settings':'Account','payouts-credits':'Payouts','content-library':'Library','qr-link-tools':'QR Tools',campaigns:'Campaigns',reports:'Reports'};
const pageById = id => PAGE_DEFINITIONS.find(page=>page.id===id);
export function safeSyntheticUrl(value){
  try{const u=new URL(value);return Object.values(FIXTURE_LINKS).includes(u.href)&&u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
/** Shared Office shell. The connected entry supplies a server-verified view. */
export function createOffice(doc,win,options={}){
  const root=options.root||doc.getElementById('affiliate-office');
  if(!root)throw new Error('OFFICE_MOUNT_MISSING');
  const live=typeof options.liveView==='function';
  let model=live?null:(options.model||createFixtureModel());
  let identity={...model?.identity};
  let epoch=0,disposed=false,toastTimer,lastDialogTrigger=null;
  const objectUrls=new Set();
  const revokeDownloads=()=>{for(const url of objectUrls)win.URL.revokeObjectURL(url);objectUrls.clear();};
  const state={page:'dashboard',range:'30',query:'',category:'all',tab:'all',favorites:new Set(),menu:false};
  const listeners=[];
  const on=(target,name,fn)=>{target.addEventListener(name,fn);listeners.push(()=>target.removeEventListener(name,fn));};
  const current=()=>{if(disposed)throw new Error('OFFICE_CLOSED');return live?options.liveView():authorizedView(model,identity);};
  const toast=message=>{const node=doc.getElementById('office-status');if(node){node.textContent=message;win.clearTimeout(toastTimer);toastTimer=win.setTimeout(()=>{if(node.isConnected)node.textContent='';},5000);}};
  function closeDialog(){const d=doc.getElementById('office-dialog');if(d){if(typeof d.close==='function')d.close();else d.removeAttribute('open');d.replaceChildren();}if(lastDialogTrigger?.isConnected)lastDialogTrigger.focus();lastDialogTrigger=null;}
  function block(){epoch++;revokeDownloads();closeDialog();state.favorites.clear();state.query='';state.category='all';state.tab='all';state.menu=false;root.innerHTML=live?'<main class="session-blocked"><h1>Advocate access ended</h1><p>Your previous workspace has been cleared.</p><a href="/portal/">Return to Portal</a></main>':'<main class="session-blocked"><h1>Preview access ended</h1><p>The previous Advocate workspace has been cleared. A different account or revoked session cannot retain its data.</p><p class="muted">Local fictional preview only. No production permissions have changed.</p></main>';}
  const navLink=(page,bottom=false)=>`<a href="#${escapeHtml(page.id)}" data-action="navigate" data-page="${escapeHtml(page.id)}" ${state.page===page.id?'aria-current="page"':''}>${icon(iconNames[page.id]||page.icon)}<span>${escapeHtml(bottom?bottomLabels[page.id]||page.label:page.label)}</span></a>`;
  function render({focusHeading=false,focusSearch=false,selection=null}={}){
    if(disposed)return;
    let view;
    try{const authorized=current();view=live?authorized:deriveView(authorized,state.range);}catch{block();return;}
    const page=pageById(state.page)||PAGE_DEFINITIONS[0];state.page=page.id;
    const previousQuery=state.query;
    const description=live?options.descriptionFor?.(page.id)||page.description:page.description;
    const officeTitle=live?'Advocate Office':'Advocate Back Office';
    const dashboardControls=live&&options.dashboardControls;
    const accountLink='<a href="#profile-settings" data-action="navigate" data-page="profile-settings">Account</a>';
    const signOut='<button type="button" class="dashboard-sign-out" data-affiliate-action="sign-out">Sign Out</button>';
    const logo=`<img src="${LOGO}" alt="ReVitalized Academy">`;
    const mobileLogo=dashboardControls?`<picture><source media="(max-width: 500px)" srcset="/assets/images/revitalized-icon-approved.png">${logo}</picture>`:logo;
    const displayName=view.profile?.displayName;
    const livePortrait=live&&page.id==='dashboard';
    const portrait=!live||livePortrait?`<img class="hero-portrait" src="${PORTRAIT}" alt="" aria-hidden="true">`:'';
    root.innerHTML=`<div class="office-shell${state.menu?' menu-open':''}${live?' affiliate-live':''}">
      <button class="menu-scrim" data-action="close-menu" aria-label="Close navigation"></button>
      <aside class="office-sidebar" id="office-navigation" aria-label="Advocate navigation">
        <button class="sidebar-close" data-action="close-menu" aria-label="Close navigation">${icon('close')}</button>
        <a class="office-brand" href="#dashboard" data-action="navigate" data-page="dashboard" aria-label="ReVitalized Academy Advocate dashboard"><img src="${LOGO}" alt="ReVitalized Academy"></a>
        <div class="nav-caption">ADVOCATE OPERATIONS</div><nav class="office-nav" aria-label="All Advocate pages">${PAGE_DEFINITIONS.map(p=>navLink(p)).join('')}</nav>
        <p class="sidebar-note">Share health. Build connection.<br>Make a meaningful impact.</p>
      </aside>
      <header class="office-topbar${dashboardControls?' office-dashboard-header':''}"><div class="office-heading"><a href="#dashboard" class="mobile-brand" data-action="navigate" data-page="dashboard" aria-label="ReVitalized Academy dashboard">${mobileLogo}</a><span class="home-square">${icon('dashboard')}</span><div><strong>${officeTitle}</strong><small>ReVitalized Academy</small></div></div><div class="topbar-actions">${!live||(displayName&&displayName!=='Advocate')?`<span class="topbar-name">${escapeHtml(displayName||'Sample Advocate')}</span>`:''}<span class="role-pill">Advocate</span>${dashboardControls?'':accountLink}${live?signOut:`<button class="icon-button notification-button" data-action="notifications" aria-label="Notifications">${icon('bell')}</button>`}<button class="icon-button menu-toggle" data-action="toggle-menu" aria-controls="office-navigation" aria-expanded="${state.menu}" aria-label="Open Advocate menu">${icon('menu')}</button></div></header>
      ${live?'':'<div class="preview-strip"><strong>Fictional local preview</strong><span>Sample activity only · No live accounts, messages or financial transactions</span></div>'}
      <main id="main-content" class="office-main" tabindex="-1"><section class="page-hero${livePortrait?' has-live-portrait':''}" aria-labelledby="page-title"><div class="hero-copy"><div class="eyebrow">${escapeHtml(page.eyebrow||officeTitle)}</div><h1 id="page-title" tabindex="-1">${escapeHtml(page.title)}</h1><p>${escapeHtml(description)}</p></div>${portrait}${live?'':`<div class="range-control">${icon('calendar')}<div><label for="office-range">Activity period<select id="office-range" data-action="range"><option value="7" ${state.range==='7'?'selected':''}>Last 7 days</option><option value="30" ${state.range==='30'?'selected':''}>Last 30 days</option><option value="90" ${state.range==='90'?'selected':''}>Last 90 days</option></select></label><small class="range-caption">${escapeHtml(view.rangeLabel||'Fictional activity')}</small></div></div>`}</section><div class="page-content" id="page-content">${typeof options.renderPage==='function'?options.renderPage(page.id,{...state,model:view},renderPage):renderPage(page.id,{...state,model:view})}</div></main>
      <nav class="mobile-bottom-nav" aria-label="Quick Advocate pages">${(bottomIds.includes(page.id)?bottomIds:[...bottomIds.slice(0,3),page.id,bottomIds[4]]).map(id=>pageById(id)).filter(Boolean).map(p=>navLink(p,true)).join('')}</nav><dialog class="office-dialog" id="office-dialog" aria-labelledby="dialog-title"></dialog><div class="toast" id="office-status" role="status" aria-live="polite" aria-atomic="true"></div>
    </div>`;
    if(dashboardControls)root.querySelector('.dashboard-sign-out').before(dashboardControls);
    doc.title=`${page.title} · ReVitalized Academy${live?'':' · Local Preview'}`;
    if(focusHeading)doc.getElementById('page-title')?.focus();
    if(focusSearch){const field=root.querySelector('[data-action="search"], [data-filter="query"]');if(field){field.focus();if(typeof field.setSelectionRange==='function')field.setSelectionRange(selection??previousQuery.length,selection??previousQuery.length);}}
  }
  function navigate(id,{hash=true,focus=true}={}){if(!pageById(id))id='dashboard';state.page=id;state.menu=false;state.query='';state.category='all';state.tab='all';epoch++;closeDialog();if(hash&&win.location.hash!==`#${id}`)win.history.replaceState(null,'',`#${id}`);render({focusHeading:focus});}
  const knownItem=id=>{const safe=current();return [...(safe.assets||[]),...(safe.campaigns||[]),...(safe.links||[]),...(safe.events||[])].find(item=>item.id===id);};
  function openDialog(title,body,trigger){closeDialog();lastDialogTrigger=trigger;const d=doc.getElementById('office-dialog');d.innerHTML=`<div class="dialog-inner"><div class="dialog-heading"><h2 id="dialog-title">${escapeHtml(title)}</h2><button class="icon-button" data-action="close-dialog" aria-label="Close dialog">${icon('close')}</button></div><div class="dialog-body">${body}</div><div class="actions"><button class="button" data-action="close-dialog">Close</button></div></div>`;if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');d.querySelector('button')?.focus();}
  function linkFor(el){const safe=current();const id=el.dataset.id;const item=id?safe.links.find(link=>link.id===id):safe.links[0];if(!item)return null;const url=safeSyntheticUrl(el.dataset.url||item.url);return url===item.url?url:null;}
  async function copyLink(el){const ticket=epoch;const url=linkFor(el);if(!url)return toast('No approved sample link is available.');if(!win.navigator.clipboard?.writeText){openDialog('Copy sample invitation link',`<p>This link is fictional and cannot register real guests.</p><input class="field" value="${escapeHtml(url)}" readonly aria-label="Sample invitation link">`,el);return;}
    try{await win.navigator.clipboard.writeText(url);current();if(ticket!==epoch||disposed)return;toast('Sample link copied. No invitation was sent.');}catch{if(ticket===epoch&&!disposed)toast('Copy unavailable. Use the sample link shown on this page.');}}
  function csvText(){const safe=deriveView(current(),state.range);const rows=[['Session','Registered','Attended','Cancelled'],...(safe.events||[]).map(e=>{const registrations=(safe.registrations||[]).filter(r=>r.sessionId===e.id||r.eventId===e.id);return [e.title||'Sample session',String(registrations.filter(r=>r.status!=='Cancelled').length),String(registrations.filter(r=>r.status==='Attended').length),String(registrations.filter(r=>r.status==='Cancelled').length)];})];return rows.map(row=>row.map(csvCell).join(',')).join('\r\n');}
  function exportCsv(el){const csv=csvText();openDialog('Fictional aggregate report',`<p>Counts only. No guest identities, health information or financial records are exported.</p><textarea readonly aria-label="Fictional CSV report">${escapeHtml(csv)}</textarea><button class="button primary" data-action="download-csv">Download fictional CSV</button>`,el);}
  function downloadFile(href,filename){const a=doc.createElement('a');a.href=href;a.download=filename;a.hidden=true;doc.body.append(a);try{a.click();}finally{a.remove();}}
  function downloadCsv(){const csv=csvText();if(typeof win.URL.createObjectURL!=='function'){toast('Downloads are unavailable in this environment. The fictional CSV remains available above.');return;}const url=win.URL.createObjectURL(new win.Blob([csv],{type:'text/csv;charset=utf-8'}));objectUrls.add(url);const days=['7','30','90'].includes(String(state.range))?String(state.range):'30';try{downloadFile(url,`rva-fictional-aggregate-${days}-days.csv`);}catch{objectUrls.delete(url);win.URL.revokeObjectURL(url);toast('Download unavailable. The fictional CSV remains available above.');return;}win.setTimeout(()=>{if(objectUrls.delete(url))win.URL.revokeObjectURL(url);},1000);toast('Fictional aggregate CSV downloaded.');}

  function action(event){const el=event.target.closest?.('[data-action]');if(!el||!root.contains(el)||el.disabled)return;const action=el.dataset.action; if(['search','category','range'].includes(action))return;
    try{current();}catch{block();return;}event.preventDefault();
    if(live&&!['navigate','toggle-menu','close-menu','close-dialog'].includes(action))return;
    switch(action){
      case'navigate':navigate(el.dataset.page||el.dataset.id);break;
      case'toggle-menu':state.menu=!state.menu;render();if(state.menu)root.querySelector('.sidebar-close')?.focus();break;
      case'close-menu':state.menu=false;render();root.querySelector('.menu-toggle')?.focus();break;
      case'close-dialog':closeDialog();break;
      case'notifications':openDialog('You’re up to date', '<p>This preview contains sample activity only. No notification service is connected.</p>',el);break;
      case'tab':state.tab=el.dataset.tab||el.dataset.value||'all';render();break;
      case'favorite':{const item=knownItem(el.dataset.id);if(!item)return;state.favorites.has(item.id)?state.favorites.delete(item.id):state.favorites.add(item.id);render();toast('Reading list updated for this preview session.');break;}
      case'copy-link':void copyLink(el);break;
      case'qr':{const url=linkFor(el);if(!url)return toast('No approved sample link is available.');openDialog('Your sample invitation QR code',`<p>Encodes this fictional invitation link only:</p><p>${escapeHtml(url)}</p><img class="qr-preview" src="/qr.svg?url=${encodeURIComponent(url)}" alt="QR code for the fictional invitation link"><p class="muted">Local preview only. This does not register or contact anyone.</p><button class="button primary" data-action="download-qr" data-id="${escapeHtml(el.dataset.id||current().links?.[0]?.id)}">Download sample QR</button>`,el);break;}
      case'prepare-share':case'preview':case'download':{const item=knownItem(el.dataset.id);if(!item){toast('That approved sample resource is no longer available.');return;}openDialog(action==='prepare-share'?'Prepare your invitation':item.title||'Approved sample resource',`<p>${escapeHtml(item.description||'A source-approved fictional resource for this interface preview.')}</p>${action==='prepare-share'?'<p>Copy the sample link and prepare your own message. Sending is not connected.</p>':''}<p class="muted">Sample item: ${escapeHtml(item.id)}. No file is sent or downloaded from a production service.</p>`,el);break;}
      case'create-link':openDialog('Create a share link', '<p>Select an approved destination from your Link Library. Links in this preview are fixed fictional fixtures; no production link is created.</p><button class="button primary" data-action="navigate" data-page="qr-link-tools">Open Link Library</button>',el);break;
      case'csv':case'export':exportCsv(el);break;
      case'download-csv':downloadCsv();break;
      case'download-qr':{const url=linkFor(el);if(!url)return toast('That approved sample invitation is no longer available.');try{downloadFile(`/qr.svg?url=${encodeURIComponent(url)}`,'rva-fictional-invitation-qr.svg');toast('Sample QR downloaded. No invitation was sent.');}catch{toast('Download unavailable. The fictional QR remains available above.');}break;}
      case'profile-save':{const form=el.closest('form')||root.querySelector('[data-profile-form]');const name=form?.querySelector('[name="displayName"]')?.value?.trim();const bio=form?.querySelector('[name="bio"]')?.value?.trim();if(!name||name.length>60||(bio||'').length>180){toast('Enter a display name of 1–60 characters and a bio of up to 180 characters.');return;}model={...model,profile:{...model.profile,displayName:name,bio:bio||''}};render();toast('Sample profile updated in memory only.');break;}
      case'view-all':navigate(el.dataset.page||(pageById(el.dataset.id)?el.dataset.id:'reports'));break;
      default:toast('This action requires a separately approved live workflow.');
    }
  }
  on(root,'click',action);
  on(root,'submit',event=>event.preventDefault());
  const filter=event=>{const el=event.target;if(!el.matches?.('[data-action="search"], [data-filter="query"], [data-action="category"], [data-filter="category"], [data-action="range"], [data-filter="range"]'))return;try{current();}catch{block();return;}const key=el.dataset.filter||({search:'query',category:'category',range:'range'}[el.dataset.action]);if(!['query','category','range'].includes(key))return;state[key]=String(el.value).slice(0,160);render({focusSearch:key==='query',selection:el.selectionStart});};
  on(root,'input',event=>{if(event.target.matches?.('[data-action="search"], [data-filter="query"]'))filter(event);});
  on(root,'change',filter);
  on(win,'hashchange',()=>{if(win.location.hash==='#main-content'){doc.getElementById('main-content')?.focus();return;}navigate(win.location.hash.slice(1),{hash:false});});
  on(doc,'visibilitychange',()=>{if(!doc.hidden){try{current();}catch{block();}}});
  on(root,'keydown',event=>{if(event.key==='Tab'&&state.menu&&!doc.getElementById('office-dialog')?.hasAttribute('open')){const items=[...root.querySelectorAll('.office-sidebar button,.office-sidebar a')];const first=items[0],last=items.at(-1);if(event.shiftKey&&doc.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&doc.activeElement===last){event.preventDefault();first?.focus();}}if(event.key==='Escape'){if(doc.getElementById('office-dialog')?.open){event.preventDefault();closeDialog();}else if(state.menu){state.menu=false;render();root.querySelector('.menu-toggle')?.focus();}}const d=doc.getElementById('office-dialog');if(event.key==='Tab'&&(d?.open||d?.hasAttribute('open'))){const nodes=[...d.querySelectorAll('button:not(:disabled),input,textarea,a[href],select')];if(nodes.length){const first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&doc.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&doc.activeElement===last){event.preventDefault();first.focus();}}}});
  navigate(win.location.hash.slice(1)||'dashboard',{hash:false,focus:false});
  return {navigate,state,get model(){return model;},refresh(){render();},setIdentity(next){epoch++;revokeDownloads();closeDialog();identity={...next};state.favorites.clear();if(identity.id!==model.identity.id||identity.tenantId!==model.identity.tenantId){block();return;}render();},replaceModel(next){epoch++;revokeDownloads();closeDialog();model=next;render();},destroy(){disposed=true;epoch++;revokeDownloads();win.clearTimeout(toastTimer);listeners.forEach(remove=>remove());root.replaceChildren();}};
}
if(typeof document!=='undefined'&&document.getElementById('affiliate-office')&&document.documentElement.dataset.affiliateOfficeAutostart!=='off'){
  const office=createOffice(document,window);
  // Deliberately fictional controls for independent local denial tests; not an authentication API.
  Object.defineProperty(window,'rvaAffiliatePreview',{value:office,writable:false,configurable:true});
}
