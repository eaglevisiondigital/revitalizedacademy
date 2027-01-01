'use strict';
// Synthetic client transport. Real RLS and posting checks live in backend/community-wins.test.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync, mkdirSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const {join} = require('node:path');
const {chromium} = require('playwright');
const origin = 'https://rva-founder-f3.test';
const base = '48d0a0d3059b3a5a099b7fbee091875a9bbc12aa';
const out = process.env.RVA_F3_PROOF;
const winsOut = process.env.RVA_WINS_PROOF;
if (winsOut) mkdirSync(winsOut, {recursive:true});
// Set RVA_COMMUNITY_ROOT=production-dist to check the assembled assets.
const root = process.env.RVA_COMMUNITY_ROOT || '.';
if (out) mkdirSync(out,{recursive:true});

function install({before}) {
  const id = n=>'10000000-0000-4000-a000-'+String(n).padStart(12,'0');
  const person = id(2);
  const spaces = [
    {name:'Walking group',space_id:id(1),membership_status:'active',posting_mode:'members',membership_role:'member'},
    {name:'Team updates',space_id:id(7),membership_status:'active',posting_mode:'staff_only',membership_role:'member'},
    {name:'Mindful mornings',space_id:id(8),membership_status:'muted',posting_mode:'members',membership_role:'member'},
  ].map(row=>({...row,status:'active',space_type:'community'}));
  const make = (n,type,name,body)=>({
    id:id(n),post_id:id(n),post_type:type,author_name:name,author_user_id:id(n+100),
    status:'published',space_name:spaces[0].name,space_id:id(1),body,created_at:new Date(Date.now()-n*3600000).toISOString(),
    reaction_count:n,comment_count:0
  });
  const rows = JSON.parse(sessionStorage.getItem('posts')||'null') || [
    make(3,'discussion','Sam','Would anyone like to walk together on Saturday morning?'),
    make(4,'win','Jordan','I finished my first five-mile walk today. Last month I was still taking breaks after a mile.'),
    make(5,'discussion','Taylor','I found a quieter trail behind the library. It has benches along the way.'),
  ];
  const win = row=>['win','testimonial'].includes(row.post_type);
  const owner = {user_id:id(20),display_name:'Fixture Owner',role:'owner',status:'active',onboarding_status:'complete'};
  const user = {id:location.pathname==='/portal/'?owner.user_id:person};
  let authListener;
  function from(table) {
    const sets = {
      staff_directory:[owner],admin_dashboard_metrics:[{}],
      my_staff_permissions_view:[{permission_key:'community.manage',allowed:true}],
      my_community_spaces:spaces,
      my_community_feed:rows.filter(row=>row.status==='published' && (before || !win(row))),
      my_community_wins:rows.filter(row=>row.status==='published' && win(row)),
      community_posts:rows,admin_community_feed:rows,admin_community_spaces:spaces,admin_community_metrics:[{active_spaces:3,posts_7d:rows.length}],
      client_access:[{user_id:person,contact_id:id(22),status:'active'}]
    };
    let result=sets[table]||[],single=false;
    const chain={
      select(){return chain;}, order(){return chain;}, or(){return chain;},
      eq(k,v){result=result.filter(row=>row[k]===v);return chain;},
      neq(k,v){result=result.filter(row=>row[k]!==v);return chain;},
      in(k,v){result=result.filter(row=>v.includes(row[k]));return chain;},
      limit(n){result=result.slice(0,n);return chain;},range(a,b){result=result.slice(a,b+1);return chain;},
      maybeSingle(){single=true;return chain;},single(){single=true;return chain;},
      upsert(entry){
        if(table!=='community_posts' || entry.space_id!==id(1) || entry.author_user_id!==person) throw Error('Unexpected entry');
        rows.unshift({...make(0,entry.post_type,'Casey',entry.body),...entry,post_id:entry.id});
        sessionStorage.setItem('posts',JSON.stringify(rows));
        return chain;
      },
      then(resolve){resolve({data:single?result[0]:result,error:null});}
    };
    return chain;
  }
  const client={from,
    auth:{
      getSession:async()=>({data:{session:{user,access_token:'fixture'}}}),
      getUser:async()=>({data:{user}}),onAuthStateChange:fn=>{
        authListener=fn;
        if (location.pathname==='/member/coaching/') fn('INITIAL_SESSION',{user});
      }
    },
    rpc:async(name,args)=>{
      if (name==='get_my_win_history') {
        if ('p_contact_id' in args) throw Error('Unexpected member identity');
        return {data:rows.filter(row=>row.status==='published' && win(row) && row.author_user_id===user.id)
          .slice(0,args.p_limit)};
      }
      if (name==='get_my_client_dashboard') return {data:{first_name:'Casey',health_score:82}};
      if (name==='get_my_habit_progress') return {data:{date:args.p_date,habits:[],streak:4}};
      if (name==='get_my_member_primary_coach') return {data:{coach_user_id:id(24),display_name:'Coach Riley'}};
      if (name==='get_my_staff_access') return {data:owner};
      if (name==='moderate_community_win') {
        const target=rows.find(row=>row.post_id===args.p_post_id && win(row));
        if (!target || !args.p_reason) throw Error('Expected a reason and result');
        target.status=args.p_action==='hide_post'?'hidden':'published';
      }
      return {data:name==='member_paid_access_allowed'?true:[]};
    }};
  window.RVA_ENV={supabaseUrl:location.origin,supabaseKey:'local-fixture',allowedOrigins:[location.origin]};
  window.supabase={createClient:()=>client};
  window.logout=()=>authListener('SIGNED_OUT');
}

