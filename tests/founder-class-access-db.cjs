'use strict';
const {db,install,first,role,events,staff,zoom,register,plan} = require('./founder-recurrence-db.cjs');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const rules={name:'Kids under 12',visibility:'kids',registration:'kids'};
async function prepareAccess() {
  await install();
  await db.exec('reset role');
  for(const path of ['../supabase/environment-migrations/hhl-preview/20261215171551_hhl_class_access.sql',
    'founder-class-eligibility.sql']) await db.exec(readFileSync(join(__dirname,path),'utf8'));
  await db.exec('set role authenticated');
  await role(1);
}
async function run(){
  await prepareAccess();
  const save=fields=>staff('class-save',{...plan,...fields});
  const kids={...plan,title:'Junior movement',class_type_id:'',type_rules:rules};
  const a=await save(kids);
  const [type]=(await staff('overview')).class_types;
  const b=await save({class_type_id:type.id,title:'Junior balance'});
  const c=await save({title:'Open to members'});
  const d=await save({title:'View only',class_type_id:'',type_rules:{...rules,name:'Junior demo',visibility:'members'}});
  await assert.rejects(save({...kids,type_rules:{...rules,name:'Invalid',registration:'members'}}),{code:'23514'});
  await assert.rejects(save({...kids,type_rules:{...rules,name:'kids UNDER 12'}}),{code:'23505'});
  const forActor=async n=>{await role(n);return events()};
  const future=(rows,series)=>rows.find(row=>row.id===series.id && Date.parse(row.starts_at)>Date.now());
  const child=await forActor(2);
  const row=future(child,a);
  assert.equal(row.can_join,true);
  assert.ok(future(child,b));
  assert.equal(await register(row),true);
  assert.equal(await zoom(row),plan.zoom_url);
  assert.doesNotMatch(JSON.stringify(child),/guardian_contact_id|class_type_id|birth|zoom\.us/);
  const parent=await forActor(12);
  assert.equal(future(parent,a).registered,false);
  await register(row);
  assert.equal(await zoom(row),plan.zoom_url);
  const other=await forActor(13);
  assert.equal(other.some(e=>[a.id,b.id].includes(e.id)),false);
  assert.ok(future(other,c));
  assert.ok(other.some(e=>e.kind==='health_hope'));
  assert.equal(future(other,d).can_join,false);
  await assert.rejects(register(future(other,d)),{code:'22023'});
  await assert.rejects(register(row),{code:'22023'});
  assert.equal(await zoom(row),null);
  await assert.rejects(save(kids),{code:'42501'});
  for (const call of ["private.hhl_schedule_before_access()","private.hhl_kids_eligible(current_date)",
    "private.hhl_operations_recurrence('overview','{}')","(select count(*) from private.hhl_class_types)"])
    await assert.rejects(first(call),{code:'42501'});
  await db.exec("reset role;update public.household_members set guardian_contact_id=null;set role authenticated");
  assert.equal(future(await forActor(12),a),undefined);
  assert.equal(await zoom(row),null);
  await role(1);
  const edit={id:a.id,revision:1,class_type_id:type.id,type_rules:{...rules,registration:'closed',revision:1}};
  await save(edit);
  await assert.rejects(save({...edit,revision:2}),{code:'40001'});
  assert.equal((await staff('overview')).classes.find(item=>item.id===a.id).revision,2);
  const changed=await forActor(2);
  assert.equal(future(changed,a).can_join,false);
  assert.equal(future(changed,b).can_join,false);
  assert.equal(await zoom(row),null);
  await assert.rejects(register(row),{code:'22023'});
  console.log('Family boundaries, schedule visibility, direct registration, link revocation and shared edits passed.');
}
module.exports={prepareAccess,rules};
if(require.main===module)run().catch(error=>{console.error(error.message,error.where,error.stack);process.exitCode=1}).finally(()=>db.close());
