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
  return {el,query,requests,portal:window.RA_PORTAL};
}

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
