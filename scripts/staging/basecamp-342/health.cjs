'use strict';
const assert=require('node:assert/strict');

// Use only on the signed-in synthetic member in this hosted TEST build.
module.exports=async function walkHealth(page, shot, options={}) {
  const base=new URL(page.url()).origin;
  assert.match(base,/^https:\/\/(?:deploy-preview-[0-9]+|[0-9a-f]{24})--revitalizedacademy\.netlify\.app$/);
  await page.goto(base+'/member/app/',{waitUntil:'domcontentloaded'});
  const heading='#score-guidance [data-health-questions]';
  const center=locator=>locator.evaluate(el=>el.scrollIntoView({block:'center'}));
  const snap=async(name,route,locator)=>{
    await center(page.locator(locator).first());
    await shot(page,'04-'+name,route);
  };
  await page.locator(heading).waitFor({timeout:30000});
  await page.locator('.rva-dashboard-splash').waitFor({state:'hidden',timeout:5000}).catch(()=>{});
  const initial=await page.locator('#health-score').textContent();
  await snap('questions','Member Home → Health Score → Answer the questions needed for your Health Score. The issued starting score stays visible if one is available.','#dashboard-overview');
  await page.locator(heading).click();
  await page.waitForURL(base+'/member/intake/?health-score');
  let pages=0, reloadedRoadmap=false,reloadedIntake=false;
  const collected={roadmap:[],intake:[]};
  while(pages++<160) {
    await page.locator('#profile form [name],#health-answers-complete').first().waitFor({timeout:20000});
    if(await page.locator('#health-answers-complete').count())break;
    const form=page.locator('#profile form');
    const road=await form.evaluate(f=>f.hasAttribute('data-roadmap'));
    const phase=road?'roadmap':'intake';
    const keys=await form.evaluate(f=>[...new Set(Array.from(f.querySelectorAll('[name]'),n=>n.name))]);
    for(const k of keys){
      assert(!collected[phase].includes(k),'Unexpected repeated question '+k);
      collected[phase].push(k);
      if(!road)assert(!k.startsWith('lead'),'Prospect question');
    }
    if(options.expect338!==false) {
      for(const k of ['assessment_for','primary_goals','ninety_day_goal','most_concerning_symptoms','bowel_movement_frequency','health3','health93'])assert(!keys.includes(k),'Repeated history '+k);
    }
    console.log('[health]',phase,pages,keys[0],keys.at(-1));
    if(pages===1) await snap('roadmap','Health Score questions → Vitality Roadmap → consent and disclaimer. Questions with answer history have been omitted.','h1');
    await form.evaluate(f=>{
      const rows=f.hasAttribute('data-roadmap')?[...f.querySelectorAll('fieldset')]:[...f.querySelectorAll('label')];
      for(const row of rows) {
        const c=row.querySelector('[name]');
        if(!c)continue;
        if(c.type==='checkbox'||c.type==='radio'){
          if(c.name==='hydration_symptoms')row.querySelector('[value="Dry mouth"]').click();
          else if(c.name==='primary_goals')for(const goal of ['Energy','Sleep','Mobility'])row.querySelector('[value="'+goal+'"]').click();
          else (row.querySelector('[value="None of these"]')||row.querySelector('[value="No"]')||c).click();
        } else {
          if(c.tagName==='SELECT')c.value=c.options[c.name.startsWith('rating')||c.options[1].value==='1'?7:1]?.value||c.options[1].value;
          else c.value=({height:'172 cm',weight:'73 kg',basic1:'October 15, 1984',basic2:'Taylor Testgarden',basic3:'101 Test Garden Way',basic4:'Taylor Testgarden',discovery1:'TEST',ninety_day_goal:'Build a walking habit',most_concerning_symptoms:'Afternoon tiredness'})[c.name]||'N/A';
          c.dispatchEvent(new Event('input',{bubbles:true})); c.dispatchEvent(new Event('change',{bubbles:true}));
        }
      }
      if(!f.reportValidity())throw Error('Invalid controls: '+[...f.querySelectorAll(':invalid')].map(x=>x.name).join(', '));
    });
    if(keys.includes('hydration_dry_mouth_frequency'))await snap('followup','Vitality Roadmap → Cellular Hydration → Dry mouth → unanswered frequency, disruption and duration appear after the selection.','form h2');
    if(!road&&!reloadedIntake)await snap('intake','Health Score questions → intake → Basic Info. Saved Roadmap answers stay in place while the remaining intake questions open.','form h2');
    if(keys.includes('health2')&&!keys.includes('health3'))await snap('matched','Health Diagnostic → the saved answer to question 3 is already on file. Questions 2 and 4 are shown.','[name="health2"]');
    if(keys.includes('health133'))await snap('final-input','Health Diagnostic → final unanswered question 133 → Finish profile.','[name="health133"]');
    const submit=form.locator('nav button:last-child');
    const previous=await form.locator('[name]').first().elementHandle();
    await submit.click();
    await page.waitForFunction(control=>!control.isConnected||document.querySelector('main > [role=status]')?.innerText.includes('could not complete'),previous,{timeout:20000});
    if((road&&!reloadedRoadmap)||(!road&&!reloadedIntake)) {
      if(road)reloadedRoadmap=true;else reloadedIntake=true;
      await page.reload({waitUntil:'domcontentloaded'});
      await page.locator('#profile form [name],#health-answers-complete').first().waitFor({timeout:20000});
      if(await page.locator('form [name]').count()){
        assert(!keys.includes(await page.locator('form [name]').first().getAttribute('name')));
        await snap(phase+'-resume',road?'Save and continue → reload → first remaining Roadmap question. Saved answers are absent.':'Save and continue → reload → first remaining intake question. Saved answers are absent.','form h2');
      }
    }
  }
  await page.locator('#health-answers-complete').waitFor();
  await snap('complete','All questions answered → no new score was calculated.','#health-answers-complete');
  await page.locator('#health-answers-complete a').click();
  await page.locator('#member-intake:visible').waitFor({timeout:20000});
  await page.locator('.rva-dashboard-splash').waitFor({state:'hidden',timeout:5000}).catch(()=>{});
  await page.locator('#score-guidance .score-credit').waitFor();
  assert.equal(await page.locator(heading).count(),0);
  assert.equal(await page.locator('#health-score').textContent(),initial);
  await snap('after','Return to Member Home → no remaining questions button. Existing score state is unchanged.','#dashboard-overview');
  console.log('[health] total answered', collected.roadmap.length, 'Roadmap +',collected.intake.length, 'intake');
  return collected;
};
