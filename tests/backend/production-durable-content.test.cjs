const {test,before,after,beforeEach,afterEach}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const {Client}=require('pg');
if(!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||'')||process.env.PGHOST!=='127.0.0.1')throw Error('Isolated local database required');
const db=new Client(),q=(s,p=[])=>db.query(s,p),val=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0];
let owner,admin,coach,support,inactive,pending,member,nutrition,fitness;
async function actor(uid,sql,args=[],role='authenticated'){
 await q('savepoint actor');
 try{await q('set local role '+role);await q("select set_config('request.jwt.claim.sub',$1,true)",[uid||'']);const r=await q(sql,args);await q('reset role');await q('release actor');return r;}
 catch(e){await q('rollback to actor');await q('release actor');throw e;}
}
async function user(role,status='active',onboarding='complete'){
 const id=randomUUID();await q('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.invalid']);
 if(role){await q('insert into public.staff_access(user_id,role,status,onboarding_status,contact_scope) values($1,$2,$3,$4,$5)',[id,role,status,onboarding,role==='coach'?'assigned':'all']);await q('update public.staff_access set onboarding_status=$2 where user_id=$1',[id,onboarding]);}
 return id;
}
before(async()=>{await db.connect();});after(()=>db.end());
beforeEach(async()=>{
 await q('begin');
 await q("insert into public.staff_permission_catalog(permission_key,label,category) values('learning.manage','Manage Content','Learning') on conflict do nothing");
 await q("insert into public.staff_role_permission_defaults(role,permission_key,allowed) values('owner','learning.manage',true),('admin','learning.manage',true),('coach','learning.manage',true),('support','learning.manage',false) on conflict(role,permission_key) do update set allowed=excluded.allowed");
 owner=await user('owner');admin=await user('admin');coach=await user('coach');support=await user('support');inactive=await user('coach','inactive');pending=await user('coach','active','pending');member=await user(null);
 await q('insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,$2,true,$3)',[inactive,'learning.manage',owner]);
 nutrition=await val("insert into public.nutrition_methodologies(methodology_key,name,status) values($1,'Synthetic Local Nutrition','draft') returning id",[randomUUID()]);
 fitness=await val("insert into public.fitness_methodologies(methodology_key,name,status) values($1,'Synthetic Local Fitness','draft') returning id",[randomUUID()]);
});afterEach(()=>q('rollback'));
const insertRecipe=async()=> (await actor(owner,"insert into public.recipes(methodology_id,title,servings) values($1,'Local Recipe',2) returning id",[nutrition])).rows[0].id;
const insertFood=async(json={energy_kcal:100,protein_g:10})=>(await actor(owner,"insert into public.food_catalog(methodology_id,name,active,nutrition,serving_size,serving_unit,grams_per_serving) values($1,$3,false,$2,1,'cup',50) returning id",[nutrition,json,randomUUID()])).rows[0].id;
test('101 active nutrient definitions; no client-target/diary schema is promoted',async()=>{
 assert.equal(Number(await val('select count(*) from public.nutrition_nutrient_catalog where active')),101);
 assert.equal(await val("select to_regclass('public.nutrition_diary_items')"),null);assert.equal(await val("select to_regclass('public.client_nutrient_targets')"),null);
});
test('Owner/Admin and approved Coach content permission succeeds; inactive override/pending denied',async()=>{
 for(const u of [owner,admin,coach])assert.equal((await actor(u,'select private.can_author_durable_content() allowed')).rows[0].allowed,true);
 for(const u of [support,inactive,pending,member])assert.equal((await actor(u,'select private.can_author_durable_content() allowed')).rows[0].allowed,false);
});
test('explicit deny override takes precedence over role default',async()=>{
 await q('insert into public.staff_permission_overrides(user_id,permission_key,allowed,updated_by) values($1,$2,false,$3)',[coach,'learning.manage',owner]);
 await assert.rejects(actor(coach,"insert into public.food_catalog(methodology_id,name) values($1,'Denied')",[nutrition]),/row-level security/);
});
for(const [table,field,kind]of [['food_catalog','name','nutrition'],['recipes','title','nutrition'],['meal_plan_templates','title','nutrition'],['exercise_catalog','name','fitness'],['workout_templates','title','fitness'],['fitness_programs','title','fitness']]){
 test(table+' create/edit/publish-or-activate/archive persistence and protected browser writes',async()=>{
  const extra=table==='exercise_catalog'?",category":'';const extraValue=table==='exercise_catalog'?",'strength'":'';
  const id=(await actor(owner,`insert into public.${table}(methodology_id,${field}${extra}) values($1,'Original'${extraValue}) returning id`,[kind==='nutrition'?nutrition:fitness])).rows[0].id;
  await actor(admin,`update public.${table} set ${field}='Edited' where id=$1`,[id]);
  assert.equal((await actor(owner,`select ${field} from public.${table} where id=$1`,[id])).rows[0][field],'Edited');
  const lifecycle=table==='food_catalog'?'active':'status';const published=table==='food_catalog'?true:'published';const archived=table==='food_catalog'?false:'archived';
  await actor(owner,`update public.${table} set ${lifecycle}=$2 where id=$1`,[id,published]);
  assert.equal((await actor(owner,`select ${lifecycle} from public.${table} where id=$1`,[id])).rows[0][lifecycle],published);
  await actor(owner,`update public.${table} set ${lifecycle}=$2 where id=$1`,[id,archived]);
  assert.equal((await actor(owner,`select ${lifecycle} from public.${table} where id=$1`,[id])).rows[0][lifecycle],archived);
  for(const u of [support,inactive,pending,member]){
   assert.equal((await actor(u,`select * from public.${table} where id=$1`,[id])).rowCount,0);
   assert.equal((await actor(u,`update public.${table} set ${field}='Bad' where id=$1 returning id`,[id])).rowCount,0);
   await assert.rejects(actor(u,`insert into public.${table}(methodology_id,${field}${extra}) values($1,'Bad'${extraValue})`,[kind==='nutrition'?nutrition:fitness]),/row-level security/);
  }
  await assert.rejects(actor(null,`insert into public.${table}(methodology_id,${field}${extra}) values($1,'Bad'${extraValue})`,[kind==='nutrition'?nutrition:fitness],'anon'),/permission denied|row-level security/);
 });
}
test('unactivated member cannot read published reusable library or authoring mutations',async()=>{
 const id=await insertRecipe();await actor(owner,"update public.recipes set status='published' where id=$1",[id]);
 assert.equal((await actor(member,'select * from public.recipes where id=$1',[id])).rowCount,0);
 assert.equal((await actor(member,"update public.recipes set title='Bad' where id=$1 returning id",[id])).rowCount,0);
});
test('methodology philosophy edits retain existing keys/guidance and no guidance is seeded',async()=>{
 await actor(owner,"update public.nutrition_methodologies set philosophy='Approved owner content',version='1.1' where id=$1",[nutrition]);
 assert.equal((await actor(owner,'select philosophy from public.nutrition_methodologies where id=$1',[nutrition])).rows[0].philosophy,'Approved owner content');
 assert.equal(await val("select count(*)::int from public.nutrition_methodologies where methodology_key='the-living-diet'"),0);
});
test('recipe sums only measured numeric JSON; JSON null and non-numeric cannot erase totals',async()=>{
 const recipe=await insertRecipe(),first=await insertFood(),second=await insertFood({energy_kcal:null,protein_g:0,fiber_g:'bad',sugars_g:true});
 for(const f of [first,second])await actor(owner,"insert into public.recipe_ingredients(recipe_id,food_id,ingredient,quantity,unit) values($1,$2,'Ingredient',2,'servings')",[recipe,f]);
 const result=(await actor(owner,'select public.recalculate_recipe_nutrition($1) result',[recipe])).rows[0].result;
 assert.deepEqual(result.recipe_total,{protein_g:20});assert.deepEqual(result.nutrition_per_serving,{protein_g:10});assert.equal(result.partial_recipe_total.energy_kcal,200);assert.equal(result.nutrient_coverage.energy_kcal,1);assert.equal(result.complete,true);
});
test('incomplete ingredient clears prior snapshot/multiplier and calculation is incomplete',async()=>{
 const recipe=await insertRecipe(),food=await insertFood();
 const id=(await actor(owner,"insert into public.recipe_ingredients(recipe_id,food_id,ingredient,weight_grams) values($1,$2,'Ingredient',100) returning id",[recipe,food])).rows[0].id;
 await actor(owner,'select public.recalculate_recipe_nutrition($1)',[recipe]);
 await actor(owner,'update public.recipe_ingredients set food_id=null where id=$1',[id]);
 const result=(await actor(owner,'select public.recalculate_recipe_nutrition($1) result',[recipe])).rows[0].result;assert.equal(result.complete,false);
 const row=(await actor(owner,'select calculation_basis,nutrition_multiplier,nutrition_snapshot from public.recipe_ingredients where id=$1',[id])).rows[0];assert.deepEqual(row,{calculation_basis:null,nutrition_multiplier:null,nutrition_snapshot:{}});
});
test('empty/non-object nutrient data produces no fabricated total or complete result',async()=>{
 const recipe=await insertRecipe(),food=await insertFood([]);await actor(owner,"insert into public.recipe_ingredients(recipe_id,food_id,ingredient,quantity,unit) values($1,$2,'Ingredient',1,'servings')",[recipe,food]);
 const r=(await actor(owner,'select public.recalculate_recipe_nutrition($1) r',[recipe])).rows[0].r;assert.equal(r.complete,false);assert.deepEqual(r.recipe_total,{});
 await actor(owner,'delete from public.recipe_ingredients where recipe_id=$1',[recipe]);
 assert.equal((await actor(owner,'select public.recalculate_recipe_nutrition($1) r',[recipe])).rows[0].r.complete,false);
});
test('calculator RPC denies member/unsupported staff/inactive/pending/anonymous',async()=>{
 const id=await insertRecipe();for(const u of [support,inactive,pending,member])await assert.rejects(actor(u,'select public.recalculate_recipe_nutrition($1)',[id]),/Not authorized/);
 await assert.rejects(actor(null,'select public.recalculate_recipe_nutrition($1)',[id],'anon'),/permission denied/);
});
test('composition author writes and deletion are gated; blank duration and schedule persist',async()=>{
 const recipe=await insertRecipe(),meal=await val("insert into public.meal_plan_templates(methodology_id,title) values($1,'Meal') returning id",[nutrition]);
 const exercise=await val("insert into public.exercise_catalog(methodology_id,name,category) values($1,'Exercise','strength') returning id",[fitness]);
 const workout=await val("insert into public.workout_templates(methodology_id,title) values($1,'Workout') returning id",[fitness]);
 const program=await val("insert into public.fitness_programs(methodology_id,title,weeks) values($1,'Program',12) returning id",[fitness]);
 const sqls=[['meal_plan_template_items',"insert into public.meal_plan_template_items(template_id,recipe_id,day_number,meal_slot,sort_order) values($1,$2,1,'breakfast',0) returning id",[meal,recipe]],['workout_template_exercises',"insert into public.workout_template_exercises(workout_id,exercise_id,sets,reps,duration_seconds,rest_seconds) values($1,$2,3,'10',null,60) returning id",[workout,exercise]],['fitness_program_workouts',"insert into public.fitness_program_workouts(program_id,workout_id,week_number,day_number) values($1,$2,12,7) returning id",[program,workout]]];
 for(const [table,sql,args]of sqls){const id=(await actor(owner,sql,args)).rows[0].id;await assert.rejects(actor(support,sql,args),/row-level security/);assert.equal((await actor(member,`delete from public.${table} where id=$1 returning id`,[id])).rowCount,0);assert.equal((await actor(owner,`delete from public.${table} where id=$1 returning id`,[id])).rowCount,1);}
});
test('all promoted tables retain RLS and definer functions have fixed empty search path',async()=>{
 const rows=(await q("select relname,relrowsecurity from pg_class where relname=any($1)",[['food_catalog','recipes','recipe_ingredients','meal_plan_templates','meal_plan_template_items','exercise_catalog','workout_templates','workout_template_exercises','fitness_programs','fitness_program_workouts','nutrition_methodologies','fitness_methodologies','nutrition_nutrient_catalog']])).rows;
 assert.equal(rows.length,13);assert(rows.every(r=>r.relrowsecurity));
 for(const fn of ['private.can_author_durable_content()','public.recalculate_recipe_nutrition(uuid)'])assert.match(await val('select proconfig::text from pg_proc where oid=$1::regprocedure',[fn]),/search_path=\\"\\"|search_path=""/);
});

