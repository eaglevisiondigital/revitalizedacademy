'use strict';
const assert=require('node:assert/strict');
const {test}=require('./review-input.cjs');
const {visit,observe}=require('./signed-checks.cjs');
const wait={timeout:30000};

// Keep only response status and score fields. Never save health answers or session material.
async function diagnose(ctx) {
  const {report,shot}=ctx;
  report.biometrics=[];
  for (const role of ['a','one','two']) {
    const page=ctx[role];
    const reads=[];
    const onRead=response=>{
      const req=response.request(),url=new URL(response.url());
      const match=url.pathname.match(/^\/rest\/v1\/rpc\/(member_paid_access_allowed|justyn_test_member_access|get_my_client_dashboard|member_health_questions|review_member_profile)$/);
      if(url.origin!==test || req.method()!=='POST' || !match)return;
      const rpc=match[1],args=req.postDataJSON();
      if(['review_member_profile','member_health_questions'].includes(rpc) && args.op!=='summary')return;
      reads.push(response.json().then(d=>({rpc,status:response.status(),date:args.p_date,
        code:d?.code,ok:typeof d==='boolean'?d:undefined,health:d?.health_score,
        starting:d?.starting_score,source:d?.score_source,drivers:d?.calibrated_driver_scores})));
    };
    page.on('response',onRead);
    try{
      await visit(ctx,role,page,'/member/progress/');
      const card=page.locator('#progress-workspace .rva-progress-panel-overview > .rva-progress-drivers:first-child');
      await card.waitFor(wait);
      assert.equal(await card.locator('h2').innerText(),'12 drivers of health');
      const actual=await Promise.all(reads);
      const rpc=name=>actual.find(d=>d.rpc===name);
      const dash=rpc('get_my_client_dashboard'),profile=rpc('member_health_questions');
      const ring=card.locator('.rva-driver-ring');
      const displayed=await ring.locator('strong').innerText();
      const parts=await ring.locator('circle[data-driver]').evaluateAll(list=>list.map(i=>i.dataset.driver));
      const scored=await ring.locator('.rva-driver-scored').count();
      const chart=await ring.locator('svg text').allTextContents();
      const list=await card.locator('dd').allTextContents();
      const starting=await ring.locator('small').allTextContents();
      const record={role,displayed,starting,segments:parts.length,scored,chart,list,reads:actual};
      report.biometrics.push(record);
      await shot(page,'c3-'+role+'-page');
      await shot(card,'c3-'+role+'-drivers');
      assert.equal(new Set(parts).size,12);
      assert.equal(rpc('member_paid_access_allowed').ok,role==='a');
      assert(!rpc('review_member_profile'));
      if(role==='a'){
        assert.equal(dash.status,200);
        assert.equal(displayed,String(Math.round(dash.health)));
        if(profile.status===403)assert.equal(profile.code,'42501');
        else assert.equal(profile.status,200);
      }else{
        assert.equal(rpc('justyn_test_member_access').ok,true);
        assert.equal(profile.status,200);
        assert.equal(dash.status,403);
        assert.equal(displayed,String(Math.round(profile.starting)));
        assert.deepEqual(starting,['Starting score']);
      }
      const byKey=new Map();
      for(const item of profile.drivers||[]){
        const key=item.label.trim().toLowerCase().replaceAll(' ','_')
          .replace('g.i._renovation','gastrointestinal_renovation')
          .replace('electrobiology_regulation','electrobiology_rhythms')
          .replace('hormonal_balancing','hormone_balancing');
        assert(parts.includes(key)&&!byKey.has(key)&&Number.isFinite(item.score));
        byKey.set(key,String(item.score));
      }
      const expected=parts.filter(k=>byKey.has(k)).map(k=>byKey.get(k));
      assert.deepEqual(chart,expected);
      assert.deepEqual(list,expected);
      assert.equal(scored,expected.length);
      ctx.note('C3',role+' displayed '+displayed+' with '+scored+'/12 drivers. Summary HTTP '+profile.status+'.');
    }finally{page.off('response',onRead)}
  }
}

async function source(ctx,role,phase){
  const page=ctx[role], {post,space}=ctx;
  const res=await observe(page,'GET','my_community_feed',()=>
    visit(ctx,role,page,'/member/community/?tab=groups&group='+space));
  const rows=await res.json();
  const matches=rows.filter(r=>r.post_id===post.id && r.space_id===space && r.body===post.body &&
    r.post_type==='discussion' && r.author_user_id===ctx.users.b.id);
  assert.equal(matches.length,1);
  const card=page.locator('article.community-post').filter({hasText:post.body});
  await card.waitFor(wait);
  assert.equal(await card.locator('.community-post-space').innerText(),'Walking together '+ctx.run);
  assert.equal(await card.locator('.walk-post-body').textContent(),post.body);
  assert.equal(await card.locator('button[aria-controls="community-comments-'+post.id+'"]').count(),1);
  const flags=await page.evaluate(async space=>{
    const q=window.__qa;
    const {data,error}=await q.from('my_community_spaces').select('space_type,membership_status').eq('space_id',space).single();
    const paid=await q.rpc('member_paid_access_allowed');
    return {active:!error&&data?.membership_status==='active',type:data?.space_type,paid:paid.data};
  },space);
  assert.deepEqual(flags,{active:true,type:'community',paid:true});
  ctx.report.isolation.push({phase,role,view:'Community',http:res.status(),postId:post.id,space,...flags,matches:matches.length});
  await ctx.shot(card,'c6-'+role+'-source-'+phase);
}

