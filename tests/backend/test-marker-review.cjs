'use strict';

// Optional private reconciliation. Never copy the source workbook into Git.
// Use only a disposable loopback restore with the same schema as the Office suite.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync, mkdtempSync, rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {Client} = require('pg');
const {createHash} = require('node:crypto');
const {RVA_TEST_DATABASE: name, PGDATABASE, PGHOST, RVA_MARKER_WORKBOOK: workbook} = process.env;
if (!/^rva_gate_\d+_\d+$/.test(name || '') || PGDATABASE !== name || PGHOST !== '127.0.0.1' || !workbook)
  throw Error('A disposable local PostgreSQL database and RVA_MARKER_WORKBOOK are required.');

test('the private review marks exactly the corroborated contact IDs and preserves the other rows', async t => {
  const dir = mkdtempSync(join(tmpdir(),'rva-marker-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'review.sql');
  execFileSync('python3',['-B','scripts/backend/prepare-test-marker-review.py',workbook,path]);
  const sql = readFileSync(path,'utf8');
  // Independently derive the reference set from both workbook tabs. Keep email
  // addresses, login data and unrelated real names out of these fixtures.
  const snapshot = JSON.parse(execFileSync('python3',['-B','-c',[
    'import sys, json, openpyxl',
    'b=openpyxl.load_workbook(sys.argv[1],data_only=True,read_only=True)',
    'rows=[r for r in b["Review decisions"].iter_rows(min_row=6,values_only=True) if r[1]=="Test signal"]',
    'signals={r[10]:r[4] for r in rows}',
    'picked={k for k,v in signals.items() if any(s in v for s in ["Email alias","Reserved email domain","Test-like email"])}',
    'roster=[dict(id=r[13],label=r[0] if r[13] in picked else "Control",created=str(r[2].date()),profile=r[4]=="Yes") for r in b["Contact coverage"].iter_rows(min_row=6,values_only=True)]',
    'print(json.dumps(dict(roster=roster,signals=signals,picked=sorted(picked))))'
  ].join('\n'),workbook],{encoding:'utf8'}));
  const {roster,signals,picked} = snapshot;
  assert.equal(roster.length,139);
  assert.equal(Object.keys(signals).length,40);
  assert.equal(picked.length,35);
  const db = new Client();
  await db.connect();
  t.after(()=>db.end());
  const query = (s,args)=>db.query(s,args);
  const select = async (s,args)=>(await query(s,args)).rows;
  const file = path=>query(readFileSync(path,'utf8'));
  await file('tests/backend/vitality-office-fixture.sql');
  await query('create table auth.mfa_factors(user_id uuid,status text); alter table private.hhl_registrations add contact_id uuid, add privacy_hold boolean default false; alter table private.hhl_requests add registration_id uuid references private.hhl_registrations(id)');
  for(const fileName of ['20270101211000_staff_advocate_lead_assignment','20270102001149_office_assessment_assignment_access',
    '20270102030212_active_referral_profile_picker','20270102042540_contact_test_markers']){
    await file('supabase/environment-migrations/advocate-office/'+fileName+'.sql');
  }
  const history=()=>select('select contact_id,reason,revision,changed_at,database_actor,source,is_test_account from private.contact_test_marker_history order by contact_id');
  assert.equal((await history()).length,0);
  for(const {id,label,created} of roster){
    const email = signals[id]?.includes('Reserved email domain') ? id+'@example.invalid'
      : signals[id]?.includes('Test-like email') ? id+'+test@example.edu'
      : signals[id]?.includes('Email alias') ? id+'+rva-fixture@example.edu' : id+'@example.edu';
    await query("insert into public.contacts(id,first_name,created_at,email,lifecycle_stage,record_kind) values($1,$2,$3,$4,'lead','crm')",
      [id,label,created+'T12:00:00Z',email]);
  }
  const rejection=async (statement,expected)=>{
    await assert.rejects(query(statement),expected);
    await query('rollback');
  };
  const outside=roster.find(r=>!signals[r.id]).id;
  await rejection(sql.replace(picked[0],outside),/reviewed contact set changed/);
  await rejection(sql.replace('"label":"','"label":"Different '),/identity or its evidence changed/);
  assert.equal((await history()).length,0);
  const contacts=()=>select('select md5(string_agg(to_jsonb(c)::text,$1 order by c.id)) digest from public.contacts c',[',']);
  const before=await contacts();
  await query(sql);
  const actual=await history();
  assert.deepEqual(actual.map(x=>x.contact_id),picked);
  assert.ok(actual.every(x=>x.is_test_account && x.revision===1 && x.changed_at && x.database_actor && x.source==='workbook' && x.reason.includes(signals[x.contact_id])));
  await rejection(sql,/ran already/);
  assert.deepEqual(await history(),actual);
  assert.deepEqual(await contacts(),before);
  const profiles=roster.filter(x=>x.profile);
  assert.equal(profiles.length,47);
  assert.equal(profiles.filter(x=>!picked.includes(x.id)).length,32);
  t.diagnostic('139 contacts, 40 test signals, 35 selected IDs and 35 matched receipts. Five holds. Zero other marks. All contact rows unchanged.');
  t.diagnostic('Changed ID, changed identity and replay all rejected. Active profile count after excluding marked IDs is 32 of 47.');
  t.diagnostic('Selection SHA-256 '+createHash('sha256').update(picked.join(',')).digest('hex'));
  t.diagnostic('Private SQL SHA-256 '+createHash('sha256').update(sql).digest('hex'));
});
