'use strict';
// Run only in a disposable, already signed-in synthetic owner page. Keep video,
// traces, screenshots and console forwarding off. No documents or hashes leave
// this check. The caller owns the session and writes only the returned summary.
const TEST = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const COMMIT = process.env.EXPECTED_COMMIT;
const RPC = '/rest/v1/rpc/roadmap_saved_case';
const TIMEOUT = 18000;
const button = (root, name) => root.getByRole('button', {name, exact:true});
const click = target => target.click({timeout:TIMEOUT});
const show = target => target.waitFor({state:'visible', timeout:TIMEOUT});

module.exports = async function held(page, origin, dir) {
  let selected, verified=false, installed=false, entered=false, unexpected=false;
  let reason='The signed-in page is outside the expected TEST build.';
  const proof={result:'FAIL', readOnly:true, activeSyntheticGrant:false};
  const counts={authorize:0, list:0, check:0, read:0, version:0};
  function check(ok, message) {
    if (!ok) {
      if (message) reason=message;
      throw Error('Stopped');
    }
  }
  // Reject unrelated dashboard calls before any private content can load.
  // Keep the caller's context fence in effect with route.fallback().
  async function guard(route) {
    const req=route.request(), url=new URL(req.url()), method=req.method();
    if (url.origin===origin && method==='GET' && !url.pathname.startsWith('/.netlify/')) return route.fallback();
    if (url.origin===TEST) {
      if (method==='OPTIONS') return route.fallback();
      if (method==='GET' && url.pathname==='/rest/v1/staff_directory') {
        url.searchParams.set('user_id','eq.68141214-0000-4000-8000-000000000001');
        return route.fallback({url:url.href});
      }
      if (method==='GET' && ['/auth/v1/user','/rest/v1/my_staff_permissions_view'].includes(url.pathname)) return route.fallback();
      if (method==='POST' && url.pathname==='/rest/v1/rpc/get_my_staff_access') return route.fallback();
      if (url.pathname===RPC) {
        let ok=false, action;
        try {
          const args=req.postDataJSON();
          action=args.p_action;
          const id=args.p_report, p=args.p_payload;
          const discovery=['authorize','list'].includes(action) && id===null && Object.keys(p).length===0;
          const bound=selected && id===selected.id && p.backend_family==='saved-v4' &&
            p.base_document_hash===selected.hash && Object.keys(p).every(k=>
              ['backend_family','base_document_hash'].includes(k)||(k==='version' && action==='version'));
          ok=method==='POST' && !url.search && (discovery ||
            (bound && (action==='check' || (verified && (action==='read'||(action==='version' && p.version===1))))));
        } catch {}
        if (ok) {counts[action]++; return route.fallback();}
        unexpected=true;
      }
    }
    return route.abort('blockedbyclient').catch(()=>{});
  }
  const runtime=async()=>page.evaluate(({origin,test})=>{
    const env=window.RVA_ENV;
    return location.origin===origin && env?.appOrigin===origin && env?.environment==='staging' &&
      env.supabaseUrl===test && env.projectRef===new URL(test).hostname.split('.')[0] && env.paymentMode==='synthetic';
  },{origin,test:TEST});
  const session=()=>{
    const p=window.RA_PORTAL, current=p?.captureStaffSession?.();
    return Boolean(current && p.isStaffSessionCurrent(current) && p.currentStaffRole()==='owner' &&
      p.hasPermission('health.private.view') && p.hasPermission('crm.view'));
  };
  async function grant() {
    return page.evaluate(async ({id,title,hash})=>{
      const {data:d,error}=await window.RA_PORTAL.authClient.rpc('roadmap_saved_case',{
        p_action:'check',p_report:id,p_payload:{backend_family:'saved-v4',base_document_hash:hash}
      }).abortSignal(AbortSignal.timeout(12000));
      if (error || !d || d.report_id!==id || d.title!==title || d.document_hash!==hash ||
          !/^Test founder [12]$/.test(d.seat) || d.proof!==true || d.member_release!=='held' ||
          Date.parse(d.expires_at)<=Date.now() || !Number.isFinite(Date.parse(d.expires_at)) || d.document ||
          !Number.isSafeInteger(d.version) || d.version<1 || !Number.isSafeInteger(d.review_revision)) return null;
      return {version:d.version,revision:d.review_revision};
    },selected);
  }
  // The browser retains the original document. Only digests and aggregate
  // controls cross this function boundary, and no digest goes into the result.
  async function original() {
    return page.evaluate(async ({selected:{id,title,hash},revision})=>{
      const {data:d,error}=await window.RA_PORTAL.authClient.rpc('roadmap_saved_case',{
        p_action:'version',p_report:id,p_payload:{backend_family:'saved-v4',base_document_hash:hash,version:1}
      }).abortSignal(AbortSignal.timeout(12000));
      if (error || !d || d.report_id!==id || d.title!==title || d.document_hash!==hash ||
          !/^Test founder [12]$/.test(d.seat) || d.proof!==true || d.member_release!=='held' ||
          !(Date.parse(d.expires_at)>Date.now()) || d.version!==1 || d.review_revision!==revision ||
          !Array.isArray(d.history) || !d.history.some(h=>h.version===1 && h.state==='original') ||
          !Array.isArray(d.approvals) || typeof d.document?.plan!=='string') return null;
      const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
        new TextEncoder().encode(text)))).map(n=>n.toString(16).padStart(2,'0')).join('');
      const raw=d.document.plan, plan=raw.normalize('NFKC').replace(/\p{Cf}/gu,'');
      const days=Array.from(plan.matchAll(/^Day (\d+):/gm),m=>+m[1]);
      const heading=/\bP[\W_]*A[\W_]*T[\W_]*H[\W_]*S\b/i.test(plan);
      const topics=['prayers?','affirmations?','training','healthy[\\s_-]*foods?','supplements?','sleep'];
      const rows=topics.filter(topic=>new RegExp('(?:^|\\n)\\s*(?:[PATHS]\\s*\\|\\s*)?'+topic+'\\s*[:|]','i').test(plan)).length;
      const group=topics.every(topic=>new RegExp('\\b'+topic+'\\b','i').test(plan));
      return {heading,group,rows,days:days.every((day,i)=>day===i+1)?days.length:0,
        history:d.history.length,approvals:d.approvals.length,plan:await digest(raw),
        document:await digest(JSON.stringify(d.document)),events:await digest(JSON.stringify(d.history))};
    },{selected,revision:selected.revision});
  }
  try {
    origin=origin.replace(/\/$/,'');
    const current=new URL(page.url());
    check(/^https:\/\/(?:deploy-preview-470|[a-f0-9]{24})--revitalizedacademy\.netlify\.app$/.test(origin) &&
      current.origin===origin && current.pathname==='/' && !current.hash && !current.search);
    check(!page.video(),'Video recording must be disabled for private review.');
    await page.route('**/*',guard);
    installed=true;
    check(await runtime());
    const receipt=await page.evaluate(async()=>{
      const response=await fetch('/weekly-build.json',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
      return response.ok ? await response.json() : null;
    });
    check(receipt?.commit===COMMIT && receipt.projectRef===new URL(TEST).hostname.split('.')[0],
      'The hosted build receipt does not match the selected TEST preview.');
    proof.buildMatched=true;
    reason='The TEST portal did not open.';
    entered=true;
    await page.goto(origin+'/portal/',{waitUntil:'domcontentloaded',timeout:30000});
    check(await runtime(),'The portal runtime does not match the TEST preview.');
    await show(page.locator('#portal-view.ra-shell-ready'));
    reason='The TEST owner session or required permissions were unavailable.';
    await (await page.waitForFunction(session,null,{timeout:TIMEOUT})).dispose();
    proof.ownerSession=true;
    reason='The saved Founder queue could not be read with this session.';
    const choice=await page.evaluate(async()=>{
      const {data,error}=await window.RA_PORTAL.authClient.rpc('roadmap_saved_case',{
        p_action:'list',p_report:null,p_payload:{}
      }).abortSignal(AbortSignal.timeout(12000));
      if (error || !Array.isArray(data)) return {state:'unavailable'};
      if (!data.length) return {state:'empty'};
      const matches=data.filter(r=>r.label==='PR470 TEST SYNTHETIC Dec29');
      if (matches.length!==1) return {state:matches.length?'ambiguous':'missing'};
      const row=matches[0],binding=row.canonical_binding;
      if (binding?.backend_family!=='saved-v4' || !/^[a-f0-9]{64}$/.test(binding.base_document_hash) ||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(row.report_id)) return {state:'invalid'};
      return {state:'ready',id:row.report_id,hash:binding.base_document_hash,title:row.label};
    });
    check(choice.state!=='empty','No active Founder review grant exists for this TEST owner.');
    check(choice.state!=='missing','No explicitly marked synthetic Founder case is available to this TEST owner.');
    check(choice.state!=='ambiguous','More than one candidate matched. No private case was opened.');
    check(choice.state!=='invalid','The synthetic case has no valid saved review binding.');
    check(choice.state==='ready');
    selected=choice;
    reason='An active grant to a held synthetic proof case could not be confirmed.';
    const first=await grant();
    check(first && !unexpected);
    selected.revision=first.revision;
    proof.activeSyntheticGrant=verified=true;
    reason='The original held version could not be verified before the review.';
    const before=await original();
    check(before);
    proof.source={held:true,heading:before.heading,sixTopics:before.group,labelledRows:before.rows,days:before.days};
    reason='The authorized Founder review could not be opened in the TEST portal.';
    const menu=page.locator('#portal-view .menu-toggle');
    const expand=async()=>{if(await menu.isVisible() && await menu.getAttribute('aria-expanded')!=='true')await click(menu);};
    await expand();
    await click(page.locator('button.ra-nav-item[data-workspace="people"]').filter({hasText:'People'}));
    await expand();
    reason='The Vitality Assessments navigation did not open.';
    await click(button(page,'Vitality Assessments'));
    const panel=page.locator('#vitality-assessments-panel');
    reason='The Founder Roadmap review button was unavailable.';
    await click(button(panel,'Founder Roadmap review'));
    const row=panel.locator('[data-founder-queue] article').filter({has:page.getByText(selected.title,{exact:true})});
    await show(row);
    check(await row.count()===1 && await row.locator(':scope > strong').textContent()===selected.title,
      'The authorized synthetic case could not be matched uniquely in the review queue.');
    reason='The held synthetic review did not load.';
    await click(button(row,'Review approved source'));
    const dialog=page.locator('.roadmap-dialog');
    await show(dialog.locator('[data-saved-v4] .roadmap-notice').filter({hasText:/^Test founder [12] · Member release HELD · Test copy/}));
    check(counts.read===1 && !unexpected);
    const preview=dialog.locator('.roadmap-preview');
    const heading=preview.locator(':scope > h2');
    await show(heading);
    check((await heading.textContent())===selected.title+' · Version '+first.version,'The review version changed while opening the case.');
    if (first.version!==1) {
      reason='The original version could not be opened through the review history.';
      await click(button(dialog,'History'));
      await click(button(dialog.locator('[data-v4-history]'),'Preview saved version 1').first());
      await show(heading.filter({hasText:/ · Version 1$/}));
    }
    reason='The interactive 40-day plan did not open.';
    await click(preview.locator('[data-v4-tab="plan"]'));
    await show(preview.locator('[data-v4-panel="plan"]'));
    reason='The plain-text 40-day plan did not open.';
    await click(preview.locator('details:has(> pre[data-v4-plan]) > summary'));
    await show(preview.locator('pre[data-v4-plan]'));
    reason='The plan views could not be checked.';
    proof.views=await preview.evaluate(host=>{
      const panel=host.querySelector('[data-v4-panel="plan"]'), plain=host.querySelector('pre[data-v4-plan]');
      const inspect=(text,days)=>{
        const normalized=text.normalize('NFKC').replace(/\p{Cf}/gu,'');
        const heading=/\b(?:P[\W_]*A[\W_]*T[\W_]*H[\W_]*S|daily\s+regimen)\b/i.test(normalized);
        const topics=['prayers?','affirmations?','training','healthy[\\s_-]*foods?','supplements?','sleep'];
        const rows=topics.filter(topic=>new RegExp('(?:^|\\n)\\s*(?:[PATHS]\\s*\\|\\s*)?'+topic+'\\s*[:|]','i').test(normalized)).length;
        const group=topics.every(topic=>new RegExp('\\b'+topic+'\\b','i').test(normalized));
        return {heading,sixTopics:group,labelledRows:rows,legacyRowsAbsent:!text.includes("TEST OLD ROW"),controlsVisible:["TEST control before","TEST control after","TEST end"].every(v=>text.includes(v)),days:days.every((n,i)=>n===i+1)?days.length:0};
      };
      return {
        interactive:inspect([...panel.querySelectorAll('h3,h4,p,summary')].map(n=>n.textContent).join('\n'),
          [...panel.querySelectorAll('[data-v4-day]')].map(n=>Number(n.dataset.v4Day))),
        plain:inspect(plain.textContent,Array.from(plain.textContent.matchAll(/^Day (\d+):/gm),m=>+m[1]))
      };
    });
    reason='The case grant or version changed during review.';
    check(await page.evaluate(session));
    const last=await grant();
    check(last && first.version===last.version && first.revision===last.revision);
    reason='The original held version could not be checked after review.';
    const after=await original();
    check(after);
    proof.comparison={samePlanHash:before.plan===after.plan,sameDocumentHash:before.document===after.document,
      sameHistoryHash:before.events===after.events,sameHistoryCount:before.history===after.history,
      sameApprovalCount:before.approvals===after.approvals,sameRevision:true,held:true};
    check(Object.values(proof.comparison).every(Boolean),'The saved case changed during review.');
    check(before.days===40 && before.heading && before.group && before.rows===6,
      'The original synthetic plan lacks the retired content or the full 40 days. Removal could not be demonstrated.');
    check(Object.values(proof.views).every(v=>!v.heading && !v.sixTopics && v.legacyRowsAbsent && v.controlsVisible && v.labelledRows===0 && v.days===40),
      'A plan view still contains retired material or is missing a day.');
    check(!unexpected);
    proof.result='PASS';
    reason='Both plan views omit the retired content and retain all 40 days. The original held version and review history are unchanged.';
  } catch(error) {
    proof.line=error?.stack?.match(/held\.cjs:\d+/g)?.slice(-1)[0];
    proof.result='FAIL';
  } finally {
    if (entered) {
      try {
        await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:TIMEOUT});
        check(new URL(page.url()).origin===origin && await runtime());
      } catch {
        await page.goto('about:blank').catch(()=>{});
        proof.result='FAIL';
        reason='The private view was closed but the preview root could not be verified.';
      }
    }
    if (installed) await page.unroute('**/*',guard).catch(()=>{});
  }
  if (unexpected) {
    proof.result='FAIL';
    reason='An unexpected queue request was blocked.';
  }
  return {...proof,reason,queueCalls:counts};
};
