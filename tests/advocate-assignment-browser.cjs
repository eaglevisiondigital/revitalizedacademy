// Isolated Chromium check with synthetic staff, leads and RPC responses.
// Use RVA_PLAYWRIGHT_MODULE and RVA_CHROMIUM_EXECUTABLE for external installs.
const assert=require("node:assert/strict");
const {test}=require("node:test");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require(process.env.RVA_PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,"..");
const origin="https://staff.invalid";

for(const width of [1366,375])for(const mfa of [true,false])
test("People > Referrals assignment history at "+width+"px with "+(mfa?"Owner verification and no pin":"a recorded touch"),async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:820},timezoneId:"America/Chicago"});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==="/portal/")return route.fulfill({contentType:"text/html",
      body:fs.readFileSync(path.join(root,"portal/index.html"),"utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"")});
    if(/^\/(portal|portal\/affiliate-office|css)\/[\w.-]+\.css$/.test(url.pathname)){
      const file=path.join(root,url.pathname);
      if(fs.existsSync(file))return route.fulfill({path:file,contentType:"text/css"});
    }
    return route.fulfill({status:204});
  });
  await page.goto(origin+"/portal/");
  await page.evaluate(mfa=>{
    const portal=document.getElementById("portal-view");
    document.body.replaceChildren(portal);
    portal.classList.remove("hidden");
    window.calls=[];
    window.staffReady=false;
    // The real portal controller uses this local Auth stand-in. All network
    // traffic outside the synthetic page is blocked by the route above.
    const base="https://auth.invalid";
    window.RVA_ENV={allowedOrigins:[location.origin],supabaseUrl:base};
    const user={id:"admin",factors:[{factor_type:"totp",id:crypto.randomUUID(),status:"verified"}]};
    const claims={iss:base+"/auth/v1",sub:user.id,session_id:crypto.randomUUID(),aud:"authenticated",
      exp:Math.floor(Date.now()/1000)+3600,aal:mfa?"aal1":"aal2"};
    const session={user,access_token:"synthetic"};
    const challenge=crypto.randomUUID();
    window.fetch=async request=>{
      const path=new URL(request.url).pathname;
      if(path.endsWith("/challenge"))return {data:{id:challenge}};
      if(path.endsWith("/verify")&&await request.text()==="123456"){
        claims.aal="aal2";
        return {data:{user}};
      }
      return {error:{code:"mfa_verification_failed"}};
    };
    function request(id,action,body){
      return window.RA_MFA.requestFetch(base+"/auth/v1/factors/"+id+"/"+action,{
        method:"POST",headers:{authorization:"Bearer "+session.access_token},body
      });
    }
    const auth={
      getSession:async()=>({data:{session}}),getUser:async()=>({data:{user}}),getClaims:async()=>({data:{claims}}),
      mfa:{
        enroll(){throw Error("No enrollment allowed");},
        challenge:({factorId})=>request(factorId,"challenge"),
        verify:({factorId,challengeId,code})=>challengeId===challenge&&request(factorId,"verify",code)
      }
    };
    const lead={contact_id:"lead-a",first_name:"Jordan",last_name:"Lee",lifecycle_stage:"assessment_lead",
      email:"jordan.lee@example.invalid",evidence:[{kind:"touch",surface:"vitality-roadmap",
        occurred_at:"2026-12-31T15:00:00Z",advocate_name:"Alex One",touch_id:"11111111-1111-4111-8111-111111111111"}]};
    if(mfa)Object.assign(lead,{assessment_status:"completed",evidence:[]});
    else lead.is_test_account=true;
    const active=[{user_id:"user-a",display_name:"Alex One",referral_code:"RVA-1111111111"},
      {user_id:"user-b",display_name:"Taylor Two",referral_code:"RVA-2222222222"}];
    const unavailable=[];
    if(mfa){
      for(let i=1;i<=11;i++)active.push({user_id:"active-"+i,display_name:"Eligible "+i,referral_code:"RVA-A"+String(i).padStart(9,"0")});
      const states=[...Array(21).fill("no_membership"),...Array(11).fill("revoked"),"suspended","pending"];
      states.forEach((reason,i)=>unavailable.push({display_name:"Profile "+(i+1),referral_code:"RVA-P"+String(i+1).padStart(9,"0"),reason}));
    }
    let current=null;
    const receipts=[];
    window.RA_PORTAL={
      captureStaffSession:()=>window.staffReady?{userId:"admin"}:null,currentStaffRole:()=>"owner",hasPermission:()=>true,
      createAuthenticatedTaskGuard:()=>{
        let epoch=0;
        return {begin:()=>({epoch:++epoch,session:{userId:user.id}}),current:task=>task.epoch===epoch,cancel:()=>epoch++};
      },
      titleCase:label=>label.replaceAll("_"," "),
      mfaTransportBound:true,
      authClient:{auth,from:table=>({select:()=>({order:()=>({data:table==="admin_referral_pipeline"?
        [{referred_name:"Separate contact",referrer_name:"History only",source_channel:"staff_manual",status:"referred",
          referred_is_test_account:!mfa,referrer_is_test_account:!mfa}]:[]}),
        maybeSingle:()=>({data:{active_ambassadors:active.length+unavailable.length}})})}),
        rpc:async(name,args)=>{
          window.calls.push({name,args});
          if(claims.aal==="aal1")return {error:{code:"42501",hint:"office_assignment_mfa_required"}};
          if(name==="staff_get_affiliate_assignment_history")return {data:receipts};
          if(name==="staff_list_assignable_affiliate_leads")return {data:{
            items:args.p_assigned===Boolean(current)?[{...lead,current_assignment:current}]:[],advocates:active,
            test_advocates:mfa?[]:[{display_name:"Training profile",referral_code:"RVA-0000000003"}],
            unavailable_advocates:unavailable,next_cursor:null}};
          const advocate=active.find(a=>a.user_id===args.p_affiliate_user_id);
          current={contact_id:"lead-a",affiliate_user_id:advocate.user_id,advocate_name:advocate.display_name,
            previous_affiliate_user_id:current?.affiliate_user_id,previous_advocate_name:current?.advocate_name,
            assigned_by:"admin",assigned_by_name:"Pat Manager",revision:current?"2":"1",
            assigned_at:current?"2027-01-01T18:30:09Z":"2027-01-01T18:30:03Z"};
          receipts.unshift({action:current.previous_affiliate_user_id?"affiliate_lead_reassigned":"affiliate_lead_assigned",
            assigned_by_name:current.assigned_by_name,previous_advocate_name:current.previous_advocate_name||null,
            advocate_name:current.advocate_name,assigned_at:current.assigned_at});
          return {data:current};
        }}
    };
  },mfa);
  for(const file of ["portal-mfa.js","portal-referrals.js","portal-shell.js"])await page.addScriptTag({path:path.join(root,"portal",file)});
  await page.evaluate(()=>{window.staffReady=true;document.dispatchEvent(new Event("ra:permissions-loaded"));});
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  const people=page.locator('.ra-nav-item[data-workspace="people"]');
  const toggle=page.locator(".menu-toggle");
  if(await toggle.isVisible())await toggle.click();
  await people.click();
  if(!await page.locator('[data-target="#referral-admin-panel"]').isVisible())await toggle.click();
  await page.locator('[data-target="#referral-admin-panel"]').click();
  const panel=page.locator("#advocate-assignment");
  await panel.waitFor({state:"visible"});
  assert.equal(await page.evaluate(()=>window.calls.length),1);
  await page.getByRole("region",{name:"Recorded referrals"}).getByText("Referred by History only").waitFor();
  assert.doesNotMatch(await panel.innerText(),/History only/);
  if(mfa){
    assert.equal(await panel.locator("[data-contact-id]").count(),0);
    for(const code of ["000000","123456"]){
      await panel.getByRole("button",{name:"Verify identity"}).click();
      const input=panel.getByLabel("Six-digit code");
      await input.fill(code);
      await input.press("Enter");
      if(code==="000000"){
        await panel.getByText(/Could not verify your code/).waitFor();
        assert.equal(await input.inputValue(),"");
        assert.equal(await page.evaluate(()=>window.calls.length),1);
      }
    }
    const search=panel.getByLabel("Find a lead by name or email");
    await search.fill("Jordan Lee");
    await search.press("Enter");
    assert.deepEqual(await page.evaluate(()=>window.calls.at(-1).args),{p_search:"Jordan Lee",p_after:null,p_limit:25,p_assigned:false});
    assert.match(await panel.innerText(),/Assessment completed/);
    assert.match(await panel.innerText(),/Referral · Not recorded/);
  }
  const select=panel.locator("[data-advocate-select]");
  assert.equal(await select.inputValue(),"");
  assert.ok(await panel.locator("[data-advocate-review]").isDisabled());
  if(mfa){
    assert.match(await page.locator("#referral-admin-metrics").textContent(),/Active Referral Profiles47/);
    assert.match(await panel.innerText(),/13 of 47 active referral profiles can receive leads/);
    assert.match(await panel.innerText(),/Recording a referral by hand does not create an advocate profile/);
    const choices=await select.evaluate(s=>Array.from(s.options).slice(1).map(o=>({text:o.text,value:o.value,disabled:o.disabled})));
    assert.equal(choices.length,47);
    assert.equal(choices.filter(o=>o.value&&!o.disabled).length,13);
    assert.equal(choices.filter(o=>!o.value&&o.disabled).length,34);
    assert.equal(new Set(choices.map(o=>o.text.match(/RVA-\w{10}/)[0])).size,47);
    const reasonList=panel.locator("#advocate-availability details");
    await reasonList.locator("summary").click();
    assert.equal(await reasonList.locator("li").count(),34);
    assert.match(await reasonList.innerText(),/Profile 34 · RVA-P000000034 · Office access pending/);
    if(process.env.RVA_PICKER_PROOF_DIR){
      await panel.screenshot({path:path.join(process.env.RVA_PICKER_PROOF_DIR,"picker-"+width+".png")});
    }
    await reasonList.locator("summary").click();
  }
  if(!mfa){
    assert.match(await panel.innerText(),/Touch ID 11111111/);
    assert.match(await panel.innerText(),/2 of 2 active referral profiles/);
    assert.equal(await select.locator("option").count(),3);
    assert.doesNotMatch(await select.textContent(),/Training profile/);
    assert.equal(await page.locator("#referral-admin-list .referral-test-badge:visible").count(),2);
    assert.equal(await panel.locator(".advocate-assignment-person .referral-test-badge:visible").count(),1);
    const profiles=panel.locator("#advocate-availability details[open]");
    assert.match(await profiles.innerText(),/Training profile.*Test account/);
    if(process.env.RVA_MARKER_PROOF_DIR){
      await panel.screenshot({path:path.join(process.env.RVA_MARKER_PROOF_DIR,"referrals-"+width+".png")});
    }
  }
  assert.equal(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth+1&&
    [...p.querySelectorAll("li,select")].every(el=>el.getBoundingClientRect().right<=p.getBoundingClientRect().right+1)),true);
  await select.selectOption("user-b");
  const review=panel.locator("[data-advocate-review]");
  await review.press("Enter");
  await panel.locator("dialog").waitFor({state:"visible"});
  assert.ok(await panel.locator("[data-advocate-cancel]").evaluate(el=>document.activeElement===el));
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(()=>window.calls.length),mfa?3:1);
  await review.press("Enter");
  await panel.locator("[data-advocate-confirm]").press("Enter");
  await panel.getByText(/Pat Manager assigned Jordan Lee.*Taylor Two/).waitFor();
  assert.equal(await panel.locator("[data-contact-id]").count(),0);
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.name==="staff_assign_existing_affiliate_contact")),
    [{name:"staff_assign_existing_affiliate_contact",args:{p_contact_id:"lead-a",p_affiliate_user_id:"user-b"}}]);
  await panel.getByRole("button",{name:"View staff assignments"}).click();
  await panel.getByText("Current advocate · Taylor Two").waitFor();
  const lead=panel.locator('[data-contact-id="lead-a"]');
  const historyButton=lead.getByRole("button",{name:"Assignment history for Jordan Lee"});
  const history=lead.locator(".advocate-assignment-history");
  const historyCalls=()=>page.evaluate(()=>window.calls.filter(c=>c.name==="staff_get_affiliate_assignment_history"));
  assert.equal((await historyCalls()).length,0);
  assert.equal(await historyButton.getAttribute("aria-expanded"),"false");
  await historyButton.press("Enter");
  await history.getByText("Unassigned").waitFor();
  assert.equal(await history.locator("li").count(),1);
  assert.deepEqual(await historyCalls(),[{name:"staff_get_affiliate_assignment_history",args:{p_contact_id:"lead-a"}}]);
  assert.equal(await select.locator('option[value="user-b"]').count(),0);
  if(mfa)assert.equal(await select.locator("option:disabled").count(),34);
  await select.selectOption("user-a");
  await panel.getByRole("button",{name:"Change advocate"}).click();
  await panel.getByText(/from Taylor Two to Alex One/).waitFor();
  await panel.getByRole("button",{name:"Confirm change"}).click();
  await panel.getByText(/Pat Manager changed the advocate for Jordan Lee.*from Taylor Two to Alex One/).waitFor();
  await panel.getByText("Current advocate · Alex One").waitFor();
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.name==="staff_reassign_existing_affiliate_contact")),
    [{name:"staff_reassign_existing_affiliate_contact",args:{p_contact_id:"lead-a",p_affiliate_user_id:"user-a",
      p_previous_affiliate_user_id:"user-b",p_expected_revision:"1"}}]);
  assert.equal(await history.isVisible(),false);
  assert.equal((await historyCalls()).length,1);
  await historyButton.press("Space");
  await history.getByText("Reassigned by").waitFor();
  assert.equal(await historyButton.getAttribute("aria-expanded"),"true");
  assert.deepEqual(await history.locator("li").evaluateAll(rows=>rows.map(row=>
    [...row.querySelectorAll("dd")].map(cell=>cell.innerText))),[
    ["Pat Manager","Taylor Two","Alex One","Jan 1, 2027, 12:30:09 PM CST"],
    ["Pat Manager","Unassigned","Taylor Two","Jan 1, 2027, 12:30:03 PM CST"]
  ]);
  assert.ok(await panel.evaluate(p=>[p,p.querySelector("#advocate-assignment-list"),
    ...p.querySelectorAll(".advocate-assignment-history, .advocate-assignment-history dd")]
    .every(el=>el.scrollWidth<=el.clientWidth+1)));
  if(process.env.RVA_HISTORY_PROOF_DIR&&mfa){
    const proof=width===375?lead:panel;
    await proof.evaluate(el=>el.scrollIntoView({block:"center"}));
    await proof.screenshot({path:path.join(process.env.RVA_HISTORY_PROOF_DIR,"assignment-history-"+width+".png")});
  }
  await historyButton.press("Enter");
  assert.equal(await history.isVisible(),false);
  assert.equal((await historyCalls()).length,2);
  assert.deepEqual(errors,[]);
});
