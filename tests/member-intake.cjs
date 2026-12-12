// Synthetic local PostgreSQL and DOM exercise. No hosted users or files.
const {PGlite}=require('@electric-sql/pglite');
const {JSDOM}=require('jsdom');
const fs=require('node:fs'), assert=require('node:assert/strict');
const read=path=>fs.readFileSync(path,'utf8');
const db=new PGlite();
const [a,b,coach]=[1,2,3].map(n=>'00000000-0000-4000-8000-00000000000'+n);
const migration=name=>read('supabase/migrations/'+fs.readdirSync('supabase/migrations').find(x=>x.endsWith(name+'.sql')));
async function setup(){
  await db.exec(`
    create role authenticated; create role anon; create role service_role;
    create schema private; create schema auth;
    grant usage on schema private,auth to authenticated;
    create function auth.uid() returns uuid language sql as $$select current_setting('app.actor')::uuid$$;
    create table contacts(id uuid primary key,first_name text,last_name text,email text);
    create table client_access(contact_id uuid,user_id uuid,status text,membership_id uuid,needs_onboarding_claim boolean);
    create table client_memberships(id uuid,activation_id uuid,status text);
    create table journey_enrollment_activations(id uuid,access_status text);
    create table staff_access(user_id uuid,role text);
    create table client_coach_assignments(contact_id uuid,coach_user_id uuid,status text);
    create function private.enrollment_gates_complete(journey_enrollment_activations) returns boolean language sql as $$select true$$;
    create function private.active_staff_session() returns boolean language sql as $$select auth.uid()='CLIENT_C'$$;
    create function private.staff_can_access_contact(uuid,uuid) returns boolean language sql as $$select true$$;
    create function private.staff_has_permission(uuid,text) returns boolean language sql as $$select true$$;
    create table private.vitality_assessment_drafts(id uuid default gen_random_uuid(),contact_id uuid,status text,verified_at timestamptz,
      completed_at timestamptz,snapshot jsonb,identity jsonb);
    insert into contacts values('CLIENT_A','Test','A','a@example.invalid'),('CLIENT_B','Test','B','b@example.invalid');
    insert into client_access select id,id,'active',id,false from contacts;
    insert into client_memberships select id,id,'active' from contacts;
    insert into journey_enrollment_activations select id,'active' from contacts;
    insert into staff_access values('CLIENT_C','coach');
    insert into client_coach_assignments values('CLIENT_A','CLIENT_C','active');
    insert into private.vitality_assessment_drafts(contact_id,status,verified_at,completed_at,snapshot,identity)
    values ('CLIENT_A','completed',now(),now(),
    '{"pathway":"Adult","fields":{"assessment_for":[{"type":"radio","value":"Myself","checked":true}],
    "most_concerning_symptoms":[{"type":"textarea","value":"Fatigue"}],
    "bowel_movement_frequency":[{"type":"select-one","value":"1/day"}],
    "primary_goals":[{"type":"checkbox","value":"Sleep","checked":true},{"type":"checkbox","value":"Energy","checked":false}]}}',
    '{"first_name":"Test","last_name":"A","email":"a@example.invalid","phone":"555","referral_source":"Friend / Family"}');
    insert into private.vitality_assessment_drafts(contact_id,status,verified_at,completed_at,snapshot,identity)
    select 'CLIENT_B','completed',now(),now(),replace(snapshot::text,'Myself','My spouse')::jsonb,identity from private.vitality_assessment_drafts;
  `.replaceAll('CLIENT_A',a).replaceAll('CLIENT_B',b).replaceAll('CLIENT_C',coach));
  const helpers=migration('scoped_habit_tracking');
  await db.exec(helpers.slice(helpers.indexOf('CREATE FUNCTION'),helpers.indexOf('CREATE FUNCTION private.habit_membership_matches')));
  const vitality=migration('vitality_assessment_staff_review');
  await db.exec(vitality.slice(vitality.indexOf('create or replace function private.vitality_snapshot_values'),vitality.indexOf('create or replace function private.vitality_snapshot_first_text')));
  await db.exec(migration('member_mk4_intake'));
  await db.exec(migration('mk4_existing_coaching_members'));
  await db.exec(`
    alter table public.client_memberships add column primary_contact_id uuid;
    update public.client_memberships set primary_contact_id=id;
    alter table public.journey_enrollment_activations add column contact_id uuid;
    create function private.client_migration_access(uuid) returns boolean language sql as $$select $1=auth.uid()$$;
    create function private.coaching_file_member_entitled(uuid) returns boolean language sql as $$select $1='${b}'::uuid$$;
    set role authenticated;
  `);
}
const actor=id=>db.exec("set app.actor='"+id+"'");
async function call(op,target=null,payload={}){
  return (await db.query('select public.mk4_intake($1,$2,$3) as result',[op,target,JSON.stringify(payload)])).rows[0].result;
}
async function until(fn){
  for(let i=0;i<300;i++){if(fn())return;await new Promise(resolve=>setTimeout(resolve,5));}
  throw Error('Timed out waiting for '+fn);
}
// The hosted Client Files service is represented by an isolated Storage/view fixture.
const docs=new Map(),objects=new Map();
function files(id){
  return {
    from(table){
      if(table==='my_client_files'){
        const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>({data:[...docs.values()].filter(d=>d.title==='Coaching plan'&&d.member_visible&&d.contact_id===id)})};
        return q;
      }
      assert.equal(table,'client_documents');
      assert.equal(id,coach);
      return {
        insert(row){
          assert.equal(row.contact_id,a);
          assert.equal(row.member_visible,true);
          assert.equal(row.title,'Uploading coaching plan');
          docs.set(row.id,row);
          return {};
        },
        update(changes){
          let doc;
          const q={eq(k,v){if(k==='id')doc=docs.get(v);assert.equal(doc[k],v);return q;},select:()=>q,
            single(){assert(objects.has(doc.storage_path));Object.assign(doc,changes);return {};}};
          return q;
        }
      };
    },
    storage:{from(bucket){
      assert.equal(bucket,'client-documents');
      return {
        upload(path,file){assert.equal(id,coach);objects.set(path,file);return {};},
        download(path){assert(path.startsWith(id+'/'));return {data:objects.get(path)};}
      };
    }}
  };
}
async function page(id){
  await actor(id);
  const {window:w}=new JSDOM(read('member/intake/index.html'),{runScripts:'outside-only',url:'https://example.invalid/member/intake/'+(id===coach?'?coach':'')});
  w.RVA_ENV={};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.supabase={createClient:()=>({
    ...files(id),auth:{onAuthStateChange(){},getUser:async()=>({data:{user:{id}}})},
    rpc:async(name,{op,target,payload})=>({data:await call(op,target,payload)})
  })};
  for(const f of ['portal/vitality-question-catalog.js','member/intake/questions.js','member/intake/intake.js'])w.eval(read(f));
  assert.deepEqual(Array.from(Object.values(w.MK4),x=>x.length),[19,4,63,133]);
  await until(()=>w.document.querySelector('#profile').children.length);
  return w;
}
const find=(w,label)=>[...w.document.querySelectorAll('button')].find(x=>x.textContent===label);
async function fill(id){
  const w=await page(id),seen=new Set();
  while(w.document.querySelector('form')){
    const first=w.document.querySelector('form [name]');
    for(const input of w.document.querySelectorAll('form [name]')){
      assert(!seen.has(input.name));
      seen.add(input.name);
      input.value=input.tagName==='SELECT'?'7':'Test answer';
      input.dispatchEvent(new w.Event('input'));
    }
    (find(w,'Save and continue')||find(w,'Finish profile')).click();
    await until(()=>!first.isConnected);
  }
  assert(find(w,'Update your profile'));
  find(w,'Update your profile').click();
  const update=w.document.querySelector('form [name]');
  assert.equal(update.value,'Test answer');
  update.value='Revised';
  update.dispatchEvent(new w.Event('input'));
  find(w,'Save updates').click();
  await until(()=>find(w,'Update your profile'));
  assert.equal((await call('read')).answers[update.name],'Revised');
  w.close();
  return seen;
}
(async()=>{
  await setup();
  await actor(a);
  const r=await call('read');
  assert.deepEqual(r.roadmap.primary_goals,['Sleep']);
  assert.deepEqual(Object.keys(r.carried).sort(),['health3','health93','lead1','lead2','lead3','lead6']);
  await assert.rejects(call('finish',null,{revision:0,source:r.source,answers:{}}));
  await assert.rejects(call('upload',null,{pdf:'invalid'}));
  await assert.rejects(db.query('select * from private.mk4_profiles'));
  const draft=await call('save',null,{revision:0,source:r.source,answers:{lead4:'Draft'}});
  assert.equal(draft.completed,null);
  assert.equal((await call('read')).answers.lead4,'Draft');
  const partial=await fill(a);
  await assert.rejects(call('save',null,{revision:0,source:r.source,answers:{}}));
  await actor(b);
  assert.equal((await call('read')).source,null);
  await db.exec("reset role; delete from private.vitality_assessment_drafts where contact_id='"+b+"'; set role authenticated");
  await db.exec(`reset role; update client_memberships set activation_id=null;
    update journey_enrollment_activations set contact_id=id; set role authenticated`);
  await assert.rejects(call('read')); // Enrollment must never fall through.
  await db.exec('reset role; delete from journey_enrollment_activations; set role authenticated');
  await actor(a);
  await assert.rejects(call('read')); // Lacks coaching entitlement.
  await db.exec(`reset role; update client_memberships set activation_id=id where id='${a}';
    insert into journey_enrollment_activations values ('${a}','active','${a}'); set role authenticated`);
  const full=await fill(b);
  assert.equal(full.size,232);
  assert.equal(partial.size,226);
  assert.deepEqual([...full].filter(k=>!partial.has(k)).sort(),Object.keys(r.carried).sort());
  await assert.rejects(call('read',a));
  const w=await page(coach),select=w.document.querySelector('select');
  assert.equal(select.options.length,2);
  select.value=a;
  select.dispatchEvent(new w.Event('change'));
  await until(()=>find(w,'Upload plan'));
  assert.match(w.document.body.textContent,/Fatigue/);
  assert.match(w.document.body.textContent,/Test answer/);
  await assert.rejects(call('read',b));
  await assert.rejects(call('upload',a,{pdf:'YmFk'}));
  const bytes=Buffer.from('%PDF-1.4\nsynthetic plan\n%%EOF');
  const input=w.document.querySelector('input');
  Object.defineProperty(input,'files',{value:[new w.File([bytes],'plan.pdf')]});
  const original=w.Blob.prototype.slice;
  w.Blob.prototype.slice=function(...args){
    const chunk=original.apply(this,args);
    chunk.text=()=>new Promise(resolve=>{const reader=new w.FileReader();reader.onload=()=>resolve(reader.result);reader.readAsText(chunk);});
    return chunk;
  };
  find(w,'Upload plan').click();
  await until(()=>w.document.body.textContent.includes('Shared in Client Files.'));
  w.close();
  const member=await page(a);
  await until(()=>find(member,'Download plan (PDF)'));
  let downloaded;
  member.URL.createObjectURL=file=>{downloaded=file;return 'blob:test';};
  member.HTMLAnchorElement.prototype.click=()=>{};
  find(member,'Download plan (PDF)').click();
  await until(()=>downloaded);
  const result=await new Promise(resolve=>{const reader=new member.FileReader();reader.onload=()=>resolve(reader.result);reader.readAsArrayBuffer(downloaded);});
  assert.deepEqual(Buffer.from(result),bytes);
  member.close();
  await actor(b);
  const other=await page(b);
  await until(()=>other.document.body.textContent.includes('No plan uploaded yet.'));
  assert(!find(other,'Download plan (PDF)'));
  other.close();
  await db.exec("reset role; update client_access set status='suspended'; set role authenticated");
  await assert.rejects(call('read'));
  console.log('PASS 232 full, 226 with Roadmap, scoped review and private plan round trip');
})().catch(e=>{console.error(e.message,e.stack?.slice(0,500),e.position);process.exitCode=1;}).finally(()=>db.close());
