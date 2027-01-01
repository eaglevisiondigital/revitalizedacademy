'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const read=file=>readFileSync(__dirname+'/../'+file,'utf8');
const section=new JSDOM(read('portal/index.html')).window.document.getElementById('client-nutrition-review-section').outerHTML;
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const keys=['energy_kcal','protein_g','fat_g','carbohydrate_g','potassium_mg','calcium_mg','vitamin_c_mg'];
const contact='00000000-0000-4000-8000-000000000001';
const actor='00000000-0000-4000-8000-000000000002';

function harness(t) {
  const w=new JSDOM(section,{runScripts:'outside-only'}).window;
  t.after(()=>w.close());
  const d=w.document;
  const q=selector=>d.querySelector(selector);
  const send=(event,detail)=>d.dispatchEvent(new w.CustomEvent('ra:'+event,{detail}));
  const permissions=new Set(['health.progress.manage','coaching.view','health.private.view']);
  const tables={client_access:[{contact_id:contact,status:'active',membership_id:'membership',needs_onboarding_claim:false}],
    client_meal_plans:[],client_meal_plan_items:[],recipes:[]};
  const reads=[],mutations=[],calls=[];
  const targets=[...keys,'iron_mg'].map(nutrient_key=>({
    nutrient_key,can_override:true,default_visible:true,name:nutrient_key,unit:'g'
  }));
  let saved=[];
  const rpc={
    coach_get_client_meals:()=>({error:{code:'PGRST202'}}),
    admin_get_client_nutrition_day:args=>({data:{date:args.p_log_date,items:[],totals:{}}}),
    admin_get_client_nutrition_targets:()=>({data:targets.map(row=>({...row}))}),
    admin_get_client_nutrition_trends:()=>({data:{series:[],logged_days:0,averages:{}}}),
    admin_set_client_nutrient_target:args=>{
      const row=targets.find(r=>r.nutrient_key===args.p_nutrient_key);
      Object.assign(row,{minimum:args.p_minimum,target:args.p_target,maximum:args.p_maximum,source:'coach'});
      return {data:'target-id'};
    },
    coach_get_diary_highlights:()=>({data:saved}),
    coach_set_diary_highlights:args=>({data:saved=[...args.p_nutrient_keys]})
  };
  function from(name){
    reads.push(name);
    const filters=[];
    let record;
    return {
      select(){return this;},
      order(){return this;},
      limit(){return this;},
      eq(k,v){filters.push([k,v]);return this;},
      insert(row){
        mutations.push(name);
        record={id:w.crypto.randomUUID(),...row};
        tables[name].push(record);
        return this;
      },
      values(){return tables[name].filter(r=>filters.every(([k,v])=>r[k]===v));},
      then(resolve){resolve({data:this.values()});},
      maybeSingle(){return {data:this.values()[0]||null};},
      single(){return {data:record||this.values()[0]};},
    };
  }
  w.RA_PORTAL={authClient:{from,auth:{getUser:async()=>({data:{user:{id:actor}}})},
    rpc(name,args){calls.push({name,args});return rpc[name](args);}},
    hasPermission:key=>permissions.has(key),showStatus:(el,msg)=>{el.textContent=msg;}};
  for(const script of ['js/diary-preferences.js','portal/portal-coach-meals.js','portal/portal-nutrition-review.js']){
    w.eval(read(script));
  }
  const open=async(toggle='#client-meal-plan-toggle',contactId=contact)=>{
    send('contact-opened',{contactId});
    q(toggle).click();
    await turn();
  };
  const highlights=async()=>{
    const box=q('[data-diary-highlights]');
    const visible=new Promise(done=>box.addEventListener('toggle',done,{once:true}));
    box.querySelector('summary').click();
    await visible;await turn();
  };
  return {w,q,send,permissions,tables,reads,mutations,calls,targets,rpc,open,highlights,
    listed:()=>[...d.querySelectorAll('[data-highlight-key]')].map(n=>n.dataset.highlightKey)};
}

