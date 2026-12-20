'use strict';
// Collect public preview evidence only. No credentials, API calls, database or simulated sign-ins.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const { chromium } = require('playwright-core');
const { REVIEW_NUMBER: review, EXPECTED_COMMIT: head } = process.env;
const staging = 'bvooallokgfktssadsrv';
const test = 'ferlxtisjxdvkjkgkqiy';
const heads = {
  387:'7b63404c42ca3ff0c71d8027e6458f17a3e250ac',
  388:'731af3ef71394be84ed67ab290828ae015db7f6c',
  389:'5c9e74c2b2c214e5c33f21e50f40cd6d7b69a04c',
  390:'15ab4f0a0f8f4f14df25d9b958f638909ef2c9a6',
  391:'8b8002d1a5d78ad83dd85e3ccc41572ce6ac870e',
  396:'aef8953b6c29edacccfe2fe676346a72c0ce7796',
  410:'6f312249253e073b5610c3b880330a66861bccc4',
};
const csv = '/previews/wins-import/';
const sdk = '/member/navigation/supabase-2.120.1';
const sdkPage = '/previews/isolated-sdk/';
const progress = '/member/progress/progress.js';
const standard = '/css/review-standard.css';
const logo = '/assets/images/revitalized-logo-dark-approved-v69.png';
const enrollment = ['/justyn-preview-build.json','/member/onboarding/','/member/app/','/portal/',
  '/member/onboarding/onboarding.css',standard,logo];
const calendar = ['/member/app/','/member/habits/','/member/nutrition/','/member/nutrition/summary/',
  '/member/challenges/','/member/program-library/','/member/navigation/local-day.js'];
