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

export async function createStore() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create table public.journey_access_links(id uuid primary key,token_hash text unique,contact_id uuid,
      journey_id uuid,active boolean,expires_at timestamptz);
    create table public.contact_journeys(id uuid primary key, contact_id uuid,status text);
    create table public.workflow_records(id uuid primary key, contact_id uuid,workflow_type text,status text,completed_at timestamptz);
    create table public.vitality_reports(id uuid primary key,contact_id uuid,journey_id uuid,workflow_id uuid,status text,
      approved_by uuid,approved_at timestamptz,sent_at timestamptz,created_at timestamptz,storage_path text,client_message text);
    create table private.roadmap_queue_cases(report_id uuid,member_release text);
    create table private.vitality_roadmap_versions(
      report_id uuid,contact_id uuid,source_workflow_id uuid,version int,state text,scoring_version text,
      approved_by uuid,approved_at timestamptz,released_at timestamptz,approved_snapshot jsonb,
      unique(report_id,version));
    alter table private.roadmap_queue_cases enable row level security;
    alter table private.vitality_roadmap_versions enable row level security;
  `);
  await db.exec(file(migration));
  for (const link of links) {
    await db.query('insert into journey_access_links values ($1,$2,$3,$4,$5,$6)',
      [link.id,link.token_hash,link.contact_id,link.journey_id,link.active,link.expires_at]);
  }
  for (const i of [1,2,3]) {
    const c=uuid(10+i), j=uuid(20+i), w=uuid(30+i), r=uuid(40+i);
    await db.query("insert into contact_journeys values($1,$2,'active')",[j,c]);
    await db.query("insert into workflow_records values($1,$2,'vitality_assessment','completed',$3)",[w,c,dates(-6)]);
    await db.query(`insert into vitality_reports values($1,$2,$3,$4,'sent',$5,$6,$7,$8,
      'RVA_PRIVATE_PDF','RVA_PRIVATE_MESSAGE')`,[r,c,j,w,uuid(81),dates(-4),dates(-1),dates(-5)]);
    if (i===3) continue; // Legacy sent PDF only.
    const data={...snapshot,journey_link_id:uuid(i)};
    await db.query(`insert into private.vitality_roadmap_versions values($1,$2,$3,3,'released','V4.0',$4,$5,$6,$7)`,
      [r,c,w,uuid(81),dates(-4),dates(-2),JSON.stringify(data)]);
    if (i===2) await db.query("insert into private.roadmap_queue_cases values ($1,'held')",[r]);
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