for(const [view,toggle,prefix] of [
  ['Review Nutrition','#client-nutrition-review-toggle','#client-nutrition-'],
  ['Meal plan','#client-meal-plan-toggle','#meal-nutrition-']
]){
  const energy=h=>h.q(prefix+'targets [data-nutrient-key=energy_kcal]');
  const writes=h=>h.calls.filter(c=>['admin_set_client_nutrient_target','admin_clear_client_nutrient_target'].includes(c.name));

  test(view+' lets an assigned coach save and clear a calorie goal without plan.override',async t=>{
    const h=harness(t);
    assert.equal(h.permissions.has('plan.override'),false);
    h.rpc.coach_get_client_meals=({p_day})=>({data:{day:{date:p_day,items:[],totals:{}},can_program:true}});
    const original={name:'Calories',unit:'kcal',source:'program',minimum:1800,target:2000,maximum:2300};
    Object.assign(h.targets[0],original);
    h.rpc.admin_clear_client_nutrient_target=()=>{
      Object.assign(h.targets[0],original);
      return {data:true};
    };
    await h.open(toggle);
    const goal=()=>energy(h).querySelector('[data-target-key=target]');
    const clear=()=>energy(h).querySelector('button:last-child');
    assert.equal(goal().value,'2000');
    assert.equal(goal().disabled,false);
    assert.equal(clear().disabled,true);
    goal().value='2150';
    energy(h).querySelector('button').click();
    await turn();
    assert.match(energy(h).textContent,/Coach override/);
    assert.equal(goal().value,'2150');
    h.send('permissions-loaded');
    await turn();
    assert.equal(clear().disabled,false);
    clear().click();
    await turn();
    const scope={p_contact_id:contact,p_nutrient_key:'energy_kcal'};
    assert.deepEqual(writes(h).map(c=>[c.name,{...c.args}]),[
      ['admin_set_client_nutrient_target',{...scope,p_minimum:1800,p_target:2150,p_maximum:2300}],
      ['admin_clear_client_nutrient_target',scope]
    ]);
    assert.match(energy(h).textContent,/Assigned program/);
    assert.equal(goal().value,'2000');
    assert.equal(clear().disabled,true);
    assert.ok(h.calls.filter(c=>c.name==='admin_get_client_nutrition_targets').length>=3);
  });

  test(view+' checks fresh client flags and coach permissions when reopened',async t=>{
    const h=harness(t);
    Object.assign(h.targets[0],{source:'coach',target:2100});
    await h.open(toggle);
    const old=energy(h);
    assert.equal(old.querySelector('button').disabled,false);
    for(const flag of [false,undefined,true]){
      h.send('permissions-refresh');
      assert.equal(energy(h),null);
      for(const row of h.targets){
        if(flag===undefined)delete row.can_override;
        else row.can_override=flag;
      }
      if(flag===true)h.permissions.delete('health.progress.manage');
      h.send('permissions-loaded');
      h.q(toggle).click();
      await turn();
      assert.equal(h.q(prefix+'target-access').textContent,'Read Only');
      assert.equal(energy(h).querySelector('input:enabled,button:enabled'),null);
      for(const button of old.querySelectorAll('button'))button.click();
      assert.equal(writes(h).length,0);
    }
  });

  test(view+' ignores an old calorie save after switching to a read-only client',async t=>{
    const h=harness(t);
    const other='00000000-0000-4000-8000-000000000003';
    let complete;
    h.rpc.admin_set_client_nutrient_target=()=>new Promise(resolve=>{complete=resolve;});
    h.rpc.admin_get_client_nutrition_targets=({p_contact_id})=>({data:[{
      ...h.targets[0],can_override:p_contact_id===contact,source:'coach',target:p_contact_id===contact?2100:1900
    }]});
    await h.open(toggle);
    energy(h).querySelector('[data-target-key=target]').value='2150';
    energy(h).querySelector('button').click();
    await h.open(toggle,other);
    const current=energy(h);
    assert.equal(current.querySelector('[data-target-key=target]').value,'1900');
    assert.equal(current.querySelector('input:enabled,button:enabled'),null);
    const count=h.calls.length;
    complete({data:'target-id'});
    await turn();
    assert.equal(h.calls.length,count);
    assert.equal(energy(h),current);
    assert.deepEqual(writes(h).map(c=>c.args.p_contact_id),[contact]);
  });
}

