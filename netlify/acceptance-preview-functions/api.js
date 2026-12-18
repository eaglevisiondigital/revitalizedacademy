'use strict';
const {randomUUID}=require('node:crypto');
const project='https://ferlxtisjxdvkjkgkqiy.supabase.co';
const apikey=require('./public-key.json');
const alias='deploy-preview-402--revitalizedacademy.netlify.app';
const actors=new Map([['68141214-0000-4000-8000-000000000001','owner'],['68141214-0000-4000-8000-000000000005','advocate']]);
const reply=(statusCode,body={})=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'},body:JSON.stringify(body)});
exports.handler=async event=>{
  try {
    const h=Object.fromEntries(Object.entries(event.headers||{}).map(([k,v])=>[k.toLowerCase(),v]));
    const origin=h.host===alias?'https://'+alias:null;
    if(!origin || (h.origin&&h.origin!==origin)) return reply(403);
    const path=(event.path||'').split('?')[0].replace(/^\/(?:\.netlify\/functions\/api|api)\//,'/');
    const staff=path==='/health-hope-live/staff';
    if(!staff&&!/^\/affiliate-office\/(session|tasks|contacts|referral-profile)$/.test(path))return reply(404);
    if(event.httpMethod!==(staff?'POST':'GET'))return reply(405);
    const authorization=h.authorization;
    if(!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization||''))return reply(401);
    const options={headers:{authorization,apikey},redirect:'error',signal:AbortSignal.timeout(8500)};
    const auth=await fetch(project+'/auth/v1/user',options);
    if(!auth.ok)return reply(401);
    const user=await auth.json(),role=actors.get(user.id);
    if(!role||!user.email_confirmed_at||!new RegExp('^test-justyn-'+role+'-[a-f0-9]{18}@example\\.invalid$').test(user.email))return reply(403);
    if(staff){
      if(role!=='owner'||h.origin!==origin)return reply(403);
      if(!/^application\/json(;|$)/i.test(h['content-type']||'')||!event.body||event.body.length>2048)return reply(400);
      let body;
      try{body=JSON.parse(event.isBase64Encoded?Buffer.from(event.body,'base64').toString('utf8'):event.body)}catch{return reply(400)}
      const data=body?.data;
      if(body?.action!=='overview'||!data||Array.isArray(data)||typeof data!=='object'||Object.keys(data).some(k=>!['query','session_id'].includes(k))||
        (data.query??'')!==''||data.session_id!=null)return reply(400);
      const rpc=await fetch(project+'/rest/v1/rpc/hhl_event_operations',{...options,method:'POST',headers:{...options.headers,'Content-Type':'application/json'},
        body:JSON.stringify({p_action:'overview',p_data:{query:'',session_id:null}})});
      return rpc.ok?reply(200,await rpc.json()):reply([401,403].includes(rpc.status)?rpc.status:502);
    }
    const ok=data=>reply(200,{data,schema_version:1,subject_user_id:user.id,request_id:randomUUID()});
    const referral_code='RVA-'+user.id.slice(-10);
    const advocate=role==='advocate';
    const contact={id:'jamie397',first_name:'Jamie',last_name:'Testgarden',email:'jamie397@example.invalid',phone:'202-555-0144',follow_up_status:'new'};
    const task={id:'task397',contact_id:contact.id,title:'Follow up after Health & Hope Live',priority:'normal',status:'open'};
    switch(path){
      case '/affiliate-office/session':return ok({access:'limited',profile:{referral_code,display_name:advocate?'Jamie TEST Advocate':'TEST Owner'},capabilities:['personal_links','contacts','tasks']});
      case '/affiliate-office/referral-profile':return ok({status:'active',referral_code});
      case '/affiliate-office/contacts':return ok({items:advocate?[contact]:[],next_cursor:null});
      case '/affiliate-office/tasks':return ok({items:advocate?[task]:[],next_cursor:null});
    }
  }catch{return reply(502)}
};
