// Isolated Chromium check with synthetic staff, leads and RPC responses.
// Use RVA_PLAYWRIGHT_MODULE and RVA_CHROMIUM_EXECUTABLE for external installs.
const assert=require("node:assert/strict");
const {test}=require("node:test");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require(process.env.RVA_PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,"..");
const origin="https://staff.invalid";

for(const width of [1366,375])test("People > Referrals with a keyboard at "+width+"px",async t=>{
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height:820}});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==="/portal/")return route.fulfill({contentType:"text/html",
      body:fs.readFileSync(path.join(root,"portal/index.html"),"utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"")});
    if(/^\/(portal|css)\/[\w.-]+\.css$/.test(url.pathname)){
      const file=path.join(root,url.pathname);
      if(fs.existsSync(file))return route.fulfill({path:file,contentType:"text/css"});
    }
    return route.fulfill({status:204});
  });
  await page.goto(origin+"/portal/");
  await page.evaluate(()=>{
    const portal=document.getElementById("portal-view");
    document.body.replaceChildren(portal);
    portal.classList.remove("hidden");
    window.calls=[];
    window.staffReady=false;
    const lead={contact_id:"lead-a",first_name:"Jordan",last_name:"Lee",lifecycle_stage:"assessment_lead",
      email:"jordan.lee@example.invalid",evidence:[{kind:"touch",surface:"vitality-roadmap",
        occurred_at:"2026-12-31T15:00:00Z",advocate_name:"Alex One",touch_id:"11111111-1111-4111-8111-111111111111"}]};
    const active=[{user_id:"user-a",display_name:"Alex One",referral_code:"RVA-1111111111"},
      {user_id:"user-b",display_name:"Taylor Two",referral_code:"RVA-2222222222"}];
    window.RA_PORTAL={
      captureStaffSession:()=>window.staffReady?{userId:"admin"}:null,currentStaffRole:()=>"owner",hasPermission:()=>true,
      createAuthenticatedTaskGuard:()=>{
        let epoch=0;
        return {begin:()=>++epoch,current:task=>task===epoch,cancel:()=>epoch++};
      },
      titleCase:label=>label.replaceAll("_"," "),
      authClient:{from:()=>({select:()=>({order:()=>({data:[]}),maybeSingle:()=>({data:{}})})}),
        rpc:async(name,args)=>{
          window.calls.push({name,args});
          if(name==="staff_list_unassigned_affiliate_leads")return {data:{
            items:window.calls.some(call=>call.name==="staff_assign_existing_affiliate_contact")?[]:[lead],advocates:active,next_cursor:null}};
          return {data:{contact_id:"lead-a",affiliate_user_id:"user-b",advocate_name:"Taylor Two",
            assigned_by:"admin",assigned_by_name:"Pat Manager",assigned_at:"2027-01-01T18:30:00Z"}};
        }}
    };
  });
  for(const file of ["portal-referrals.js","portal-shell.js"])await page.addScriptTag({path:path.join(root,"portal",file)});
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
  const select=panel.locator("[data-advocate-select]");
  assert.equal(await select.inputValue(),"");
  assert.ok(await panel.locator("[data-advocate-review]").isDisabled());
  assert.match(await panel.innerText(),/Touch ID 11111111/);
  assert.equal(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth+1&&
    [...p.querySelectorAll("li,select")].every(el=>el.getBoundingClientRect().right<=p.getBoundingClientRect().right+1)),true);
  await select.selectOption("user-b");
  const review=panel.locator("[data-advocate-review]");
  await review.press("Enter");
  await panel.locator("dialog").waitFor({state:"visible"});
  assert.ok(await panel.locator("[data-advocate-cancel]").evaluate(el=>document.activeElement===el));
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(()=>window.calls.length),1);
  await review.press("Enter");
  await panel.locator("[data-advocate-confirm]").press("Enter");
  await panel.getByText(/Pat Manager assigned Jordan Lee.*Taylor Two/).waitFor();
  assert.equal(await panel.locator("[data-contact-id]").count(),0);
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.name==="staff_assign_existing_affiliate_contact")),
    [{name:"staff_assign_existing_affiliate_contact",args:{p_contact_id:"lead-a",p_affiliate_user_id:"user-b"}}]);
  assert.deepEqual(errors,[]);
});
