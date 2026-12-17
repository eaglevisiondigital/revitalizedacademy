'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { JSDOM } = require('jsdom');
const read = name => readFileSync(resolve(__dirname,'../portal',name),'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function mount(t) {
  const { window } = new JSDOM(read('index.html'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  const doc = window.document;
  const find = selector => doc.querySelector(selector);
  const fire = (name,detail) => doc.dispatchEvent(new window.CustomEvent('ra:'+name,{detail}));
  const open = id => fire('contact-opened',{contactId:id,contact:{id}});
  const calls = [];
  const data = { client_name:'Synthetic client', can_workout:true, can_nutrition:true,
    workouts:[{id:'w',title:'Strength'}], recipes:[{id:'r',title:'Bowl'}], targets:{} };
  const mock = { read:async () => ({data}), save:async () => ({data:'new-id'}) };
  window.RA_PORTAL = {
    authClient:{ rpc(name,body) {
      calls.push([name, JSON.parse(JSON.stringify(body))]);
      if(name==='coach_get_personalized_plans')return mock.read();
      if(name==='coach_save_personalized_plan')return mock.save();
      throw Error('Unexpected request');
    } },
    hasPermission:key=>key==='health.private.view',
    createAuthenticatedTaskGuard() {
      let rev=0;
      return {begin:()=>++rev,current:id=>id===rev,cancel:()=>{rev++}};
    }
  };
  find('#contact-content').classList.remove('hidden');
  window.eval(read('portal-client-plans.js'));
  open('a');
  const toggle=find('#client-plans-open');
  assert.equal(toggle.hidden,false);
  toggle.click();
  return { find, open, fire, calls, mock, toggle, data };
}

test('coach assigns ordered weeks and daily nutrient goals on the selected contact', async t => {
  const {find, calls} = mount(t);
  await tick();
  const workout = find('#client-plan-workout');
  workout.elements.title.value = 'Two weeks';
  workout.elements.starts_on.value = '2026-12-16';
  workout.elements.workout_id.value = 'w';
  workout.elements.week.value = '2';
  workout.elements.item_notes.value = 'Week two note';
  workout.querySelector('.plan-schedule > button').click();
  const second = workout.querySelectorAll('fieldset.plan-item')[1].elements;
  second.workout_id.value = 'w';
  second.week.value = second.day.value = '1';
  workout.querySelector('button[type=submit]').click();
  await tick();
  assert.equal(calls[1][0],'coach_save_personalized_plan');
  assert.deepEqual(calls[1][1].p_items,[
    {day_number:1,workout_id:'w',notes:null},
    {day_number:8,workout_id:'w',notes:'Week two note'}
  ]);
  assert.equal(calls[1][1].p_starts_on,'2026-12-16');
  assert.equal(calls[1][1].p_contact_id,'a');
  assert.equal(calls[1][1].p_previous_id,null);
  find('[data-plan-kind=nutrition]').click();
  const meal = find('#client-plan-nutrition');
  const goals={energy_kcal:2100,protein_g:140,carbohydrate_g:220,fat_g:70};
  for(const [key,val] of Object.entries({...goals,title:'Lunch',notes:'Three meals',recipe_id:'r',meal_slot:'lunch'})) {
    meal.elements[key].value=val;
  }
  meal.querySelector('button[type=submit]').click();
  await tick();
  assert.equal(calls[2][1].p_contact_id,'a');
  assert.equal(calls[2][1].p_kind,'nutrition');
  assert.equal(calls[2][1].p_items[0].recipe_id,'r');
  assert.equal(calls[2][1].p_items[0].meal_slot,'lunch');
  assert.deepEqual(calls[2][1].p_targets,goals);
});

test('changing clients invalidates late plan data and a staff reset clears the drawer', async t => {
  const { open, find, mock, toggle, fire, data }=mount(t);
  await tick();
  assert.match(find('#client-plans').textContent,/Synthetic client/);
  let finish;
  mock.read=()=>new Promise(resolve=>{finish=resolve});
  open('b');
  toggle.click();
  open('c');
  finish({data:{...data,client_name:'Previous client'}});
  await tick();
  assert.equal(find('#client-plans').textContent,'');
  mock.read=async()=>({error:{code:'42501'}});
  toggle.click();
  await tick();
  assert.match(find('#client-plans').textContent,/access is unavailable/);
  assert.equal(find('#client-plan-workout'),null);
  fire('staff-access-reset');
  assert.equal(toggle.hidden,true);
  assert.equal(find('#client-plans').textContent,'');
});

test('each replacement requires confirmation, sends the open plan ID and leaves completed entries in history', async t => {
  const { find, calls, data } = mount(t);
  const base = { title:'Current plan', starts_on:'2026-12-17', notes:'Personalized schedule' };
  data.workout_plan = { ...base, id:'prior-workout', items:[
    { workout_id:'w', day_number:1, notes:'Already done', status:'completed' },
    { workout_id:'w', day_number:8, notes:'Next week', status:'assigned' }
  ] };
  data.nutrition_plan = { ...base, id:'prior-meals', items:[
    { recipe_id:'r', day_number:1, meal_slot:'lunch', notes:'One serving', status:'assigned' }
  ] };
  data.targets = { energy_kcal:2090, protein_g:135, carbohydrate_g:230, fat_g:70 };
  await tick();
  for (const kind of ['workout','nutrition']) {
    find('[data-plan-kind='+kind+']').click();
    const form = find('#client-plan-'+kind);
    assert.equal(find('#client-plans-'+kind+' .plan-existing span').textContent, kind === 'workout'
      ? '2 sessions · 1 complete' : '1 planned meal · See Review Nutrition for logged intake');
    const checkbox = form.querySelector('.plan-confirm input');
    const save = form.querySelector('[type=submit]');
    const before = calls.length;
    save.click();
    await tick();
    assert.equal(calls.length,before);
    assert.equal(checkbox.validity.valueMissing,true);
    checkbox.click();
    save.click();
    await tick();
    assert.equal(calls.length,before+1);
    const [method, payload] = calls.at(-1);
    assert.equal(method,'coach_save_personalized_plan');
    assert.equal(payload.p_previous_id,data[kind+'_plan'].id);
    assert.equal(payload.p_items.length,1);
    const item = payload.p_items[0];
    if (kind === 'workout') {
      assert.equal(item.day_number,8);
      assert.equal(item.notes,'Next week');
    } else {
      assert.equal(item.meal_slot,'lunch');
      assert.equal(item.notes,'One serving');
      assert.deepEqual(payload.p_targets,data.targets);
    }
  }
});
