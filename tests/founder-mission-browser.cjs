'use strict';
// Playwright component preview. No live API or contact data.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:4176';
const output = process.env.RVA_F6_SCREENSHOTS;
const baseline = '48d0a0d3059b3a5a099b7fbee091875a9bbc12aa';
const panel = '#client-health-mission';
const read = name=>fs.readFileSync(name,'utf8');
const styles = ['portal/portal.css','portal/portal-coaching.css','portal/portal-health-mission.css','css/review-standard.css'];
const font = 'assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2';
const portal = read('portal/index.html');
const dialog = portal.slice(portal.indexOf('<div id="coaching-modal"')).split('\n      </div>')[0]+'</div>';
const html = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1">'+
  styles.map(name=>'<link rel="stylesheet" href="/'+name+'">').join('')+'</head><body>'+dialog+'</body></html>';
const examples = Array.from({length:20},(_,i)=>{
  const day = 10*(Math.floor(i/5)+1);
  return i%5===0 ?
    'By day '+day+', build a steady evening routine. Set aside ten minutes after dinner to walk, then jot down how it felt.\nOn busy days, start with one trip around the block and build from there.' :
    ['','Leave walking shoes by the door.','Invite a friend for a walk.','Finish the walk before sunset.','Write down the route.'][i%5]+
    '\nMake a note of one thing that helped today. Think about how to repeat it tomorrow, even if the schedule changes.';
});

async function run(browser,width,mode) {
  const fallback=mode!=='native';
  // These two lines fit in the initial fallback face on narrow and wide
  // screens respectively. Both wrap again when the bundled font arrives.
  const samples = examples.map((text,i)=>fallback && i%5===0 ?
    'I will walk five minutes each morning.\nI will add a walk after dinner, then set aside time for stretching.\nOn day '+(i*2+10)+', review what helped.' : text);
  const page = await browser.newPage({viewport:{width,height:width===390?844:960},reducedMotion:'reduce'});
  if(fallback) {
    // Keep the sans-serif fallback deterministic while Noto Sans downloads.
    const session=await page.context().newCDPSession(page);
    await session.send('Page.setFontFamilies',{fontFamilies:{sansSerif:'Liberation Sans'}});
  }
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  let releaseFont;
  const gate = new Promise(resolve=>{releaseFont=resolve;});
  await page.route('**/*',async route=>{
    const url = new URL(route.request().url());
    const file = url.pathname.slice(1);
    if(url.origin!==origin)return route.abort();
    if(file==='portal/')return route.fulfill({body:html,contentType:'text/html'});
    if(file===font && fallback) await gate;
    if(file===font || styles.includes(file)) return route.fulfill({path:file});
    return route.abort();
  });
  const shot = async name=>{
    if(!output)return;
    await page.locator(panel).evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    await page.screenshot({path:path.join(output,name+'-'+width+'.png'),animations:'disabled'});
  };
  const dimensions = ()=>page.locator(panel+' textarea').evaluateAll(fields=>fields.map(field=>({
    height:field.clientHeight, overflow:field.scrollHeight-field.clientHeight, value:field.value
  })));
  const fit = async ()=>{
    const sizes=await dimensions();
    assert.equal(sizes.length,20);
    assert.ok(sizes.every(f=>f.overflow<=1),'A mission field needs internal scrolling');
    assert.ok(await page.locator(panel).evaluate(el=>el.scrollWidth<=el.clientWidth));
    return sizes;
  };
  try {
    await page.goto(origin+'/portal/',{waitUntil:'domcontentloaded'});
    if(fallback){
      // Emulate an engine that lacks field-sizing. Exercise the real fallback.
      await page.addStyleTag({content:panel+' textarea{field-sizing:fixed}'});
    }
    await page.evaluate(fallback=>{
      if(fallback){
        const supports=CSS.supports.bind(CSS);
        CSS.supports=(...args)=>args[0]==='field-sizing'?false:supports(...args);
      }
      const modal=document.querySelector('#coaching-modal');
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden','false');
      let saved={can_manage:true,can_edit_start:true,milestones:[]};
      window.RA_PORTAL={authClient:{async rpc(name,args){
        if(args.p_contact_id!=='synthetic') throw Error('Unknown contact');
        if(name==='set_client_health_mission') saved={...saved,starts_on:args.p_starts_on,
          milestones:args.p_milestones.map(row=>({...row,can_edit:true,habits:row.habits.map(title=>({title}))}))};
        else if(name!=='get_client_health_mission')throw Error('Unexpected RPC');
        return {data:structuredClone(saved)};
      }}};
    },fallback);
    const file='portal/portal-health-mission.js';
    await page.addScriptTag({content:mode==='before'?execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'}):read(file)});
    const open=async()=>{
      await page.evaluate(()=>document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contactId:'synthetic'}})));
      await page.locator(panel+' summary').click();
      await page.locator(panel+' textarea').last().waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    };
    await open();
    if(!fallback) await page.evaluate(()=>document.fonts.ready);
    await page.locator('#client-health-mission-start').fill('2030-01-10');
    const empty=await fit();
    if(!fallback) {
      await shot('empty');
      const target=page.locator(panel+' textarea').first();
      await target.fill(samples[0].split('\n')[0]);
      await target.press('End');
      await target.press('Enter');
      await page.keyboard.insertText(samples[0].split('\n')[1]);
      assert.ok((await fit())[0].height>empty[0].height);
    }
    await page.locator(panel+' textarea').evaluateAll((fields,values)=>fields.forEach((field,index)=>{
      field.value=values[index];
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }),samples);
    const expanded=await fit();
    assert.ok(expanded.every((size,i)=>size.height>empty[i].height));
    if(fallback){
      assert.equal(await page.evaluate(()=>document.fonts.status),'loading');
      releaseFont();
      await page.evaluate(()=>document.fonts.ready);
      const loaded = await dimensions();
      const clipped = loaded.filter(row=>row.overflow>1).length;
      console.log(width,mode,'fields clipped after font load',clipped);
      await shot('font-'+mode);
      if(mode==='before') return;
      assert.equal(clipped,0);
    } else await shot('expanded');
    await page.locator(panel+' form').evaluate(form=>form.requestSubmit());
    await page.getByText('Health Mission saved.').waitFor();
    await page.evaluate(()=>document.dispatchEvent(new Event('ra:contact-closed')));
    await open();
    assert.deepEqual((await fit()).map(row=>row.value),samples);
    await page.setViewportSize({width:width===390?1440:390,height:900});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const resized = await fit();
    await page.locator(panel+' textarea').first().fill('Walk outside');
    assert.ok((await fit())[0].height < resized[0].height);
    assert.deepEqual(errors,[]);
    console.log(width,mode,'20 fields grew, saved, reopened and reflowed. Target shrank on deletion.');
  } finally { releaseFont(); await page.close(); }
}

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium'});
  try {
    for(const width of [390,1440]) for(const mode of output?['before','native','after']:['native','after']) {
      await run(browser,width,mode);
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
