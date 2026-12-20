'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const source=require('../scripts/staging/audit-navigation/source.json');

module.exports=async function(browser,origin,current=false){
  assert.match(origin,/^(?:https:\/\/deploy-preview-411--revitalizedacademy\.netlify\.app|http:\/\/127\.0\.0\.1:\d+)$/);
  const root=current?'/previews/navigation/':'/previews/navigation-388/';
  const assets=current?Object.fromEntries(Object.keys(source.files).map(file=>[
    file,{hunks:[],sha256:createHash('sha256').update(fs.readFileSync(require('node:path').join(__dirname,'..',file))).digest('hex')}
  ])):source.files;
  const report={head:current?process.env.EXPECTED_COMMIT:source.head,url:origin+root,method:'Static controls, real signed-out program route',signedIn:false,views:[]};
  for(const width of (current?[1440,390,320]:[1440,390])){
    const context=await browser.newContext({viewport:{width,height:width===390?844:900},serviceWorkers:'block'});
    const checked=new Set();
    const trace={width,phase:'open preview',signedIn:false};
    try {
      await context.route('**/*',async route=>{
        const request=route.request(),url=new URL(request.url());
        if(request.method()!=='GET'||url.origin!==origin||['fetch','xhr'].includes(request.resourceType())) return route.abort();
        const path=url.pathname;
        const file=path.startsWith(root)?path.slice(root.length):path.slice(1);
        const expected=assets[file];
        if(!expected || (expected.hunks.length && !path.startsWith(root))) return route.continue();
        const response=await route.fetch({maxRedirects:0});
        if(response.status()!==200||createHash('sha256').update(await response.body()).digest('hex')!==expected.sha256) return route.abort();
        checked.add(file);
        return route.fulfill({response});
      });
      const page=await context.newPage();
      page.on('pageerror',error=>{trace.scriptError=error.name;});
      page.setDefaultTimeout(15000);
      const opened=await page.goto(report.url);
      assert.equal(opened.status(),200);
      await page.evaluate(()=>document.fonts.ready);
      const view=await page.evaluate(()=>{
        function icon(selector){
          const svg=document.querySelector(selector),style=getComputedStyle(svg);
          if(!svg.getClientRects().length)return {visible:false};
          const fg=style.stroke,bg=selector.includes('menu-toggle')?getComputedStyle(svg.parentElement).backgroundColor:style.backgroundColor;
          const luminance=rgb=>rgb.match(/\d+/g).slice(0,3).reduce((sum,channel,i)=>{
            const c=Number(channel)/255;
            return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
          },0);
          const a=luminance(fg),b=luminance(bg);
          return {visible:true,stroke:fg,background:bg,ratio:+((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2)};
        }
        const program=document.querySelector('.dock > a:nth-child(4)');
        const tabs=Array.from(document.querySelectorAll('.dock > a'));
        const labelsFit=tabs.every(tab=>tab.scrollWidth<=tab.clientWidth+1) &&
          document.querySelector('.dock').getBoundingClientRect().right<=innerWidth+1;
        return {width:innerWidth,labelsFit,portal:icon('.menu-toggle svg'),more:icon('.dock button svg'),fourth:program.textContent,
          link:program.getAttribute('href'),fits:program.scrollWidth<=program.clientWidth+1};
      });
      trace.phase='measure icons';
      Object.assign(trace,view);
      assert.equal(view.portal.visible,width<=390);
      for(const item of [view.portal,view.more].filter(item=>item.visible)){
        assert.deepEqual([item.stroke,item.background].sort(),['rgb(247, 243, 233)','rgb(7, 61, 39)']);
        assert(item.ratio>7);
      }
      assert(view.more.visible && view.fits);
      if(current)assert(view.labelsFit);
      assert.equal(view.fourth,'My Program');
      assert.equal(view.link,'/member/program-library/');
      await page.screenshot({path:'audit-proof/'+(current?'navigation-411-':'navigation-388-')+width+'.png'});
      trace.phase='select My Program';
      const program=page.getByRole('link',{name:'My Program',exact:true});
      await program.focus();
      const [destination]=await Promise.all([
        page.waitForResponse(r=>r.request().isNavigationRequest()&&r.url()===origin+view.link),
        program.press('Enter')
      ]);
      assert.equal(destination.status(),200);
      trace.phase='verify sign-in gate';
      await page.waitForLoadState('domcontentloaded');
      trace.status=destination.status();
      trace.correctRoute=page.url()===origin+view.link;
      assert(trace.correctRoute);
      const status=page.locator('#client-section-status');
      await status.filter({hasText:/Sign in through your account|unavailable|could not be loaded/})
        .waitFor({state:'visible'}).catch(()=>{});
      trace.gate=await status.innerText();
      trace.sdk=await page.evaluate(()=>typeof window.supabase?.createClient==='function');
      assert(trace.sdk);
      assert(await page.locator('#client-section-access').isVisible());
      assert.equal(await page.locator('#client-section-title').innerText(),'My Program');
      assert.equal(trace.gate,'Sign in through your account to continue.');
      assert(await page.locator('#client-section-workspace').isHidden());
      assert.deepEqual([...checked].sort(),Object.keys(assets).sort());
      await page.screenshot({path:'audit-proof/'+(current?'program-gate-411-':'program-gate-388-')+width+'.png'});
      view.route={gate:trace.gate,url:page.url(),status:destination.status(),heading:await page.locator('#client-section-title').innerText(),
        signInRequired:true,matchingAssets:[...checked].sort()};
      report.views.push(view);
    } catch(error) {
      report.views.push({...trace,error:error.name,matchingAssets:[...checked].sort()});
    } finally {await context.close();}
  }
  return report;
};
