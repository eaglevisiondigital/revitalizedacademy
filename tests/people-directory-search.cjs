const test=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {JSDOM}=require("jsdom");

const tick=()=>new Promise(setImmediate);
async function directory(t){
  const {window}=new JSDOM(readFileSync("portal/index.html","utf8"),{runScripts:"outside-only"});
  t.after(()=>window.close());
  const el=id=>window.document.getElementById(id);
  const requests=[];
  window.RA_PORTAL={
    captureStaffSession:()=>({userId:"tester"}),hasPermission:permission=>permission==="crm.view",
    createAuthenticatedTaskGuard:()=>{
      let epoch=0;
      return {begin:()=>++epoch,current:task=>task===epoch,cancel:()=>epoch++};
    },
    staffDirectory:()=>[],titleCase:text=>text,personName:row=>row.first_name+" "+row.last_name,
    authClient:{from(table){
      const request={table};
      return {
        select(columns,options){request.count=options?.count;return this;},
        not(){return this;},limit(){return {data:[]};},order(){return this;},
        or(filter){request.filter=filter;return this;},
        eq(field,value){request[field]=value;return this;},
        in(field,values){request[field]=values;return this;},
        range(start,end){
          if(table!=="admin_people_directory")return {data:[],count:0};
          return new Promise(resolve=>requests.push({...request,start,end,resolve}));
        }
      };
    }}
  };
  window.eval(readFileSync("portal/portal-people-directory.js","utf8"));
  await tick();
  function query(value){
    el("people-search-input").value=value;
    window.document.dispatchEvent(new window.Event("ra:dashboard-loaded"));
    return requests.at(-1);
  }
  return {el,query,requests,portal:window.RA_PORTAL,window};
}

test("Filtered lead counts exclude tests across pages while their rows stay visible and selectable",async t=>{
  const {el,requests,window}=await directory(t);
  el("people-view-all").click();
  window.document.querySelector('[data-people-quick="new_leads"]').click();
  const [page,tally]=requests.slice(-2);
  assert.equal(tally.is_test_account,false);
  assert.equal(tally.follow_up_status,"new");
  assert.equal(page.is_test_account,undefined);
  const rows=[true,false].map((is_test_account,i)=>({id:String(i),first_name:"Example",last_name:"User",is_test_account}));
  page.resolve({count:101,data:rows});
  tally.resolve({count:97,data:[]});
  await tick();
  assert.equal(el("contacts-body").rows.length,2);
  assert.equal(el("contacts-body").rows[0].querySelector(".people-test-badge").textContent,"Test account");
  assert.equal(el("contacts-body").rows[1].querySelector(".people-test-badge"),null);
  assert.match(el("people-result-count").textContent,/97 leads excluding test accounts/);
  assert.equal(el("people-next").disabled,false);
  el("people-next").click();
  const [next,count]=requests.slice(-2);
  assert.equal(next.start,100);
  assert.equal(count.start,0);
  next.resolve({count:101,data:rows.slice(1)});
  count.resolve({error:{message:"Internal error"}});
  await tick();
  assert.match(el("people-result-count").textContent,/Lead count unavailable/);
  assert.doesNotMatch(el("people-result-count").textContent,/101/);
});

test("Contact marker requires staff authority and ignores a late response from another contact",async t=>{
  const {el,portal,window}=await directory(t);
  el("contact-content").classList.remove("hidden");
  const reads=[];
  portal.authClient.rpc=(name,args)=>new Promise(resolve=>reads.push({name,args,resolve}));
  const open=contactId=>window.document.dispatchEvent(new window.CustomEvent("ra:contact-opened",{detail:{contactId}}));
  const reply=(index,can_manage,is_test_account)=>{
    const {name,args,resolve}=reads[index];
    assert.equal(name,"staff_get_contact_test_markers");
    resolve({data:[{contact_id:args.p_contact_ids[0],is_test_account,revision:1,can_manage}]});
  };
  const edit=()=>window.document.querySelector(".people-test-marker button");
  open("first");
  open("second");
  reply(1,true,true);
  await tick();
  assert.equal(edit(),null);
  assert.match(el("contact-badges").textContent,/Test account/);
  portal.hasPermission=()=>true;
  reply(0,true,false);
  await tick();
  assert.equal(edit(),null);
  assert.match(el("contact-badges").textContent,/Test account/);
  open("second");
  reply(2,false,true);
  await tick();
  assert.equal(edit(),null);
  open("second");
  reply(3,true,true);
  await tick();
  edit().click();
  const form=window.document.querySelector(".people-test-marker form");
  form.querySelector("textarea").value="Correction";
  form.requestSubmit();
  assert.equal(reads[4].name,"staff_set_contact_test_marker");
  window.document.dispatchEvent(new window.Event("ra:contact-closed"));
  reads[4].resolve({data:{contact_id:"second",is_test_account:false,can_manage:true,revision:2}});
  await tick();
  assert.equal(edit(),null);
  assert.equal(el("contact-badges").textContent,"");
  assert.equal(window.document.querySelector(".people-test-marker").textContent,"");
});

