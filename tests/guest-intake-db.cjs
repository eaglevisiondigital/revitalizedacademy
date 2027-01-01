'use strict';
// Only a disposable in-memory PostgreSQL database and synthetic answers.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {randomUUID} = require('node:crypto');
const {runInNewContext} = require('node:vm');
const {PGlite} = require('@electric-sql/pglite');
const read = file => readFileSync(join(__dirname, '..', file),'utf8');

function blankFixture() {
  const window = {};
  runInNewContext(read('member/intake/questions.js'), {window});
  const answers = {height:'N/A',weight:'N/A'};
  for (const [section,prefix] of [['Basic Info','basic'],['Part 1 - Discovery Profile','discovery'],['Part 2 - Health Diagnostic','health']]) {
    window.MK4[section].forEach((question,index)=>{
      if (Array.isArray(question)) question.slice(1).forEach((_,i)=>answers['rating'+(i+1)]='10');
      else answers[prefix+(index+1)] = 'N/A';
    });
  }
  assert.equal(Object.keys(answers).length,213);
  return answers;
}

test('Signed-out MK4 submissions remain private and separate from verified profiles', async t=>{
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA private;
    CREATE TABLE public.contacts(email text primary key, name text);
    INSERT INTO public.contacts VALUES ('fixture@example.invalid','Unchanged');
    CREATE TABLE private.mk4_profiles(answers jsonb);
    ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
  `);
  await db.exec(read('supabase/environment-migrations/member-app/20270101001800_guest_intake.sql'));
  const id = randomUUID(), email = 'fixture@example.invalid', name='Example Visitor', answers=blankFixture();
  const first = {id};
  const submit = async (options={})=>{
    const o = {id:randomUUID(),name,email,answers,consent:true,...options};
    return (await db.query('select public.submit_guest_intake($1,$2,$3,$4::jsonb,$5) as ok',
      [o.id,o.name,o.email,JSON.stringify(o.answers),o.consent])).rows[0].ok;
  };
  const count = async ()=> (await db.query('SELECT count(*)::int n FROM private.guest_intake_submissions')).rows[0].n;
  await t.test('No direct privileges or anonymous schema grants',async()=>{
    for(const role of ['anon','authenticated','service_role']) {
      const row=(await db.query(`select
        has_table_privilege($1,'private.guest_intake_submissions','SELECT,INSERT,DELETE,UPDATE,TRUNCATE,REFERENCES,TRIGGER') direct,
        has_schema_privilege($1,'private','USAGE') usage,
        relrowsecurity as rls
        from pg_class where oid='private.guest_intake_submissions'::regclass`,[role])).rows[0];
      assert.deepEqual(row,{direct:false,usage:false,rls:true});
      await db.exec('set role '+role);
      await assert.rejects(count(),{code:'42501'});
      if(role!=='anon') await assert.rejects(submit(),{code:'42501'});
      await db.exec('reset role');
    }
    assert.equal(await count(),0);
  });
  await db.exec('set role anon');
  await t.test('Consent, identity, types, exact keys, size and rating bounds',async()=>{
    for(const bad of [{id:null},{name:null},{name:'   '},{name:'X'.repeat(121)},{email:null},{email:'a@b'},
      {email:'invalid mail@example.invalid'},{email:'a'.repeat(245)+'@example.invalid'},
      {consent:null},{consent:false},{answers:null},{answers:[]},{answers:{}},
      ...[{basic1:undefined},{health133:undefined,lead1:'ignore'},{discovery63:null},{rating2:5},
          {height:[]},{weight:'\n  '},{rating1:'0'},{rating12:'11'},{basic4:'x'.repeat(3001)},
          {contact_id:randomUUID()}].map(extra=>({answers:{...answers,...extra}}))]){
      await assert.rejects(submit(bad),{code:'22023'});
    }
  });
  await t.test('One row on retry, no overwrite by conflicting replay',async()=>{
    assert.equal(await submit({...first,email:' FIXTURE@EXAMPLE.INVALID ',name:' '+name+' '}),true);
    assert.equal(await submit(first),true);
    for(const changed of [{email:'other@example.invalid'},{name:'Different'},{answers:{...answers,health2:'Changed'}}]){
      await assert.rejects(submit({...first,...changed}),{code:'23505'});
    }
    await db.exec('reset role');
    assert.equal(await count(),1);
    assert.deepEqual((await db.query('select full_name,email,mk4_edition,consent_given,answers,received_at is not null as saved from private.guest_intake_submissions')).rows,
      [{full_name:name,email,mk4_edition:2,consent_given:true,answers,saved:true}]);
    assert.deepEqual((await db.query('select * from public.contacts')).rows,[{name:'Unchanged',email}]);
    assert.equal((await db.query('select * from private.mk4_profiles')).rows.length,0);
    await db.exec('set role anon');
  });
  await t.test('Hourly inbox limits do not break exact retries',async()=>{
    assert.equal(await submit(),true);
    assert.equal(await submit(),true);
    await assert.rejects(submit({email:email.toUpperCase()}),{code:'P0001'});
    await db.exec('reset role');
    assert.equal(await count(),3);
    await db.exec(`insert into private.guest_intake_submissions(submission_id,full_name,email,answers,consent_given)
      select gen_random_uuid(), 'Synthetic', 'synthetic'||i||'@example.invalid', '{}'::jsonb,true from generate_series(1,97) i;
      set role anon;`);
    await assert.rejects(submit({email:'another@example.invalid'}),{code:'P0001'});
    assert.equal(await submit(first),true);
    await db.exec("reset role; update private.guest_intake_submissions set received_at=now()-interval '2 hours'; set role anon");
    assert.equal(await submit(),true);
  });
});