test('missing recipe servings never masquerade as per-serving nutrition',async()=>{
 const recipe=await insertRecipe(),food=await insertFood();
 await actor(owner,"insert into public.recipe_ingredients(recipe_id,food_id,ingredient,quantity,unit) values($1,$2,'Ingredient',1,'servings')",[recipe,food]);
 for(const servings of [null]){await actor(owner,'update public.recipes set servings=$2 where id=$1',[recipe,servings]);const r=(await actor(owner,'select public.recalculate_recipe_nutrition($1) r',[recipe])).rows[0].r;assert.deepEqual(r.nutrition_per_serving,{});assert.equal(r.complete,false);assert.deepEqual(r.recipe_total,{energy_kcal:100,protein_g:10});}
});

test('only a learning manager can edit a course module, with lessons and publication intact', async () => {
  const course = await val("insert into learning_courses(course_key,title,status) values($1,'Daily routines','published') returning id", [randomUUID()]);
  const inserted = await actor(owner, `insert into learning_modules(course_id,module_key,title,module_order)
    values($1,'routine','Evening',3) returning id`, [course]);
  const moduleId = inserted.rows[0].id;
  const lessonId = await val(`insert into learning_lessons(module_id,lesson_key,title,lesson_order,status)
    values($1,'steps','Small steps',1,'published') returning id`, [moduleId]);
  const edit = uid => actor(uid, `update learning_modules set title='Morning', description='Set a goal.', module_order=1
    where id=$1 and course_id=$2 and title='Evening' and module_order=3 and description is null
    returning id,module_key,active`, [moduleId, course]);
  for (const [role, uid] of Object.entries({ member, support, pending, inactive })) {
    assert.equal((await edit(uid)).rowCount, 0, role);
    await assert.rejects(actor(uid, `insert into learning_modules(course_id,module_key,title,module_order)
      values($1,'denied','Denied',4)`, [course]), /row-level security/, role);
  }
  assert.deepEqual((await edit(owner)).rows, [{ id: moduleId, module_key: 'routine', active: true }]);
  assert.equal((await edit(owner)).rowCount, 0, 'the old values cannot overwrite a subsequent edit');
  const result = await q(`select m.title,m.description,m.module_order,l.status from learning_modules m
    join learning_lessons l on m.id=l.module_id where l.id=$1 and m.id=$2`, [lessonId, moduleId]);
  assert.deepEqual(result.rows, [{ title: 'Morning', description: 'Set a goal.', module_order: 1, status: 'published' }]);
});

