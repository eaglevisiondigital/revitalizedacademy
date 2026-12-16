'use strict';
// Disposable PostgreSQL only. No payments, external requests or customer records.
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const {prepareAccess,rules} = require('./founder-class-access-db.cjs');
const {db,id,first,role,events,staff,zoom,register,plan} = require('./founder-recurrence-db.cjs');
const purchase = {...rules,purchase_required:true};
const fixture = '/classes/fixture-only';
const save = fields => staff('class-save',{...plan,description:'Registered class content',...fields});
const choose = (rows,series) => rows.find(row=>row.id===series.id && Date.parse(row.starts_at)>Date.now());

async function setup(){
  await prepareAccess();
  await db.exec('reset role');
  await db.exec(readFileSync(join(__dirname,
    '../supabase/environment-migrations/hhl-preview/20261216105621_hhl_class_entitlements.sql'),'utf8'));
  await db.exec('set role authenticated');
  await role(1);
}
async function authorizeFixture(typeId){
  await db.exec('reset role');
  await db.query("update private.hhl_class_types set approved_buy_path=$1,sales_summary='Fixture class details' where id=$2",
    [fixture,typeId]);
  await db.query('insert into private.hhl_class_entitlements(user_id,class_type_id) values ($1,$2)',[id(12),typeId]);
  await db.exec('set role authenticated');
}
async function run(){
  await setup();
  const a = await save({class_type_id:'',type_rules:{...purchase,approved_buy_path:'/unapproved'}});
  const overview = await staff('overview');
  const [type] = overview.class_types;
  assert.equal(overview.class_purchase_supported,true);
  assert.equal(type.purchase_required,true);
  assert.equal(type.sales_ready,false);
  const b = await save({title:'Same pass',class_type_id:type.id});
  const c = await save({title:'Different pass',class_type_id:'',type_rules:{...purchase,name:'Other'}});
  const d = await save({title:'Included'});
  const restricted = await save({title:'View only for adults',class_type_id:'',
    type_rules:{...purchase,name:'Junior',visibility:'members'}});
  await role(12);
  const noOffer = choose(await events(),a);
  assert.equal(noOffer.can_join,false);
  assert.equal(noOffer.buy_path,null);
  await assert.rejects(register(noOffer),{code:'22023'});
  await assert.rejects(save({class_type_id:type.id}),{code:'42501'});
  for(const call of ['private.hhl_audience_schedule()','private.hhl_schedule_before_access()',
    '(select count(*) from private.hhl_class_entitlements)','(select count(*) from private.hhl_class_types)']){
    await assert.rejects(first(call),{code:'42501'});
  }
  await assert.rejects(db.query('insert into private.hhl_class_entitlements(user_id,class_type_id) values ($1,$2)',
    [id(12),type.id]),{code:'42501'});
  await db.exec('reset role');
  for(const url of ['//other.test/path','/../x','https://other.test','/classes/ok?to=bad','/a%2fb','/\\other.test']){
    await assert.rejects(db.query('update private.hhl_class_types set approved_buy_path=$1',[url]),{code:'23514'});
  }
  await db.query("update private.hhl_class_types set approved_buy_path=$1 where name='Junior'",[fixture]);
  await authorizeFixture(type.id);
  const entitled = await events();
  const row = choose(entitled,a);
  assert.equal(row.can_join,true);
  assert.equal(row.buy_path,undefined);
  assert.equal(row.description,'Registered class content');
  assert.equal(choose(entitled,b).can_join,true);
  assert.equal(choose(entitled,c).can_join,false);
  assert.equal(choose(entitled,d).purchase_required,undefined);
  assert.equal(entitled.some(i=>i.kind==='health_hope'),true);
  assert.equal(await zoom(row),null);
  assert.equal(await register(row),true);
  assert.equal(await zoom(row),plan.zoom_url);
  await role(2);
  const child = choose(await events(),a);
  assert.equal(child.can_join,false);
  assert.equal(child.purchase_required,true);
  assert.equal(child.buy_path,fixture);
  assert.equal(child.sales_summary,'Fixture class details');
  assert.equal(child.description,undefined);
  assert.equal(child.has_zoom,false);
  await assert.rejects(register(row),{code:'22023'});
  assert.equal(await zoom(row),null);
  await role(13);
  const outsider = await events();
  assert.equal(choose(outsider,a),undefined);
  assert.equal(choose(outsider,restricted).can_join,false);
  assert.doesNotMatch(JSON.stringify(outsider),/Fixture class details|fixture-only/);
  // A valid grant never overrides the recorded guardian/age restriction.
  await db.exec('reset role');
  await db.query('insert into private.hhl_class_entitlements(user_id,class_type_id) values ($1,$2)',[id(13),type.id]);
  await db.exec('set role authenticated');
  assert.equal(choose(await events(),a),undefined);
  await assert.rejects(register(row),{code:'22023'});
  assert.equal(await zoom(row),null);
  await role(1);
  await assert.rejects(events(),{code:'42501'});
  await assert.rejects(save({id:a.id,revision:1,class_type_id:type.id,
    type_rules:{...rules,revision:1,purchase_required:'false'}}),{code:'22023'});
  await save({id:a.id,revision:1,class_type_id:type.id,type_rules:{...rules,revision:1}});
  assert.equal((await staff('overview')).class_types.find(t=>t.id===type.id).purchase_required,true);
  await role(12);
  for(const change of ["granted_at=now()-interval '1 day',expires_at=now()-interval '1 minute'","expires_at=null,granted_at=now()+interval '2 days'",
    'granted_at=now(),revoked_at=now()']){
    await db.exec('reset role;update private.hhl_class_entitlements set '+change+';set role authenticated');
    assert.equal(choose(await events(),a).can_join,false);
    await assert.rejects(register(row),{code:'22023'});
    assert.equal(await zoom(row),null);
  }
  await db.exec('reset role;set role anon');
  await assert.rejects(events(),{code:'42501'});
  console.log('Class entitlements: eligible buyers, nonbuyers, audience, protected links, expiry, revocation and direct calls passed.');
}
module.exports={setup,authorizeFixture,fixture};
if(require.main===module)run().catch(e=>{console.error(e.message,e.where,e.stack);process.exitCode=1}).finally(()=>db.close());
