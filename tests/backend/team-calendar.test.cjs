const {test}=require("node:test");
const {readFileSync}=require("node:fs");
const path=require("node:path");
const {Client}=require("pg");
if(!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE||"")||
  process.env.PGHOST!=="127.0.0.1"||process.env.PGDATABASE!==process.env.RVA_TEST_DATABASE){
  throw new Error("Disposable loopback database required");
}

test("calendar capacity, atomic leads, meeting link ownership and contact scope",async()=>{
  const db=new Client();
  await db.connect();
  try{
    await db.query(readFileSync(path.join(__dirname,"team-calendar-fixture.sql"),"utf8"));
    await db.query(readFileSync(path.join(__dirname,"team-calendar.sql"),"utf8"));
  }finally{
    await db.end();
  }
});

test("edit in place, delegated read-only calendar and team, revoke, and switch the primary coach",async()=>{
  const db=new Client();
  await db.connect();
  try{
    await db.query(readFileSync(path.join(__dirname,"team-calendar-fixture.sql"),"utf8"));
    await db.query(readFileSync(path.join(__dirname,"coach-calendar.sql"),"utf8"));
  }finally{
    await db.end();
  }
});

test("active mission updates keep prior credit, membership scope and completed stages",async()=>{
  const db=new Client();
  await db.connect();
  try{
    for(const file of [
      'tests/fixtures/member-days.sql',
      'supabase/environment-migrations/member-app/20261214232415_challenge_detail_progress.sql',
      'supabase/environment-migrations/member-app/20261216155252_member_local_days.sql',
      'supabase/environment-migrations/member-app/20261226144147_active_health_mission.sql',
      'tests/backend/team-calendar-fixture.sql','tests/backend/active-mission.sql'
    ])await db.query(readFileSync(file,"utf8"));
  }finally{
    await db.end();
  }
});