test('import review holds the whole calculation and preserves editorial access', async () => {
  const recipe = await insertRecipe();
  const food = await insertFood();
  await q("insert into public.recipe_ingredients(recipe_id,food_id,ingredient,weight_grams) values($1,$2,'Fixture',50)", [recipe, food]);
  const meta = {cronometer_import: {source_id: "1", previous_record: {ingredients: []}}};
  await q("update public.recipes set nutrition_calculation_meta=$2,nutrition=$3 where id=$1",
    [recipe, meta, {energy_kcal: 400}]);
  const snapshot = async () => (await q(`
    select r.nutrition, r.nutrition_calculation_meta, r.nutrition_calculated_at,
           i.calculation_basis, i.nutrition_multiplier, i.nutrition_snapshot
    from public.recipes r join public.recipe_ingredients i on i.recipe_id=r.id where r.id=$1
  `, [recipe])).rows;
  const before = await snapshot();
  for (const id of [owner, admin, coach]) {
    await assert.rejects(actor(id, "select public.recalculate_recipe_nutrition($1)", [recipe]),
      {code: "23514", message: /editorial review/});
    assert.deepEqual(await snapshot(), before);
  }
  await assert.rejects(actor(member, "select public.recalculate_recipe_nutrition($1)", [recipe]), /Not authorized/);
  for (const update of ["nutrition_calculation_meta='{}'", "nutrition_calculated_at=now()"]) {
    await assert.rejects(actor(owner, 'update public.recipes set ' + update + ' where id=$1', [recipe]),
      {code: "23514", message: /editorial review/});
  }
  await actor(owner, "update public.recipes set instructions='Fixture method' where id=$1", [recipe]);
  assert.equal(await val("select instructions from public.recipes where id=$1", [recipe]), "Fixture method");
  assert.deepEqual(await snapshot(), before);
});

