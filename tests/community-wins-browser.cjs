'use strict';
// Synthetic client transport. Real RLS and posting checks live in backend/community-wins.test.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync, mkdirSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright');
const origin = 'https://rva-founder-f3.test';
const base = '48d0a0d3059b3a5a099b7fbee091875a9bbc12aa';
const out = process.env.RVA_F3_PROOF;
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
  let authListener, task=0;
  function from(table) {
    const sets = {
      my_community_spaces:spaces,
      my_community_feed:rows.filter(row=>row.status==='published' && (before || !win(row))),
      my_community_wins:rows.filter(row=>row.status==='published' && win(row)),
      community_posts:rows,admin_community_feed:rows,admin_community_spaces:spaces,admin_community_metrics:[{active_spaces:3,posts_7d:rows.length}],
      client_access:[{user_id:person,contact_id:id(22),status:'active'}]
    };
    let result=sets[table]||[],single=false;
    const chain={
      select(){return chain;}, order(){return chain;},
      eq(k,v){result=result.filter(row=>row[k]===v);return chain;},
      neq(k,v){result=result.filter(row=>row[k]!==v);return chain;},
      in(k,v){result=result.filter(row=>v.includes(row[k]));return chain;},
      limit(n){result=result.slice(0,n);return chain;},range(a,b){result=result.slice(a,b+1);return chain;},
      maybeSingle(){single=true;return chain;},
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
    auth:{getUser:async()=>({data:{user:{id:person}}}),onAuthStateChange:fn=>{authListener=fn;}},
    rpc:async(name,args)=>{
      if (name==='moderate_community_win') {
        const target=rows.find(row=>row.post_id===args.p_post_id && win(row));
        if (!target || !args.p_reason) throw Error('Expected a reason and result');
        target.status=args.p_action==='hide_post'?'hidden':'published';
      }
      return {data:name==='member_paid_access_allowed'?true:[]};
    }};
  window.RVA_ENV={supabaseUrl:location.origin,supabaseKey:'local-fixture'};
  window.supabase={createClient:()=>client};
  window.logout=()=>authListener('SIGNED_OUT');
  window.RA_PORTAL={authClient:client,currentUserId:()=>person,hasPermission:key=>key==='community.manage',
    titleCase:text=>text[0].toUpperCase()+text.slice(1),captureStaffSession:()=>true,
    createAuthenticatedTaskGuard:()=>({begin:()=>++task,current:n=>n===task,cancel:()=>task++})};
}

test('community wins and staff moderation are independent of the discussion feed',async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  t.after(()=>browser.close());
  const errors=[];
  for(const width of [390,1440]) for(const before of out ? [true,false] : [false]) {
    const page=await browser.newPage({viewport:{width,height:width===390?844:1000},locale:'en-US'});
    page.setDefaultTimeout(60000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(install,{before});
    const read = name=>before ? execFileSync('git',['show',base+':'+name],{encoding:'utf8'}) : readFileSync(name,'utf8');
    const shot=async name=>{
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no document overflow');
      if(out) await page.screenshot({path:out+'/'+name+'-'+width+'.png',animations:'disabled'});
    };
    await page.route('**/*',route=>{
      const url = new URL(route.request().url());
      if(url.origin!==origin) return route.abort();
      if(url.pathname==='/portal/' || url.pathname==='/member/community/'){
        const portal = url.pathname==='/portal/';
        const html=read(url.pathname.slice(1)+'index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>
          !portal && /member-dock\.js|page\.mjs/.test(tag)?tag:'');
        return route.fulfill({contentType:'text/html',body:html});
      }
      const file=url.pathname.slice(1);
      if(!/^(portal|member|assets|css)\/[\w./-]+\.(mjs|js|css|png|webp|svg|woff2)$/.test(file) || !existsSync(file))return route.abort();
      if(/^(member\/community\/.*\.(css|mjs)|portal\/portal-community\.css)$/.test(file)) {
        return route.fulfill({contentType:file.endsWith('css')?'text/css':'application/javascript',body:read(file)});
      }
      return route.fulfill({path:file,contentType:file.endsWith('.mjs')?'application/javascript':undefined});
    });
    const member = origin+'/member/community/';
    await page.goto(member);
    const walk=page.getByText(/first five-mile walk/);
    const discussion=page.getByText(/walk together/);
    const wins=page.getByRole('button',{name:'Wins',exact:true});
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
      await page.getByText('Share a win or testimonial').click();
      assert.equal(await page.getByRole('combobox',{name:'Group'}).locator('option').count(),1);
      await page.getByRole('combobox',{name:'Post type'}).selectOption('testimonial');
      const body='Our walking group helped me make time for myself. The Saturday meetups are my favorite part of the week.';
      await page.getByLabel('Your post').fill(body);
      await shot('compose');
      await page.getByRole('button',{name:'Share with group'}).click();
      await page.getByText(body).waitFor();
      await page.reload();
      await page.getByText(body).waitFor();
      await walk.waitFor();
      assert.equal(await wins.getAttribute('aria-pressed'),'true');
      await shot('after');
      await page.getByRole('button',{name:'Search community'}).click();
      await page.getByLabel('Search this section').fill('testimonial');
      assert.equal(await walk.count(),0);
      await page.getByRole('button',{name:'Feed',exact:true}).click();
      await discussion.waitFor();
      assert.equal(await page.getByText(body).count(),0);
      await wins.click();
      await page.getByText(body).waitFor();
      await page.evaluate(()=>window.logout());
      assert.equal(await page.locator('[data-walk-body]').innerText(),'');
    }
    await page.goto(origin+'/portal/#community');
    await page.evaluate(()=>{
      document.getElementById('auth-view').classList.add('hidden');
      document.getElementById('portal-view').classList.remove('hidden');
    });
    for(const name of ['portal-shell.js','portal-community.js']) await page.addScriptTag({content:read('portal/'+name)});
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('ra:dashboard-loaded')));
    const staff=page.locator('#community-admin-feed');
    await staff.getByText(/walk together/).first().waitFor();
    if(!before){
      assert.doesNotMatch(await staff.innerText(),/first five-mile walk/);
      await page.getByRole('button',{name:'Wins & testimonials'}).click();
      await staff.getByText(/first five-mile walk/).waitFor();
      assert.doesNotMatch(await staff.innerText(),/walk together/);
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
