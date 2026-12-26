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
    admin_contact_overview:[member],
    admin_people_directory:[member],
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
        data:one && Array.isArray(data) ? data[0]||null : data,error:null,
        count:Array.isArray(data) ? data.length : null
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
      async getSession(){
        // As with a real restored session, allow deferred portal modules to
        // subscribe to the staff-ready and contact-opened events first.
        if(document.readyState!=='complete')await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}));
        return {data:{session}};
      },
      getUser:async()=>({data:{user}}),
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
  const failures=[];
  for(const role of ['coach','casey','morgan']) {
    const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',
      viewport:{width:role==='coach'?1360:390,height:900}});
    const page=await context.newPage();
    const problems=[];
    try {
      page.on('pageerror',error=>problems.push(error.name));
      page.on('response',response=>{
        const url=new URL(response.url());
        if(url.origin===origin && response.status()>=400 && url.pathname.endsWith('.js'))
          problems.push([url.pathname,response.status()]);
      });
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
        await page.locator('body').evaluate(body=>Promise.all(body.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
        await page.screenshot({path:join(out,'simulated-'+name+'.png')});
      };
      if(role==='coach'){
        // Open the actual Directory row once staff access and CRM permissions
        // have resolved. Deep-link initialization can race deferred listeners.
        await open('/portal/#people');
        await page.locator('#contacts-body').getByText('Casey River',{exact:true}).first().click();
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
    }catch(error){
      const gates=await page.evaluate(()=>{
        const state={};
        for(const id of ['portal-view','auth-view','contact-drawer','contact-content','client-coaching-section',
          'client-manage-coaching','coaching-modal','coach-delivery','client-workspace','course-workspace']){
          const element=document.getElementById(id);
          if(element)state[id]={visible:Boolean(element.getClientRects().length),
            hidden:element.hidden||element.classList.contains('hidden'),
            denied:element.classList.contains('permission-hidden')};
        }
        const portal=window.RA_PORTAL;
        return {state,staff:!!portal?.captureStaffSession?.(),crm:!!portal?.hasPermission?.('crm.view'),
          coaching:!!portal?.hasPermission?.('coaching.view'),manage:!!portal?.hasPermission?.('coaching.manage'),
          directoryRows:document.querySelectorAll('#contacts-body tr').length,
          coachingModule:!!document.querySelector('script[src*="portal-coaching.js"]')};
      }).catch(()=>null);
      console.error('Simulated role checks',role,JSON.stringify({gates,problems:problems.slice(0,10)}));
      failures.push(error);
      // Keep independent member rendering checks available when the portal
      // fails. The coach failure is reported and still fails the suite.
      if(role==='coach'){
        console.warn('Coach check failed. Member views use pre-seeded fixtures.');
        ping=message;
        tagged=true;
      }
    }finally{await context.close();}
  }
  if(failures.length)throw failures[0];
};