test('resource storage restricts authoring, cleanup and unassigned file access', async () => {
  const path=randomUUID()+'.pdf';
  const upload=(uid,name)=>actor(uid,
    "insert into storage.objects(id,bucket_id,name,owner_id) values ($1,'learning-resources',$2,$3)",
    [randomUUID(),name,uid]);
  const files=uid=>actor(uid,"select name from storage.objects where bucket_id='learning-resources'");
  const remove=uid=>actor(uid,"delete from storage.objects where bucket_id='learning-resources' and name=$1",[path]);
  assert.equal(await val("select public from storage.buckets where id='learning-resources'"),false);
  await assert.rejects(upload(owner,'untrusted.html'),/row-level security/);
  await upload(owner,path);
  for (const uid of [member,inactive,pending,support]) {
    await assert.rejects(upload(uid,randomUUID()+'.pdf'),/row-level security/);
    assert.equal((await files(uid)).rowCount,0);
  }
  assert.equal((await files(owner)).rowCount,1);
  assert.equal((await remove(admin)).rowCount,0);
  assert.equal((await remove(owner)).rowCount,1);
  await upload(owner,path);
  await actor(owner,`insert into public.resource_library(resource_key,title,resource_type,resource_url,status,created_by)
    values ($1,'Guide','pdf',$2,'draft',$3)`,[randomUUID(),'resource-file:'+path,owner]);
  assert.equal((await remove(owner)).rowCount,0);
  assert.equal((await files(member)).rowCount,0);
});
