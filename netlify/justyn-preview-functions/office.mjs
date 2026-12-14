// An isolated TEST office for the synthetic advocate login. No live Office,
// agreement, referral attribution or customer APIs are bound to this function.
import {origin, project, key} from './_shared/binding.mjs';
import {getStore} from '@netlify/blobs';
import {randomUUID} from 'node:crypto';

export const config={path:'/api/affiliate-office/:action'};
const testUser='68141214-0000-4000-8000-000000000005';
const destinations={'/':'website','/health-hope-live':'health-hope-live','/consult.html':'vitality-roadmap'};
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export default async function office(request,context){
  const url=new URL(request.url);
  const auth=request.headers.get('authorization');
  if(origin!=='https://deploy-preview-338--revitalizedacademy.netlify.app'||url.origin!==origin||
    project!=='https://ferlxtisjxdvkjkgkqiy.supabase.co'||context.deploy?.context!=='deploy-preview'||
    context.site?.id!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'||
    (request.method==='POST'&&request.headers.get('origin')!==origin)||!auth?.startsWith('Bearer '))return reply({},403);
  const response=await fetch(project+'/auth/v1/user',{headers:{authorization:auth,apikey:key},redirect:'error'});
  if(!response.ok)return reply({},401);
  const user=await response.json();
  if(user.id!==testUser||!user.email_confirmed_at||!/^test-justyn-advocate-[a-f0-9]{18}@example\.invalid$/.test(user.email))return reply({},403);
  const ok=data=>reply({data,schema_version:1,subject_user_id:user.id,request_id:randomUUID()});
  const referral_code='RVA-'+user.id.replaceAll('-','').slice(-10).toUpperCase();
  const route=request.method+' '+url.pathname.split('/').at(-1);
  switch(route){
    case 'GET session':return ok({access:'limited',profile:{referral_code},capabilities:['personal_links','contacts','tasks']});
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
