// Detached, fictional UI model. This is not an authorization replacement or API client.
export const FIXTURE_LINKS = Object.freeze({
  hhl: 'https://academy.synthetic.invalid/health-hope-live?ref=RVA-DEMO-A&session=fixture-thursday',
  join: 'https://academy.synthetic.invalid/join?ref=RVA-DEMO-A'
});
const forbidden = /^(email|phone|health|answers|password|token|guestName|contactName|fullName|bankAccount|taxId|secret)$/i;
function inspect(value) {
  if (!value || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    if (forbidden.test(key)) throw new Error('PRIVATE_PAYLOAD_REJECTED');
    inspect(entry);
  }
}
const nonblank=value=>typeof value==='string' && value.trim().length>0;
const finiteCount=value=>typeof value==='number' && Number.isSafeInteger(value) && value>=0;
const timestamp=value=>typeof value==='string' && Number.isFinite(Date.parse(value));
function objectFields(value,fields) {
  if (!value || typeof value!=='object' || Array.isArray(value) || ![Object.prototype,null].includes(Object.getPrototypeOf(value))) throw new Error('INVALID_MODEL_REJECTED');
  if(Object.keys(value).some(key=>!fields.includes(key)))throw new Error('PRIVATE_PAYLOAD_REJECTED');
}
function strings(value,fields) {
  for(const field of fields)if(!nonblank(value[field]))throw new Error('INVALID_MODEL_REJECTED');
}
function rows(value,check) {
  if(!Array.isArray(value))throw new Error('INVALID_MODEL_REJECTED');
  value.forEach(check);
}
// Explicit field allowlists reject alternate private-field spellings and unexpected nested data.
// This is a fixture data fence, not a production authorization mechanism.
function validateModel(model) {
  objectFields(model,['schemaVersion','synthetic','now','identity','profile','events','registrations','activity','campaigns','assets','links','metrics','trend','rangeLabel']);
  objectFields(model.identity,['id','tenantId','role','active','sessionExpiresAt']);
  objectFields(model.profile,['displayName','bio','notificationPreference','locale']);
  strings(model.profile,['displayName','notificationPreference','locale']);
  if(typeof model.profile.bio!=='string')throw new Error('INVALID_MODEL_REJECTED');
  rows(model.events,item=>{
    objectFields(item,['id','title','startsAt','endsAt','timeZone','published','joiningInfo']);strings(item,['id','title','joiningInfo']);
    if(!timestamp(item.startsAt)||!timestamp(item.endsAt)||Date.parse(item.endsAt)<=Date.parse(item.startsAt)||item.timeZone!=='America/New_York'||typeof item.published!=='boolean')throw new Error('INVALID_EVENT_REJECTED');
  });
  rows(model.registrations,item=>{
    objectFields(item,['id','createdAt','sessionId','classification','status','affiliateId','tenantId']);strings(item,['id','sessionId','affiliateId','tenantId']);
    if(!timestamp(item.createdAt)||item.classification!=='Registered Guest'||!['Registered','Attended','Cancelled'].includes(item.status))throw new Error('INVALID_REGISTRATION_REJECTED');
  });
  rows(model.activity,item=>{
    objectFields(item,['id','createdAt','label','campaignId','sessionId','clicks','affiliateId','tenantId']);strings(item,['id','label','campaignId','sessionId','affiliateId','tenantId']);
    if(!timestamp(item.createdAt)||!finiteCount(item.clicks))throw new Error('INVALID_ACTIVITY_REJECTED');
  });
  const sourceFields=['tenantId','approved','revoked','sourceRevision','approvedRevision','validUntil'];
  for(const key of ['campaigns','assets'])rows(model[key],item=>{
    objectFields(item,['id','title','category','description','art','kind',...sourceFields]);strings(item,['id','title','category','description']);
    if(!['event','founders','shield'].includes(item.art)||!['Video','Graphic','Email Copy','Caption'].includes(item.kind))throw new Error('INVALID_SOURCE_REJECTED');
  });
  rows(model.links,item=>{objectFields(item,['id','title','type','url','affiliateId',...sourceFields]);strings(item,['id','title','type','url','affiliateId','tenantId']);});
  // Derived data may be fed back by the shell, but is checked and always recomputed.
  if(model.metrics!==undefined){objectFields(model.metrics,['clicks','registrations','attendees','cancellations']);if(Object.values(model.metrics).some(value=>!finiteCount(value)))throw new Error('INVALID_METRICS_REJECTED');}
  if(model.trend!==undefined)rows(model.trend,item=>{objectFields(item,['date','value']);if(!timestamp(item.date)||!finiteCount(item.value))throw new Error('INVALID_METRICS_REJECTED');});
  if(model.rangeLabel!==undefined&&!nonblank(model.rangeLabel))throw new Error('INVALID_MODEL_REJECTED');
}
export function sourceAvailable(item, now) {
  return Boolean(item && item.approved === true && item.revoked === false &&
    nonblank(item.sourceRevision) && nonblank(item.approvedRevision) && item.sourceRevision === item.approvedRevision &&
    Number.isFinite(Date.parse(item.validUntil)) && Date.parse(item.validUntil) > Date.parse(now));
}
export function createFixtureModel() {
  const now = '2026-11-02T18:00:00Z';
  const source = {tenantId:'rva-demo',approved:true,revoked:false,sourceRevision:'fixture-source-1',approvedRevision:'fixture-source-1',validUntil:'2026-12-01T00:00:00Z'};
  const own = {affiliateId:'affiliate-demo-a',tenantId:'rva-demo'};
  const campaigns = [
    {id:'hhl',title:'Health & Hope Live — Event invitation',category:'Events',description:'Invite your network to a welcoming Thursday conversation.',art:'event',kind:'Video',...source},
    {id:'academy',title:'ReVitalized Academy — Explore coaching',category:'Programs',description:'Share the approved introduction to the Academy.',art:'founders',kind:'Graphic',...source},
    {id:'opportunity',title:'Share the Academy',category:'Offers',description:'Learn about the affiliate opportunity with approved information.',art:'shield',kind:'Email Copy',...source},
    {id:'foundations',title:'Health coaching foundations',category:'Programs',description:'Explore practical educational resources.',art:'shield',kind:'Caption',...source}
  ];
  const dates=['2026-11-02','2026-11-01','2026-10-30','2026-10-28','2026-10-24','2026-10-20','2026-10-13','2026-10-05'];
  return {schemaVersion:'rva-affiliate-office-fixture-v1',synthetic:true,now,
    identity:{id:own.affiliateId,tenantId:own.tenantId,role:'affiliate',active:true,sessionExpiresAt:'2026-11-03T18:00:00Z'},
    profile:{displayName:'Sample Affiliate',bio:'Sharing encouragement and practical resources.',notificationPreference:'In-app only',locale:'en-US'},
    events:[{id:'fixture-thursday',title:'Health & Hope Live',startsAt:'2026-11-05T23:30:00Z',endsAt:'2026-11-06T00:00:00Z',timeZone:'America/New_York',published:true,joiningInfo:'Live joining information is separate from this invitation.'}],
    registrations:dates.map((date,i)=>({id:`RG-${String(i+1).padStart(3,'0')}`,createdAt:`${date}T12:00:00Z`,sessionId:i<4?'fixture-thursday':'fixture-prior-thursday',classification:'Registered Guest',status:i===3?'Cancelled':i>3?'Attended':'Registered',...own})),
    activity:dates.map((date,i)=>({id:`activity-${i}`,createdAt:`${date}T12:00:00Z`,label:i%2?'Invitation link used':'Registered Guest recorded',campaignId:i%2?'academy':'hhl',sessionId:i<4?'fixture-thursday':'fixture-prior-thursday',clicks:(i+1)*3,...own})),
    campaigns,
    assets:campaigns.map((item,i)=>({...item,id:`asset-${item.id}`,title:['Health & Hope Live — Event invitation','Meet Justyn & Elle','Academy introduction copy','A thoughtful invitation'][i],category:['Event','Social','Email','Education'][i]})),
    links:[{id:'link-hhl',title:'Health & Hope Live — Event',type:'Event',url:FIXTURE_LINKS.hhl,...own,...source},{id:'link-join',title:'Explore the Academy',type:'Program',url:FIXTURE_LINKS.join,...own,...source}]
  };
}
export function authorizedView(model, identity=model?.identity) {
  inspect(model);
  if (!model || model.synthetic !== true || model.schemaVersion!=='rva-affiliate-office-fixture-v1' ||
      !identity || identity.active!==true || identity.role!=='affiliate' ||
      model.identity?.active!==true || model.identity?.role!=='affiliate' ||
      !nonblank(identity.id) || !nonblank(identity.tenantId) ||
      identity.id!==model.identity?.id || identity.tenantId!==model.identity?.tenantId ||
      !Number.isFinite(Date.parse(model.now)) || Date.parse(identity.sessionExpiresAt)<=Date.parse(model.now) ||
      !Number.isFinite(Date.parse(identity.sessionExpiresAt)) ||
      !Number.isFinite(Date.parse(model.identity?.sessionExpiresAt)) ||
      Date.parse(model.identity.sessionExpiresAt)<=Date.parse(model.now)) throw new Error('AFFILIATE_SCOPE_DENIED');
  validateModel(model);
  objectFields(identity,['id','tenantId','role','active','sessionExpiresAt']);
  const copy = structuredClone(model);
  copy.identity=structuredClone(identity);
  for (const key of ['registrations','activity','links']) {
    copy[key]=(copy[key]||[]).filter(item=>item.affiliateId===identity.id && item.tenantId===identity.tenantId);
  }
  // Public educational material must still be current; inaccessible sources never reach the DOM.
  for (const key of ['campaigns','assets','links']) copy[key]=(copy[key]||[]).filter(item=>item.tenantId===identity.tenantId && sourceAvailable(item,copy.now));
  copy.links=copy.links.filter(item=>Object.values(FIXTURE_LINKS).includes(item.url));
  return copy;
}
export function deriveView(model, range='30') {
  const safe=authorizedView(model);
  const days=['7','30','90'].includes(String(range))?Number(range):30;
  const cutoff=Date.parse(safe.now)-days*86400000;
  safe.registrations=safe.registrations.filter(item=>Date.parse(item.createdAt)>=cutoff && Date.parse(item.createdAt)<=Date.parse(safe.now));
  safe.activity=safe.activity.filter(item=>Date.parse(item.createdAt)>=cutoff && Date.parse(item.createdAt)<=Date.parse(safe.now));
  safe.metrics={clicks:safe.activity.reduce((sum,item)=>sum+item.clicks,0),registrations:safe.registrations.filter(item=>item.status!=='Cancelled').length,attendees:safe.registrations.filter(item=>item.status==='Attended').length,cancellations:safe.registrations.filter(item=>item.status==='Cancelled').length};
  safe.trend=safe.activity.map(item=>({date:item.createdAt.slice(0,10),value:item.clicks})).reverse();
  safe.rangeLabel=`Last ${days} days`;
  return safe;
}