test('a member’s Wins posts follow them to the dashboard and coaching while the feed and moderation stay separate',async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const errors=[];
  for(const width of [390,1440]) for(const before of out ? [true,false] : [false]) {
    const page=await browser.newPage({viewport:{width,height:width===390?844:1000},locale:'en-US'});
    page.setDefaultTimeout(60000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(install,{before});
    const read = name=>before ? execFileSync('git',['show',base+':'+name],{encoding:'utf8'}) : readFileSync(join(root,name),'utf8');
    const shot=async name=>{
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no document overflow');
      if(out) await page.screenshot({path:out+'/'+name+'-'+width+'.png',animations:'disabled'});
    };
    await page.route('**/*',route=>{
      const url = new URL(route.request().url());
      if(url.origin!==origin) return route.abort();
      if(['/member/app/','/member/coaching/'].includes(url.pathname)) {
        const html=read(url.pathname.slice(1)+'index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,
          tag=>/member-dock|personal-wins|dashboard-view|client-shell|coaching\.js|messages\/links/.test(tag)?tag:'');
        return route.fulfill({contentType:'text/html',body:html});
      }
      if(url.pathname==='/portal/' || url.pathname==='/member/community/'){
        const portal = url.pathname==='/portal/';
        const scripts=portal ? /portal(?:-shell|-community|-permissions)?\.js/ : /member-dock\.js|page\.mjs/;
        const html=read(url.pathname.slice(1)+'index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>
          scripts.test(tag)?tag:'');
        return route.fulfill({contentType:'text/html',body:html});
      }
      const file=url.pathname.slice(1);
      if(!/^(portal|member|assets|css|js)\/[\w./-]+\.(mjs|js|css|png|webp|svg|woff2)$/.test(file) || !existsSync(join(root,file)))return route.abort();
      if(/^(member\/community\/.*\.(css|mjs)|portal\/portal(?:-shell|-community|-permissions)?\.(js|css))$/.test(file)) {
        return route.fulfill({contentType:file.endsWith('css')?'text/css':'application/javascript',body:read(file)});
      }
      return route.fulfill({path:join(root,file),contentType:file.endsWith('.mjs')?'application/javascript':undefined});
    });
    const member = origin+'/member/community/';
    await page.goto(member);
    const walk=page.getByText(/first five-mile walk/);
    const discussion=page.getByText(/walk together/);
    const wins=page.getByRole('button',{name:'Wins',exact:true});
    const body='Our walking group helped me make time for myself. The Saturday meetups are my favorite part of the week.';
    const newWin='I completed three walks this week.';
    await discussion.waitFor();
    if(before){
      await walk.waitFor();
      assert.equal(await wins.count(),0);
      await shot('before');
    }else{
      assert.equal(await walk.count(),0);
      await shot('feed');
      await wins.click();
      await walk.waitFor();
      assert.equal(await discussion.count(),0);
      for (const [type,text] of [['testimonial',body],['win',newWin]]) {
        await page.getByText('Share a win or testimonial').click();
        assert.equal(await page.getByRole('combobox',{name:'Group'}).locator('option').count(),1);
        await page.getByRole('combobox',{name:'Post type'}).selectOption(type);
        await page.getByLabel('Your post').fill(text);
        if (type==='testimonial') await shot('compose');
        await page.getByRole('button',{name:'Share with group'}).click();
        await page.getByText(text).waitFor();
      }
      await page.reload();
      await page.getByText(body).waitFor();
      await page.getByText(newWin).waitFor();
      await walk.waitFor();
      assert.equal(await wins.getAttribute('aria-pressed'),'true');
      await shot('after');
      await page.getByRole('button',{name:'Search community'}).click();
      await page.getByLabel('Search this section').fill('testimonial');
      assert.equal(await walk.count(),0);
      await page.getByRole('button',{name:'Feed',exact:true}).click();
      await discussion.waitFor();
      assert.equal(await page.getByText(body).count(),0);
      assert.equal(await page.getByText(newWin).count(),0);
      await wins.click();
      await page.getByText(body).waitFor();
      // Both pages read the two posts just submitted through the existing
      // composer. Another member's win remains visible only on the feed.
      await page.goto(origin+'/member/app/');
      const summary=page.locator('#dashboard-wins');
      await summary.getByText(newWin).waitFor();
      assert.equal(await summary.locator('li').count(),1);
      assert.doesNotMatch(await summary.innerText(),/first five-mile walk|walk together/);
      const capture=async name=>{
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        if(winsOut) await page.screenshot({path:join(winsOut,name+'-'+width+'.png'),animations:'disabled'});
      };
      await capture('dashboard');
      await summary.getByRole('link',{name:'View history'}).click();
      const history=page.locator('#wins');
      await history.getByText(body).waitFor();
      assert.equal(page.url(),origin+'/member/coaching/#wins');
      assert.deepEqual(await history.locator('.wins-copy').allTextContents(),[newWin,body]);
      assert.deepEqual(await history.locator('.wins-kind').allTextContents(),['Client win','Testimonial']);
      assert.doesNotMatch(await history.innerText(),/first five-mile walk|walk together/);
      assert.ok(await history.evaluate(el=>document.activeElement===el &&
        el.getBoundingClientRect().top < innerHeight * 0.7));
      await capture('my-coach');
      await page.getByRole('link',{name:'Appointments',exact:true}).click();
      await history.waitFor({state:'detached'});
      await page.getByRole('link',{name:'My Coach',exact:true}).click();
      await history.getByText(body).waitFor();
      await history.getByRole('link',{name:'Wins feed'}).click();
      await page.getByText(newWin).waitFor();
      assert.equal(page.url(),member+'?tab=wins');
      await walk.waitFor();
      await capture('feed');
      await page.evaluate(()=>window.logout());
      assert.equal(await page.locator('[data-walk-body]').innerText(),'');
    }
    await page.goto(origin+'/portal/#community');
    const staff=page.locator('#community-admin-feed');
    await staff.getByText(/walk together/).first().waitFor();
    if(!before){
      const results=page.getByRole('button',{name:'Wins & testimonials'});
      const general=page.getByRole('button',{name:'Community feed'});
      assert.equal(await general.getAttribute('aria-pressed'),'true');
      for (const button of [results,general,results]) {
        await button.click();
        assert.equal(await results.getAttribute('aria-pressed'),String(button===results));
        assert.equal(await general.getAttribute('aria-pressed'),String(button===general));
        if (button===results) {
          await staff.getByText(/first five-mile walk/).waitFor();
          await staff.getByText(newWin).waitFor();
          await staff.getByText(body).waitFor();
          assert.doesNotMatch(await staff.innerText(),/walk together/);
        } else {
          await staff.getByText(/walk together/).first().waitFor();
          assert.doesNotMatch(await staff.innerText(),/first five-mile walk|three walks|Saturday meetups/);
          await staff.evaluate(node=>node.scrollIntoView({block:'center'}));
          await shot('staff-feed');
        }
      }
    }
    await staff.evaluate(node=>node.scrollIntoView({block:'center'}));
    await shot(before?'staff-before':'staff-after');
    if(!before){
      page.on('dialog',dialog=>dialog.accept('Synthetic moderation reason'));
      await staff.getByText('Hide',{exact:true}).first().click();
      await staff.getByText('Restore',{exact:true}).waitFor();
      await page.evaluate(()=>document.dispatchEvent(new CustomEvent('ra:staff-access-reset')));
      assert.equal(await staff.innerText(),'');
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
});
