// Opt-in, fictional integration boundary. This is not an Auth client or production grant.
// Own counts are aggregates; they must never become invented individual guest records.
import { createFixtureModel, authorizedView } from './model.mjs';
import { escapeHtml as e } from './pages.mjs';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=()=>{throw new Error('HHL_PROJECTION_DENIED');};
const date=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const count=x=>Number.isSafeInteger(x)&&x>=0;
const projections=new WeakSet();
function fields(value,allowed){
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Object.keys(value).some(key=>!allowed.includes(key)))fail();
}
function frozen(value){if(value&&typeof value==='object'){Object.values(value).forEach(frozen);Object.freeze(value);}return value;}

export function createHhlProjection({authority,session,ownCounts,verifiedLink,now,origin='https://revitalizedacademy.com'}){
  fields(authority,['mode','tenantId','affiliateId','userId','sessionId','active','role','expiresAt']);
  if(authority.mode!=='fictional'||authority.tenantId!=='revitalized-academy'||authority.role!=='affiliate'||authority.active!==true||
    ![authority.affiliateId,authority.userId,authority.sessionId].every(x=>typeof x==='string'&&uuid.test(x))||!date(now)||!date(authority.expiresAt)||Date.parse(authority.expiresAt)<=Date.parse(now))fail();
  fields(ownCounts,['scope','financial_entitlement','sessions']);
  if(ownCounts.scope!=='own_aggregate_only'||ownCounts.financial_entitlement!==false||!Array.isArray(ownCounts.sessions))fail();
  const seen=new Set();
  const sessions=ownCounts.sessions.map(row=>{
    fields(row,['session_id','starts_at','registrations','attended','cancelled']);
    if(!uuid.test(row.session_id)||seen.has(row.session_id)||!date(row.starts_at)||![row.registrations,row.attended,row.cancelled].every(count)||row.cancelled>row.registrations||row.attended>row.registrations)fail();
    seen.add(row.session_id);
    return{sessionId:row.session_id,startsAt:row.starts_at,totalRegistrations:row.registrations,activeRegistrations:row.registrations-row.cancelled,attendees:row.attended,cancellations:row.cancelled};
  });
  fields(verifiedLink,['version','url','financial_entitlement']);
  if(verifiedLink.version!=='hhl-affiliate-v1'||verifiedLink.financial_entitlement!==false)fail();
  let url,expected;try{url=new URL(verifiedLink.url);expected=new URL(origin);}catch{fail();}
  if(expected.origin!=='https://revitalizedacademy.com'||url.origin!==expected.origin||url.username||url.password||url.hash||url.pathname!=='/health-hope-live'||
    [...url.searchParams.keys()].length!==1||!url.searchParams.has('hhl_invite')||!/^[a-f0-9]{64}$/.test(url.searchParams.get('hhl_invite')))fail();
  let event=null;
  if(session!==null){
    fields(session,['id','starts_at','closes_at','status','public_note']);
    if(!uuid.test(session.id)||!date(session.starts_at)||!date(session.closes_at)||session.status!=='published'||
      Date.parse(session.starts_at)<=Date.parse(now)||Date.parse(session.closes_at)<=Date.parse(now)||
      !(session.public_note===null||typeof session.public_note==='string'))fail();
    // Duration is the existing approved 30-minute HHL format, not a Zoom credential.
    event={id:session.id,title:'Health & Hope Live',startsAt:session.starts_at,endsAt:new Date(Date.parse(session.starts_at)+30*60000).toISOString(),timeZone:'America/New_York',published:true,joiningInfo:'Register through the existing Health & Hope Live form. Live joining information is supplied separately.'};
  }
  const counts=event?sessions.find(row=>row.sessionId===event.id):null;
  const base=createFixtureModel();
  const model={...base,now,identity:{id:authority.affiliateId,tenantId:authority.tenantId,role:'affiliate',active:true,sessionExpiresAt:authority.expiresAt},
    profile:{...base.profile,displayName:'Fictional connected affiliate'},events:event?[event]:[],registrations:[],activity:[],campaigns:[],assets:[],links:[]};
  // Preserve the established strict fixture schema and synthetic fence without relaxations.
  authorizedView(model);
  const projection=frozen({version:'rva-hhl-office-projection-v1',synthetic:true,model,
    binding:{tenantId:authority.tenantId,affiliateId:authority.affiliateId,userId:authority.userId,sessionId:authority.sessionId,expiresAt:authority.expiresAt},
    invitation:{url:url.href,source:'existing-hhl-affiliate-command',financialEntitlement:false},event,sessions,
    eventMetrics:{totalRegistrations:counts?.totalRegistrations??0,activeRegistrations:counts?.activeRegistrations??0,attendees:counts?.attendees??0,cancellations:counts?.cancellations??0,clicks:null},
    limitations:['No individual guest rows are returned.','Click counts are not supplied by this RPC.','No financial entitlement is created.','Fictional Auth/CRM substrate; production authorization remains unverified.']});
  projections.add(projection);return projection;
}