const paths = {
  387:[csv,csv+'preview.mjs',csv+'import.mjs',csv+'preview.css'],
  388:['/portal/','/member/app/','/member/program-library/',standard,'/member/navigation/member-dock.css','/member/navigation/member-dock.js'],
  389:['/mobile-proof.json','/portal/',...calendar,'/member/events/','/member/community/','/member/courses/','/previews/paid-mission/'],
  390:[sdk+'.js',sdk+'.LICENSE.txt','/member/roadmap/'],
  391:calendar,
  396:['/advocate-leads-build.json','/portal/','/portal/portal-people-directory.js','/portal/portal-team-calendar.js','/portal/portal-advocate-assignment.js'],
  410:enrollment,
};
const git = (...args) => execFileSync('git',args,{stdio:['ignore','pipe','ignore'],timeout:45000,maxBuffer:6000000});
const hash = data => createHash('sha256').update(data).digest('hex');
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const reports = {};
function save() {
  fs.writeFileSync('audit-proof/report.json', JSON.stringify(reports,null,2));
}
async function read(origin,path) {
  try {
    const r = await fetch(origin+path,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(10000)});
    const body = Buffer.from(await r.arrayBuffer());
    const html = /text\/html/i.test(r.headers.get('content-type')||'');
    return {status:r.status,html,body};
  } catch(e) {
    const code = e.cause?.code;
    return {status:e.name==='TimeoutError'?'timeout':/^[A-Z_0-9]+$/.test(code||'')?code:'fetch error'};
  }
}
function matchesSource(sha,path,file) {
  if(file.status!==200) return false;
  try { return git('show',sha+':'+path.slice(1)+(path.endsWith('/')?'index.html':'')).equals(file.body); }
  catch { return false; }
}
function receipt(file) {
  try {return JSON.parse(file.body);} catch {return {};}
}
async function inspect(n,browser) {
  const sha=heads[n], origin='https://deploy-preview-'+n+'--revitalizedacademy.netlify.app';
  const result=reports[n]={sha,origin,signedIn:false,paths:{}};
  const repo='https://github.com/eaglevisiondigital/revitalizedacademy.git';
  const ref='refs/pull/'+n+'/head';
  const current=git('ls-remote',repo,ref).toString().split(/\s/)[0];
  if(current!==sha) {
    result.error='head missing or moved';
    return;
  }
  if(n!==review) git('fetch','--no-tags','--depth=1','--no-write-fetch-head',repo,ref);
  git('cat-file','-e',sha+'^{commit}');
  if(n===review) {
    for(let attempt=0;attempt<36;attempt++) {
      if(receipt(await read(origin,enrollment[0])).commit===sha) break;
      await delay(4000);
    }
  }
  const files = new Map();
  await Promise.all(paths[n].map(async path=>{
    const file=await read(origin,path);
    files.set(path,file);
    const info=result.paths[path]={status:file.status};
    if(file.status!==200) return;
    info.html=file.html;
    info.matchesSource=matchesSource(sha,path,file);
    if(path.startsWith(sdk)) {
      info.integrity=!file.html && (path.endsWith('.js')
        ? createHash('sha384').update(file.body).digest('base64')==='FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7'
        : hash(file.body)==='334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936');
    }
  }));
  const marker=receipt(files.get(paths[n][0]));
  const config=await read(origin,'/runtime-config.js');
  const refs=[...new Set([marker?.projectRef,marker?.project,
    ...Array.from(config.body?.toString().matchAll(/https:\/\/([a-z]{20})\.supabase\.co/g)||[],m=>m[1])].filter(Boolean))];
  result.target=refs.length===1 && [staging,test].includes(refs[0])?refs[0]:refs.length?'other or mixed':'unverified';
  result.commitReceipt=marker?.commit===sha;
  if(n==='389') result.calendarReceipt=marker?.calendarSource===heads[391];
  if(n===review) {
    result.css={};
    for(const path of [standard,'/member/onboarding/onboarding.css']) {
      result.css[path]=[...new Set(files.get(path).body?.toString().toUpperCase()
        .match(/#(?:0B5136|073D27|F7F3E9|B29349)\b/g)||[])];
    }
  }
  const staged=n===review && result.commitReceipt && result.target===staging;
  if(staged) {
    const home=files.get('/member/app/');
    if(home.status===200 && home.html && home.body.includes('id="client-workspace"')){
      const html=home.body.toString();
      result.homeMarkup={
        roadmap:/roadmap/i.test(html),score:/score/i.test(html),
        mealPlan:/meal[ -]?plan/i.test(html),targets:/targets?/i.test(html)
      };
    }
    const js=files.get(progress);
    result.bristolPickerInScript=js.status===200 && !js.html
      ? ['function bristolPicker(', 'bristolPicker(document)', 'bristol_stool_type', 'bristolTypes.forEach']
        .every(token=>js.body.includes(token)) : null;
    result.progressIncludesScript=files.get('/member/progress/').body?.includes(progress);
    const sdkTag=git('show',heads[390]+':member/roadmap/index.html').toString()
      .split('\n').find(line=>line.includes(sdk+'.js')).trim();
    result.sdkTagMatches=files.get(sdkPage).body?.includes(sdkTag);
    result.sdkVerified=[sdk+'.js',sdk+'.LICENSE.txt'].every(p=>result.paths[p].integrity);
    if(result.sdkVerified && result.sdkTagMatches && files.get(sdkPage).status===200 && files.get(sdkPage).body.includes(sdk+'.js')) {
      await browse(browser,result,files,390,checkSdk);
    }
  }
  // Netlify can add a preview toolbar to HTML. Load only the three exact
  // source assets and reject all other script URLs, writes and SDK calls.
  if((n==='387' && result.target===staging || staged) && files.get(csv).html &&
      paths[387].slice(1).every(p=>matchesSource(heads[387],p,files.get(p)))) {
    await browse(browser,result,files,390,reviewCSV);
  }
  if(staged) {
    try { result.cleanup=await require('./audit-cleanup-hosted.cjs')(browser,origin); }
    catch(e) { result.cleanup={error:e.name, signedIn:false}; }
    try { result.navigation=await require('./audit-navigation-hosted.cjs')(browser,origin); }
    catch(e) { result.navigation={error:e.name, signedIn:false}; }
    try { result.integratedNavigation=await require('./audit-navigation-hosted.cjs')(browser,origin,true); }
    catch(e) { result.integratedNavigation={error:e.name, signedIn:false}; }
    try { result.intake=await require('./audit-intake-render.cjs')(browser,origin); }
    catch(e) { result.intake={error:e.name, signedIn:false}; }
  }
  const nav=n==='388' && result.paths[standard].matchesSource && result.paths['/member/navigation/member-dock.css'].matchesSource;
  const brand=n===review && result.commitReceipt && result.paths[logo].matchesSource && result.paths[standard].matchesSource;
  if((nav && result.target===staging) || (brand && staged)) {
    for(const width of [1440,390]) await browse(browser,result,files,width,nav?navigation:branding);
  }
}

// Each visible page is fetched again from the same preview. Fail closed on a changed
// response, redirect, unexpected resource, service worker, socket or non-GET attempt.
async function browse(browser,result,files,width,run) {
  const context=await browser.newContext({viewport:{width,height:width===390?844:900},serviceWorkers:'block'});
  const evidence={check:run.name,width,blockedDataRequests:0};
  (result.browser??=[]).push(evidence);
  const importer=run===reviewCSV;
  await context.routeWebSocket('**/*',socket=>{evidence.blockedDataRequests++;return socket.close();});
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(req.method()!=='GET' || ['xhr','fetch','eventsource','ping'].includes(req.resourceType())) {
      evidence.blockedDataRequests++;
      return route.abort();
    }
    if(url.origin!==result.origin || url.search && (importer || run===checkSdk)) return route.abort();
    if(importer && !paths[387].includes(p)) return route.abort();
    if(run===checkSdk && ![sdkPage,sdk+'.js'].includes(p)) return route.abort();
    const expected=files.get(p);
    const asset=/^\/(?:assets|css|member|portal)\/[\w.\/-]+\.(?:css|png|webp|jpg|svg|woff2?)$/.test(p);
    if(!(expected?.status===200 || (!importer && asset))) return route.abort();
    if(!importer && run!==checkSdk && req.resourceType()==='script') return route.abort();
    try {
      const response=await route.fetch({maxRedirects:0,timeout:9000});
      if(response.status()!==200 || (expected && !expected.body.equals(await response.body()))) return route.abort();
      return await route.fulfill({response});
    } catch { return route.abort().catch(()=>{}); }
  });
  try {
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    await run(page,result.origin,evidence);
  } catch(e) {
    evidence.error=e.name==='TimeoutError'?'browser timeout':'browser check incomplete';
  } finally {await context.close();}
}
async function checkSdk(page,origin,e) {
  await page.goto(origin+sdkPage);
  e.sdkAvailable=await page.evaluate(()=>typeof window.supabase?.createClient==='function');
}
async function reviewCSV(page,origin,e) {
  const upload=body=>page.locator('#file').setInputFiles({name:'wins.csv',mimeType:'text/csv',buffer:Buffer.from(body)});
  await page.goto(origin+csv);
  await upload('post_id,body,other\n1,I walked today.,yes');
  await page.getByText(/Use the header post_id,body,permission/).waitFor();
  e.missingColumnRejected=true;
  const batch='post_id,body,permission\n1,I walked today.,yes\n1,I walked today.,yes\n2,No permission.,no\n3,https://example.invalid,yes';
  await upload(batch);
  await page.locator('#review').waitFor();
  const reasons=await page.locator('#rows p').allTextContents();
  e.eligible=await page.locator('#rows input').count();
  e.duplicate=reasons.some(v=>v.includes('Duplicate ID'));
  e.noPermission=reasons.some(v=>v.includes('Permission missing'));
  e.linkHeld=reasons.some(v=>v.includes('markup or links'));
  if(e.eligible!==1 || !e.duplicate || !e.noPermission || !e.linkHeld) return;
  await page.locator('#rows input').check();
  e.requiresConfirmation=await page.locator('#import').isDisabled();
  await page.locator('#permission').check();
  await page.locator('#import').click();
  e.inMemory=await page.locator('#feed article').count();
  await upload(batch);
  await page.locator('#review').waitFor();
  e.eligibleOnReplay=await page.locator('#rows input').count();
  e.storedKeys=await page.evaluate(()=>localStorage.length+sessionStorage.length);
  await page.reload();
  e.afterReload=await page.locator('#feed article').count();
}
async function capture(page,origin,path,e,label) {
  const response=await page.goto(origin+path,{waitUntil:'load',timeout:20000});
  if(response?.status()!==200 || page.url()!==origin+path) return false;
  e[label]=await page.evaluate(()=>{
    const header=document.querySelector('header,.office-topbar');
    const image=document.querySelector('img[src="/assets/images/revitalized-logo-dark-approved-v69.png"]');
    const gradient=getComputedStyle(document.body).backgroundImage;
    return {
      gradient:gradient.startsWith('linear-gradient(')?gradient.match(/rgb\(\d+, \d+, \d+\)/g):null,
      header:header?getComputedStyle(header).backgroundColor:null,
      logoVisible:!!(image?.naturalWidth && image.getClientRects().length),
      overflow:document.documentElement.scrollWidth>innerWidth,
    };
  });
  await page.screenshot({path:'audit-proof/'+label+'-'+e.width+'.png'});
  return true;
}
async function branding(page,origin,e) {
  if(await capture(page,origin,'/member/onboarding/',e,'enrollment')) {
    e.reference='docs/engineering/portal-login-header/member-'+e.width+'.png';
    const images=[e.reference,'audit-proof/enrollment-'+e.width+'.png'];
    const comparison=await page.context().newPage();
    const {width,height}=page.viewportSize();
    await comparison.setViewportSize({width:width*2+12,height:height+48});
    await comparison.setContent('<style>body{margin:0;display:flex;gap:12px;background:#073D27;color:#F7F3E9;font:bold 18px/48px sans-serif;text-align:center}img{display:block}</style>'+
      images.map((file,i)=>'<div>'+(i?'Enrollment Center preview':'Member sign-in reference')+
        '<img src="data:image/png;base64,'+fs.readFileSync(file).toString('base64')+'"></div>').join(''));
    await comparison.screenshot({path:'audit-proof/comparison-'+e.width+'.png'});
    await comparison.close();
  }
  await capture(page,origin,'/member/app/',e,'home-signed-out');
}
async function menu(page,selector) {
  const icon=page.locator(selector).first();
  if(!await icon.isVisible()) return {visible:false};
  return icon.evaluate(el=>{
    const rgb=s=>s.match(/\d+/g)?.slice(0,3).map(Number);
    const luminance=s=>rgb(s).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
      .reduce((v,c,i)=>v+c*[0.2126,0.7152,0.0722][i],0);
    const stroke=getComputedStyle(el).stroke;
    const bg=getComputedStyle(el).backgroundColor;
    const background=bg==='rgba(0, 0, 0, 0)'?getComputedStyle(el.parentElement).backgroundColor:bg;
    if(!/^rgb\(/.test(stroke)||!/^rgb\(/.test(background))return {visible:true,contrast:null};
    const a=luminance(stroke),b=luminance(background);
    return {visible:true,stroke,background,contrast:+((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)).toFixed(2)};
  });
}
async function navigation(page,origin,e) {
  if(await capture(page,origin,'/portal/',e,'portal')) e.portalMenu=await menu(page,'.menu-toggle svg');
  if(!await capture(page,origin,'/member/app/',e,'member')) return;
  e.memberMenu=await menu(page,'nav [aria-label="More"] svg');
  const link=page.getByRole('link',{name:'My Program',exact:true});
  e.programVisible=await link.first().isVisible();
  if(e.programVisible && await link.first().getAttribute('href')==='/member/program-library/') {
    await link.first().click();
    e.programOpened=page.url()===origin+'/member/program-library/' && await page.locator('#library-title').isVisible();
  }
}
async function main() {
  if(!/^[1-9]\d{2,5}$/.test(review) || +review<=410 || !/^[a-f0-9]{40}$/.test(head) ||
     git('rev-parse','HEAD').toString().trim()!==head) throw Error();
  heads[review]=head;
  paths[review]=[...enrollment,...paths[387],sdkPage,sdk+'.js',sdk+'.LICENSE.txt',
    '/member/progress/',progress,'/member/intake/','/member/courses/','/member/courses/lesson/','/member/courses/lesson/lesson.js',
    '/portal/portal-dashboard-switcher.js','/portal/portal-nutrition-review.js','/portal/portal-starting-score.js',
    '/member/app/dashboard-view.js','/member/onboarding/onboarding.js'];
  fs.mkdirSync('audit-proof',{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.RVA_CHROMIUM_EXECUTABLE});
  try {
    for(const n of Object.keys(heads)) {
      try {await inspect(n,browser);}
      catch { reports[n].error='revision or static resource check failed'; }
      save();
      const {paths:checks,...summary}=reports[n];
      console.log(JSON.stringify({pr:n,...summary,
        paths:Object.fromEntries(Object.entries(checks).map(([p,x])=>[p,[x.status,x.integrity??x.matchesSource]]))}));
    }
  } finally {await browser.close();}
}
main().catch(()=>{console.error('Hosted evidence collection failed. No acceptance inferred.');process.exitCode=1;});
