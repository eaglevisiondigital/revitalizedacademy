'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const api='https://ferlxtisjxdvkjkgkqiy.supabase.co/rest/v1/';
const cid='ef8637f6-8b80-4195-a55d-8e17b670924b';
const expected=['energy_kcal','protein_g','fat_g','carbohydrate_g','potassium_mg','calcium_mg','vitamin_c_mg','vitamin_b12_ug'];
const uuid=/^[a-f0-9-]{36}$/;
const day='2026-12-30';
const recipe='21566f0e-fac1-462f-a69c-496e589ffefa';
module.exports=async function priorities({pages:[member,coach],sessions,origin,folder,receipt,loopback,mealOnly=false}) {
  const results=receipt.checks={}, shots=receipt.screenshots=[], writes=receipt.entries=[];
  const network=receipt.evidence=[], cleanup=receipt.restored={};
  receipt.date=day;
  const targetKeys=member.locator('[data-nutrition="highlights"] [data-nutrient]');
  const highlights=()=>targetKeys.evaluateAll(rows=>rows.map(row=>row.dataset.nutrient));
  const field=key=>member.locator('[data-nutrition="'+key+'"]');
  const hot=key=>member.locator('[data-hot="'+key+'"]:enabled');
  const title='Oats with berries '+receipt.id+' ('+receipt.attempt+')';
  let targetChanged=false,highlightChanged=false,addedPlan,caloriesChanged=false,templateId;
  const section=coach.locator('#meal-nutrition-targets');
  const protein=section.locator('[data-nutrient-key="protein_g"]');
  const input=protein.locator('[data-target-key="target"]');
  const editor=section.locator('[data-diary-highlights]');
  const status=editor.locator('[role=status]');
  const memberUrl=origin+'/member/nutrition/?date='+day;
  const mealPlan=coach.locator('[data-coach-meals="plan"]');
  for(const [i,page] of [member,coach].entries()){
    page.setDefaultTimeout(loopback?25000:15000);
    page.on('response',r=>{
      const u=new URL(r.url());
      if(r.request().method()==='OPTIONS'||r.request().resourceType()==='image')return;
      if(u.pathname.startsWith('/.netlify/functions/')||r.request().isNavigationRequest()||
          u.pathname.startsWith('/rest/v1/')&&!u.pathname.startsWith('/rest/v1/rpc/')){
        network.push({actor:i,path:u.pathname,method:r.request().method(),status:r.status(),
          request:r.headers()['x-nf-request-id']||r.headers()['sb-request-id']});
      }
    });
  }
  const capture=async (node,file)=>{
    const bytes=await node.screenshot({path:path.join(folder,file+'.png'),animations:'disabled',timeout:14000});
    shots.push({file:file+'.png',bytes:bytes.length});
  };
  const call=async(i,route,body,method=body?'POST':'GET')=>{
    const res=await fetch(api+route,{method,headers:{...sessions[i].headers,'Content-Type':'application/json',Prefer:'return=representation'},
      body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(18000)});
    network.push({actor:i,path:route.split('?')[0],method,status:res.status,request:res.headers.get('sb-request-id')});
    assert(res.ok);
    return res.status===204?null:res.json();
  };
  const read=()=>call(0,'rpc/get_my_client_nutrition',{p_log_date:day,p_time_zone:'America/Chicago'});
  const targetOf=data=>data.day.targets.find(row=>row.nutrient_key==='protein_g');
  const energyOf=data=>data.day.targets.find(row=>row.nutrient_key==='energy_kcal');
  const ready=async()=>{
    await hot('water').waitFor();
    await targetKeys.first().waitFor();
    assert.equal(await field('date').inputValue(),day);
  };
  async function visit(){
    const r=await member.goto(memberUrl);
    assert(r.ok() && (loopback||r.headers()['x-nf-request-id']));
    await ready();
  }
  async function openCoach(){
    const r=await coach.goto(origin+'/portal/');
    assert(r.ok() && (loopback||r.headers()['x-nf-request-id']));
    await coach.locator('#open-diary').click();
    await coach.locator('#client-meal-plan-toggle').click();
    const date=coach.locator('#coach-meal-day');
    await date.waitFor();
    if(await date.inputValue()!==day) await date.fill(day);
    await input.waitFor();
  }
  const action=async(page,route,fn)=>{
    const [res]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==='POST'&&r.url().split('?')[0]===api+route),fn()
    ]);
    const args=res.request().postDataJSON();
    const data=await res.json();
    if(!res.ok())receipt.rejection={stage:receipt.stage,code:data.code,status:res.status};
    assert(res.ok() && res.headers()['sb-request-id']);
    return {data,args};
  };
  const step=async(name,fn)=>{
    receipt.stage=name;
    try { await fn();results[name]=true; }
    catch (e) {
      results[name]=false;
      (receipt.failures??=[]).push({stage:name,at:e.stack?.match(/nutrition-priorities-walk.cjs:\d+/g)?.slice(0,3)});
      if(loopback) console.log(name,e.message.slice(0,135),e.stack?.match(/nutrition-priorities-walk.cjs:\d+/g));
    }
  };
  const saveGoal=async n=>{
    await input.fill(String(n));
    const result=await action(coach,'rpc/admin_set_client_nutrient_target',()=>protein.getByText('Save Override',{exact:true}).click());
    targetChanged=true;
    assert.equal(result.args.p_nutrient_key,'protein_g');
    assert.equal(result.args.p_target,n);
    await coach.locator('[data-coach-meals=status]').filter({hasText:'Coach target saved'}).waitFor();
    await input.waitFor();
    assert.equal(await input.inputValue(),String(n));
    assert.equal(targetOf(await read()).target,n);
  };
  async function saveEntry(name,route,slot,click) {
    const {data:id,args}=await action(member,'rpc/'+route,click);
    assert.match(id,uuid);
    assert(!initialIds.includes(id));
    const record={name,id,slot:args.p_meal_slot};
    writes.push(record);
    assert.equal(args.p_log_date,day);
    assert.equal(args.p_meal_slot,slot);
    const row=member.locator('[data-entry-id="'+id+'"]');
    await row.waitFor();
    await ready();
    const item=(await read()).day.items.find(i=>i.id===id);
    assert(item && item.meal_slot===slot);
    Object.assign(record,{label:item.label,note:item.note,kcal:item.nutrients?.energy_kcal,water:item.nutrients?.water_g});
    if (slot==='water') {
      const expectedMl={water:250,liters:1500,cups:236.588237};
      assert.equal(item.nutrients.water_g,expectedMl[name]);
    }
    if (name==='added')assert.equal(item.note,'Meal · Lunch 2');
    if (route==='log_my_client_nutrition_item')assert.equal(args.p_source_id,recipe);
    if (['water','meal','food','supplement','added'].includes(name)) await capture(row,'saved-'+name);
  }
  async function logRecipe(name,slot,control){
    await control.click();
    const button=member.locator('[data-meal-recipe="'+recipe+'"]');
    await button.waitFor();
    if (name==='meal'||name==='added') await capture(field('meal-picker'),'picker-'+name);
    await saveEntry(name,'log_my_client_nutrition_item',slot,()=>button.click());
  }
  async function fromSearch(supplement){
    const name=supplement?'supplement':'food';
    await hot(name).click();
    const dialog=member.locator('.rvan-food-browser');
    await dialog.waitFor();
    const term=dialog.locator('[type=search]');
    if(!supplement){await term.fill('Fuji');await term.press('Enter');}
    const hit=supplement?dialog.locator('[data-fdc-id="173177"]'):dialog.locator('[data-fdc-id="1750340"]');
    await hit.waitFor();
    const slot=await dialog.locator('[data-food=slot]').inputValue();
    if(supplement){
      assert.equal(slot,'supplement');
      assert.match(await hit.innerText(),/whey protein powder isolate/i);
      assert.equal(await dialog.locator('[data-food=group]').inputValue(),'Supplements');
    }else assert.notEqual(slot,'supplement');
    await capture(dialog,name+'-results');
    await saveEntry(name,'log_my_client_nutrition_snapshot',slot,()=>hit.locator('button:last-child').click());
  }
  // Run this follow-up separately from the coach and member release walk.
  async function multiFoodMeal() {
    const label='Fruit bowl '+receipt.id;
    const search=member.locator('.rvan-food-browser');
    const part=key=>search.locator('[data-food="'+key+'"]');
    const entry=id=>member.locator('[data-entry-id="'+id+'"]');
    const templates=()=>call(0,'rpc/get_my_meal_templates',{});
    const before=await templates();
    assert(!before.some(t=>t.label===label));
    const expectedTotals={};
    const ids=async()=> (await read()).day.items.map(i=>i.id).sort();
    const verify=async id=>{
      assert.match(id,uuid);
      assert(!initialIds.includes(id) && !writes.some(w=>w.id===id));
      writes.push({name:'multiFoodMeal',id,slot:'lunch'});
      await entry(id).waitFor();
      await visit();
      await entry(id).waitFor();
      const item=(await read()).day.items.find(i=>i.id===id);
      assert.equal(item.label,label);
      assert.equal(item.meal_slot,'lunch');
      assert.equal(item.quantity,1);
      for(const [key,value] of Object.entries(expectedTotals)) assert.equal(item.nutrients[key],value);
      assert.deepEqual(await ids(),initialIds.concat(writes.map(w=>w.id)).sort());
      await capture(entry(id),'meal-reloaded-'+writes.length);
      return item.nutrients;
    };
    await visit();
    await hot('meal').click();
    await field('meal-select').selectOption('lunch');
    await field('build-meal').click();
    for(const save of [false,true]){
      if(save){
        await field('quick-slots').locator('[value=lunch]').click();
        await field('save-slot').click();
      }
      const term=search.locator('input[type=search]');
      const previous=await ids();
      for(const [query,fdc,amount] of [['Fuji',1750340,1.5],['Bananas raw',173944,1]]){
        await term.fill(query);
        const {data}=await action(member,'rpc/browse_my_usda_foods',()=>term.press('Enter'));
        const food=data.find(f=>f.fdc_id===fdc);
        assert(food);
        if(!save)for(const key of ['energy_kcal','protein_g']){
          assert(Number.isFinite(food.nutrition[key]));
          expectedTotals[key]=(expectedTotals[key]||0)+food.nutrition[key]*amount;
        }
        await part('results').locator('[data-fdc-id="'+fdc+'"] button:last-child').click();
        await part('lines').locator('input').last().fill(String(amount));
      }
      assert.equal(await part('lines').locator('input').count(),2);
      await part('name').fill(label);
      await capture(part('review'),save?'meal-save-review':'meal-log-review');
      assert.deepEqual(await ids(),previous);
      if(!save){
        for(const key in expectedTotals) expectedTotals[key]=+expectedTotals[key].toFixed(6);
        const logged=await action(member,'rpc/log_my_client_nutrition_snapshot',()=>part('commit').click());
        receipt.mealTotals=await verify(logged.data);
      }else{
        const saved=await action(member,'rpc/save_my_meal_template',()=>part('commit').click());
        assert.match(saved.data,uuid);
        assert(!before.some(t=>t.id===saved.data));
        templateId=saved.data;
        assert.deepEqual(await ids(),previous);
        assert.equal((await templates()).filter(t=>t.label===label).length,1);
        await visit();
        await field('quick-slots').locator('[value=lunch]').click();
        const reused=await action(member,'rpc/log_my_meal_template',()=>field('quick-items').getByText(label).click());
        assert.deepEqual(await verify(reused.data),receipt.mealTotals);
        assert.equal(reused.args.p_template_id,templateId);
      }
    }
  }
  const baseline=await read(), initialIds=baseline.day.items.map(i=>i.id).sort(),original=targetOf(baseline);
  assert(original.source==='coach' && original.target===140 && original.minimum===null && original.maximum===null);
  const assignments=await call(1,'client_coach_assignments?select=status&contact_id=eq.'+cid+
    '&coach_user_id=eq.f520bf03-ddfc-4216-95e2-041262e9cdfa&status=eq.active');
  assert.equal(assignments.length,1);
  receipt.assigned=true;
  const calories=energyOf(baseline);
  assert(calories.source==='coach' && calories.target===2090 && calories.minimum===null && calories.maximum===null);
  receipt.targets={before:original.target,caloriesBefore:calories.target};
  try {
    if(mealOnly) {
      await step('multiFoodMeal',multiFoodMeal);
      assert(results.multiFoodMeal);
      return;
    }
    await step('defaults',async()=>{
      await visit();
      receipt.defaults=await highlights();
      assert.deepEqual(receipt.defaults,expected);
      assert(await member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
        Array.from(document.querySelectorAll('[data-hot]')).every(b=>b.getBoundingClientRect().bottom<=innerHeight)));
      await capture(member,'diary-default');
    });
    await step('foodSearchMatching',async()=>{
      await visit();
      await hot('food').click();
      const dialog=member.locator('.rvan-food-browser');
      const input=dialog.locator('input[type=search]');
      const entries=dialog.locator('[data-food=results] article');
      const report=receipt.foodSearch=[];
      try {
        for (const query of ['cream of tartar','organic cream of tartar']) {
          await input.fill(query);
          const response=await action(member,'rpc/browse_my_usda_foods',()=>input.press('Enter'));
          assert.equal(response.args.p_query,query);
          await dialog.locator('[role=status]').filter({hasText:/result|no matches|unavailable/i}).waitFor();
          const message=await dialog.locator('[role=status]').innerText();
          const labels=await entries.evaluateAll(rows=>rows.map(row=>({
            name:row.querySelector('button').firstChild.textContent,
            fdcId:row.dataset.fdcId || null,
          })));
          report.push({query,message,labels});
          await capture(dialog,query.replaceAll(' ','-'));
        }
        for (const result of report) {
          assert.doesNotMatch(result.message,/unavailable/i);
          assert(result.labels.length>0);
          for(const {name} of result.labels)assert.match(name,/\bcream[\s-]+of[\s-]+tartar\b/i);
        }
        const [base,organic]=report;
        if (/organic status not confirmed/i.test(organic.message)) {
          assert.deepEqual(organic.labels,base.labels);
        } else {
          for(const {name} of organic.labels)assert.match(name.split(' · ').at(-1),/\borganic\b/i);
        }
      } finally {
        if(await dialog.isVisible()) await dialog.locator('[data-food=close]').click();
      }
    });
    await step('searchToolsAndDailyPanel',async()=>{
      assert.equal(await field('more-tools').evaluate(el=>el.open),false);
      assert(await field('full-profile').evaluate(el=>el.querySelector('details').open &&
        (document.querySelector('[data-nutrition=diary-list]').compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)!==0));
      await hot('food').click();
      await member.locator('[data-food=options]').click();
      await field('barcode').waitFor();
      await capture(field('more-tools'),'more-options');
      await visit();
    });
    await step('coach',async()=>{await openCoach();assert(await input.isEnabled());await capture(protein,'target-initial');});
    await step('calories',async()=>{
      const panel=section.locator('[data-nutrient-key="energy_kcal"]');
      const goal=panel.locator('input[data-target-key="target"]');
      assert.equal(await goal.inputValue(),'2090');
      assert.match(await field('highlights').innerText(),/Goal 2,090 kcal/);
      await capture(panel,'coach-calories-before');
      await goal.fill('2150');
      const {args}=await action(coach,'rpc/admin_set_client_nutrient_target',
        ()=>panel.getByText('Save Override',{exact:true}).click());
      caloriesChanged=true;
      assert.equal(args.p_contact_id,cid);
      assert.equal(args.p_nutrient_key,'energy_kcal');
      assert.equal(args.p_target,2150);
      await coach.locator('[data-coach-meals=status]').filter({hasText:'Coach target saved'}).waitFor();
      await openCoach();
      assert.equal(await goal.inputValue(),'2150');
      await capture(panel,'coach-calories-after');
      await visit();
      const target=energyOf(await read());
      assert.equal(target.source,'coach');
      assert.equal(target.target,2150);
      assert.match(await field('highlights').innerText(),/Goal 2,150 kcal/);
      receipt.targets.caloriesAfter=target.target;
      await capture(member,'member-calories');
    });
    await step('targets',async()=>{
      await saveGoal(141);receipt.targets.first=141;
      await saveGoal(142);receipt.targets.changed=142;
      await capture(protein,'coach-target');
      await visit();
      assert.match(await field('highlights').innerText(),/Goal 142 g/);
      await capture(member,'member-target');
    });
    await step('plan',async()=>{
      await coach.locator('#coach-meal-slot').selectOption('lunch');
      await coach.locator('#coach-meal-name').fill(title);
      await coach.locator('#coach-meal-notes').fill('Serve with plain yogurt.');
      const {args,data}=await action(coach,'client_meal_plan_items',()=>coach.locator('#coach-meal-save').click());
      assert.equal(args.contact_id,cid);
      assert.match(args.id,uuid);
      assert.equal((data[0]||data).id,args.id);
      addedPlan=receipt.planId=args.id;
      await mealPlan.getByText(title,{exact:true}).waitFor();
      await capture(mealPlan,'coach-plan');
      await visit();
      await field('plan').getByText(title,{exact:false}).first().waitFor();
      receipt.plan=await field('plan').innerText();
      await capture(field('plan'),'client-plan');
    });
    if(!loopback)await step('highlights',async()=>{
      await openCoach();
      await editor.locator('summary').click();
      await editor.locator('[data-highlight-add]').waitFor();
      const list=async()=>editor.locator('[data-highlight-key]').evaluateAll(rows=>rows.map(x=>x.dataset.highlightKey));
      assert.deepEqual(await list(),expected);
      await editor.locator('[data-highlight-key="protein_g"] button').first().click();
      await editor.locator('[data-highlight-key="fat_g"] [data-highlight-remove]').click();
      await editor.locator('[data-highlight-add]').selectOption('fiber_g');
      const keys=await list();
      assert.deepEqual(keys,['protein_g','energy_kcal','carbohydrate_g','potassium_mg','calcium_mg','vitamin_c_mg','vitamin_b12_ug','fiber_g']);
      await editor.locator('[data-highlight-save]').click();
      highlightChanged=true;
      await status.filter({hasText:'Diary highlights saved.'}).waitFor();
      await capture(editor,'coach-highlights');
      await visit();
      receipt.selected=await highlights();
      assert.deepEqual(receipt.selected,keys);
      await capture(member,'member-highlights');
    });
    const fresh=async()=>{if(!await hot('water').isVisible() || await member.locator('dialog[open]').count()) await visit();};
    await step('singleFoodPlus',async()=>{
      // Save just one USDA food. Saving it must leave the Diary unchanged.
      await visit();
      const templates=await call(0,'rpc/get_my_meal_templates',{});
      assert(!templates.some(t=>t.meal_slot==='breakfast' && /apples, fuji/i.test(t.label)));
      await field('quick-slots').locator('button[value=breakfast]').click();
      await field('save-slot').click();
      const picker=member.locator('.rvan-food-browser');
      const term=picker.locator('input[type=search]');
      await term.fill('Fuji');
      await term.press('Enter');
      const hit=picker.locator('[data-fdc-id="1750340"]');
      await capture(hit,'single-food-source');
      await hit.locator('button:last-child').click();
      const saved=await action(member,'rpc/save_my_meal_template',()=>picker.locator('[data-food=commit]').click());
      assert.match(saved.data,uuid);
      assert(!templates.some(t=>t.id===saved.data));
      templateId=saved.data;
      assert.equal(saved.args.p_quantity,1);
      assert.equal(saved.args.p_meal_slot,'breakfast');
      assert.equal(saved.args.p_source_type,'lookup');
      assert.match(saved.args.p_label,/apples, fuji/i);
      await field('saved-list').locator('[data-template-id="'+templateId+'"]').waitFor();
      await visit();
      assert.deepEqual((await read()).day.items.map(x=>x.id).sort(),initialIds);

      // The only action that logs this serving is the choice from Breakfast +.
      const plus=member.locator('[data-meal-add="breakfast"]');
      await capture(field('quick-slots'),'single-food-controls');
      await plus.click();
      assert.equal(await field('meal-select').inputValue(),'breakfast');
      await field('meal-filter').fill('Fuji');
      const row=field('meal-options').locator('article').filter({hasText:/apples, fuji/i});
      await row.waitFor();
      assert.equal(await row.locator('[data-meal-recipe]').count(),0);
      await capture(field('meal-picker'),'single-food-plus');
      const added=await action(member,'rpc/log_my_meal_template',()=>row.getByRole('button').click());
      const id=added.data;
      assert.match(id,uuid);
      assert(!initialIds.includes(id));
      const record={name:'singleFoodPlus',id,slot:'breakfast',templateId};
      writes.push(record);
      assert.equal(added.args.p_template_id,templateId);
      assert.equal(added.args.p_log_date,day);
      const entry=member.locator('[data-entry-id="'+id+'"]');
      await entry.waitFor();
      await visit();
      await entry.waitFor();
      const items=(await read()).day.items.filter(x=>!initialIds.includes(x.id));
      assert.equal(items.length,1);
      const [item]=items;
      assert.equal(item.id,id);
      assert.equal(item.meal_slot,'breakfast');
      assert.equal(item.quantity,1);
      assert.equal(item.note,'USDA FDC #1750340');
      assert.equal(item.label,saved.args.p_label);
      assert.equal(item.nutrients.energy_kcal,saved.args.p_nutrients.energy_kcal);
      Object.assign(record,{label:item.label,note:item.note,quantity:item.quantity,kcal:item.nutrients.energy_kcal});
      await capture(entry,'single-food-reloaded');
      await capture(field('diary-list'),'single-food-breakfast');
    });
    await step('water',async()=>{
      for (const [name,unit,value] of [['water','ml','250'],['liters','l','1.5'],['cups','cup','1']]) {
        await visit();
        await hot('water').click();
        await field('water-unit').selectOption(unit);
        await field('water-amount').fill(value);
        await saveEntry(name,'log_my_client_nutrition_snapshot','water',
          ()=>field('water-form').getByText('Done',{exact:true}).click());
      }
    });
    await step('hydrationGoal',async()=>{
      await visit();
      const {day:logged}=await read();
      const water=logged.targets.find(t=>t.nutrient_key==='water_g');
      const meter=field('water-total').locator('progress');
      if(water?.target>0 && water.source!=='program_reference'){
        assert.equal(await meter.evaluate(el=>el.max),water.target);
        assert.equal(await meter.evaluate(el=>el.value),Math.min(water.target,logged.totals.water_g));
      }else{
        assert.equal(await meter.count(),0);
        assert.match(await field('water-total').innerText(),/No daily water target/);
      }
      await capture(field('water-total'),'hydration');
    });
    await step('meal',async()=>{await visit();await logRecipe('meal','breakfast',hot('meal'));});
    await step('food',async()=>{await visit();await fromSearch(false);});
    await step('entryEditAndHistory',async()=>{
      const id=writes.find(row=>row.name==='food').id;
      const row=member.locator('[data-entry-id="'+id+'"]');
      await row.locator('summary').first().click();
      await row.locator('.rvan-nutrient-list').waitFor();
      await row.locator('input[type=number]').fill('1.5');
      const changed=await action(member,'rpc/edit_my_diary_entry',()=>row.getByText('Save changes',{exact:true}).click());
      assert.equal(changed.data,true);
      await visit();
      assert.equal((await read()).day.items.find(item=>item.id===id).quantity,1.5);
      await hot('food').click();
      const list=member.locator('[data-food=results]');
      await list.getByText(/Fuji/i).first().waitFor();
      await capture(list,'recent-foods');
      await member.locator('[data-food=group]').selectOption('Recipes');
      await list.locator('article').first().waitFor();
      await member.locator('[data-food=group]').selectOption('Supplements');
      await member.locator('[data-food=brand]').waitFor();
      await member.locator('[data-food=close]').click();
    });
    await step('supplement',async()=>{await visit();await fromSearch(true);});
    for (const slot of ['breakfast','lunch','dinner','snack']) {
      await step(slot,async()=>{
        await fresh();
        await logRecipe(slot,slot,member.locator('[data-meal-add="'+slot+'"]'));
      });
    }
    await step('added',async()=>{
      await visit();
      await field('add-type').click();
      await field('type-name').fill('Lunch 2');
      await field('type-slot').selectOption('lunch');
      await field('type-form').locator('button[type=submit]').click();
      const plus=member.locator('[data-meal-add="lunch:Lunch 2"]');
      await capture(field('quick-slots'),'plus-controls');
      await logRecipe('added','lunch',plus);
      await visit();
      await plus.waitFor();
      await capture(field('diary-list'),'client-reloaded');
      await member.evaluate(()=>window.scrollTo(0,0));
      await capture(member,'totals');
      const last=await read();
      receipt.after=last.day.items.filter(item=>writes.some(e=>e.id===item.id)).map(i=>i.id);
      assert.deepEqual(receipt.after.sort(),writes.map(i=>i.id).sort());
    });
  } finally {
    await step('cleanup',async()=>{
      const cleanErrors=[];
      const attempt = async (key,fn)=>{
        try{await fn();cleanup[key]=true;}catch(e){cleanup[key]=false;cleanErrors.push(key);}
      };
      await attempt('diary',async()=>{
        for(const {id} of writes) await call(0,'rpc/delete_my_client_nutrition_item',{p_item_id:id});
        assert.deepEqual((await read()).day.items.map(x=>x.id).sort(),initialIds);
      });
      if(templateId)await attempt(mealOnly?'multiFoodTemplate':'singleFoodTemplate',async()=>{
        assert.equal(await call(0,'rpc/delete_my_meal_template',{p_template_id:templateId}),true);
        assert(!(await call(0,'rpc/get_my_meal_templates',{})).some(t=>t.id===templateId));
      });
      if(caloriesChanged)await attempt('calories',async()=>{
        assert.equal(energyOf(await read()).target,2150);
        await call(1,'rpc/admin_set_client_nutrient_target',{p_contact_id:cid,p_nutrient_key:'energy_kcal',
          p_target:calories.target,p_minimum:calories.minimum,p_maximum:calories.maximum});
        assert.deepEqual(energyOf(await read()),calories);
      });
      if(targetChanged)await attempt('target',async()=>{
        const t=targetOf(await read());
        assert([141,142].includes(t.target));
        await call(1,'rpc/admin_set_client_nutrient_target',{p_contact_id:cid,p_nutrient_key:'protein_g',p_target:original.target,p_minimum:null,p_maximum:null});
        assert.deepEqual(targetOf(await read()),original);
      });
      // Coaches cannot delete plan items on TEST. Mark only this run's
      // synthetic lunch skipped and verify the saved status as the coach.
      if(addedPlan)await attempt('planSkipped',async()=>{
        const route='client_meal_plan_items?select=id,status&contact_id=eq.'+cid+'&id=eq.'+addedPlan+'&custom_title=eq.'+encodeURIComponent(title);
        assert.deepEqual(await call(1,route),[{id:addedPlan,status:'planned'}]);
        assert.equal(await call(0,'rpc/update_my_meal_item',{p_item_id:addedPlan,p_status:'skipped'}),true);
        assert.deepEqual(await call(1,route),[{id:addedPlan,status:'skipped'}]);
      });
      if(highlightChanged)await attempt('highlights',async()=>{
        await editor.locator('[data-highlight-reset]').click();
        await editor.locator('[data-highlight-save]').click();
        await status.filter({hasText:'Diary highlights saved.'}).waitFor();
        await visit();assert.deepEqual(await highlights(),expected);
      });
      assert.deepEqual(cleanErrors,[]);
    });
    if(mealOnly)assert(results.cleanup);
  }
  assert(Object.values(results).every(Boolean));
};