/** Same approved shell/classes; no image, navigation, fixture or financial redesign. */
export function renderHhlPage(projection,page='health-hope-live'){
  if(!projections.has(projection)||!['share-center','health-hope-live'].includes(page))fail();
  const date=x=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'long',month:'long',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(x));
  const button=(label,action)=>`<button type="button" class="button ${action==='copy-link'?'primary':'subtle'}" data-hhl-action="${action}">${label}</button>`;
  const m=projection.eventMetrics;
  const metric=(label,value,caption)=>`<article class="metric-card"><span class="metric-label">${label}</span><strong class="metric-value">${value}</strong><span class="metric-caption">${caption}</span></article>`;
  const event=projection.event?`<section class="panel"><div class="panel-heading"><h2>Upcoming Health &amp; Hope Live</h2></div><div class="event-feature"><div class="event-art"><img src="/assets/images/revitalized-logo-dark-approved-v69.png" alt="ReVitalized Academy"><strong>Health &amp; Hope <em>Live</em></strong><span>Hope. Connection. Practical encouragement.</span></div><div class="event-copy"><span class="badge gold">Fictional connected session</span><h3>Health &amp; Hope Live</h3><p>${e(date(projection.event.startsAt))}</p><p>${e(projection.event.joiningInfo)}</p>${button('Copy invitation link','copy-link')}</div></div></section>`:'<section class="panel"><h2>Upcoming event</h2><p class="empty-state">No published upcoming session is available. Do not imply an event or joining link exists.</p></section>';
  const link=projection.event?`<div class="link-field"><code>${e(projection.invitation.url)}</code>${button('Copy link','copy-link')}</div><div class="link-tools">${button('View invitation QR','qr')}</div>`:'<p class="empty-state">Invitation sharing is held until a published upcoming session is available.</p>';
  const metrics=projection.event?`<div class="metrics">${metric('Active registrations',m.activeRegistrations,'Upcoming session · cancellations excluded')}${metric('All registrations',m.totalRegistrations,'Upcoming session · includes cancellations')}${metric('Recorded attendance',m.attendees,'Not link clicks or completed video views')}${metric('Cancellations',m.cancellations,'Preserved session history')}</div>`:'';
  const history=projection.sessions.length?`<div class="table-wrap"><table class="data-table"><caption>Your session-level aggregates · retained history, not a date-filtered click report</caption><thead><tr><th scope="col">Session (Eastern)</th><th scope="col">All registrations</th><th scope="col">Active</th><th scope="col">Attendance</th><th scope="col">Cancelled</th></tr></thead><tbody>${projection.sessions.map(row=>`<tr><th scope="row">${e(date(row.startsAt))}</th><td>${row.totalRegistrations}</td><td>${row.activeRegistrations}</td><td>${row.attendees}</td><td>${row.cancellations}</td></tr>`).join('')}</tbody></table></div>`:'<p class="empty-state">No authorized referral registrations are available. Guest identities and health information are not returned.</p>';
  return `${event}${metrics}<div class="panel-grid"><section class="panel"><div class="panel-heading"><h2>Your server-validated invitation</h2></div><p class="muted">Fictional integration through the existing registration workflow. The server resolves attribution; the browser cannot choose another affiliate.</p>${link}</section><section class="panel"><div class="panel-heading"><h2>Sharing and privacy</h2></div><p>Free Health &amp; Hope Live registrants remain Registered Guests. Registration does not create Client access or commissions.</p><p class="muted">Clicks, earnings and approved content availability are withheld until their own contracts are connected. Existing consent, replay and cancellation workflows remain separate.</p>${button('Refresh authorized counts','refresh')}</section></div><section class="panel"><div class="panel-heading"><h2>Your Health &amp; Hope Live session history</h2></div>${history}</section>`;
}
