// Detached fictional contract integration. No network, Auth client, credentials or persistence.
// This is a stale-result/privacy fence; actual server authorization and RLS remain mandatory.
import { FIXTURE_LINKS } from './model.mjs';
export const VERSION = 'rva-affiliate-office-contracts-v1-20261102';
const page = (operation, source, backend, gates=[]) => Object.freeze({operation, source, backend, gates:Object.freeze(gates)});
export const PAGE_CONTRACTS = Object.freeze({
  dashboard:page('deriveView', 'member/member110.js: boot.ambassador / boot.referral_activity', 'EXISTING_BOOTSTRAP_REQUIRES_SAFE_PROJECTION', ['managed-auth','bootstrap-projection']),
  'share-center':page('createShareCenter.execute:dashboard', 'tools/wave10-affiliate-center.cjs; js/rva-affiliate-share-contract.cjs', 'FICTIONAL_COMPOSITION', ['approved-catalog','source-freshness','recipient-consent','no-send']),
  referrals:page('projectReferral', 'js/rva-affiliate-share-contract.cjs; public.referral_profiles', 'DISCLOSURE_REQUIRED', ['current-source-specific-disclosure']),
  'health-hope-live':page('POST /api/health-hope-live/affiliate counts', 'public.hhl_referral_command; private.hhl_registration_attribution; private.hhl_registrations; private.hhl_sessions', 'EXISTING_LOCAL_HANDLER_AND_UNINSTALLED_SQL', ['referral-sql-release','server-enabled','managed-auth','no-guest-rows']),
  campaigns:page('shareIntent', 'js/rva-affiliate-share-contract.cjs; providers.manifest', 'FICTIONAL_CATALOG', ['approved-campaign-lifecycle','current-approved-revision']),
  'qr-link-tools':page('createShareCenter.execute:prepare/use', 'tools/wave10-affiliate-center.cjs; tools/wave10-affiliate-qr.py', 'FICTIONAL_COMPOSITION', ['verified-own-destination','source-recheck','no-send']),
  'payouts-credits':page(null, 'Full advanced financial scope retained; no live financial read authority verified', 'WITHHELD', ['compensation-policy','eligibility','ledger','merchant','payout-approval']),
  'content-library':page('providers.assets/provenance', 'tools/wave10-affiliate-providers.cjs', 'FICTIONAL_CATALOG', ['approved-real-assets','source-revocation','no-teaching-promotion']),
  reports:page('POST /api/health-hope-live/affiliate counts', 'public.hhl_referral_command; NOT staff-report/staff-export', 'OWN_AGGREGATES_ONLY', ['referral-sql-release','no-staff-export','no-financial-report']),
  'profile-settings':page(null, 'Existing shared identity lifecycle; no approved new profile-write RPC', 'FICTIONAL_MEMORY_ONLY', ['authoritative-settings-fields','shared-auth-provider','no-bank-tax-security-writes'])
});
const fail = code => { throw new Error(code); };
const need = (ok, code='INVALID_RESPONSE') => { if(!ok)fail(code); };
const text = (v,max=180) => { need(typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v));return v; };
const count = v => { need(Number.isSafeInteger(v)&&v>=0);return v; };
const instant = v => { text(v,50);need(Number.isFinite(Date.parse(v)));return v; };
function exact(value, fields) {
  need(value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value)));
  const keys=Reflect.ownKeys(value);need(keys.length===fields.length&&keys.every(k=>typeof k==='string'&&fields.includes(k)),'PRIVATE_OR_UNEXPECTED_FIELDS');
  for(const key of keys){const descriptor=Object.getOwnPropertyDescriptor(value,key);need(descriptor?.enumerable&&'value'in descriptor,'UNSAFE_OBJECT');}
  return value;
}
function rows(value, project){need(Array.isArray(value)&&value.length<=1000);need(Reflect.ownKeys(value).length===value.length+1,'PRIVATE_OR_UNEXPECTED_FIELDS');for(let i=0;i<value.length;i++){const d=Object.getOwnPropertyDescriptor(value,String(i));need(d&&'value'in d,'UNSAFE_OBJECT');}return value.map(project);}
const freeze = value => {if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
function metrics(value){exact(value,['clicks','registrations','attendees','cancellations']);return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,count(v)]));}
function source(value, now) {
  exact(value,['revision','approvedRevision','approved','revoked','validUntil']);text(value.revision);text(value.approvedRevision);instant(value.validUntil);
  need(value.approved===true&&value.revoked===false&&value.revision===value.approvedRevision&&Date.parse(value.validUntil)>now,'SOURCE_UNAVAILABLE');
  return {...value};
}
function identity(value, now) {
  exact(value,['actorId','affiliateId','tenantId','sessionId','sessionEpoch','expiresAt','authenticated','active','role']);
  for(const key of ['actorId','affiliateId','tenantId','sessionId'])text(value[key],100);
  count(value.sessionEpoch);instant(value.expiresAt);
  need(value.authenticated===true&&value.active===true&&value.role==='affiliate'&&Date.parse(value.expiresAt)>now,'AFFILIATE_SCOPE_DENIED');return {...value};
}
const fingerprint = value => JSON.stringify(value);
function approvedUrl(value){text(value,2048);let url;try{url=new URL(value);}catch{fail('UNAPPROVED_DESTINATION');}
  need(Object.values(FIXTURE_LINKS).includes(url.href)&&!url.username&&!url.password&&!url.hash,'UNAPPROVED_DESTINATION');return url.href;}
