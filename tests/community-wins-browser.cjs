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
    {...make(4,'win','Jordan','I finished my first five-mile walk today. Last month I was still taking breaks after a mile.'),pinned:true},
    make(5,'discussion','Taylor','I found a quieter trail behind the library. It has benches along the way.'),
  ];
  // Same-day wins straddle the first page. The source supplied dates only.
  const imported = Array.from({length:24},(_,i)=>({
    ...make(30+i,'win','Fixture Author '+(i+1),i ? 'Walking log '+(i+1) : 'Two  laps!\n\n<img src=x> 🌱'),
    author_user_id:null,created_at:'2024-03-02T00:00:00Z',imported_position:i+1,
    imported_date_label:i ? 'Mar 2, 2024' : 'Updated Mar 2, 2024',
  }));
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
      my_community_wins:rows.filter(row=>row.status==='published' && win(row)).concat(imported),
      community_posts:rows,admin_community_feed:rows,admin_community_spaces:spaces,admin_community_metrics:[{active_spaces:3,posts_7d:rows.length}],
      client_access:[{user_id:person,contact_id:id(22),status:'active'}]
    };
    let result=sets[table]||[],single=false;
    const query={order:[]};
    if(table==='my_community_wins') window.winsQuery=query;
    const chain={
      select(columns){query.columns=columns;return chain;},
      order(key,options){query.order.push([key,options]);return chain;},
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
      getUser:async()=>({data:{user}}),onAuthStateChange:fn=>{authListener=fn;}
    },
    rpc:async(name,args)=>{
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

test('community wins and staff moderation are independent of the discussion feed',async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const errors=[];
  for(const width of [390,1440]) for(const before of out ? [true,false] : [false]) {
    const page=await browser.newPage({viewport:{width,height:width===390?844:1000},locale:'en-US',timezoneId:'Pacific/Honolulu'});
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
      if(url.pathname==='/portal/' || url.pathname==='/member/community/'){
        const portal = url.pathname==='/portal/';
        const scripts=portal ? /portal(?:-shell|-community|-permissions)?\.js/ : /member-dock\.js|page\.mjs/;
        const html=read(url.pathname.slice(1)+'index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>
          scripts.test(tag)?tag:'');
        return route.fulfill({contentType:'text/html',body:html});
      }
      const file=url.pathname.slice(1);
      if(!/^(portal|member|assets|css)\/[\w./-]+\.(mjs|js|css|png|webp|svg|woff2)$/.test(file) || !existsSync(join(root,file)))return route.abort();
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
      const query=await page.evaluate(()=>window.winsQuery);
      assert.ok(query.columns.split(',').includes('imported_date_label'));
      assert.deepEqual(query.order,[
        ['created_at',{ascending:false}],['imported_position',{ascending:true,nullsFirst:false}],['post_id',{ascending:false}],
      ]);
      const cards=page.locator('article.community-post');
      assert.equal(await cards.count(),24);
      assert.equal(await cards.first().locator('.community-result-kind').textContent(),'Pinned · Client win');
      const imported=cards.nth(1);
      assert.equal(await imported.locator('strong').textContent(),'Fixture Author 1');
      assert.equal(await imported.locator('time').textContent(),'Updated Mar 2, 2024');
      assert.equal(await imported.locator('time').getAttribute('datetime'),'2024-03-02');
      assert.equal(await imported.locator('.walk-post-body').innerText(),'Two  laps!\n\n<img src=x> 🌱');
      assert.equal(await imported.locator('img').count(),0);
      await page.getByRole('button',{name:'Load more'}).click();
      await page.getByText('Fixture Author 24',{exact:true}).waitFor();
      assert.equal(await cards.count(),25);
      assert.equal(await cards.last().locator('time').textContent(),'Mar 2, 2024');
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