async function feed(ctx,role,phase,expected){
  const page=ctx[role];
  const res=await observe(page,'GET','my_coach_content',()=>visit(ctx,role,page,'/member/courses/?view=resources'));
  const rows=await res.json(),body=ctx.post.body;
  const root=page.locator('#coach-content-feed');
  await root.getByRole('heading',{name:'From your coach',exact:true}).waitFor(wait);
  await root.locator('[role=status]').waitFor({...wait,state:'detached'});
  const api=rows.filter(row=>row.post_body===body).length;
  const visible=await root.locator('.coach-post-body').filter({hasText:body}).count();
  const scoped=await page.evaluate(async body=>{
    const result=await window.__qa.from('my_coach_content').select('id',{count:'exact'}).eq('post_body',body);
    return result.error?null:result.count;
  },body);
  ctx.report.isolation.push({phase,role,view:'Core Content',http:res.status(),api,scoped,visible});
  if(!rows.length)await root.getByText(/coach hasn.t tagged you/i).waitFor(wait);
  await ctx.shot(page,'c6-'+role+'-core-'+phase);
  assert.deepEqual([api,scoped,visible],[expected,expected,expected]);
}

async function tag(ctx,role,target) {
  const page=ctx[role], person=ctx.users[target],post=ctx.post;
  await visit(ctx,role,page,'/portal/?contact='+person.contactId);
  await page.waitForFunction(()=>window.RA_PORTAL?.hasPermission?.('coaching.manage') &&
    window.RA_PORTAL.hasPermission('coaching.view'),null,wait);
  // B is the additional positive control. This owner has permission to
  // deliver to B, but B has no assigned coach in the contact drawer.
  // Use the normal authenticated RPC after checking the exact post is selectable.
  if (role==='owner' && target==='b') {
    const result=await page.evaluate(async ({id,body,cid})=>{
      const client=window.__qa;
      const choices=await client.rpc('coach_core_content',{p_contact_id:cid,p_search:body});
      if(choices.error||!choices.data.some(row=>row.kind==='post'&&row.item_id===id&&row.title===body))
        return {selectable:false};
      const write=await client.rpc('tag_core_content',{p_contact_id:cid,p_kind:'post',p_item_id:id});
      return {selectable:true,tag:write.status};
    },{id:post.id,body:post.body,cid:person.contactId});
    ctx.report.isolation.push({role,target,postId:post.id,method:'signed-in owner RPC',...result,at:new Date().toISOString()});
    assert.deepEqual(result,{selectable:true,tag:204});
    return;
  }
  await page.locator('#client-manage-coaching').click(wait);
  const recipient=page.locator('#coach-content-recipient');
  await recipient.waitFor(wait);
  assert.equal((await recipient.innerText()).trim(),'Tag '+person.name);
  await page.locator('#coach-content-search').fill(post.body);
  await page.locator('#coach-content-item').selectOption({value:'post:'+post.id},wait);
  await ctx.shot(page.locator('#coach-delivery'),'c6-'+role+'-selected');
  const res=await observe(page,'POST','rpc/tag_core_content',()=>page.locator('#coach-content-submit').click(wait));
  const args=res.request().postDataJSON();
  assert(args.p_contact_id===person.contactId && args.p_kind==='post' && args.p_item_id===post.id);
  await page.locator('#coach-content-status.success').filter({hasText:'Added to Core Content.'}).waitFor(wait);
  await ctx.shot(page.locator('#coach-delivery'),'c6-'+role+'-tagged');
  ctx.report.isolation.push({role,target,postId:post.id,tag:res.status(),at:new Date().toISOString()});
}

async function isolation(ctx){
  ctx.report.isolation=[];
  for (const phase of ['before','only-a','both']){
    if(phase==='only-a')await tag(ctx,'coach','a');
    if(phase==='both')await tag(ctx,'owner','b');
    for(const role of ['a','b']){
      await source(ctx,role,phase);
      await feed(ctx,role,phase,Number(phase==='both'||(phase==='only-a'&&role==='a')));
    }
    ctx.note('C6',phase+' verified the same shared source for both readers and both Core Content counts.');
  }
}
module.exports={diagnose,isolation};
