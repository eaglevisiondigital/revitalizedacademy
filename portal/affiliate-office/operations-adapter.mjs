// Detached fictional composition over existing authorized providers and HHL gateway.
// No Auth store, registration/contact table, ambient transport or financial operation.
export const OPERATIONS_VERSION='rva-affiliate-operations-v1-20261103';
const pages=Object.freeze(['dashboard','share-center','referrals','health-hope-live','campaigns','qr-link-tools','payouts-credits','content-library','reports','profile-settings']);
const need=(ok,code='DEPENDENCY_UNAVAILABLE')=>{if(!ok)throw Error(code);};
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
function shape(value,keys){need(value&&Object.getPrototypeOf(value)===Object.prototype,'UNSAFE_INPUT');const own=Reflect.ownKeys(value);need(own.length===keys.length&&own.every(k=>typeof k==='string'&&keys.includes(k)),'UNSAFE_INPUT');for(const key of own){const d=Object.getOwnPropertyDescriptor(value,key);need(d.enumerable&&'value'in d,'UNSAFE_INPUT');}return value;}
function text(value,max=180){need(typeof value==='string'&&value.length>0&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value),'UNSAFE_INPUT');return value;}
function copyText(value){need(typeof value==='string'&&value.length>0&&value.length<=4000&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value),'UNSAFE_INPUT');return value;}
function destination(value,input){text(value,2048);let url;try{url=new URL(value);}catch{throw Error('UNSAFE_DEPENDENCY');}const keys=[...url.searchParams.keys()];need(url.origin==='https://academy.synthetic.invalid'&&['/enroll','/enroll-v2'].includes(url.pathname)&&!url.username&&!url.password&&!url.hash&&keys.length===4&&keys.every(key=>['ref','rva_campaign','rva_creative','rva_channel'].includes(key))&&['RVA-FICTIONAL001','RVA-FICTIONAL002'].includes(url.searchParams.get('ref'))&&url.searchParams.get('rva_campaign')==='fictional-campaign'&&url.searchParams.get('rva_creative')===input.asset_id&&url.searchParams.get('rva_channel')===input.channel,'UNSAFE_DEPENDENCY');return url.href;}
function own(value,key){need(value&&Object.getPrototypeOf(value)===Object.prototype,'UNSAFE_DEPENDENCY');const descriptor=Object.getOwnPropertyDescriptor(value,key);need(descriptor?.enumerable&&'value'in descriptor,'UNSAFE_DEPENDENCY');return descriptor.value;}
function countRows(value){need(Array.isArray(value)&&Object.getPrototypeOf(value)===Array.prototype,'UNSAFE_DEPENDENCY');const length=Object.getOwnPropertyDescriptor(value,'length')?.value;need(Number.isInteger(length)&&length>=0&&length<=1000&&Reflect.ownKeys(value).length===length+1,'UNSAFE_DEPENDENCY');const seen=new Set(),rows=[];
 for(let index=0;index<length;index++){const descriptor=Object.getOwnPropertyDescriptor(value,String(index));need(descriptor?.enumerable&&'value'in descriptor,'UNSAFE_DEPENDENCY');const row=descriptor.value;shape(row,['session_id','starts_at','registrations','attended','cancelled']);
  const {session_id,starts_at,registrations,attended,cancelled}=row;
  need(typeof session_id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(session_id)&&!seen.has(session_id.toLowerCase()),'UNSAFE_DEPENDENCY');
  need(typeof starts_at==='string'&&starts_at.length<=40&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(starts_at)&&Number.isFinite(Date.parse(starts_at)),'UNSAFE_DEPENDENCY');
  const calendar=new Date(starts_at.slice(0,10)+'T00:00:00Z');need(Number.isFinite(calendar.getTime())&&calendar.toISOString().slice(0,10)===starts_at.slice(0,10),'UNSAFE_DEPENDENCY');
  need([registrations,attended,cancelled].every(number=>Number.isSafeInteger(number)&&number>=0)&&attended<=registrations&&cancelled<=registrations,'UNSAFE_DEPENDENCY');seen.add(session_id.toLowerCase());rows.push({session_id,starts_at,registrations,attended,cancelled});
 }return rows;
}
function referral(value){shape(value,['referral_id','status']);need(['referred','engaged','applicant','converted','cancelled','ineligible'].includes(value.status),'UNSAFE_DEPENDENCY');return {referral_id:text(value.referral_id),status:value.status};}
function asset(value){shape(value,['id','title','media_type','revision','sha256','copy_revision','source','approval','productionApproved']);need(value.productionApproved===false&&value.source==='locally_authored_synthetic_fixture'&&value.approval==='fictional_fixture_approval_only'&&['pdf','image','video'].includes(value.media_type)&&Number.isSafeInteger(value.revision)&&value.revision>=0&&Number.isSafeInteger(value.copy_revision)&&/^[a-f0-9]{64}$/.test(value.sha256),'UNSAFE_DEPENDENCY');return {...value,id:text(value.id),title:text(value.title)};}
const allowedErrors=new Set(['UNSAFE_INPUT','UNSAFE_DEPENDENCY','SESSION_ENDED','CONTEXT_CHANGED','UNKNOWN_PAGE','SOURCE_UNAVAILABLE','LEASE_UNAVAILABLE','DEPENDENCY_UNAVAILABLE']);
/** gateway.checkpoint is a local stale-result fence, never proof of managed Auth.
 * Its injected transport must independently authorize every HHL request. The existing
 * Share Center likewise validates its current provider identity/source on each action.
 * This instance is pinned to the original complete context; replacement sessions need
 * a new instance rather than silently inheriting prepared material.
 */
