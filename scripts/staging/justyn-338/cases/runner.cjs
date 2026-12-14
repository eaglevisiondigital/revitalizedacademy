"use strict";
// Serial, real browser walkthroughs on isolated Netlify previews only.
// node runner.cjs coaching --only=5,6 | node runner.cjs calendar,live | node runner.cjs all
// node runner.cjs login:owner login:coach login:member login:member2 login:advocate
// node runner.cjs health.afterRelease   (only after separate synthetic release)
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {chromium}=require("playwright-core");
process.umask(0o077);
const project="https://ferlxtisjxdvkjkgkqiy.supabase.co";
const base=(process.env.BASE||process.env.PREVIEW_URL||process.env.RVA_PREVIEW_URL||"https://deploy-preview-338--revitalizedacademy.netlify.app").replace(/\/+$/,"");
const root=path.join(__dirname,"proof");
const lanes={
  coaching:[5,6,10,11],calendar:[7,12,19],nutrition:[20,21,22],live:[2,3,15,16,28],
  health:[18,25,26,27],habits:[4,23,24],reports:[8,13,14],advocate:[1,9,17]
};
const roles=["owner","coach","member","member2","advocate"];
const time=()=>new Date().toISOString();
const digest=data=>crypto.createHash("sha256").update(data).digest("hex");
const runId=time().replace(/[-:.]/g,"");
const timeout=Number(process.env.PW_TIMEOUT||20000);
let secrets=[];
function clean(value,max=500){
  let text=String(value??"");
  for(const s of secrets)if(s)text=text.split(s).join("[credential]");
  return text
    .replace(/https?:\/\/[^\s"'<>]+/gi,"[URL]")
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,"[email]")
    .replace(/(?:eyJ|sb_)[\w.-]+|[\w-]{36,}\.[\w-]+|[A-Za-z0-9_-]{48,}/g,"[private]")
    .replace(/\b(password|access_token|refresh_token|token|authorization|apikey|bearer)\s*["':=,\s]+\S+/gi,"$1 [private]")
    .replace(/\x1b\[[0-9;]*m/g,"").trim().slice(0,max);
}
function safeUrl(url){
  try{
    const u=new URL(url);
    if(u.origin!==base)return "[outside preview]";
    const qs=u.searchParams.get("workspace")==="affiliate"?"?workspace=affiliate":"";
    const hash=/^#[a-z][a-z0-9-]{0,33}$/i.test(u.hash)?u.hash:"";
    return base+u.pathname.replace(/[A-Za-z0-9_-]{32,}/g,"[private]")+qs+hash;
  }catch{return "[navigation pending]";}
}
function requestPath(url){
  const u=new URL(url);
  if(u.origin===base)return safeUrl(url).slice(base.length);
  if(u.origin!==project)return null;
  const match=u.pathname.match(/^\/(rest\/v1\/(?:rpc\/)?[\w-]+|auth\/v1\/[\w-]+|storage\/v1\/\w+|functions\/v1\/[\w-]+)/);
  return match?"TEST/"+match[1]:"TEST";
}
function readJson(file,fallback){
  const name=path.join(root,file);
  if(!fs.existsSync(name))return fallback;
  return JSON.parse(fs.readFileSync(name,"utf8"));
}
function writeJson(file,obj){
  const dest=path.join(root,file);
  fs.writeFileSync(dest+".tmp",JSON.stringify(obj,null,2)+"\n");
  fs.renameSync(dest+".tmp",dest);
}
function append(record){
  fs.appendFileSync(path.join(root,"events.jsonl"),JSON.stringify(record)+"\n");
}
function parse(args){
  let only;
  const wanted=[];
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(arg==="--only"||arg.startsWith("--only=")){
      only=(arg==="--only"?args[++i]:arg.slice(7)).split(",").map(Number);
      if(!only.length||only.some(n=>!Number.isInteger(n)||n<1||n>28))throw Error("Specify --only=5,6 or another comma-separated item list.");
    }else if(!arg.startsWith("--"))wanted.push(...arg.split(",").filter(Boolean));
    else if(!["--dry-run","--fail-fast","--debug","--help","--list"].includes(arg))throw Error("Unexpected option. Run with --help.");
  }
  const names=wanted.length?wanted:["all"];
  const selected=[...new Set(names.flatMap(n=>n==="all"?Object.keys(lanes):n==="health-release"?["health.afterRelease"]:n))];
  for(const name of selected)if(!Object.hasOwn(lanes,name)&&name!=="health.afterRelease"&&!roles.some(r=>name==="login:"+r))throw Error("Unknown walkthrough name. Run with --list.");
  return {only,selected:selected.filter(name=>!only||name.startsWith("login:")||
    (lanes[name]||[27]).some(n=>only.includes(n))),debug:args.includes("--debug"),stop:args.includes("--fail-fast")};
}
async function main(){
  const args=process.argv.slice(2);
  if(args.includes("--help")||args.includes("--list")){
    console.log("Usage: node runner.cjs all | lane [lane,...] [--only=5,6] [--fail-fast] [--debug] [--dry-run]");
    console.log("Lanes:",Object.keys(lanes).join(", "),"plus health.afterRelease and login:role");
    console.log("Use BASE or PREVIEW_URL to choose a Netlify preview. --only selects lanes and passes numeric items to cooperating scripts. Related steps may run together.");
    return;
  }
  const {only,selected,debug,stop}=parse(args);
  if(!/^https:\/\/deploy-preview-338--revitalizedacademy\.netlify\.app$/.test(base))throw Error("A Netlify preview for revitalizedacademy is required.");
  if(!selected.length)throw Error("No walkthrough matched.");
  const scriptFor=name=>path.join(__dirname,name.split(".")[0]+".cjs");
  if(args.includes("--dry-run")){
    for(const name of selected)console.log(name,name.startsWith("login:")?"login":fs.existsSync(scriptFor(name))?"ready":"script pending");
    return;
  }
  const accounts=JSON.parse(fs.readFileSync(path.join(__dirname,"accounts.json"),"utf8"));
  secrets=Object.values(accounts).flatMap(a=>[a.email,a.password,encodeURIComponent(a.email),encodeURIComponent(a.password)]).filter(Boolean);
  const preview=new URL(base);
  fs.mkdirSync(path.join(root,"debug"),{recursive:true});
  let ledger=readJson("ledger.json",[]);
  const results=readJson("results.json",{});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:["--disable-dev-shm-usage"]});
  try{
    for(const lane of selected){
      const pages=new Map();
      const result={runId,lane,base,start:time(),state:"running",only:only||null,shots:[],logins:[]};
      const identifier=lane.replace(/[^\w.-]/g,"-");
      results[lane]=result;
      writeJson("results.json",results);
      append({...result,event:"start"});
      console.log("[start]",lane);
      async function login(role){
        if(!roles.includes(role)||!accounts[role]?.email||!accounts[role]?.password)throw Error("Missing TEST account.");
        const member=role.startsWith("member"), advocate=role==="advocate";
        const entry=member?"/member/":advocate?"/portal/?workspace=affiliate":"/portal/";
        const ctx=await browser.newContext({
          viewport:member?{width:430,height:1000}:{width:1480,height:1050},
          locale:"en-US",timezoneId:"UTC",acceptDownloads:true,
          reducedMotion:"reduce",deviceScaleFactor:1
        });
        ctx.setDefaultTimeout(timeout);
        ctx.setDefaultNavigationTimeout(Math.max(timeout,35000));
        // Suppress only the injected Netlify review client and unrelated origins.
        // Preserve the application, its functions and the TEST backend unchanged.
        await ctx.route("**/*",route=>{
          const request=route.request(), url=new URL(request.url());
          if(url.origin===base){
            if(request.resourceType()==="script"&&url.pathname.startsWith("/.netlify/")&&
              !url.pathname.startsWith("/.netlify/functions/"))return route.abort();
            return route.continue();
          }
          return url.origin===project||["blob:","data:"].includes(url.protocol)?route.continue():route.abort();
        });
        const page=await ctx.newPage();
        const state={role,entry,stage:"open",events:[],authenticated:false,signedIn:false};
        pages.set(page,state);
        const record=entry=>{
          state.events.push(entry);
          if(state.events.length>50)state.events.shift();
          if(debug)console.log("[diagnostic]",role,JSON.stringify(entry));
        };
        page.on("crash",()=>record({error:"Chromium renderer stopped",url:safeUrl(page.url())}));
        if(lane==="nutrition")page.on("response",r=>{
          const endpoint=requestPath(r.url());
          if(endpoint?.includes("/rpc/"))record({endpoint,status:r.status()});
        });
        page.on("pageerror",error=>record({error:clean(error.message,230)}));
        page.on("requestfailed",req=>{
          const endpoint=requestPath(req.url());
          if(endpoint)record({method:req.method(),endpoint,error:clean(req.failure()?.errorText,80)});
        });
        page.on("response",response=>{
          const url=new URL(response.url()),method=response.request().method();
          if(url.origin===project&&url.pathname==="/auth/v1/token"&&method==="POST"&&response.ok())state.authenticated=true;
          if(response.status()<400)return;
          const endpoint=requestPath(response.url());
          if(!endpoint)return;
          const row={method,endpoint,status:response.status()};
          record(row);
          if(url.origin===project&&url.pathname.startsWith("/rest/")){
            void response.json().then(data=>{
              if(/^[A-Z0-9]{3,10}$/.test(data?.code))row.code=data.code;
              if(typeof data?.message==="string")row.message=clean(data.message,180);
            }).catch(()=>{});
          }
        });
        await page.goto(base+entry,{waitUntil:"domcontentloaded"});
        const email=page.locator(member?"#email":"#login-email");
        await email.waitFor();
        const trusted=await page.evaluate(({project,origin})=>location.origin===origin&&
          window.RVA_ENV?.supabaseUrl===project&&window.RVA_ENV?.paymentMode==="synthetic"&&window.RVA_ENV?.environment==="staging"&&
          window.RVA_ENV?.appOrigin===origin&&window.RVA_ENV?.projectRef==="ferlxtisjxdvkjkgkqiy",
          {project,origin:preview.origin});
        if(!trusted)throw Error("Sign-in stopped because the loaded preview did not declare the isolated TEST runtime.");
        state.stage="sign-in";
        await email.fill(accounts[role].email);
        await page.locator(member?"#password":"#login-password").fill(accounts[role].password);
        const auth=page.waitForResponse(response=>{
          const url=new URL(response.url());
          return url.origin===project&&url.pathname==="/auth/v1/token"&&response.request().method()==="POST";
        });
        const [response]=await Promise.all([auth,page.locator('#login-form button[type="submit"]').click()]);
        if(!response.ok())throw Error("TEST login failed with HTTP "+response.status()+".");
        if((await response.json()).user?.id!==accounts[role].id)throw Error("Unexpected TEST identity.");
        state.stage="workspace";
        if(member){
          const entered=page.locator("#client-workspace:visible, #account-panel:visible, #status.error:visible").first();
          await entered.waitFor({timeout:12000}).catch(()=>{});
          if(new URL(page.url()).pathname!=="/member/app/"){
            state.directHome=true;
            await page.goto(base+"/member/app/",{waitUntil:"domcontentloaded"});
          }
          await page.locator("#client-workspace").waitFor();
        }else if(advocate){
          await page.locator("#advocate-workspace:not(.hidden)").waitFor();
        }else{
          await page.locator("#portal-view:not(.hidden) #staff-role").waitFor();
          const roleLabel=(await page.locator("#staff-role").innerText()).trim().toLowerCase();
          if(roleLabel!==role)throw Error("Staff dashboard displayed a different role.");
          await page.locator("#portal-view .ra-sidebar-nav button").first().waitFor();
        }
        await page.locator(".rva-dashboard-splash:visible").first().waitFor({state:"hidden",timeout:4000}).catch(()=>{});
        if(new URL(page.url()).origin!==base||!state.authenticated)throw Error("Expected a TEST sign-in and same-preview workspace.");
        state.signedIn=true;
        state.stage="walkthrough";
        const recordLogin={role,entry:base+entry,workspace:safeUrl(page.url()),directHome:!!state.directHome,time:time()};
        result.logins.push(recordLogin);
        append({event:"login",runId,lane,...recordLogin});
        console.log("[signed in]",lane,role);
        return page;
      }
      async function shot(page,name,description){
        const state=pages.get(page);
        if(!state?.signedIn)throw Error("Screenshots require the signed-in walkthrough page.");
        if(!/^(?:0?[1-9]|1\d|2[0-8])-[a-zA-Z0-9_-]+$/.test(name))throw Error("Use item-number and short label for each shot.");
        if(new URL(page.url()).origin!==base)throw Error("Screenshot stopped outside the preview.");
        await page.bringToFront();
        await page.locator(".rva-dashboard-splash:visible").first().waitFor({state:"hidden",timeout:5000});
        await page.waitForTimeout(260);
        if(await page.locator('#login-form:visible,input[type=password]:visible').count())throw Error("Screenshot stopped on a credential form.");
        const file=name+".png";
        // Mask unrelated directory identities in review artifacts only.
        const mask=lane==="reports"?[
          page.locator(".report-list .report-name:visible").filter({hasNotText:/Testgarden|synthetic|fixture|\bQA\b/i}),
          page.locator("#contacts-body .people-directory-name:visible").filter({hasNotText:/Testgarden|synthetic|fixture|\bQA\b/i}),
          page.locator("#contacts-body .people-directory-name > span:visible")
        ]:[];
        if(lane==="calendar")mask.push(page.locator("#account-email-input:visible"));
        else if(lane!=="reports")mask.push(page.getByText(/test-justyn-[a-z0-9]+-[a-f0-9]{18}@example\.invalid/i));
        const bytes=await page.screenshot({type:"png",fullPage:false,timeout:15000,mask,maskColor:"#365749"});
        const row={
          runId,lane,item:parseInt(name,10),name,file,role:state.role,base,
          entry:base+state.entry,url:safeUrl(page.url()),path:clean(description,1500),
          time:time(),viewport:page.viewportSize(),sha256:digest(bytes)
        };
        fs.writeFileSync(path.join(root,file),bytes);
        ledger=ledger.filter(old=>old.name!==name);
        ledger.push(row);
        result.shots.push(name);
        writeJson("ledger.json",ledger);
        writeJson("results.json",results);
        append({event:"shot",...row});
        console.log("[shot]",name);
        return row;
      }
      try{
        if(lane.startsWith("login:"))await login(lane.slice(6));
        else{
          if(!fs.existsSync(scriptFor(lane)))throw Error("Walkthrough script is not available yet.");
          const script=require(scriptFor(lane));
          const walk=lane==="health.afterRelease"?script.afterRelease:script;
          if(typeof walk!=="function")throw Error("Walkthrough entry point missing.");
          await walk({login,shot,base,only,retry:process.env.RVA338_RETRY==="true"});
          if(!result.shots.length)throw Error("No preview screenshots were captured.");
        }
        result.state="passed";
        console.log("[passed]",lane,result.shots.length,"screenshots");
      }catch(error){
        result.state="failed";
        process.exitCode=1;
        const info={runId,lane,error:clean(error.message,900),pages:[]};
        const stack=String(error.stack||"").split("\n").find(line=>line.includes(__dirname+"/")&&line.includes(".cjs:"));
        info.source=stack?.match(/[\w.-]+\.cjs:\d+:\d+/)?.[0];
        result.error=info.error;
        for(const [page,state] of pages){
          const detail={role:state.role,stage:state.stage,url:safeUrl(page.url()),events:state.events};
          info.pages.push(detail);
          if(page.isClosed()||new URL(page.url()).origin!==base)continue;
          try{
            const messages=await page.locator("#login-status:visible,#client-status:visible,#status:visible,.form-status.error:visible,[role=alert]:visible,#session-restore-card:visible").allInnerTexts();
            detail.messages=messages.filter(Boolean).slice(0,5).map(text=>clean(text,220));
            if(state.signedIn&&!await page.locator('#login-form:visible,input[type=password]:visible').count()){
              const file="debug/"+runId+"-"+identifier+"-"+state.role+".png";
              await page.screenshot({path:path.join(root,file),timeout:5000});
              detail.debug=file;
            }
          }catch{}
        }
        result.debug="debug/"+runId+"-"+identifier+".json";
        writeJson(result.debug,info);
        console.error("[failed]",lane,info.source||"",clean(info.error,260),"→",result.debug);
      }finally{
        result.end=time();
        writeJson("results.json",results);
        append({...result,event:"end"});
        for(const page of pages.keys())await page.context().close().catch(()=>{});
      }
      if(stop&&result.state==="failed")break;
    }
  }finally{await browser.close();}
}
if(require.main===module)main().catch(error=>{console.error("[runner]",clean(error.message));process.exitCode=1;});
