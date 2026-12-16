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