export function createAffiliateOperations({mode,gateway,providers,shareCenter,binding}={}){
  need(mode==='fictional'&&typeof gateway?.checkpoint==='function'&&typeof gateway?.hhl==='function'&&typeof providers?.fence==='function'&&typeof providers?.manifest==='function'&&typeof providers?.currentAuthority==='function'&&typeof shareCenter?.execute==='function','UNSAFE_INPUT');
  shape(binding,['actorId','affiliateId','tenantId','providerUserId','providerContactId','providerScopeId']);binding=Object.freeze({...binding});for(const value of Object.values(binding))text(value,100);
  let closed=false,epoch=0;const pending=new Map(),leases=new WeakMap();
  const initial=JSON.stringify(gateway.checkpoint());
  const originalProviderEpoch=providers.currentAuthority().authorization_epoch;
  function stamp(){need(!closed,'SESSION_ENDED');const checkpoint=gateway.checkpoint(),context=JSON.stringify(checkpoint);need(context===initial,'CONTEXT_CHANGED');
    const identity=checkpoint.identity,authority=providers.currentAuthority();need(identity.actorId===binding.actorId&&identity.affiliateId===binding.affiliateId&&identity.tenantId===binding.tenantId&&authority.fixtureOnly===true&&authority.authenticated===true&&authority.role==='affiliate'&&authority.user_id===binding.providerUserId&&authority.contact_id===binding.providerContactId&&authority.scope_id===binding.providerScopeId&&authority.authorization_epoch===originalProviderEpoch,'CONTEXT_CHANGED');
    const manifest=providers.manifest();need(manifest.fixtureOnly===true&&manifest.productionEligible===false,'UNSAFE_DEPENDENCY');return JSON.stringify([context,providers.fence(),authority,epoch]);}
  const result=(status,extra={})=>freeze({version:OPERATIONS_VERSION,synthetic:true,productionEligible:false,financialActivation:false,status,...extra});
  const hold=(error)=>result('held',{reason:allowedErrors.has(error?.message)?error.message:'DEPENDENCY_UNAVAILABLE',data:null});
  async function center(input){const response=await shareCenter.execute(input);need(response.fixtureOnly===true&&response.productionEligible===false&&response.persisted===false,'UNSAFE_DEPENDENCY');need(['ready','current','recorded'].includes(response.status),'SOURCE_UNAVAILABLE');return response;}
  async function dashboard(){const response=await center({action:'dashboard'});need(Array.isArray(response.assets)&&response.assets.length<=100,'UNSAFE_DEPENDENCY');return {items:response.assets.map(asset),referral:referral(response.referral)};}
  async function counts(){const response=await gateway.hhl('counts');need(own(response,'status')==='ready'&&own(response,'synthetic')===true&&own(response,'productionEligible')===false,'SOURCE_UNAVAILABLE');const value=own(response,'data');shape(value,['scope','financial_entitlement','sessions']);need(value.scope==='own_aggregate_only'&&value.financial_entitlement===false,'UNSAFE_DEPENDENCY');return {scope:'own_aggregate_only',financial_entitlement:false,sessions:countRows(value.sessions)};}
  async function read(pageId){try{
    need(pages.includes(pageId),'UNKNOWN_PAGE');const before=stamp(),ticket=(pending.get(pageId)||0)+1;pending.set(pageId,ticket);
    if(pageId==='payouts-credits')return result('held',{pageId,reason:'FINANCIAL_AUTHORIZATION_MISSING',data:null});
    if(pageId==='profile-settings')return result('held',{pageId,reason:'SHARED_PROFILE_PROVIDER_REQUIRED',data:null});
    let data;
    if(['health-hope-live','reports'].includes(pageId))data=await counts();
    else {const actual=await dashboard();
      if(pageId==='dashboard'){const hhl=await counts();data={availableAssets:actual.items.length,disclosedReferral:actual.referral,hhl};}
      if(['share-center','content-library'].includes(pageId))data={items:actual.items};
      if(pageId==='referrals')data={referrals:[actual.referral]};
      if(pageId==='campaigns'){const selection=providers.manifest().share;shape(selection,['action','campaign_id','creative_id','expected_campaign_revision','expected_creative_revision']);need(selection.action==='share'&&Number.isSafeInteger(selection.expected_campaign_revision),'UNSAFE_DEPENDENCY');data={campaigns:[{id:text(selection.campaign_id),revision:selection.expected_campaign_revision,availableAssets:actual.items.length}]};}
      if(pageId==='qr-link-tools')data={items:actual.items.map(({id,title,media_type,sha256})=>({id,title,media_type,sha256})),preparationRequired:true,externalQrService:false};
    }
    need(stamp()===before&&pending.get(pageId)===ticket,'CONTEXT_CHANGED');return result('ready',{pageId,data});
  }catch(error){return hold(error);}}
  async function prepare(input){try{
    shape(input,['asset_id','channel','recipient_id']);for(const value of Object.values(input))need(typeof value==='string'&&value.length<=150,'UNSAFE_INPUT');
    const before=stamp(),response=await center({action:'prepare',...input});need(stamp()===before,'CONTEXT_CHANGED');
    need(/^[a-f0-9]{64}$/.test(response.composition_hash)&&response.freshnessIsLease===false&&response.recordsEvent===false,'UNSAFE_DEPENDENCY');
    // Preparation is not an authorization lease. Private recipient/contact structures,
    // share URI launchers and projected guest rows do not cross this boundary.
    const data={source:asset(response.provenance),compositionHash:response.composition_hash,copy:copyText(response.copy),url:destination(response.url,input),referral:referral(response.referral),qr:{dataUrl:text(response.qr_data_url,200000),quietZoneModules:response.quiet_zone_modules},authorizationLease:false};
    need(data.qr.quietZoneModules===4&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.qr.dataUrl),'UNSAFE_DEPENDENCY');
    const prepared=result('ready',{data});leases.set(prepared,{input:{...input},before,hash:response.composition_hash});return prepared;
  }catch(error){return hold(error);}}
  async function action(kind,prepared,argument){let recorded=false;try{
    need(prepared&&typeof prepared==='object'&&leases.has(prepared),'LEASE_UNAVAILABLE');const lease=leases.get(prepared),before=stamp();need(before===lease.before,'CONTEXT_CHANGED');text(argument,150);
    const input={action:kind,...lease.input,composition_hash:lease.hash,...(kind==='use'?{destination:argument}:{event_id:argument})};
    const response=await center(input);recorded=response.status==='recorded';need(stamp()===before,'CONTEXT_CHANGED');
    if(kind==='record'){need(recorded&&response.event_type==='share.created'&&Number.isSafeInteger(response.event_count)&&typeof response.duplicate==='boolean','UNSAFE_DEPENDENCY');return result('recorded',{data:{eventId:text(response.event_id),eventType:response.event_type,eventCount:response.event_count,duplicate:response.duplicate,registrationCreated:false,financialEntitlement:false}});}
    need(response.status==='current'&&response.launchEnabled===false&&response.recordsEvent===false,'UNSAFE_DEPENDENCY');return result('current',{data:{destination:argument,copy:argument==='clipboard'?copyText(response.copy):null,launchEnabled:false,recordsEvent:false}});
  }catch(error){if(recorded)return result('uncertain',{reason:'CONTEXT_CHANGED_AFTER_FICTIONAL_EVENT',data:null,retryAllowed:false});return hold(error);}}
  return Object.freeze({read,prepare,use:(prepared,destination)=>action('use',prepared,destination),record:(prepared,eventId)=>action('record',prepared,eventId),invalidate(){epoch++;},close(){closed=true;epoch++;},pages});
}

export { createLiveAffiliateOperations } from './live-operations.mjs';
