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
  email:"garden"+i+"@example.invalid",lifecycle_stage:"client",follow_up_status:"new"
}));

function mockData(people){
  const staff={user_id:"local-staff",display_name:"Local Staff",role:"admin",status:"active"};
  window.RVA_ENV={environment:"test",allowedOrigins:[location.origin]};
  window.supabase={createClient:()=>({
    auth:{onAuthStateChange(){},getSession:()=>({data:{session:{user:{id:staff.user_id}}}})},
    rpc:()=>({data:[staff]}),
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
          return this;
        },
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
}
