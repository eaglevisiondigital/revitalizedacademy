'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');

// The caller verifies the preview commit and staging ref before opening this
// page. Only the static enrollment shell and checked intake assets may load.
// Playwright supplies the SDK responses in memory. The bytes compared here
// describe a browser payload, not a database read or authenticated session.
module.exports = async function(browser,origin) {
  assert.match(origin,/^(?:https:\/\/deploy-preview-411--revitalizedacademy\.netlify\.app|http:\/\/127\.0\.0\.1:\d+)$/);
  const root = '/member/intake/';
  const scripts = ['questions.js','health-questions.js','health-guide.js','intake.js'];
  const legacy = {health92:'1',health123:'1',discovery62:'1'};
  const bytes = value=>Buffer.from(JSON.stringify(value));
  const evidence = {
    url:origin+root, method:'Chromium with simulated SDK, no login or database', signedIn:false,
    scripts:{}, clicked:['Edit saved answers','Go to profile page','Save progress']
  };
  for (const edition of [1,2]) {
    const context=await browser.newContext({serviceWorkers:'block'});
    try {
      const loaded=new Set();
      const page=await context.newPage();
      page.setDefaultTimeout(8000);
      await context.route('**/*',async route=>{
        const req=route.request(), url=new URL(req.url());
        const name=url.pathname.slice(root.length);
        if (req.method()!=='GET'||url.origin!==origin||!url.pathname.startsWith(root)||
            !(scripts.includes(name)||name==='intake.css'||(name==='' && req.isNavigationRequest()))) return route.abort();
        const response=await route.fetch({maxRedirects:0});
        if (response.status()!==200) return route.abort();
        if(scripts.includes(name)) {
          const source=await response.body();
          if (!source.equals(readFileSync(join(__dirname,'../member/intake',name)))) return route.abort();
          evidence.scripts[name]=createHash('sha256').update(source).digest('hex');
          loaded.add(name);
        }
        return route.fulfill({response});
      });
      await page.addInitScript(({edition,answers})=>{
        const files={select:()=>files,eq:()=>files,order:()=>files,limit:async()=>({data:[]})};
        window.RVA_ENV={};
        window.supabase={createClient:()=>({
          auth:{onAuthStateChange(){},getUser:async()=>({data:{user:{id:'simulation'}}})},
          from:()=>files,rpc:async(name,{op,payload})=>{
            if(name!=='review_member_profile') throw Error('Unexpected SDK request');
            if(op==='read') return {data:{answers,carried:{},source:null,revision:edition===1?7:0,mk4_edition:edition}};
            if(op!=='save') throw Error('Unexpected SDK operation');
            window.simulatedSave=structuredClone(payload);
            return {data:{...payload,revision:payload.revision+1}};
          }
        })};
      },{edition,answers:edition===1?legacy:{}});
      const response=await page.goto(evidence.url);
      assert.equal(response.status(),200);
      assert.deepEqual([...loaded].sort(),[...scripts].sort(),'Expected byte-identical intake scripts');
      if(edition===1) await page.getByRole('button',{name:'Edit saved answers'}).click();
      const jump=page.getByRole('combobox',{name:'Go to profile page'});
      await jump.waitFor();
      const questions=[];
      // Visit the actual rendered pages and read their displayed labels and controls.
      for(const option of await jump.locator('option').allTextContents()){
        if (!/Diagnostic|Discovery/.test(option)) continue;
        await jump.selectOption({label:option});
        questions.push(...await page.locator('form label [name]').evaluateAll(fields=>fields
          .filter(f=>/^(health(92|9[4-9]|10[01]|123)|discovery62)$/.test(f.name))
          .map(f=>({id:f.name,label:f.closest('label').firstChild.textContent,value:f.value}))));
      }
      const selected=questions.filter(q=>Object.hasOwn(legacy,q.id));
      assert.deepEqual(selected.map(q=>q.id),Object.keys(legacy));
      const labels=selected.map(q=>q.label);
      if (edition===1) {
        assert.match(labels[0],/Do you have the consistency/);
        assert.match(labels[1],/1= Easily relaxed/);
        assert.match(labels[2],/\(1-10\)$/);
        assert.deepEqual(selected.map(q=>q.value),['1','1','1']);
        await page.getByRole('button',{name:'Save progress'}).click();
        const saved=await page.evaluate(()=>window.simulatedSave);
        assert.equal(saved.mk4_edition,1);
        const before=bytes(legacy),after=bytes(saved.answers);
        assert(before.equals(after));
        evidence.legacy={labels,before:before.length,after:after.length,simulatedPayloadEqual:true};
      } else {
        assert.match(labels[0],/Are your bowel movements consistent in quality and frequency/);
        assert.match(labels[1],/1= Very hard to relax/);
        assert.match(labels[2],/1= Almost zero confidence/);
        const group=questions.filter(q=>!Object.hasOwn(legacy,q.id));
        const order=group.map(q=>Number(q.id.slice(6)));
        assert.deepEqual(order,[94,95,97,96,98,99,100,101]);
        assert(group.every(q=>q.label.endsWith('?')));
        evidence.revised={labels,order,questionCount:group.length};
      }
    } finally {await context.close();}
  }
  return evidence;
};