test('Contact drawer can set and revise a scoped target, build a new plan and add a second meal to it',async t=>{
  const h=harness(t);
  await h.open();
  const row=()=>h.q('#meal-nutrition-targets [data-nutrient-key=protein_g]');
  for(const value of ['93','94']){
    row().querySelector('[data-target-key=target]').value=value;
    row().querySelector('button').click();
    await turn();
    assert.equal(row().querySelector('[data-target-key=target]').value,value);
  }
  const writes=h.calls.filter(c=>c.name==='admin_set_client_nutrient_target');
  assert.deepEqual(writes.map(x=>[x.args.p_contact_id,x.args.p_target]),[[contact,93],[contact,94]]);
  h.q('#coach-plan-title').value='New plan';
  for(const [name,slot] of [['Granola','breakfast'],['Soup','lunch']]){
    h.q('#coach-meal-slot').value=slot;
    h.q('#coach-meal-name').value=name;
    h.q('#coach-meal-save').click();
    await turn();
    assert.ok(h.q('[data-coach-meals=plan]').textContent.includes(name));
  }
  assert.deepEqual(h.mutations,['client_meal_plans','client_meal_plan_items','client_meal_plan_items']);
  const [plan]=h.tables.client_meal_plans;
  assert.equal(plan.title,'New plan');
  assert.equal(plan.assigned_by,actor);
  assert.equal(plan.membership_id,'membership');
  for(const item of h.tables.client_meal_plan_items){
    assert.equal(item.meal_plan_id,plan.id);
    assert.equal(item.contact_id,contact);
    assert.equal(item.scheduled_date,plan.starts_on);
  }
});

test('Ordered highlights are independent of goals, persist across opening the plan again and reset cleanly',async t=>{
  const h=harness(t);
  await h.open();
  await h.highlights();
  assert.deepEqual(h.listed(),keys);
  h.q('[data-highlight-key=protein_g] button').click();
  h.q('[data-highlight-key=fat_g] [data-highlight-remove]').click();
  const add=h.q('[data-highlight-add]');
  add.value='iron_mg';
  add.dispatchEvent(new h.w.Event('change'));
  const expected=['protein_g','energy_kcal',...keys.slice(3),'iron_mg'];
  assert.deepEqual(h.listed(),expected);
  h.q('[data-highlight-save]').click();
  await turn();
  assert.match(h.q('[data-diary-highlights]').textContent,/highlights saved/);
  assert.equal(h.calls.filter(x=>x.name==='admin_set_client_nutrient_target').length,0);
  await h.open();await h.highlights();
  assert.deepEqual(h.listed(),expected);
  h.q('[data-highlight-reset]').click();
  h.q('[data-highlight-save]').click();
  await turn();
  const writes=h.calls.filter(c=>c.name==='coach_set_diary_highlights');
  assert.deepEqual(writes.map(c=>[c.args.p_contact_id,...c.args.p_nutrient_keys]),[[contact,...expected],[contact]]);
  assert.deepEqual(h.listed(),keys);
});

test('An access denial on the Meals RPC never uses the compatibility tables',async t=>{
  const h=harness(t);
  h.rpc.coach_get_client_meals=()=>({error:{code:'42501'}});
  await h.open();
  assert.deepEqual(h.reads,[]);
  assert.deepEqual(h.calls.map(x=>x.name),['coach_get_client_meals']);
  assert.ok(h.q('[data-coach-meals=form]').hidden);
});

test('Explicitly denied overrides, stale highlights and permission resets cannot expose another day or client',async t=>{
  const h=harness(t);
  h.permissions.add('plan.override');
  h.targets[0].can_override=false;
  let done;
  h.rpc.coach_get_diary_highlights=()=>new Promise(r=>{done=r;});
  await h.open();
  assert.equal(h.q('[data-target-key=target]').disabled,true);
  await h.highlights();
  h.send('contact-closed');
  done({data:['protein_g']});
  await turn();
  assert.equal(h.q('#client-meal-plan').textContent,'');
  assert.equal(h.q('[data-diary-highlights]'),null);
  h.permissions.delete('health.private.view');
  h.send('permissions-loaded');
  h.send('contact-opened',{contactId:contact});
  assert.equal(h.q('#client-meal-plan-toggle').hidden,true);
});

test('Inactive memberships and changed plans cannot receive a meal from the displayed draft',async t=>{
  const h=harness(t);
  await h.open();
  h.tables.client_meal_plans.push({id:'replacement',contact_id:contact,status:'active',starts_on:'2020-01-01'});
  h.q('#coach-meal-name').value='Unconfirmed meal';
  h.q('#coach-meal-save').click();await turn();
  assert.deepEqual(h.mutations,[]);
  h.tables.client_access[0].status='inactive';
  await h.open();
  assert.equal(h.q('[data-coach-meals=form]').hidden,true);
});