function sourceRow(value, revision){exact(value,['id','title','kind','revision']);need(value.revision===revision,'SOURCE_CHANGED');need(['Video','Graphic','Email Copy','Caption'].includes(value.kind));return {id:text(value.id),title:text(value.title),kind:value.kind,revision:text(value.revision)};}
function counts(value){exact(value,['scope','financial_entitlement','sessions']);need(value.scope==='own_aggregate_only'&&value.financial_entitlement===false,'AFFILIATE_SCOPE_DENIED');
  return {scope:value.scope,financial_entitlement:false,sessions:rows(value.sessions,item=>{exact(item,['session_id','starts_at','registrations','attended','cancelled']);return {session_id:text(item.session_id),starts_at:instant(item.starts_at),registrations:count(item.registrations),attended:count(item.attended),cancelled:count(item.cancelled)};})};}
const HHL_OPERATIONS=Object.freeze({sessions:'GET /api/health-hope-live/sessions',counts:'POST /api/health-hope-live/affiliate counts',invite:'POST /api/health-hope-live/affiliate invite'});
function hhlProject(action,value){
  if(action==='counts')return counts(value);
  if(action==='sessions'){exact(value,['sessions','timezone']);need(value.timezone==='America/New_York');return {timezone:value.timezone,sessions:rows(value.sessions,item=>{exact(item,['id','starts_at','closes_at','status','public_note']);need(item.status==='published');need(item.public_note===null||typeof item.public_note==='string'&&item.public_note.length<=1000);return {id:text(item.id),starts_at:instant(item.starts_at),closes_at:instant(item.closes_at),status:item.status,public_note:item.public_note};})};}
  exact(value,['version','url','financial_entitlement']);need(value.version==='hhl-affiliate-v1'&&value.financial_entitlement===false);need(/^https:\/\/revitalizedacademy\.com\/health-hope-live\?hhl_invite=[a-f0-9]{64}$/.test(value.url),'UNAPPROVED_DESTINATION');return {version:value.version,url:value.url,financial_entitlement:false};
}
function project(pageId, value, revision) {
  switch(pageId){
    case'dashboard':exact(value,['metrics','trend']);return {metrics:metrics(value.metrics),trend:rows(value.trend,item=>{exact(item,['date','value']);return {date:instant(item.date),value:count(item.value)};})};
    case'share-center':case'campaigns':case'content-library':exact(value,['items']);return {items:rows(value.items,item=>sourceRow(item,revision))};
    case'referrals':exact(value,['referrals']);return {referrals:rows(value.referrals,item=>{exact(item,['referral_id','status']);need(['referred','engaged','applicant','converted','cancelled','ineligible'].includes(item.status));return {referral_id:text(item.referral_id),status:item.status};})};
    case'health-hope-live':case'reports':return counts(value);
    case'qr-link-tools':exact(value,['links']);return {links:rows(value.links,item=>{exact(item,['id','title','url','revision']);need(item.revision===revision,'SOURCE_CHANGED');return {id:text(item.id),title:text(item.title),url:approvedUrl(item.url),revision:text(item.revision)};})};
    case'profile-settings':exact(value,['displayName','bio','notificationPreference','locale']);return {displayName:text(value.displayName,60),bio:value.bio===''?'':text(value.bio,180),notificationPreference:text(value.notificationPreference,40),locale:text(value.locale,20)};
    default:fail('OPERATION_HELD');
  }
}
/** identity/source providers must be independently server-authorized by the caller.
 * Only an explicit fictional injected transport is permitted here. No production activation option exists.
 * Transport receives an adapter-local envelope, NOT an RPC or auth credential.
 */
