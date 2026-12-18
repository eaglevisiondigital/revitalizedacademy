// An isolated TEST office for the synthetic advocate login. No live Office,
// agreement, referral attribution or customer APIs are bound to this function.
import {origin, project, key} from './_shared/binding.mjs';
import {getStore} from '@netlify/blobs';
import {randomUUID} from 'node:crypto';

export const config={path:['/api/affiliate-office/:action','/api/affiliate-office/contacts/:id',
  '/api/affiliate-office/contacts/:id/notes','/api/affiliate-office/tasks/:id']};
const testUser='68141214-0000-4000-8000-000000000005';
const destinations={'/':'website','/health-hope-live':'health-hope-live','/consult.html':'vitality-roadmap'};
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export default async function office(request,context){
  const url=new URL(request.url);
  const auth=request.headers.get('authorization');
  const review397=origin==='https://deploy-preview-397--revitalizedacademy.netlify.app';
  if((!review397&&origin!=='https://deploy-preview-338--revitalizedacademy.netlify.app')||url.origin!==origin||
    project!=='https://ferlxtisjxdvkjkgkqiy.supabase.co'||context.deploy?.context!=='deploy-preview'||
    context.site?.id!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'||
    (request.method!=='GET'&&request.headers.get('origin')!==origin)||!auth?.startsWith('Bearer '))return reply({},403);
  const response=await fetch(project+'/auth/v1/user',{headers:{authorization:auth,apikey:key},redirect:'error'});
  if(!response.ok)return reply({},401);
  const user=await response.json();
  if(user.id!==testUser||!user.email_confirmed_at||!/^test-justyn-advocate-[a-f0-9]{18}@example\.invalid$/.test(user.email))return reply({},403);
  const ok=data=>reply({data,schema_version:1,subject_user_id:user.id,request_id:randomUUID()});
  const referral_code='RVA-'+user.id.replaceAll('-','').slice(-10).toUpperCase();
  if (review397 && /^\/api\/affiliate-office\/(contacts|tasks)(?:\/|$)/.test(url.pathname)) {
    const store=getStore({name:'rva397-synthetic-office', consistency:'strong'});
    return syntheticOffice(request,store,user.id,ok);
  }
  if (url.pathname.split('/').length!==4) return reply({},404);
  const route=request.method+' '+url.pathname.split('/').at(-1);
  switch(route){
    case 'GET session':{
      const profile={referral_code};
      if(review397)profile.display_name=user.user_metadata?.full_name||user.user_metadata?.display_name||'Jamie TEST Advocate';
      return ok({access:'limited',profile,capabilities:['personal_links','contacts','tasks']});
    }
    case 'GET referral-profile':return ok({status:'active',referral_code});
    case 'GET tasks':return ok({items:[],next_cursor:null});
    case 'POST links':{
      const {destination_path}=await request.json();
      if(!Object.hasOwn(destinations,destination_path))return reply({},400);
      return ok({referral_code,destination_path,url:origin+'/r/'+referral_code+'?to='+destinations[destination_path]});
    }
    case 'GET contacts':
    case 'POST contacts':{
      const store=getStore({name:'rva338-synthetic-office',consistency:'strong'});
      const contacts=await store.get(user.id,{type:'json'})||[];
      if(request.method==='GET')return ok({items:contacts,next_cursor:null});
      const {first_name,last_name,email,phone}=await request.json();
      if(first_name!=='Jamie'||last_name!=='Testgarden'||email!=='jamie338@example.invalid'||phone!=='202-555-0144')return reply({},400);
      if(!contacts.length){
        contacts.push({id:randomUUID(),first_name,last_name,email,phone,follow_up_status:'new'});
        await store.setJSON(user.id,contacts);
      }
      return ok(contacts[0]);
    }
    default:return reply({},404);
  }
}

// Isolated review data only, on the one authenticated synthetic account above.
async function syntheticOffice(request,store,userId,ok) {
  const parts=new URL(request.url).pathname.split('/').slice(3);
  const [collection,id,notes]=parts;
  if(parts.length>3 || (notes && (collection!=='contacts'||notes!=='notes')))return reply({},404);
  const saved=await store.getWithMetadata(userId,{type:'json'});
  const data=saved?.data || {
    contacts:[{id:'jamie397',first_name:'Jamie',last_name:'Testgarden',email:'jamie397@example.invalid',
      phone:'202-555-0144',follow_up_status:'new'}],
    tasks:[{id:'task397',contact_id:'jamie397',title:'Follow up after Health & Hope Live',priority:'normal',status:'open'}],
    notes:[],writes:[]
  };
  const row=data[collection].find(item=>item.id===id);
  if(id&&!row)return reply({},404);
  if(request.method==='GET'){
    if(id&&!notes)return ok(row);
    const items=notes ? data.notes.filter(note=>note.contact_id===id) : data[collection];
    return ok({items,next_cursor:null});
  }
  const key=request.headers.get('idempotency-key');
  if(!/^[a-f0-9-]{36}$/i.test(key||''))return reply({},400);
  const prior=data.writes.find(write=>write.key===key);
  if(prior)return ok({id:prior.id});
  if(request.method!==(id&&!notes?'PATCH':'POST'))return reply({},405);
  const input=await request.json().catch(()=>null);
  if(!input||typeof input!=='object'||Array.isArray(input))return reply({},400);
  const fields=notes?['body']:collection==='contacts'
    ? ['first_name','last_name','email','phone','follow_up_status']
    : ['title','priority','status','due_at',...(!id?['contact_id']:[])];
  if(Object.keys(input).some(field=>!fields.includes(field)))return reply({},400);
  const record={...(notes?{contact_id:id}:row),...input};
  const valid=(text,max)=>typeof text==='string'&&text.trim()&&text.length<=max;
  if(notes){
    if(!valid(record.body,4000))return reply({},400);
  }else if(collection==='contacts'){
    record.follow_up_status??='new';
    if(!valid(record.first_name,100)||!valid(record.last_name,100)||
      (record.email!=null&&!/^[a-z0-9._+-]{1,80}@example\.invalid$/i.test(record.email))||
      (record.phone!=null&&!/^202-555-01\d\d$/.test(record.phone))||
      !['new','needs_follow_up','contacted','consultation_scheduled','consultation_completed','nurture','not_ready','closed'].includes(record.follow_up_status))return reply({},400);
  }else{
    record.status??='open';
    if(!data.contacts.some(contact=>contact.id===record.contact_id)||!valid(record.title,180)||
      !['normal','urgent','high','low'].includes(record.priority)||
      !['open','completed','cancelled'].includes(record.status)||
      (record.due_at!=null&&!Number.isFinite(Date.parse(record.due_at))))return reply({},400);
  }
  if(row&&!notes)Object.assign(row,record);
  else{
    const list=notes?data.notes:data[collection];
    if(list.length>=50)return reply({},409);
    record.id=randomUUID();
    record.created_at=new Date().toISOString();
    list.unshift(record);
  }
  data.writes=[{key,id:record.id},...data.writes.slice(0,99)];
  const {modified}=await store.setJSON(userId,data,saved?{onlyIfMatch:saved.etag}:{onlyIfNew:true});
  return modified?ok({id:record.id}):reply({},409);
}
