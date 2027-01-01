'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');

if(!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||'')||
    process.env.PGDATABASE!==process.env.RVA_TEST_DATABASE||process.env.PGHOST!=='127.0.0.1')
  throw Error('Disposable loopback test database required');
const db=new Client();
before(()=>db.connect());
after(()=>db.end());
const first=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];

test('Coaching provides six core app benefits and preserves custom limits and exclusions',async()=>{
  await db.query('BEGIN');
  try {
    const member=randomUUID();
    await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',[member,member+'@example.invalid']);
    const contact=await first('SELECT contact_id FROM public.profiles WHERE user_id=$1',[member]);
    await db.query("INSERT INTO public.program_catalog(program_code,name,program_type) VALUES('test-coaching','TEST coaching','coaching')");
    const membership=await first(`INSERT INTO public.client_memberships(primary_contact_id,program_code,status)
      VALUES($1,'test-coaching','pending') RETURNING id`,[contact]);
    await db.query("UPDATE public.client_memberships SET status='active' WHERE id=$1",[membership]);
    const active=()=>first(`SELECT coalesce(jsonb_agg(entitlement_key ORDER BY entitlement_key),'[]'::jsonb)
      FROM public.membership_entitlements WHERE membership_id=$1 AND status='active'`,[membership]);
    assert.deepEqual(await active(),['biometrics','fitness_plans','habit_builder','nutrition_plans','platform_access','tracking']);
    await db.query(`UPDATE public.program_entitlement_templates SET active=false
      WHERE program_code='test-coaching' AND entitlement_key='habit_builder';
      UPDATE public.program_entitlement_templates SET label='TEST custom nutrition',limit_value=3
      WHERE program_code='test-coaching' AND entitlement_key='nutrition_plans';
      INSERT INTO public.program_entitlement_templates(program_code,entitlement_key,label)
        VALUES ('test-coaching','private_coaching','TEST personal coaching');
      SELECT private.seed_coaching_app_benefits('test-coaching');`);
    const benefits=await first(`SELECT jsonb_object_agg(entitlement_key,
      jsonb_build_object('label',label,'limit',limit_value))
      FROM public.membership_entitlements WHERE status='active' AND membership_id=$1`,[membership]);
    assert.deepEqual(benefits.nutrition_plans,{label:'TEST custom nutrition',limit:3});
    assert.equal(benefits.private_coaching.label,'TEST personal coaching');
    assert.equal(benefits.habit_builder,undefined);
    assert.equal(await first("SELECT has_function_privilege('authenticated','private.seed_coaching_app_benefits(text)','EXECUTE')"),false);
    await db.query("UPDATE public.client_memberships SET status='paused' WHERE id=$1",[membership]);
    assert.deepEqual(await active(),[]);
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  } finally {await db.query('ROLLBACK');}
});
