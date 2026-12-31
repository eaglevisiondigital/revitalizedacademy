'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {nutritionDb}=require('./fixtures/nutrition-db.cjs');
const migration=fs.readFileSync(__dirname +
  '/../supabase/environment-migrations/client-nutrition/20261230201452_diary_highlights.sql','utf8');
const client='00000000-0000-4000-8000-000000000001';
const other='00000000-0000-4000-8000-000000000002';
const coach='00000000-0000-4000-8000-000000000003';

test('Selections belong to one client. Assigned coaches can reorder and reset without editing any goals.',async t=>{
  const db=await nutritionDb({fullCatalog:true});
  t.after(()=>db.close());
  await db.exec(`
    insert into auth.users values ('${coach}');
    create table public.client_coach_assignments(contact_id uuid,coach_user_id uuid,status text,ended_at timestamptz);
    insert into public.client_coach_assignments values ('${client}','${coach}','active',null);
    create function private.active_staff_session() returns boolean language sql stable as
      $$select auth.uid()='${coach}' and current_setting('app.active')='on'$$;
    create function private.staff_has_permission(actor uuid, permission text) returns boolean language sql stable as
      $$select actor='${coach}' and (permission in ('health.private.view','coaching.view') or
        permission=current_setting('app.write_grant'))$$;
    create function private.staff_can_access_contact(actor uuid, contact uuid) returns boolean language sql stable as
      $$select actor='${coach}' and contact='${client}'$$;
    create function private.client_surface_staff_access(contact uuid) returns boolean language sql stable as
      $$select contact='${client}' and current_setting('app.assigned')='yes'$$;
    create function private.coaching_member_entitled(contact uuid) returns boolean language sql stable as
      $$select contact='${client}' and current_setting('app.entitled')='yes'$$;
  `);
  await db.exec(migration);
  await db.exec(`set app.user_id='${coach}'; set app.assigned='yes'; set app.entitled='yes';
    set app.active='on'; set app.write_grant='health.progress.manage'; set role authenticated;`);
  const scalar=async(sql,params=[])=>(await db.query('select '+sql+' as result',params)).rows[0].result;
  const read=id=>scalar('public.coach_get_diary_highlights($1)',[id]);
  const save=(keys,id=client)=>scalar('public.coach_set_diary_highlights($1,$2::text[])',[id,keys]);
  const mine=()=>scalar('public.get_my_diary_highlights()');
  const deny=fn=>assert.rejects(fn,e=>e.code==='42501');
  await deny(()=>db.query('select * from private.diary_highlights'));
  await deny(()=>scalar('private.diary_highlight_keys($1)',[client]));
  assert.deepEqual(await read(client),[]);
  assert.deepEqual(await save(['calcium_mg','energy_kcal','protein_g']),['calcium_mg','energy_kcal','protein_g']);
  await db.exec("reset role; update public.client_coach_assignments set ended_at=now(); set role authenticated");
  await deny(()=>read(client));
  await deny(()=>save([]));
  await db.exec("reset role; update public.client_coach_assignments set ended_at=null; set role authenticated");
  await deny(()=>read(other));
  await deny(()=>save([],other));
  for(const invalid of [null,['fake_key'],['vitamin_c_mg','vitamin_c_mg'],[null],['energy_kcal',null]]){
    await assert.rejects(()=>save(invalid),e=>e.code==='22023');
  }
  await assert.rejects(()=>scalar("public.coach_set_diary_highlights($1, array[['protein_g','energy_kcal']])",[client]),e=>e.code==='22023');
  await db.exec("set app.write_grant='none'");
  assert.deepEqual(await read(client),['calcium_mg','energy_kcal','protein_g']);
  await deny(()=>save([]));
  await db.exec("set app.write_grant='plan.override'");
  assert.deepEqual(await save(['protein_g','energy_kcal']),['protein_g','energy_kcal']);
  for(const [name,restore] of [['assigned','yes'],['active','on'],['entitled','yes']]){
    await db.exec("set app."+name+"='off'");
    await deny(()=>save([]));
    await deny(()=>read(client));
    await db.exec("set app."+name+"='"+restore+"'");
  }
  await db.exec("set app.user_id='"+client+"'");
  assert.deepEqual(await mine(),['protein_g','energy_kcal']);
  await deny(()=>save(['protein_g']));
  await db.exec("set app.user_id='"+other+"'");
  assert.deepEqual(await mine(),[]);
  await db.exec("set role anon");
  await deny(mine);
  await deny(()=>read(client));
  await db.exec(`reset role; update public.nutrition_nutrient_catalog set active=false where nutrient_key='protein_g';
    set app.user_id='${client}'; set role authenticated`);
  assert.deepEqual(await mine(),['energy_kcal']);
  await db.exec(`set app.user_id='${coach}'`);
  await assert.rejects(()=>save(['protein_g']),e=>e.code==='22023');
  assert.deepEqual(await save([]),[]);
  assert.deepEqual(await read(client),[]);
  await db.exec(`reset role; update public.client_access set status='inactive' where contact_id='${client}';
    set app.user_id='${client}'; set role authenticated`);
  await deny(mine);
});
