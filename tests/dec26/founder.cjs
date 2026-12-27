'use strict';
// Run in a disposable, already signed-in, isolated #459 Playwright page.
// Pass {page,origin}, or add fixtureName for a separately verified synthetic
// fixture with an explicit TEST + SYNTHETIC/FIXTURE marker in its title.
// One body-only, private save. No approval, release, grant or sign-in calls.
// CI must leave screenshots, tracing, video, DEBUG and console forwarding off.
const {randomUUID,createHash}=require('node:crypto');
const project='ferlxtisjxdvkjkgkqiy';
const base='https://'+project+'.supabase.co';
const rpc=base+'/rest/v1/rpc/roadmap_saved_case';
const garden='V4.0 garden TEST';
const phases=['SESSION','GRANT','SYNTHETIC_CASE','HELD_PENDING','ITEM_8_CHART','ITEM_9_DISCLOSURES','ITEM_6_INLINE','ITEM_6_TABS','PRIVATE_SAVE','ITEM_6_RELOAD'];
const button=(root,name)=>root.getByRole('button',{name,exact:true});
const verify=ok=>{if(!ok)throw Error('check');};
const digest=text=>createHash('sha256').update(text).digest('hex');
const unchanged=(doc,previous)=>['plan','stage','q92','q123'].every(key=>doc[key]===previous[key])&&
  Object.keys(previous.scores).length===13&&Object.keys(doc.scores).length===13&&
  Object.keys(previous.scores).every(key=>doc.scores[key]===previous.scores[key]);
function synthetic(title){
  return title===garden||(typeof title==='string'&&title.length<=120&&title.trim()===title&&
    /^[a-zA-Z0-9 ._-]+$/.test(title)&&/\bTEST\b/i.test(title)&&/\b(?:SYNTHETIC|FIXTURE)\b/i.test(title));
}

