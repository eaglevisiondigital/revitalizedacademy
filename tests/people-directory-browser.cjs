// Offline Chromium proof. Supply Playwright and optionally RVA_CHROMIUM_EXECUTABLE.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync,existsSync,mkdirSync}=require("node:fs");
const path=require("node:path");
const {chromium}=require(process.env.RVA_PLAYWRIGHT_PATH||"playwright");
const root=path.join(__dirname,"..");
const proof=process.env.RVA_DIRECTORY_PROOF;
const url="https://staff.example.invalid/portal/#people";
const contacts=["Morgan","Morgan","Robin"].map((first_name,i)=>({
  id:"00000000-0000-4000-8000-00000000000"+i,first_name,last_name:"Orchard",
  email:"garden"+i+"@example.invalid",lifecycle_stage:"client",follow_up_status:"new",
  assigned_to:[null,"local-staff","other-staff"][i],assigned_name:i===1?"Local Staff":null
}));

function mockData(people){
  const staff={user_id:"local-staff",display_name:"Local Staff",role:"admin",status:"active"};
  window.changes=[];
  const marker=person=>({contact_id:person.id,is_test_account:person.is_test_account===true,
    revision:person.revision||0,can_manage:true});
  window.RVA_ENV={environment:"test",allowedOrigins:[location.origin]};
  window.supabase={createClient:()=>({
    auth:{onAuthStateChange(){},getSession:()=>({data:{session:{user:{id:staff.user_id}}}})},
    rpc(name,args){
      if(name==="staff_get_contact_test_markers"){
        return {data:people.filter(person=>args.p_contact_ids.includes(person.id)).map(marker)};
      }
      if(name==="staff_set_contact_test_marker"){
        if(window.requiresMarkerMfa)return {error:{code:"42501",hint:"test_marker_mfa_required"}};
        const person=people.find(item=>item.id===args.p_contact_id);
        if(!person||marker(person).revision!==args.p_expected_revision)return {error:{code:"40001"}};
        person.revision=args.p_expected_revision+1;
        person.is_test_account=args.p_marked;
        window.changes.push(args);
        return {data:{...marker(person),changed_at:new Date().toISOString(),changed_by:staff.user_id}};
      }
      return {data:[staff]};
    },
    from(table){
      return {
        data:table==="staff_directory"?[staff]:table==="admin_people_directory"?people:[],
        select(){return this;},order(){return this;},not(){return this;},limit(){return this;},
        or(filter){
          if(filter.includes("Morgan"))this.data=people.filter(person=>person.first_name==="Morgan");
          return this;
        },
        range(){return {data:this.data,count:this.data.length};},
        eq(field,value){
          if(table==="contacts"&&field==="id")this.data=people.filter(person=>person.id===value);
          if(table==="admin_people_directory"&&field==="assigned_to")this.data=this.data.filter(person=>person.assigned_to===value);
          return this;
        },
        is(field,value){return this.eq(field,value);},
        single(){return {data:this.data[0]};},maybeSingle(){return {data:null};}
      };
    }
  })};
}

async function directory(page){
  // Keep the real portal markup and styles. Only load the portal core and directory scripts.
  const html=readFileSync(path.join(root,"portal/index.html"),"utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
  await page.context().route("**/*",route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin!==new URL(url).origin)return route.abort();
    if(pathname==="/portal/")return route.fulfill({contentType:"text/html",body:html});
    const file=path.join(root,pathname);
    if(/\.(css|woff2|png|svg)$/.test(pathname)&&existsSync(file))return route.fulfill({path:file});
    return route.abort();
  });
  await page.goto(url);
  await page.evaluate(mockData,contacts);
  await page.addScriptTag({path:path.join(root,"portal/portal.js")});
  await page.locator("#portal-view").waitFor({state:"visible"});
  await page.evaluate(()=>{
    const view=document.getElementById("portal-view");
    view.classList.add("ra-shell-ready");
    document.body.dataset.raWorkspace="people";
    window.RA_PORTAL.hasPermission=permission=>permission==="crm.view";
    window.openedContacts=[];
    document.addEventListener("ra:contact-opened",event=>window.openedContacts.push(event.detail.contactId));
  });
  await page.addScriptTag({path:path.join(root,"portal/portal-people-directory.js")});
}

