// Fictional records only. No network, provider account, credentials or persistent storage.
// Use the real RPC against PostgreSQL in memory. The other Journey tables supply
// just the fields of a completed non-client Journey, with no member entitlement.
import { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const migration = 'supabase/migrations/20261225004700_journey_lead_roadmap.sql';
const file = name => readFileSync(join(process.cwd(), name), 'utf8');
const lead = file('scripts/staging/v4-journey/lead.json');
export const hash = text => createHash('sha256').update(text).digest('hex');
if (hash(lead) !== '9529cd50e82cb532e41d555c94222858bd142acacfa24f2860c6cd556572cd6f') throw Error('Expected the approved fictional projection');
export const choices = JSON.parse(lead);
export const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const dates = offset => new Date(Date.now() + offset * 86400000).toISOString();
const links = [
  // The second token is held. The third is an unrelated link for the first person.
  ['a',1,11,21,true,1], ['b',2,12,22,true,1], ['c',3,11,21,true,1],
  ['d',4,11,21,true,-1], ['e',5,11,21,false,1], ['f',6,13,23,true,1],
].map(([letter,n,c,j,active,ttl]) => ({
  id:uuid(n),token_hash:hash(letter.repeat(64)),contact_id:uuid(c),journey_id:uuid(j),
  expires_at:dates(ttl),active,use_count:0,
}));

export const snapshot = {
  journey_link_id: uuid(1), lead_preview: choices,
  founder_approvals: ['Justyn Oliver','Elle Sherwood'].map((seat,i) => ({seat,actor:uuid(81+i),version:3})),
  plan: Array.from({length:40},(_,i) => 'Day ' + (i+1) + ': RVA_PRIVATE_DAY_' + String(i+1).padStart(2,'0')).join('\n'),
  body: 'RVA_PRIVATE_BODY', source_answers: 'RVA_PRIVATE_SNAPSHOT',
  history:['RVA_PRIVATE_HISTORY'], notes:'RVA_PRIVATE_FOUNDER_NOTE',
  signed_url:'https://example.invalid/RVA_PRIVATE_PDF',
};

export const reviewMigration = 'supabase/migrations/20261223151758_founder_roadmap_saved_case.sql';
export const sendMigration = 'supabase/migrations/20261225004600_journey_lead_send.sql';
export const workflow = 'scripts/staging/v4-journey/workflow.sql';
export const action = {
  contact_id:uuid(11),journey_id:uuid(21),journey_step_id:uuid(51),
  action_type:'email',status:'assigned',assigned_to:uuid(71),created_by:uuid(71),
  body:'Your next steps\nhttps://revitalizedacademy.com/journey/?token='+'a'.repeat(64),
  metadata:{journey_link_id:uuid(1),report_id:uuid(41),version:3},
};

export function reviewedDocument(plan=snapshot.plan) {
  const cards = choices.drivers.map(({driver,steps})=>[
    driver+' | 60','RVA_PRIVATE_FINDINGS','Coach’s recommendations',
    ...steps.map((step,i)=>(i+1)+'. '+step),'','How we review','RVA_PRIVATE_REVIEW'
  ].join('\n'));
  return {
    body:['RVA_PRIVATE_BODY',...cards,'FOUNDER-ONLY REVIEW NOTES','RVA_PRIVATE_FOUNDER_NOTE'].join('\n\n'),
    scores:Object.fromEntries([...choices.drivers.map(({driver})=>[driver,60]),['Overall Health Score',60]]),
    stage:'Settled',q92:'Settled',q123:'Settled',plan,
    // Deliberately stale. The final edited recommendations must win.
    lead_preview:{drivers:[]},
  };
}

export async function staffApprove(db,version=3) {
  const result=await db.query(`update vitality_reports set status='approved',approved_by=$1,approved_at=now()
    where id=$2 and journey_lead_version=$3 returning status`,[uuid(71),uuid(41),version]);
  if(result.rows[0]?.status!=='approved') throw Error('Unexpected version');
}
export async function assign(db,payload=action) {
  await db.query(`insert into journey_step_actions(id,contact_id,journey_id,journey_step_id,action_type,status,
    assigned_to,due_at,template_id,subject,body,instructions,created_by,metadata)
    select $1,contact_id,journey_id,journey_step_id,action_type,status,assigned_to,due_at,template_id,subject,body,instructions,created_by,metadata
    from jsonb_populate_record(null::journey_step_actions,$2::jsonb)`,[uuid(61),JSON.stringify(payload)]);
}
export async function complete(db,viaTask=false) {
  if(viaTask) return db.query("update follow_up_tasks set status='completed',completed_at=now() where journey_action_id=$1",[uuid(61)]);
  return db.query("update journey_step_actions set status='completed',completed_at=now(),completed_by=auth.uid() where id=$1",[uuid(61)]);
}

export async function queueReview(db,actor,kind,version,sequence,fields) {
  const {rows:[{digest}]}=await db.query('select document_hash as digest from private.roadmap_queue_cases where report_id=$1 and not proof',[uuid(91)]);
  await db.query("select set_config('fixture.actor',$1,false)",[uuid(actor)]);
  const input={base_document_hash:digest,expected_version:version,expected_review_revision:sequence,
    reason:'Synthetic reviewer decision',fields};
  const {rows}=await db.query('select public.roadmap_saved_case($1,$2,$3) as result',[kind,uuid(91),JSON.stringify(input)]);
  if(rows[0].result.member_release!=='held'||!rows[0].result.saved) throw Error('Unexpected review state');
}

export async function createStore({send=true,plan=snapshot.plan,document,reverse=false}={}) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create schema auth;
    create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),is_anonymous boolean default false,
      deleted_at timestamptz,banned_until timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
    create table public.staff_access(user_id uuid,role text,status text,onboarding_status text,contact_scope text);
    insert into auth.users(id) values ('${uuid(81)}'),('${uuid(82)}');
    insert into auth.sessions select id,id,null from auth.users;
    insert into public.staff_access select id,'owner','active','complete','all' from auth.users;
    set fixture.actor = '${uuid(71)}';
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('fixture.actor')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('session_id',auth.uid()) $$;
    create function private.roadmap_b4_is_founder(uuid) returns boolean language sql stable as $$
      select $1 in ('${uuid(81)}','${uuid(82)}') $$;
    create function private.staff_has_permission(uuid,text) returns boolean language sql stable as $$
      select (private.roadmap_b4_is_founder($1) and $2 in ('health.private.view','crm.view'))
        or $1='${uuid(71)}' and $2 in ('crm.manage','health.progress.manage')
        and $2 is distinct from current_setting('fixture.denied',true) $$;
    create function private.staff_can_access_contact(uuid,uuid) returns boolean language sql stable as $$
      select $1='${uuid(71)}' and $2='${uuid(11)}' and current_setting('fixture.outside',true) is distinct from '1' $$;
    create table public.client_access(contact_id uuid,status text);
    create table public.journey_access_links(id uuid primary key,token_hash text unique,contact_id uuid,
      journey_id uuid,active boolean,expires_at timestamptz,created_by uuid);
    create table public.contact_journeys(id uuid primary key, contact_id uuid,status text);
    create table public.workflow_records(id uuid primary key, contact_id uuid,workflow_type text,status text,completed_at timestamptz);
    create table public.vitality_reports(id uuid primary key,contact_id uuid,journey_id uuid,workflow_id uuid,status text,
      approved_by uuid,approved_at timestamptz,sent_at timestamptz,created_at timestamptz,storage_path text,client_message text,coach_summary text);
    create table private.vitality_roadmap_versions(report_id uuid,version int,state text);
  `);
  for(const sql of [workflow,reviewMigration,sendMigration,migration]) await db.exec(file(sql));
  for (const link of links) {
    await db.query('insert into journey_access_links values ($1,$2,$3,$4,$5,$6,$7)',
      [link.id,link.token_hash,link.contact_id,link.journey_id,link.active,link.expires_at,uuid(71)]);
  }
  for (const i of [1,2,3]) {
    const c=uuid(10+i),j=uuid(20+i),w=uuid(30+i),r=uuid(40+i);
    await db.query("insert into contact_journeys(id,contact_id,status,current_step_key) values($1,$2,'active','report_review')",[j,c]);
    await db.query("insert into workflow_records values($1,$2,'vitality_assessment','completed',$3)",[w,c,dates(-6)]);
    await db.query(`insert into vitality_reports(id,contact_id,journey_id,workflow_id,status,created_at,storage_path,client_message)
      values($1,$2,$3,$4,$5,$6,$7,'RVA_PRIVATE_MESSAGE')`,[r,c,j,w,i===3?'sent':'awaiting_review',dates(-5),i===3?'RVA_PRIVATE_PDF':null]);
  }
  await db.exec(`
    insert into contact_journey_steps(id,journey_id,step_key,step_order,name,status) values
      ('${uuid(50)}','${uuid(21)}','report_review',1,'Review','in_progress'),
      ('${uuid(51)}','${uuid(21)}','report_send',2,'Deliver','pending'),
      ('${uuid(52)}','${uuid(21)}','outbound_call',3,'Follow-up','pending');
    insert into private.roadmap_queue_cases values
      ('${uuid(42)}',false,'Unlinked',repeat('b',64),'held');
  `);
  const doc=document ?? reviewedDocument(plan);
  const original=document ?? {...doc,body:doc.body.replace(choices.drivers[0].steps[0],'First step before review.')};
  const {rows:[{digest}]}=await db.query('select private.import_v4_journey_lead($1,$2,$3,$4,$5,$6,$7) as digest',
    [uuid(91),uuid(41),uuid(11),uuid(31),uuid(21),'Synthetic lead',JSON.stringify(original)]);
  await db.query("insert into private.roadmap_queue_cases values ($1,true,'Proof',$2,'held')",[uuid(91),digest]);
  // Real queue RPC, fictional accounts and sessions. No approval receipt is pre-seeded.
  for(const [i,seat] of ['Justyn Oliver','Elle Sherwood'].entries()) {
    await db.query('insert into private.roadmap_queue_access values($1,false,$2,$3,$4)',[uuid(91),uuid(81+i),seat,dates(1)]);
  }
  await queueReview(db,81,'save',1,1,{body:doc.body.replace(choices.drivers[0].steps[0],'Intermediate step.'),
    ...(!doc.q92 && !doc.q123 ? {q92:'Synthetic review complete',q123:'Synthetic review complete'} : {})});
  await queueReview(db,81,'save',2,2,{body:doc.body});
  for (const [i, actor] of (reverse ? [82,81] : [81,82]).entries()) {
    await queueReview(db,actor,'approve',3,3+i);
  }
  await db.query("select set_config('fixture.actor',$1,false)",[uuid(71)]);
  if(send) {
    await staffApprove(db);
    await assign(db);
    await complete(db);
  }
  return db;
}


export async function rpc(db, args) {
  return db.transaction(async tx => {
    await tx.exec('set local role service_role');
    const r = await tx.query('select public.journey_lead_roadmap($1,$2,$3) as payload',
      [args.p_token_hash, args.p_contact_id, args.p_journey_id]);
    return r.rows[0].payload;
  });
}

export function fixtureAdmin(db) {
  // Only the surrounding contact display and activity log are simulated. No
  // storage adapter or general-purpose report reader is available to the GET.
  const rows = {
    contacts: [1,2,3].map(i=>({id:uuid(10+i),first_name:'Alex'})),
    contact_journeys: [1,2,3].map(i=>({id:uuid(20+i),contact_id:uuid(10+i),status:'active',
      journey_key:'assessment_first',current_step_key:'outbound_call',progress_percent:75})),
    journey_definitions:[{journey_key:'assessment_first',name:'Vitality Roadmap'}],
    contact_journey_steps:[
      {journey_id:uuid(21),step_order:1,name:'Vitality Assessment',status:'completed',required:true},
      {journey_id:uuid(21),step_order:2,name:'Review your Roadmap',status:'completed',required:true},
      {journey_id:uuid(21),step_order:3,name:'Coach follow-up',step_key:'outbound_call',status:'in_progress',required:true},
    ],
    journey_access_links:links,workflow_records:[],client_access:[],journey_appointments:[],journey_enrollment_activations:[],
  };
  return {
    async rpc(name,args) {
      if(name!=='journey_lead_roadmap') throw Error('Unexpected routine');
      return {data:await rpc(db,args)};
    },
    from(name) {
      if (name==='journey_events') return {upsert:async()=>({})};
      if(!Object.hasOwn(rows,name)) throw Error('Unexpected table');
      let data=rows[name];
      return {
        select(){return this;},order(){return this;},in(){return this;},neq(){return this;},limit(){return this;},
        eq(key,val){data=data.filter(r=>r[key]===val);return this;},
        update(){if(name!=='journey_access_links') throw Error();return this;},
        async single(){return {data:data[0]};},
        async maybeSingle(){return {data:data.length===1?data[0]:null};},
        then(resolve){resolve({data});},
      };
    },
  };
}