test("Marker MFA retains the reason and requires deliberate reconfirmation without submitting twice",async t=>{
  const {el,portal,window}=await directory(t);
  const marker=window.document.querySelector(".people-test-marker");
  el("contact-content").classList.remove("hidden");
  portal.hasPermission=()=>true;
  const writes=[];
  let verified=false;
  const initial={contact_id:"one",is_test_account:false,revision:2,can_manage:true};
  portal.authClient.rpc=(name,args)=>{
    if(name==="staff_get_contact_test_markers")return {data:[initial]};
    writes.push(args);
    if(!verified)return {error:{code:"42501",hint:"test_marker_mfa_required"}};
    return {data:{...initial,is_test_account:true,revision:3}};
  };
  window.RA_MFA={controller:()=>({
    inspect:()=>({assurance:"aal1",phase:"existing",verified:[{label:"App",index:2}]}),
    verifyStepUp:(index,code)=>{
      verified=index===2&&code==="123456";
      return {verified,assurance:verified?"aal2":"aal1"};
    },
    cancel(){}
  })};
  window.document.dispatchEvent(new window.CustomEvent("ra:contact-opened",{detail:{contactId:"one"}}));
  await tick();
  marker.querySelector("button").click();
  const form=marker.querySelector("form");
  form.querySelector("textarea").value="Confirmed fixture";
  form.requestSubmit();
  await tick();
  const code=marker.querySelector("input");
  code.value="111111";
  code.form.requestSubmit();
  await tick();
  assert.match(marker.textContent,/fresh code/);
  assert.equal(code.value,"");
  code.value="123456";
  code.form.requestSubmit();
  await tick();
  assert.equal(verified,true);
  assert.equal(marker.querySelector("input"),null);
  assert.equal(marker.querySelector("textarea").value,"Confirmed fixture");
  assert.equal(writes.length,1);
  assert.equal(el("contact-badges").textContent,"");
  form.requestSubmit();
  await tick();
  assert.equal(writes.length,2);
  assert.deepEqual(writes[0],writes[1]);
  assert.equal(el("contact-badges").textContent,"Test account");
});

test("People sends AND of per-token name matches to the directory before counting and paging",async t=>{
  const {el,query,requests}=await directory(t);
  assert.equal(requests[0].filter,undefined);
  el("people-stage-filter").value="client";
  const current=query("  Michael   Painter  ");
  assert.equal(current.table,"admin_people_directory");
  assert.equal(current.count,"exact");
  assert.equal(current.lifecycle_stage,"client");
  assert.deepEqual([current.start,current.end],[0,24]);
  assert.equal(current.filter,
    'and(or(first_name.ilike."%Michael%",last_name.ilike."%Michael%"),or(first_name.ilike."%Painter%",last_name.ilike."%Painter%")),'+
    'email.ilike."%Michael   Painter%",phone.ilike."%Michael   Painter%"');
  current.resolve({count:1,data:[{id:"TEST",first_name:"Michael",last_name:"Painter"}]});
  await tick();
  requests[0].resolve({count:0,data:[]});
  await tick();
  assert.equal(el("contacts-body").querySelector("strong").textContent,"Michael Painter");
  assert.match(el("people-result-count").textContent,/1 total$/);
});