export function createAffiliateGateway({mode,identity:currentIdentity,source:currentSource,transport,now=Date.now,timeoutMs=3000}={}){
  need(mode==='fictional'&&typeof currentIdentity==='function'&&typeof currentSource==='function'&&typeof transport==='function','FICTIONAL_CONFIGURATION_REQUIRED');
  need(Number.isInteger(timeoutMs)&&timeoutMs>=1&&timeoutMs<=10000,'FICTIONAL_CONFIGURATION_REQUIRED');
  let epoch=0,closed=false;const latest=new Map();
  async function bounded(request){let timer;try{return await Promise.race([Promise.resolve().then(()=>transport(request)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('DEPENDENCY_TIMEOUT')),timeoutMs);})]);}finally{clearTimeout(timer);}}
  function snapshot(){need(!closed,'SESSION_ENDED');const clock=now();need(Number.isFinite(clock),'INVALID_CLOCK');return {identity:identity(currentIdentity(),clock),source:source(currentSource(),clock)};}
  async function execute(pageId,options={},hhlAction=null){
    try{
      need(Object.hasOwn(PAGE_CONTRACTS,pageId),'UNKNOWN_PAGE');exact(options,[]);
      if(hhlAction!==null)need(Object.hasOwn(HHL_OPERATIONS,hhlAction),'UNKNOWN_PAGE');
      const key=hhlAction?'hhl:'+hhlAction:pageId,before=snapshot(),ticket=epoch,contract=PAGE_CONTRACTS[pageId],requestNumber=(latest.get(key)||0)+1;latest.set(key,requestNumber);
      if(pageId==='payouts-credits')return freeze({status:'held',reason:'FINANCIAL_AUTHORIZATION_MISSING',pageId,version:VERSION,synthetic:true,data:null});
      const operation=hhlAction?HHL_OPERATIONS[hhlAction]:contract.operation;
      const response=await bounded(freeze({version:VERSION,synthetic:true,pageId,operation,...(hhlAction?{hhlAction}:{}),scope:before.identity,source:before.source}));
      const after=snapshot();need(ticket===epoch&&latest.get(key)===requestNumber&&fingerprint(before)===fingerprint(after),'STALE_CONTEXT');
      exact(response,['synthetic','scope','sourceRevision','data']);need(response.synthetic===true,'REAL_DATA_FORBIDDEN');
      exact(response.scope,['actorId','affiliateId','tenantId','sessionId','sessionEpoch']);
      need(Object.keys(response.scope).every(key=>response.scope[key]===before.identity[key]),'RESPONSE_SCOPE_DENIED');
      need(response.sourceRevision===before.source.revision,'SOURCE_CHANGED');
      const data=hhlAction?hhlProject(hhlAction,response.data):project(pageId,response.data,before.source.revision);snapshot();
      return freeze({status:'ready',pageId,version:VERSION,synthetic:true,productionEligible:false,operation,data});
    }catch(error){const allowed=['INVALID_RESPONSE','PRIVATE_OR_UNEXPECTED_FIELDS','UNSAFE_OBJECT','SOURCE_UNAVAILABLE','AFFILIATE_SCOPE_DENIED','UNAPPROVED_DESTINATION','OPERATION_HELD','SESSION_ENDED','INVALID_CLOCK','UNKNOWN_PAGE','STALE_CONTEXT','REAL_DATA_FORBIDDEN','RESPONSE_SCOPE_DENIED','SOURCE_CHANGED','DEPENDENCY_TIMEOUT'];return freeze({status:'held',pageId:Object.hasOwn(PAGE_CONTRACTS,pageId)?pageId:null,version:VERSION,synthetic:true,reason:allowed.includes(error.message)?error.message:'DEPENDENCY_UNAVAILABLE',data:null});}
  }
  return Object.freeze({read:(pageId,options)=>execute(pageId,options),hhl:(action)=>execute('health-hope-live',{},action),checkpoint:()=>freeze(snapshot()),invalidate(){epoch++;},close(){closed=true;epoch++;}});
}