for(const [device,width,height] of [["desktop",1440,960],["mobile",390,844]]){
  test(device+" staff mark and remove a test account with an audited reason, including duplicate names",async t=>{
    const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width,height},isMobile:device==="mobile",hasTouch:device==="mobile"});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await directory(page);
    await page.evaluate(mobile=>{
      window.RA_PORTAL.hasPermission=p=>["crm.view","crm.manage"].includes(p);
      window.requiresMarkerMfa=mobile;
      window.RA_MFA={controller:()=>({
        inspect:()=>({phase:"existing",assurance:"aal1",verified:[{label:"Test authenticator",index:0}]}),
        verifyStepUp:(index,code)=>{
          window.requiresMarkerMfa=index!==0||code!=="123456";
          return {verified:!window.requiresMarkerMfa,assurance:window.requiresMarkerMfa?"aal1":"aal2"};
        },
        cancel(){}
      })};
      window.markerEvents=[];
      document.addEventListener("ra:test-account-changed",event=>window.markerEvents.push(event.detail));
    },device==="mobile");
    const rows=page.locator("#contacts-body tr");
    const drawer=page.locator("#contact-drawer");
    const edit=drawer.locator(".people-test-marker");
    const open=()=>rows.nth(1).getByRole("button",{name:"Morgan Orchard"}).click();
    const close=()=>drawer.locator("#contact-close").click();
    const save=edit.locator('button[type="submit"]');
    await open();
    await edit.getByText("Mark as test account").click();
    await edit.getByText("Cancel").click();
    await edit.getByText("Mark as test account").click();
    const reason=edit.getByLabel("Reason for this change");
    await reason.fill("   ");
    await save.click();
    await edit.getByText("Enter a reason for the audit record.").waitFor();
    assert.deepEqual(await page.evaluate(()=>window.changes),[]);
    await reason.fill("  Verified fixture  ");
    await save.click();
    if(device==="mobile"){
      await edit.getByLabel("Authenticator code").fill("123456");
      await edit.getByText("Verify identity").click();
      await edit.getByText(/Identity verified/).waitFor();
      assert.deepEqual(await page.evaluate(()=>window.changes),[]);
      assert.equal((await reason.inputValue()).trim(),"Verified fixture");
      await save.click();
    }
    const badge=drawer.locator(".people-test-badge");
    await badge.waitFor();
    assert.equal(await badge.innerText(),"Test account");
    assert.ok(await edit.evaluate(box=>box.scrollWidth<=box.clientWidth));
    if(proof){
      mkdirSync(proof,{recursive:true});
      await page.screenshot({path:path.join(proof,device+"-test-drawer.png")});
    }
    await close();
    await rows.nth(1).locator(".people-test-badge").waitFor();
    assert.equal(await rows.nth(0).locator(".people-test-badge").count(),0);
    if(proof){
      await rows.nth(1).locator(".people-test-badge").evaluate(el=>el.scrollIntoView({block:"center"}));
      await page.screenshot({path:path.join(proof,device+"-test-directory.png")});
    }
    await open();
    await edit.getByText("Remove test marker").click();
    await reason.fill("Fixture retired");
    await save.click();
    await edit.getByText("Test marker removed.").waitFor();
    assert.equal(await badge.count(),0);
    await close();
    await rows.nth(1).getByRole("button",{name:"Morgan Orchard"}).waitFor();
    assert.equal(await rows.locator(".people-test-badge").count(),0);
    const contact_id=contacts[1].id;
    assert.deepEqual(await page.evaluate(()=>window.changes),[
      {p_contact_id:contact_id,p_marked:true,p_reason:"Verified fixture",p_expected_revision:0},
      {p_contact_id:contact_id,p_marked:false,p_reason:"Fixture retired",p_expected_revision:1}
    ]);
    assert.deepEqual(await page.evaluate(()=>window.markerEvents),[
      {contact_id,is_test_account:true},{contact_id,is_test_account:false}
    ]);
    assert.deepEqual(errors,[]);
  });

  test(device+" People names, row cells, Enter and Space open one in-page contact drawer",async t=>{
    const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
    t.after(()=>browser.close());
    const mobile=device==="mobile";
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await directory(page);
    assert.deepEqual(errors,[]);
    page.on("popup",()=>errors.push("popup"));
    page.on("framenavigated",frame=>{if(frame===page.mainFrame())errors.push("navigation");});
    const rows=page.locator("#contacts-body tr");
    const search=page.locator("#people-search-input");
    await rows.nth(2).waitFor();
    await search.fill("Morgan");
    await rows.nth(2).waitFor({state:"detached"});
    assert.equal(await rows.count(),2);
    const selected=rows.first().locator(".people-row-select");
    await selected.check();
    const target=rows.nth(1);
    const name=target.getByRole("button",{name:"Morgan Orchard",exact:true});
    const stage=target.locator("td").nth(2);
    const drawer=page.locator("#contact-drawer[aria-hidden=false] [role=dialog][aria-modal=true]");
    const activate=locator=>mobile?locator.tap():locator.click();
    const expected=[];
    let rowContents;
    if(proof){
      mkdirSync(proof,{recursive:true});
      await name.evaluate(button=>button.scrollIntoView({block:"center",inline:"nearest"}));
      await page.screenshot({path:path.join(proof,device+"-directory.png")});
    }
    for(const [action,open] of [["row",()=>activate(stage)],["name",()=>activate(name)],
      ["Enter",()=>name.press("Enter")],["Space",()=>name.press("Space")]]){
      await open();
      await drawer.locator("#contact-content").waitFor();
      expected.push(contacts[1].id);
      assert.deepEqual(await page.evaluate(()=>window.openedContacts),expected,action);
      assert.equal(await drawer.locator("#contact-email").innerText(),contacts[1].email);
      if(action==="row")rowContents=await drawer.innerText();
      else assert.equal(await drawer.innerText(),rowContents);
      if(proof&&action==="name"){
        await page.screenshot({path:path.join(proof,device+"-drawer.png")});
      }
      await drawer.locator("#contact-close").click();
      await page.locator("#contact-drawer").waitFor({state:"hidden"});
      assert.equal(await search.inputValue(),"Morgan");
      assert.ok(await selected.isChecked());
      assert.equal(page.url(),url);
      assert.deepEqual(errors,[]);
    }
  });

  test(device+" People distinguishes staff from advocates and filters by CRM staff",async t=>{
    const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
    t.after(()=>browser.close());
    const mobile=device==="mobile";
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await directory(page);
    const panel=page.locator(".contacts-panel");
    const heading=panel.getByRole("columnheader",{name:/^assigned staff$/i});
    const filter=panel.getByRole("combobox",{name:/^assigned staff$/i});
    const quick=panel.getByRole("button",{name:"No staff assigned"});
    await panel.getByText(/Referrals for advocate assignments/).waitFor();
    if(mobile){
      const search=panel.locator("#people-search-input");
      assert.ok((await search.boundingBox()).width>width/3,"Search has room below the directory note");
    }
    await heading.waitFor();
    const index=await heading.evaluate(cell=>cell.cellIndex);
    const cells=panel.locator("#contacts-body tr td:nth-child("+(index+1)+")");
    await cells.nth(2).waitFor();
    assert.deepEqual(await cells.allTextContents(),["No staff assigned","Local Staff","Staff name unavailable"]);
    if(proof){
      mkdirSync(proof,{recursive:true});
      if(mobile){
        await panel.locator(".contacts-heading").evaluate(title=>title.scrollIntoView({block:"center"}));
        await page.screenshot({path:path.join(proof,"mobile-staff-filters.png")});
      }
      await heading.evaluate(cell=>cell.scrollIntoView({block:"center",inline:"center"}));
      await (mobile?page:panel).screenshot({path:path.join(proof,device+"-assigned-staff.png")});
    }
    await filter.selectOption({label:"Local Staff"});
    assert.deepEqual(await cells.allTextContents(),["Local Staff"]);
    await filter.selectOption({label:"No staff assigned"});
    assert.deepEqual(await cells.allTextContents(),["No staff assigned"]);
    await filter.selectOption("");
    assert.equal(await cells.count(),3);
    if(mobile)await quick.tap();else await quick.click();
    assert.deepEqual(await cells.allTextContents(),["No staff assigned"]);
    assert.deepEqual(errors,[]);
  });
}