test("People keeps contact searches intact and quotes special characters in filters",async t=>{
  const {query}=await directory(t);
  assert.match(query("Painter, Michael").filter,/^and\(or\(first_name.ilike."%Painter%".+or\(first_name.ilike."%Michael%"/);
  assert.ok(query("O'Neil").filter.includes("last_name.ilike.\"%O'Neil%\""));
  assert.ok(query("TEST_user@example.invalid").filter.includes('email.ilike."%TEST\\\\_user@example.invalid%"'));
  assert.ok(query("+1 (555) 0100").filter.endsWith('phone.ilike."%+1 (555) 0100%"'));
  assert.ok(query('TEST")').filter.startsWith('or(first_name.ilike."%TEST\\")%"'));
  assert.equal(query("  ").filter,undefined);
});

test("People names and rows open the same drawer once by id, even for identical names",async t=>{
  const {el,query,portal}=await directory(t);
  const opened=[];
  portal.openContact=id=>opened.push(id);
  const ids=["1587cc29-1366-495e-9842-b138eb190df1","4ef0a555-b992-401d-9c65-d53a50bb4cde"];
  const current=query("Cameron");
  current.resolve({count:2,data:ids.map(id=>({id,first_name:"Cameron",last_name:"Calendar"}))});
  await tick();
  const rows=[...el("contacts-body").querySelectorAll("tr")];
  assert.equal(rows.length,2);
  for(const [index,row] of rows.entries()){
    const name=row.querySelector(".people-directory-name");
    assert.equal(name.querySelector("a"),null);
    const button=name.querySelector("button[type=button]");
    assert.equal(button.textContent,"Cameron Calendar");
    row.querySelector(".people-row-select").click();
    assert.deepEqual(opened,[]);
    button.click();
    assert.deepEqual(opened,[ids[index]]);
    row.cells[2].click();
    assert.deepEqual(opened.splice(0),[ids[index],ids[index]]);
  }
  rows[0].remove();
  rows[0].querySelector("button").click();
  portal.hasPermission=()=>false;
  rows[1].querySelector("button").click();
  rows[1].click();
  assert.deepEqual(opened,[]);
});

test("direct record visits wait for staff permissions and open a single page, never a modal",async t=>{
  const id="4ef0a555-b992-401d-9c65-d53a50bb4cde";
  for(const query of ["?record="+id,"?record=bad","?record="+id+"&record="+id,"?record="+id+"&contact="+id]){
    const {window}=new JSDOM(readFileSync("portal/index.html","utf8"),{runScripts:"outside-only",url:"https://example.invalid/portal/"+query+"#calendar"});
    t.after(()=>window.close());
    const opened=[];
    let granted=false;
    window.RA_PORTAL={
      captureStaffSession:()=>({userId:"tester"}),hasPermission:key=>granted&&key==="coaching.view",
      showStatus(){},createAuthenticatedTaskGuard:()=>({cancel(){}}),openContact:value=>opened.push(value)
    };
    window.eval(readFileSync("portal/portal-people-directory.js","utf8"));
    assert.equal(window.RA_PORTAL.clientRecordUrl(id),"/portal/?record="+id+"#people");
    assert.equal(window.RA_PORTAL.clientRecordUrl(id,"calendar"),"/portal/?record="+id+"#calendar");
    const permissions=()=>window.document.dispatchEvent(new window.Event("ra:permissions-loaded"));
    permissions();
    assert.deepEqual(opened,[]);
    granted=true;
    permissions();permissions();
    if(query!=="?record="+id){assert.deepEqual(opened,[]);continue;}
    assert.deepEqual(opened,[id]);
    const page=window.document.querySelector(".client-record-page");
    assert.ok(page.querySelector('[role="region"] #contact-content'));
    assert.equal(page.querySelector(".contact-drawer-panel"),null);
    assert.equal(page.querySelector("#contact-close").textContent,"Back to Calendar");
  }
});

test("People labels CRM staff even if a staff name is unavailable",async t=>{
  const {el,requests}=await directory(t);
  const body=el("contacts-body");
  const header=body.closest("table").tHead.rows[0].cells;
  const column=[...header].findIndex(cell=>cell.textContent==="Assigned staff");
  assert.notEqual(column,-1);
  requests[0].resolve({count:3,data:[
    {id:"one",assigned_to:null,assigned_name:null},
    {id:"two",assigned_to:"staff",assigned_name:"Local Staff"},
    {id:"three",assigned_to:"other",assigned_name:null}
  ]});
  await tick();
  assert.deepEqual([...body.rows].map(row=>row.cells[column].textContent),
    ["No staff assigned","Local Staff","Staff name unavailable"]);
  const action=el("people-bulk-action");
  action.value="assign_staff";
  action.dispatchEvent(new action.ownerDocument.defaultView.Event("change"));
  assert.equal(el("people-bulk-value").options[0].textContent,"Remove staff assignment");
  assert.equal(el("people-bulk-value").options[0].value,"");
});

test("People export requires permission and labels only the CRM staff name in the CSV",async t=>{
  const {el,portal}=await directory(t);
  const button=el("people-export");
  const window=button.ownerDocument.defaultView;
  const calls=[];
  let csv;
  window.alert=()=>{};
  window.Blob=class{constructor(parts){csv=parts[0];}};
  window.URL.createObjectURL=()=>"blob:fixture";
  window.URL.revokeObjectURL=()=>{};
  window.HTMLAnchorElement.prototype.click=()=>{};
  portal.authClient.rpc=name=>{
    calls.push(name);
    return {data:[{assigned_name:null},{assigned_name:"Local Staff"}]};
  };
  button.click();
  await tick();
  assert.deepEqual(calls,[]);
  assert.equal(csv,undefined);
  portal.hasPermission=key=>["crm.view","people.export"].includes(key);
  button.click();
  await tick();
  assert.deepEqual(calls,["export_people"]);
  assert.deepEqual(csv.split("\n").map(row=>row.split(",")[7]),['"Assigned staff"','""','"Local Staff"']);
});
