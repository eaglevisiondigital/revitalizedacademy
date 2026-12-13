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
    staffDirectory:()=>[],titleCase:text=>text,personName:row=>row.first_name+" "+row.last_name,
    authClient:{from(table){
      const request={table};
      return {
        select(columns,options){request.count=options?.count;return this;},
        not(){return this;},limit(){return {data:[]};},order(){return this;},
        or(filter){request.filter=filter;return this;},
        eq(field,value){request[field]=value;return this;},
        range(start,end){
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
  return {el,query,requests};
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

test("People distinguishes an absent enrollment workflow from an explicit status",async t=>{
  const {el,requests}=await directory(t);
  requests[0].resolve({count:3,data:[null,"not_started","completed"].map((enrollment_status,i)=>({
    id:String(i),first_name:"TEST",last_name:String(i),enrollment_status
  }))});
  await tick();
  const cells=el("contacts-body").querySelectorAll("td:nth-child(5)");
  assert.deepEqual(Array.from(cells,cell=>cell.textContent),["No workflow record","not_started","completed"]);
  assert.equal(el("people-enrollment-filter").options[1].textContent,"No workflow record");
});