module.exports=async function walk({page,origin,fixtureName=garden,verifySaved=false}={}){
  const checks=verifySaved?phases.filter(k=>!['ITEM_6_INLINE','ITEM_6_TABS','PRIVATE_SAVE'].includes(k)):phases;
  const evidence={};
  const statuses=Object.fromEntries(checks.map(name=>[name,'UNPROVEN']));
  let step='SESSION',failure='BLOCKED',selected=null,permitted=null,saveSent=false,blocked=false,installed=false;
  function pass(next){statuses[step]='PASS';step=next;failure='BLOCKED';}
  function check(ok,code){if(!ok){failure=code;throw Error('check');}}
  const marker='TEST '+randomUUID().slice(0,8);
  const reason=marker+' checks the private text editor.';
  // Fence all queue requests on this page. Only the verified proof record can
  // be read, and the one allowed save must be exactly the three edits below.
  async function fence(route){
    try{
      const req=route.request();
      if(req.method()==='OPTIONS')return await route.fallback();
      verify(req.method()==='POST');
      const {p_action:a,p_report:id,p_payload:p}=req.postDataJSON();
      if((a==='list'||a==='authorize')&&id==null)return await route.fallback();
      verify(selected&&id===selected.id&&p?.base_document_hash===selected.hash&&p.backend_family==='saved-v4');
      if(a==='check'||a==='read')return await route.fallback();
      verify(!verifySaved&&a==='save'&&permitted&&!blocked&&!saveSent&&p.action==='save'&&p.reason===reason&&
        p.expected_version===permitted.version&&p.expected_review_revision===permitted.revision&&
        Object.keys(p.fields).length===1&&p.fields.body===permitted.body);
      saveSent=true;
      return await route.fallback();
    }catch{
      blocked=true;
      await route.abort('blockedbyclient').catch(()=>{});
    }
  }
  try{
    verify(synthetic(fixtureName));
    origin=origin||new URL(page.url()).origin;
    verify(/^https:\/\/(?:deploy-preview-459|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/.test(origin));
    verify(new URL(page.url()).origin===origin);
    if(!/^\/portal\/?$/.test(new URL(page.url()).pathname))await page.goto(origin+'/portal/',{waitUntil:'domcontentloaded'});
    // The shell is installed before the permissions query finishes. On a
    // reload, wait for the current owner session and both actual grants.
    // Return only a fixed status, never an identity, grant list or RPC body.
    const readiness=({project,base,origin,diagnose})=>{
      const env=window.RVA_ENV,p=window.RA_PORTAL;
      const pending=code=>diagnose?code:false;
      if(location.origin!==origin||env?.appOrigin!==origin||env?.environment!=='staging'||
        env?.projectRef!==project||env?.supabaseUrl!==base||env?.paymentMode!=='synthetic')return 'WRONG_TEST_RUNTIME';
      const current=p?.captureStaffSession?.();
      if(!current||!p.isStaffSessionCurrent?.(current))return pending('SESSION_NOT_READY');
      const role=p.currentStaffRole?.();
      if(!role)return pending('STAFF_DIRECTORY_NOT_READY');
      if(role!=='owner')return 'OWNER_REQUIRED';
      if(!Object.keys(p.permissions?.()??{}).length)return pending('PERMISSIONS_NOT_READY');
      if(p.hasPermission?.('health.private.view')!==true)return pending('PRIVATE_HEALTH_REQUIRED');
      if(p.hasPermission?.('crm.view')!==true)return pending('CRM_VIEW_REQUIRED');
      return 'READY';
    };
    const session=async()=>{
      check(new URL(page.url()).origin===origin,'WRONG_ORIGIN');
      const args={project,base,origin};
      try{
        await page.locator('#portal-view.ra-shell-ready').waitFor({timeout:18000});
      }catch{check(false,'SHELL_NOT_READY');}
      try{
        const ready=await page.waitForFunction(readiness,args,{timeout:18000,polling:120});
        await ready.dispose();
      }catch(error){if(error.name!=='TimeoutError')throw error;}
      const state=await page.evaluate(readiness,{...args,diagnose:true});
      check(state==='READY',state);
      return true;
    };
    await session();
    pass('GRANT');
    await page.route(rpc+'*',fence);
    installed=true;
    // The discovery RPC does not include proof. Never choose a queue row by
    // position or partial title, even when exactly one row is visible.
    const choice=await page.evaluate(async title=>{
      const {data,error}=await window.RA_PORTAL.authClient.rpc('roadmap_saved_case',{
        p_action:'list',p_report:null,p_payload:{}
      }).abortSignal(AbortSignal.timeout(12000));
      if(error||!Array.isArray(data))return {code:'UNAVAILABLE'};
      if(!data.length)return {code:'EMPTY'};
      const found=data.filter(row=>row.label===title);
      if(found.length!==1)return {code:found.length?'AMBIGUOUS':'MISSING'};
      const row=found[0],binding=row.canonical_binding;
      if(!row.allow_drafts||binding?.backend_family!=='saved-v4'||!/^[a-f0-9]{64}$/.test(binding.base_document_hash)||
        !/^[a-f0-9-]{36}$/i.test(row.report_id))return {code:'INVALID'};
      return {code:'READY',id:row.report_id,hash:binding.base_document_hash};
    },fixtureName);
    check(choice.code!=='UNAVAILABLE','RPC_UNAVAILABLE');
    check(choice.code!=='EMPTY','NO_ACTIVE_GRANT');
    pass('SYNTHETIC_CASE');
    check(choice.code!=='MISSING','NAMED_FIXTURE_MISSING');
    check(choice.code!=='AMBIGUOUS','DUPLICATE_FIXTURE');
    check(choice.code==='READY','INVALID_BINDING');
    selected=choice;
    // Check authorization and proof on the server before a document read.
    async function preflight(){
      return page.evaluate(async ({id,hash,title})=>{
        const {data:d,error}=await window.RA_PORTAL.authClient.rpc('roadmap_saved_case',{
          p_action:'check',p_report:id,p_payload:{backend_family:'saved-v4',base_document_hash:hash}
        }).abortSignal(AbortSignal.timeout(12000));
        return !error&&d?.report_id===id&&d?.document_hash===hash&&d.title===title&&
          d.proof===true&&/^Test founder [12]$/.test(d.seat)&&d.member_release==='held'&&
          Date.parse(d.expires_at)>Date.now()+30000&&!d.document;
      },{id:selected.id,hash:selected.hash,title:fixtureName});
    }
    check(await preflight(),'PROOF_HELD_GRANT_REQUIRED');
    pass('HELD_PENDING');
    const panel=page.locator('#vitality-assessments-panel');
    const dialog=page.locator('.roadmap-dialog');
    const edit=dialog.locator('[data-v4-edit]');
    const body=dialog.locator('pre[data-v4-body]');
    const text=id=>edit.locator('[data-v4-edit-panel="'+id+'"] textarea').first();
    const tab=id=>edit.locator('[data-v4-edit-tab="'+id+'"]');
    function responseFor(action){
      return page.waitForResponse(response=>{
        try{
          const req=response.request();
          if(req.method()!=='POST'||response.url().split('?')[0]!==rpc)return false;
          const args=req.postDataJSON();
          return args.p_action===action&&args.p_report===selected.id;
        }catch{return false;}
      },{timeout:30000});
    }
    async function opened(response){
      verify(response.ok()&&!blocked);
      const d=await response.json();
      verify(d?.proof===true&&d.title===fixtureName&&d.report_id===selected.id&&d.document_hash===selected.hash&&
        d.member_release==='held'&&/^Test founder [12]$/.test(d.seat)&&Array.isArray(d.approvals)&&!d.approvals.length&&
        Date.parse(d.expires_at)>Date.now()&&Number.isInteger(d.version)&&Number.isInteger(d.review_revision));
      await edit.waitFor({timeout:12000});
      verify(await dialog.locator('.roadmap-notice').filter({hasText:/^Test founder [12] · Member release HELD · Test copy/}).count()===1);
      verify(await dialog.locator('[data-canonical-workflow] p').filter({hasText:/^Test founder [12] · Pending$/}).count()===2);
      verify(await body.textContent()===d.document.body&&await dialog.locator('pre[data-v4-plan]').textContent()===d.document.plan);
      if(fixtureName===garden)verify(d.document.body.includes('A quieter evening.')&&d.document.body.includes('Enjoy my garden after work.')&&
        digest(d.document.plan)==='6d13218a0933da9f09d68ec4a524775903dfa2536d3425e43ad001b1877b9c66');
      return d;
    }
    async function enter(){
      const toggle=page.locator('#portal-view .menu-toggle');
      const expand=async()=>{if(await toggle.isVisible()&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();};
      await expand();
      await page.locator('button.ra-nav-item[data-workspace="people"]').filter({hasText:'People'}).click();
      await expand();
      await button(page,'Vitality Assessments').click();
      await button(panel,'Founder Roadmap review').click();
      const row=panel.locator('[data-founder-queue] article').filter({has:page.getByText(fixtureName,{exact:true})});
      await row.waitFor({timeout:24000});
      verify(await row.count()===1&&await row.locator(':scope > strong').textContent()===fixtureName);
      const [response]=await Promise.all([responseFor('read'),button(row,'Review approved source').click()]);
      return opened(response);
    }
    const before=await enter();
    pass('ITEM_8_CHART');
    const chart=dialog.locator('[data-v4-radial]');
    await chart.waitFor();
    const valid=await chart.evaluate(root=>{
      const labels=['Cellular Hydration','Cellular Detoxification','Cellular Nourishment','Cellular Regeneration'];
      const colors=['rgb(255, 245, 152)','rgb(246, 180, 184)','rgb(167, 228, 246)','rgb(217, 188, 226)'];
      const groups=[...root.querySelectorAll('[data-v4-principle]')];
      return groups.length===4&&groups.every((el,i)=>el.dataset.v4Principle===labels[i]&&
        getComputedStyle(el.querySelector('h4')).backgroundColor===colors[i]&&el.querySelectorAll('[data-v4-score]').length===3)&&
        root.querySelectorAll('[data-v4-segment]').length===12&&root.querySelector('.v4-scale')?.textContent==='Low · 050100 · High'&&
        !root.closest('.roadmap-dialog').textContent.includes('Wise Budgeting is a separate planning score.');
    });
    verify(valid);
    if(fixtureName===garden){
      const low=chart.locator('[data-v4-score=wise_budgeting] strong');
      verify(await low.innerText()==='12'&&await low.evaluate(el=>getComputedStyle(el).color)==='rgb(160, 29, 45)');
    }
    pass('ITEM_9_DISCLOSURES');
    await dialog.locator('[data-v4-tab=drivers]').click();
    const cards=dialog.locator('[data-v4-driver]');
    const order=await cards.evaluateAll(nodes=>nodes.map(n=>n.dataset.v4Driver));
    const expectedOrder=['cellular_hydration','systemic_detoxification','electrobiology_rhythms',
      'gastrointestinal_renovation','hormone_balancing','neural_repatterning',
      'the_living_diet','functional_training','holistic_recovery',
      'momentum_regimens','mentality_realignment','wise_budgeting'];
    check(order.join(',')===expectedOrder.join(','),'DRIVER_ORDER');
    evidence.order=order;
    evidence.disclosures=0;
    for(const card of await cards.all()){
      const toggle=card.locator(':scope > summary'),source=card.locator('[data-v4-answers]');
      await toggle.click();
      verify(await source.count()===1&&await source.getAttribute('open')===null);
      const summary=source.locator('summary'),answer=source.locator('p').last();
      await summary.click();
      verify(await answer.isVisible());
      await summary.click();
      verify(!await answer.isVisible());
      evidence.disclosures++;
      await toggle.click();
    }
    if(verifySaved){
      pass('ITEM_6_RELOAD');
      check(fixtureName===garden && before.version===2 && before.review_revision===2,'VERSION_MISMATCH');
      const matches=before.document.body.match(/TEST [0-9a-f]{8}\./g)||[];
      check(matches.length===3&&new Set(matches).size===1,'SAVED_FIELDS_MISSING');
      const verifyTabs=async()=>{
        await button(dialog,'Edit text').click();
        check(await edit.getByRole('tab').count()===14,'EDIT_TABS_MISSING');
        for(const id of ['overview','cellular_hydration','recommendations']){
          await tab(id).click();
          check((await text(id).inputValue()).includes(matches[0]),'FIELD_NOT_SAVED');
        }
        await button(dialog,'Close founder review').click();
      };
      await verifyTabs();
      failure='RELOAD_SESSION';
      await page.goto(origin+'/portal/',{waitUntil:'domcontentloaded'});
      verify(await session()&&await preflight());
      failure='REOPEN_VERSION';
      const after=await enter();
      check(after.version===before.version&&after.review_revision===before.review_revision&&
        after.document.body===before.document.body&&unchanged(after.document,before.document),'CHANGED_ON_RELOAD');
      await verifyTabs();
      verify(!blocked&&!saveSent);
      Object.assign(evidence,{version:after.version,held:true,pending:2,approvals:0,fields:3,tabs:14,
        savedValuesVerifiedTwice:true,readOnly:true});
      statuses[step]='PASS';
    }else{
      pass('ITEM_6_INLINE');
      await button(dialog,'Report').click();
      await dialog.locator('[data-v4-tab=overview]').click();
      await button(dialog,'Edit in report').click();
      const inline=dialog.locator('[data-v4-inline=overview]').first();
      const initial=await inline.inputValue();
      await inline.fill(initial+' '+marker+'.');
      verify((await text('overview').inputValue()).includes(marker));
      await inline.fill(initial);
      await button(dialog,'Show saved report').click();
      pass('ITEM_6_TABS');
      await button(dialog,'Edit text').click();
      verify(await edit.getByRole('tab').count()===14);
      let expected=before.document.body;
      for(const id of ['overview','cellular_hydration','recommendations']){
        await tab(id).click();
        const field=text(id),old=await field.inputValue(),next=old+' '+marker+'.';
        verify(old&&expected.split(old).length===2);
        expected=expected.replace(old,()=>next);
        await field.fill(next);
        verify(await edit.locator('.v4-draft:visible').filter({hasText:marker}).count()===1);
      }
      await dialog.getByLabel('Reason for this version').fill(reason);
      pass('PRIVATE_SAVE');
      verify(await session()&&await preflight()&&!blocked);
      permitted={body:expected,version:before.version,revision:before.review_revision};
      const [saved,read]=await Promise.all([responseFor('save'),responseFor('read'),button(dialog,'Save private draft version').click()]);
      const receipt=await saved.json();
      verify(saved.ok()&&saveSent&&receipt.saved===true&&receipt.member_release==='held');
      const confirm=d=>verify(d.version===before.version+1&&d.review_revision===before.review_revision+1&&
        d.document.body===expected&&unchanged(d.document,before.document));
      confirm(await opened(read));
      permitted=null;
      pass('ITEM_6_RELOAD');
      await page.reload({waitUntil:'domcontentloaded'});
      verify(await session()&&await preflight());
      confirm(await enter());
      await button(dialog,'Edit text').click();
      await tab('cellular_hydration').click();
      verify((await text('cellular_hydration').inputValue()).includes(marker)&&!blocked);
      await button(dialog,'Close founder review').click();
      statuses[step]='PASS';
    }
  }catch(error){
    evidence.line=error.stack?.match(/founder\.cjs:(\d+)/)?.[1];
    statuses[step]=blocked?'UNEXPECTED_REQUEST_BLOCKED':saveSent&&step==='PRIVATE_SAVE'?'SAVE_SENT_UNCONFIRMED':failure;
  }finally{
    if(installed)await page.unroute(rpc+'*',fence).catch(()=>{});
  }
  for(const name of checks)console.log('FOUNDER '+name+' '+statuses[name]);
  return {ok:checks.every(name=>statuses[name]==='PASS'),statuses,evidence};
};
