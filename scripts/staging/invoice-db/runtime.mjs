import {createHash,timingSafeEqual} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {session} from './handler.mjs';
import {nonce,plans,read} from './check.mjs';

export const createPath = '/api/payments/staff-invoice-create';
export const listPath = '/api/payments/staff-invoice-list';
export const proofPath = '/api/invoice-proof';
const dir = 'scripts/staging/invoice-db/private/';
const headers = {'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'};
const blank = (status=404) => new Response(null,{status,headers});
const json = data => Response.json(data,{headers});
const imageKey = n => 'invoices-'+n+'.tgz';

async function open(store,n) {
  const bytes = n === 0 ? readFileSync(dir+'empty.tgz') :
    await store.get(imageKey(n),{type:'arrayBuffer',consistency:'strong'});
  if (!bytes) throw Error('No checkpoint');
  const db = new PGlite({loadDataDir:new Blob([bytes])});
  await db.waitReady;
  return db;
}

// No generic SQL, staff account or gateway transport is accessible over HTTP.
// The only write accepted is the next fixed synthetic enrollment on this deploy.
export async function serve(request,context,storeForDeploy) {
  try {
    if (context.site?.id!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
        context.deploy?.context!=='deploy-preview' || context.deploy.published!==false) return blank();
    const {commit,deploy,digest,actor,enrollments}=JSON.parse(readFileSync(dir+'fixture.json','utf8'));
    if (deploy!==context.deploy.id) return blank();
    const origin='https://'+deploy+'--revitalizedacademy.netlify.app';
    const alias='https://deploy-preview-455--revitalizedacademy.netlify.app';
    if (request.method==='GET' && [origin+proofPath,alias+proofPath].includes(request.url)) {
      const db=await open(storeForDeploy(),4);
      try {return json(await read(db,commit,deploy));} finally {await db.close();}
    }
    const creating=request.url===origin+createPath;
    if (request.method!=='POST' || (!creating && request.url!==origin+listPath) ||
        request.headers.get('origin')!==origin) return blank();
    const key=request.headers.get('authorization')||'';
    if(!/^Bearer [a-f0-9]{64}$/.test(key) ||
       !timingSafeEqual(createHash('sha256').update(key.slice(7)).digest(),Buffer.from(digest,'hex'))) return blank(401);
    const body=await request.json();
    const idx=enrollments.findIndex(row=>row.contact_id===body?.contact_id);
    if(idx<0) return blank(403);
    const entry=enrollments[idx];
    const id=nonce(deploy,entry.plan_code);
    if(!isDeepStrictEqual(body,creating?{...entry,nonce:id}:{contact_id:entry.contact_id})) return blank(403);
    const store=storeForDeploy();
    if(creating && !(await store.set('claim-'+idx,'reserved',{onlyIfNew:true})).modified) return blank(409);
    const db=await open(store,creating?idx:4);
    try {
      const post=session(db,actor,deploy,key);
      if(!creating) await db.exec('set default_transaction_read_only=on');
      const listed=await post('staff-invoice-list',{contact_id:entry.contact_id});
      if(listed.status!==200) return blank(409);
      const list=await listed.json();
      if(!creating) {
        if(list.length!==1 || list[0].id!==id || list[0].activation_id!==entry.activation_id ||
          list[0].provider_mode!=='sandbox' || list[0].merchant_route!=='CA_NMI' ||
          list[0].paid_at!==null || list[0].sent_at!==null) return blank(409);
        const {currency,status,total_cents}=list[0];
        return json({id,currency,status,total_cents});
      }
      if(list.length!==0) return blank(409);
      const response=await post('staff-invoice-create',body);
      if(response.status!==200) return blank(422);
      const value=await response.json();
      if(!isDeepStrictEqual(value,{id,currency:'CAD',status:'draft',total_cents:plans[idx].cents})) return blank(409);
      const checkpoint=await db.dumpDataDir('gzip');
      if(!(await store.set(imageKey(idx+1),await checkpoint.arrayBuffer(),{onlyIfNew:true})).modified) return blank(409);
      return json(value);
    } finally {await db.close();}
  } catch {return blank(503);}
}
