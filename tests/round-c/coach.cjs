'use strict';

// Supplemental rendering checks. Only the Supabase transport is simulated.
// No account, external API, durable write or authorization proof is involved.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join} = require('node:path');

function fixture({role,contact,post,ping,tagged}) {
  const user = {id:role, email:role+'@example.invalid', user_metadata:{}};
  const session = {user,access_token:'synthetic'};
  const coach = {user_id:'coach',role:'coach',status:'active',onboarding_status:'complete',
    contact_scope:'assigned',display_name:'Coach Alex'};
  const member = {id:contact,first_name:'Casey',last_name:'River',email:'casey@example.invalid'};
  const permissions = ['crm.view','coaching.view','coaching.manage'];
  const tables = {
    staff_directory:[coach],
    contacts:[member],
    my_staff_permissions_view:permissions.map(permission_key=>({permission_key,allowed:true})),
    client_access:[{contact_id:contact,membership_id:'plan',status:'active'}],
    client_memberships:[{id:'plan',status:'active',assigned_coach_id:'coach'}],
    my_coach_ping:role==='casey' && ping ? [{id:'ping',coach_name:coach.display_name,message:ping}] : [],
    my_coach_content:role==='casey' && tagged ? [{
      id:'tag',tagged_at:post.published_at,title:post.title,post_body:post.body
    }] : []
  };
  function builder(read) {
    let one = false;
    const chain = new Proxy({}, {get(_,key) {
      if(key==='then')return (resolve,reject)=>Promise.resolve().then(read).then(data=>({
        data:one && Array.isArray(data) ? data[0]||null : data,error:null
      })).then(resolve,reject);
      return () => {
        if(key==='single'||key==='maybeSingle')one=true;
        return chain;
      };
    }});
    return chain;
  }
  const client = {
    auth:{
      getSession:async()=>({data:{session}}),getUser:async()=>({data:{user}}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
      mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'}}),
        listFactors:async()=>({data:{all:[],totp:[]}})}
    },
    from:table=>builder(()=>tables[table]||[]),
    rpc:(name,args)=>builder(async()=>{
      if(name==='get_my_staff_access')return [coach];
      if(name==='member_paid_access_allowed')return role!=='coach';
      if(name==='get_my_client_dashboard')return {first_name:role==='casey'?'Casey':'Morgan'};
      if(name==='get_my_habit_progress')return {date:args.p_date,habits:[]};
      if(name==='coach_core_content')return [post];
      if(name==='send_coach_ping'||name==='tag_core_content') {
        const response=await fetch('/__round_c_fixture__',{method:'POST',body:JSON.stringify({name,args})});
        if(!response.ok) throw Error('Fixture rejected unexpected request');
        return null;
      }
      return [];
    })
  };
  window.supabase = {createClient:()=>client};
}

module.exports = async function ({browser,origin,out}) {
  assert.match(origin,/^https:\/\/(?:deploy-preview-427|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/);
  fs.mkdirSync(out,{recursive:true});
  const contact='72000000-0000-4000-8000-000000000001';
  const post={kind:'post',item_id:'walk',title:'Saturday walking group',
    published_at:'2026-12-21T14:00:00Z',body:'Meet at the park entrance at 9 on Saturday. Bring water.'};
  const message='Try a short walk after lunch today. We can check in on Friday.';
  let ping,tagged;
  for(const role of ['coach','casey','morgan']) {
    const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',
      viewport:{width:role==='coach'?1360:390,height:900}});
    try {
      const page=await context.newPage();
      page.setDefaultTimeout(15000);
      await context.route('**/*',route=>{
        const req=route.request();
        const url=new URL(req.url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname==='/js/supabase.min.js')return route.fulfill({
          contentType:'application/javascript',
          body:'('+fixture.toString()+')('+JSON.stringify({role,contact,post,ping,tagged})+');'
        });
        if(url.pathname==='/__round_c_fixture__' && role==='coach'){
          const {name,args}=JSON.parse(req.postData());
          if(args.p_contact_id!==contact)return route.fulfill({status:400});
          if(name==='send_coach_ping' && args.p_message===message)ping=message;
          else if(name==='tag_core_content' && args.p_item_id===post.item_id && args.p_kind==='post')tagged=true;
          else return route.fulfill({status:400});
          return route.fulfill({status:200,body:'ok'});
        }
        return req.method()==='GET' ? route.continue() : route.abort();
      });
      const open=async path=>{
        const response=await page.goto(origin+path,{waitUntil:'domcontentloaded'});
        assert.equal(response.status(),200);
        assert.equal(new URL(page.url()).origin,origin);
      };
      const shot=async name=>{
        await page.evaluate(()=>document.fonts.ready.then(()=>true));
        await page.waitForTimeout(650);
        await page.screenshot({path:join(out,'simulated-'+name+'.png')});
      };
      if(role==='coach'){
        await open('/portal/?contact='+contact);
        await page.locator('#client-manage-coaching').click();
        await page.locator('#coach-ping-message').fill(message);
        await page.locator('#coach-ping-submit').click();
        await page.getByText('Ping sent.',{exact:true}).waitFor();
        await page.locator('#coach-content-item').selectOption('post:'+post.item_id);
        await page.locator('#coach-content-submit').click();
        await page.getByText('Added to Core Content.',{exact:true}).waitFor();
        assert.equal(ping,message);
        assert.equal(tagged,true);
        await shot('coach-ping-and-tag');
      }else{
        await open('/member/app/');
        await page.locator('#client-workspace').waitFor();
        if(role==='casey')await page.getByText(message,{exact:true}).waitFor();
        await shot(role+'-dashboard');
        assert.equal(await page.locator('#coach-ping').isVisible(),role==='casey');
        await open('/member/courses/?view=resources');
        const feed=page.locator('#coach-content-feed');
        if(role==='casey')await feed.getByText(post.body,{exact:true}).waitFor();
        else await feed.getByText(/hasn’t tagged you/).waitFor();
        assert.equal(await feed.locator('article').count(),role==='casey'?1:0);
        await shot(role+'-core-content');
      }
    }finally{await context.close();}
  }
};
